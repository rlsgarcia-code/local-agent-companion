import { isScriptRuntime } from "../../adapter-workspace/src/command-policy";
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
  inputs: z.array(line(4096)).max(32).describe("Test-only workspace files. For interpreted behavior checks write or locate the driver first, then include its path here and in args[0]. Keep it outside targets. [] only for direct checks."),
  image: line(256).describe("Exact alias from list_sandbox_images"),
  executable: line(128).describe("Direct program compatible with the test file, not necessarily the target's runtime"),
  args: z.array(z.string().max(12000)).max(64).describe("Direct argv. For interpreted behavior checks start with the path of the independent test already saved in inputs. Never execute a data or presentation file as a script."),
  expected: line(300).describe("Exact short substring printed by the test on observed success. Never the objective or a narrative of expected behavior."),
  method: line(800).describe("Reusable independent test steps, prerequisites and target parameters. No secrets"),
  justification: line(500).describe("Why this test covers these criteria. Explain any change of method"),
  limits: line(500).describe("Coverage boundaries and any missing environment"),
}).strict();
type Plan = z.infer<typeof validationPlan>;

// This applies only to interpreted behavior probes. Other dimensions can
// directly inspect delivered files, and native checks can have no script.
function checkBehaviorDriver(plan: Plan) {
  if (plan.dimension !== "behavior" || !isScriptRuntime(path.basename(plan.executable))) return;
  const arg = plan.args[0] ?? "";
  const absolute = path.posix.resolve("/workspace", arg);
  const entry = path.posix.relative("/workspace", absolute);
  if (!entry || entry === ".." || entry.startsWith("../") || !plan.inputs.includes(entry) ||
      plan.targets.some(target => entry === target || entry.startsWith(target + "/"))) {
    throw Error("O teste de comportamento precisa de um programa independente. " +
      "Salve o teste em arquivo separado quando autorizado, declare o caminho relativo em inputs e passe esse arquivo como primeiro argumento. " +
      "Mantenha os arquivos entregues em targets. O teste deve exercer a entrega, medir o efeito e falhar se ele não ocorrer. " +
      "Se o ambiente necessário estiver ausente, verifique apenas o que puder observar e informe a lacuna.");
  }
}

type Proof = NonNullable<Validation["proof"]>;
export type Review = { status: Validation["status"]; detail: string; awaitingFirstCheck?: boolean; failedCheck?: boolean; receipts?: (Validation & { testSource?: string })[] };
export function criterionList(report: DesktopReport) {
  return (report.criteria.length ? report.criteria : [report.objective]).map((text, i) => ({ id: "c" + (i+1), text }));
}

// A matching process exit and expected substring are insufficient when the
// entire observation was supplied verbatim before the operation. Keep only
// digests of the authorized copy, never the raw input in the report.
function observationHash(text: string) {
  return digest(text.replace(/\r\n/g, "\n").trim());
}

async function snapshot(root: string, paths: string[], destination?: string, supplied?: Set<string>) {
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
        supplied?.add(observationHash(data.toString("utf8")));
        await writeFile(target, data, { flag: "wx", mode: 0o600 });
      }
    } finally { await file.close(); }
  }
  return hash.digest("hex");
}

type TestInput = { name: string; text: string };

// Keep only bounded, redacted inputs from the approved copy in this run.
// Take cuts after redaction, even when a later receipt exposes a different part.
async function testInputs(directory: string, inputs: string[]) {
  const files: TestInput[] = [];
  for (const name of [...new Set(inputs)].slice(0, 3)) {
    const file = path.join(directory, name);
    const stat = await lstat(file);
    if (!stat.isFile() || stat.size > 64 * 1024) continue;
    const source = await readFile(file, "utf8");
    if (source.includes("\0") || source.includes("\uFFFD")) continue;
    files.push({ name, text: redactSensitiveText(source) });
  }
  return files;
}

const gap = "\n[… omitted …]\n";
type Region = { start: number; end: number };
type Coverage = { remaining: Region[]; prefix: number; suffix: number };

