import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { z } from "zod";
import type { DesktopReport } from "../../contracts/src/desktop";
import { eligible, local } from "./desktop-artifacts";
import { redactSensitiveText } from "./redaction";

export type Validation = NonNullable<DesktopReport["validations"]>[number];
const digest = (input: unknown) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
const line = (max: number) => z.string().trim().min(1).max(max);
export const validationPlan = z.object({
  criterionIds: z.array(line(8)).min(1).max(20),
  dimension: z.enum(["integrity", "conformance", "behavior", "environment"]),
  targets: z.array(line(4096)).min(1).max(32).describe("Delivered files/directories relative to the workspace, never the root"),
  inputs: z.array(line(4096)).max(32).describe("Additional local test files or dependencies. [] if none"),
  image: line(256), executable: line(128), args: z.array(z.string().max(12000)).max(64),
  expected: line(300).describe("Specific literal observation required in successful output"),
  method: line(800).describe("Reusable independent test steps, prerequisites and target parameters. No secrets"),
  justification: line(500).describe("Why this test covers these criteria. Explain any change of method"),
  limits: line(500).describe("Coverage boundaries and any missing environment"),
}).strict();
type Plan = z.infer<typeof validationPlan>;
type Proof = NonNullable<Validation["proof"]>;
export type Review = { status: Validation["status"]; detail: string; receipts?: (Validation & { testSource?: string })[] };
export function criterionList(report: DesktopReport) {
  return (report.criteria.length ? report.criteria : [report.objective]).map((text, i) => ({ id: "c" + (i+1), text }));
}

async function snapshot(root: string, paths: string[], destination?: string) {
  const files = new Set<string>();
  let budget = 3000, bytes = 0;
  async function walk(name: string) {
    if (--budget < 0 || !eligible(name) || name.split(/[\\/]/).some(p => !p || p === ".") || name.split("/").length > 40)
      throw Error("Entrada inválida ou inventário muito grande.");
    const stat = await lstat(await local(root, name));
    if (stat.isFile()) files.add(name);
    else if (stat.isDirectory()) {
      for (const child of await readdir(await local(root, name))) await walk(path.join(name, child));
    } else throw Error("Entrada indireta no projeto.");
  }
  for (const name of paths) await walk(name);
  if (!files.size) throw Error("Nenhum arquivo verificável.");
  const hash = createHash("sha256");
  for (const name of [...files].sort()) {
    if (!eligible(name)) throw Error("Arquivo fora dos limites da validação.");
    const file = await open(await local(root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1 || (bytes += stat.size) > 96 * 1024 * 1024) throw Error("Arquivo não suportado ou limite de leitura excedido.");
      const data = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < data.length) {
        const { bytesRead } = await file.read(data, offset, data.length - offset);
        if (!bytesRead) throw Error("Leitura incompleta.");
        offset += bytesRead;
      }
      if ((await file.stat()).ctimeMs !== stat.ctimeMs) throw Error("Arquivo mudou durante a leitura.");
      hash.update(JSON.stringify([name, data.length])).update(data);
      if (destination) {
        const target = path.join(destination, name);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, data, { flag: "wx", mode: 0o600 });
      }
    } finally { await file.close(); }
  }
  return hash.digest("hex");
}

// Keep setup and final observations in the same sample. Redact before sampling
// so a split assignment cannot leak its value at either side of a cut.
async function sampleTestInputs(directory: string, inputs: string[]) {
  const samples: string[] = [];
  const names = [...new Set(inputs)].slice(0, 3);
  if (!names.length) return "";
  const limit = Math.floor((3200 - names.length + 1) / names.length);
  for (const name of names) {
    const file = path.join(directory, name);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.size > 64 * 1024) continue;
    const source = await readFile(file, "utf8");
    if (source.includes("\0") || source.includes("\uFFFD")) continue;
    const text = redactSensitiveText(source);
    const label = name.slice(0, 160) + "\n";
    const available = limit - label.length;
    if (text.length <= available) {
      samples.push(label + text);
      continue;
    }
    const gap = "\n[… omitted …]\n";
    // Most test harnesses put their checks after setup. Keep more space for the result.
    const length = available - gap.length;
    const prefix = Math.floor(length / 3);
    const suffix = length - prefix;
    samples.push(label + text.slice(0, prefix) + gap + text.slice(-suffix));
  }
  return samples.join("\n");
}

export class ArtifactReview {
  private busy = false;
  private readonly excerpts = new Map<string, string>();
  private previousFailure?: string;
  constructor(private readonly root: string, private readonly report: DesktopReport, private readonly runId: string) {}

  private contractHash() { return digest([this.report.objective, criterionList(this.report), this.report.validationCriteria]); }