// Allocate across the current receipts only. Replaced checks must not consume
// the setup or final observations of their replacement.
function sampleInputs(inputs: TestInput[], snapshotId: string, unseen: Map<string, Coverage>) {
  if (!inputs.length) return "";
  const limit = Math.floor((3200 - inputs.length + 1) / inputs.length);
  return inputs.map(({ name, text }) => {
    const label = name.slice(0, 160) + "\n";
    const available = limit - label.length;
    const key = JSON.stringify([snapshotId, name]);
    const seen = unseen.get(key);
    if (text.length <= available) return label + text;
    const budget = available - gap.length;
    const prefix = Math.floor(budget / 3);
    const suffix = budget - prefix;
    if (!seen) {
      const end = text.length - suffix;
      unseen.set(key, { remaining: [{ start: prefix, end }], prefix, suffix });
      return label + text.slice(0, prefix) + gap + text.slice(end);
    }
    const { remaining } = seen;
    if (!remaining.length) return label + gap;
    const parts: Region[] = [];
    // A receipt with fewer dependencies has a wider sample. Retain the
    // additional setup and closing lines it would have shown in isolation.
    if (prefix > seen.prefix) {
      const start = seen.prefix;
      const end = text.length - seen.suffix;
      const next = text.length - suffix;
      parts.push({ start, end: prefix }, { start: next, end });
      seen.prefix = prefix;
      seen.suffix = suffix;
      for (const region of remaining) {
        region.start = Math.max(region.start, prefix);
        region.end = Math.min(region.end, next);
      }
      seen.remaining = remaining.filter(r => r.end > r.start);
    }
    const open = seen.remaining;
    const spare = available - parts.reduce((n, r) => n + r.end - r.start + gap.length, 0);
    // Preserve contiguous evidence when the hole fits. Otherwise spread
    // the budget over the beginning, middle and end of the unseen region.
    if (open.length === 1) {
      const { start, end } = open[0]!;
      if (end - start > spare - 2 * gap.length) {
        const step = Math.floor((end - start) / 3);
        open.splice(0, 1, { start, end: start + step }, { start: start + step, end: end - step },
          { start: end - step, end });
      }
    }
    open.sort((a, b) => (b.end - b.start) - (a.end - a.start));
    const count = Math.min(open.length, 3);
    const length = count && Math.floor((spare - (count + 1) * gap.length) / count);
    for (const { start, end } of open.splice(0, count)) {
      const center = start + Math.max(0, Math.floor((end - start - length) / 2));
      // Keep a whole first line where possible, without starving long lines.
      const lineStart = text.lastIndexOf("\n", center - 1) + 1;
      const left = lineStart >= start && center - lineStart < length / 2 ? lineStart : center;
      const right = Math.min(end, left + length);
      if (left > start) open.push({ start, end: left });
      if (right < end) open.push({ start: right, end });
      if (left < right) parts.push({ start: left, end: right });
    }
    return label + gap + parts.sort((a, b) => a.start - b.start)
      .map(({ start, end }) => text.slice(start, end)).join(gap) + gap;
  }).join("\n");
}

export class ArtifactReview {
  private busy = false;
  private readonly excerpts = new Map<string, TestInput[]>();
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
    signal.throwIfAborted();
    checkBehaviorDriver(plan);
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
      const supplied = new Set(args.map(observationHash));
      version = await snapshot(this.root, [...targets, ...inputs], directory, supplied);
      if (existing.some(v => v.status === "failed" && v.snapshot === version && v.proof?.testHash === testHash && v.proof.imageId === imageId))
        return save("blocked", "Teste já falhou com estas entradas. Corrija a causa ou escolha outra verificação.");
      signal.throwIfAborted();
      this.excerpts.set(id, await testInputs(directory, inputs));
      signal.throwIfAborted();
      let output;
      try { output = await options.execute(directory, imageId); }
      catch (error) { return save("failed", redactSensitiveText(error)); }
      signal.throwIfAborted();
      if (version !== await snapshot(this.root, [...targets, ...inputs]) || targetHash !== await snapshot(this.root, targets))
        return save("blocked", "A entrega mudou durante a verificação.");
      if (supplied.has(observationHash(output)))
        return save("failed", "A saída reproduziu integralmente uma entrada fornecida. " +
          "Execute uma verificação independente sobre os alvos e registre os efeitos medidos. " +
          "Uma cópia de um arquivo ou argumento não comprova o resultado.");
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

  // Schedule missing observations separately from failed or denied checks.
  // Recompute from scoped receipts, including after a restart. A plan, a
  // validation script and a successful ordinary command are not receipts.
  nextCheck() {
    const required = this.report.validationCriteria;
    if (!required?.length) return "";
    const receipts = this.latest();
    if (receipts.some(v => v.status === "blocked")) return "";
    if (receipts.some(v => v.status === "failed")) {
      // A direct check can be valid. On failure, flag missing test inputs
      // without inferring a specific runtime or trusting diagnostic text.
      const direct = receipts.filter(v => v.status === "failed" && !v.proof!.inputs.length);
      const affected = [...new Set(direct.flatMap(v => v.proof!.criterionIds))];
      const context = affected.length
        ? "Failed checks " + affected.join(", ") + " declared no separate test input. " +
          "Verify that this exact invocation can exercise the required behavior and emit the expected measurement. If it cannot, create a separate test driver using the existing authorized edit tools before rerunning. "
        : "";
      return context + "Inspect failed observations before finalizing. Compare the original method, executable, arguments and declared test files with the result. Preserve documentation and expected results when repairing a test driver. A runner error cannot establish a defect in its target. Use a failing interpreter or module load as evidence about the driver environment. Within the authorized scope, replace unavailable dependencies with supported equivalents and rerun the isolated check without changing the target, original input sequence, assertions or expected result. Never fetch packages or switch to a host process for this repair. Determine whether the test actually reached the target behavior. " +
        "If execution failed before observation, write or repair an independent executable test and use a compatible runtime. Put the test path in inputs and args and keep the original coverage. A target is what is tested, not the test driver. " +
        "If a real assertion failed, repair the cause in the deliverable. Rerun run_validation with corrected inputs, preserving criterion IDs, dimension and targets. " +
        "Never repeat an unchanged failure, weaken a check, retry a refusal or report uncovered criteria as passed.";
    }
    const pending = required.filter(id => !receipts.some(v => v.proof!.criterionIds.includes(id)));
    if (!pending.length) return "";
    return "Missing run_validation checks: " + pending.join(", ") + ". " +
      "Your next step must resolve a missing runtime, target or observation. If deliverables already exist and need an independent test, use a compatible existing test or save a separate test first when authorized. " +
      "Plan evidence before writing production files. Inspect list_sandbox_images once. Use a compatible installed runtime to exercise actual deliverables, including isolated behavior when the full environment is absent. " +
      "Build critical transitions as independently testable units with explicit dependencies. Exercise the exact shipped code, never a reimplementation. " +
      "Save an executable test in the workspace if edits are authorized and needed. Pass the file path in inputs and args to run_validation with the deliverable in targets. Use the installed alias. The first argument is the executable test path when invoking an interpreter, not a data target. Network is disabled. Measure outcomes per criterion. " +
      "Ordinary commands, host processes, checklists and instructions cannot produce these receipts. Never request host execution for a weaker substitute. Report any unobserved behavior or missing prerequisite.";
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
      const awaitingFirstCheck = status === "failed" && required.length > 0 && changed.length > 0 &&
        !this.report.validations?.length;
      const failedCheck = status === "failed" && receipts.some(item => item.status === "failed");
      return { status, detail, awaitingFirstCheck, failedCheck };
    }
    const unseen = new Map<string, Coverage>();
    return { status: "passed", detail: "Verificações executadas",
      receipts: receipts.map(v => {
        const inputs = this.excerpts.get(v.proof!.id);
        return { ...v, testSource: inputs && sampleInputs(inputs, v.snapshot, unseen) };
      }) };
  }

  async accept() {
    const items = this.latest();
    if (!await this.current(items) || this.report.validationCriteria?.some(id =>
        !items.some(v => v.proof?.criterionIds.includes(id)))) return false;
    for (const item of items) item.proof!.accepted = true;
    return true;
  }
}