  async run(input: Plan, options: {
    callId: string; signal: AbortSignal;
    resolveImage: () => Promise<string | undefined>;
    approve: (imageId: string) => Promise<boolean>;
    execute: (directory: string, imageId: string) => Promise<string>;
    publish: (item: Validation) => void;
  }) {
    const plan = validationPlan.parse(input);
    const { args, ...strategy } = plan;
    const { targets, inputs, criterionIds } = plan;
    const { signal, callId } = options;
    const existing = this.report.validations ?? [];
    if (this.busy || existing.length >= 24 || !callId || callId.length > 256 ||
        criterionIds.some(id => !criterionList(this.report).some(c => c.id === id)) ||
        JSON.stringify(plan).length > 24000 || redactSensitiveText(JSON.stringify(plan)) !== JSON.stringify(plan))
      throw Error("Verifique os critérios, dados sensíveis e limites. Execute uma validação por vez.");
    const prior = existing.find(v => v.proof?.callId === callId && v.proof.runId === this.runId);
    if (prior) return prior;
    this.busy = true;
    let directory: string | undefined;
    const contractHash = this.contractHash();
    const testHash = digest([plan.executable, args]);
    const id = digest([this.runId, callId, contractHash, testHash]);
    let imageId = "", version = "", targetHash = digest(null);
    const save = (status: Validation["status"], text: string) => {
      signal.throwIfAborted();
      const proof: Proof = { ...strategy, runId: this.runId, callId, id, contractHash, imageId,
        command: redactSensitiveText(JSON.stringify([plan.executable, ...args])).slice(0, 3000),
        testHash, targetHash, at: Date.now() };
      const item: Validation = { status, validator: plan.executable.slice(0, 100), snapshot: version,
        detail: redactSensitiveText(text).trim().slice(0, 3200), proof };
      this.report.validations = [...existing, item];
      options.publish(item);
      return item;
    };
    try {
      signal.throwIfAborted();
      imageId = await options.resolveImage() ?? "";
      if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) return save("blocked", "Imagem local indisponível. Consulte list_sandbox_images.");
      signal.throwIfAborted();
      if (!await options.approve(imageId)) return save("blocked", "Verificação não autorizada.");
      signal.throwIfAborted();
      directory = await mkdtemp(path.join(tmpdir(), "companion-validation-"));
      targetHash = await snapshot(this.root, targets);
      version = await snapshot(this.root, [...targets, ...inputs], directory);
      if (existing.some(v => v.status === "failed" && v.snapshot === version && v.proof?.testHash === testHash && v.proof.imageId === imageId))
        return save("blocked", "Teste já falhou com estas entradas. Corrija a causa ou escolha outra verificação.");
      signal.throwIfAborted();
      this.excerpts.set(id, await sampleTestInputs(directory, inputs));
      signal.throwIfAborted();
      let output;
      try { output = await options.execute(directory, imageId); }
      catch (error) { return save("failed", redactSensitiveText(error)); }
      signal.throwIfAborted();
      if (version !== await snapshot(this.root, [...targets, ...inputs]) || targetHash !== await snapshot(this.root, targets))
        return save("blocked", "A entrega mudou durante a verificação.");
      const safe = redactSensitiveText(output).trim();
      const at = safe.indexOf(plan.expected);
      if (at < 0) return save("failed", "Observação esperada ausente. " + safe);
      return save("passed", safe.slice(Math.max(0, at - 1400)));
    } catch (error) {
      signal.throwIfAborted();
      return save("blocked", redactSensitiveText(error));
    } finally {
      this.busy = false;
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  }

  // A later check replaces only the same scope. Keep earlier diagnostics for the audit trail.
  private latest() {
    const scopes = new Map<string, Validation>();
    for (const item of this.report.validations ?? []) {
      const p = item.proof;
      if (p?.runId !== this.runId || p.contractHash !== this.contractHash()) continue;
      for (const id of p.criterionIds)
        scopes.set(JSON.stringify([id, p.dimension, [...p.targets].sort()]), item);
    }
    return [...new Set(scopes.values())];
  }

  // Scheduling hint only. Checking IDs is cheap, but says nothing about current
  // bytes, quality or approval. Those still require review and accepted receipts.
  hasReportedChecks() {
    const required = this.report.validationCriteria;
    if (!required?.length) return false;
    const receipts = this.latest();
    return receipts.every(item => item.status === "passed") &&
      required.every(id => receipts.some(item => item.proof!.criterionIds.includes(id)));
  }

  async current(items = this.latest()) {
    try {
      for (const item of items) {
        const p = item.proof!;
        if (item.status !== "passed" || item.snapshot !== await snapshot(this.root, [...p.targets, ...p.inputs])
          || p.targetHash !== await snapshot(this.root, p.targets)) return false;
      }
      return items.length > 0;
    } catch { return false; }
  }

  async review(changed: string[]): Promise<Review | undefined> {
    const receipts = this.latest();
    const required = this.report.validationCriteria ?? [];
    if (!required.length && !this.report.validations?.length) return;
    const issues = required.filter(id => !receipts.some(v => v.proof!.criterionIds.includes(id))).map(id => "Falta prova para " + id);
    for (const v of receipts) {
      const p = v.proof!;
      const scope = p.criterionIds.join(", ") + " · " + p.targets.join(", ");
      if (v.status !== "passed") issues.push(scope + " · " + v.detail);
      else if (!await this.current([v])) issues.push(scope + " · versão desatualizada");
      else if (changed.length && !p.targets.some(t => changed.some(name => name === t || name.startsWith(t + "/"))))
        issues.push(scope + " · o teste não cobre a entrega alterada");
    }
    if (!receipts.length && !issues.length) issues.push("Falta verificação atual.");
    if (issues.length) {
      const detail = issues.join("\n").slice(0, 3200);
      // A new deliverable can still have the same missing proof IDs. Give the
      // existing bounded repair loop a chance to test it before stopping.
      const evidence = digest([detail, [...changed].sort(), receipts.map(v => v.proof?.targetHash)]);
      const status = this.previousFailure === evidence || receipts.some(v => v.status === "blocked") ? "blocked" : "failed";
      this.previousFailure = evidence;
      return { status, detail };
    }
    return { status: "passed", detail: "Verificações executadas",
      receipts: receipts.map(v => ({ ...v, testSource: this.excerpts.get(v.proof!.id) })) };
  }

  async accept() {
    const items = this.latest();
    if (!await this.current(items) || this.report.validationCriteria?.some(id =>
        !items.some(v => v.proof?.criterionIds.includes(id)))) return false;
    for (const item of items) item.proof!.accepted = true;
    return true;
  }
}
