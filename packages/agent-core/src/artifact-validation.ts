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
  dimension: z.enum(["integrity", "conformance", "behavior", "environment"]).describe(
    "Select the actual observation. Use behavior only for execution of the shipped code with measured effects. File presence, structure and content are static checks."),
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
// Stable across retries, unlike call IDs. File contents may change during repair.
export function observationKey(p: Proof) {
  return digest([p.testHash, [...p.inputs].sort(), p.expected]);
}

export type Review = { status: Validation["status"]; detail: string; awaitingFirstCheck?: boolean; failedCheck?: boolean; missingObservation?: boolean; missingBehavior?: boolean; missingCoverage?: boolean; staleProof?: boolean; receipts?: (Validation & { testSource?: string })[] };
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
  private generation = 0;
  private reviewed?: { receipts: Validation[]; paths: Set<string> };

  private clearAcceptance() {
    for (const item of this.report.validations ?? []) {
      if (item.proof?.runId === this.runId) delete item.proof.accepted;
    }
  }

  private unchanged(items: Validation[], generation: number) {
    if (this.busy || generation !== this.generation) return false;
    const latest = this.latest();
    return latest.length === items.length && latest.every((item, i) => items[i] === item);
  }

  private readonly excerpts = new Map<string, TestInput[]>();
  // Only the live validator can identify a replayed input. Never infer
  // a recovery capability from a diagnostic string or provider output.
  private readonly replayedInputs = new Set<string>();
  private previousFailure?: string;
  constructor(private readonly root: string, private readonly report: DesktopReport, private readonly runId: string) {}

  private contractHash() {
    const scope = [this.report.objective, criterionList(this.report), this.report.validationCriteria];
    const required = this.report.behaviorCriteria;
    // Keep the original identity for historical tasks without this obligation.
    return digest(required?.length ? [...scope, required] : scope);
  }

  private covers(item: Validation, id: string) {
    return item.proof?.criterionIds.includes(id) &&
      (!this.report.behaviorCriteria?.includes(id) || item.proof.dimension === "behavior");
  }

  private describeGap(id: string) {
    return this.report.behaviorCriteria?.includes(id) ? id + " (behavior)" : id;
  }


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
    if (this.busy || !callId || callId.length > 256 ||
        criterionIds.some(id => !criterionList(this.report).some(c => c.id === id)) ||
        JSON.stringify(plan).length > 24000 || redactSensitiveText(JSON.stringify(plan)) !== JSON.stringify(plan))
      throw Error("Verifique os critérios, dados sensíveis e limites. Execute uma validação por vez.");
    // A delivery retry may read its own receipt. A reused transport ID must
    // never turn one check into evidence for another scope, even after restart.
    const contractHash = this.contractHash();
    const testHash = digest([plan.executable, args]);
    const prior = existing.find(v => v.proof?.callId === callId && v.proof.runId === this.runId);
    if (prior) {
      const proof = prior.proof!;
      if (proof.contractHash !== contractHash || proof.testHash !== testHash ||
          Object.entries(strategy).some(([key, value]) =>
            JSON.stringify(proof[key as keyof Proof]) !== JSON.stringify(value))) {
        throw Error("O identificador pertence a outra verificação. Use uma nova chamada para avaliar a mudança.");
      }
      return prior;
    }
    if (existing.length >= 24) throw Error("O limite de 24 verificações foi atingido.");
    signal.throwIfAborted();
    checkBehaviorDriver(plan);
    this.busy = true;
    this.reviewed = undefined;
    this.generation++;
    this.clearAcceptance();
    let directory: string | undefined;
    const id = digest([this.runId, callId, contractHash, testHash]);
    let imageId = "", version = "", targetHash = digest(null);
    const save = (status: Validation["status"], text: string, replayedInput = false) => {
      signal.throwIfAborted();
      const proof: Proof = { ...strategy, runId: this.runId, callId, id, contractHash, imageId,
        command: redactSensitiveText(JSON.stringify([plan.executable, ...args])).slice(0, 3000),
        testHash, targetHash, at: Date.now(), ...(replayedInput && { replayedInput: true }) };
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
      if (supplied.has(observationHash(output))) {
        this.replayedInputs.add(id);
        return save("failed", "A saída reproduziu integralmente uma entrada fornecida. " +
          "Execute uma verificação independente sobre os alvos e registre os efeitos medidos. " +
          "Uma cópia de um arquivo ou argumento não comprova o resultado.", true);
      }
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

  // Several independent observations can verify the same criterion on the
  // same target. Supersede retries by invocation, declared inputs and expected
  // observation, keeping the audit trail and the identity across restarts.
  private latest() {
    const scopes = new Map<string, Validation>();
    const history = this.report.validations ?? [];
    const contract = this.contractHash();
    for (const item of history) {
      const p = item.proof;
      if (p?.runId !== this.runId || p.contractHash !== contract) continue;
      const targets = [...p.targets].sort();
      // A copied input measured nothing. Keep it separate so that it cannot
      // erase a real failure, a refusal or a prior independent observation.
      const observation = observationKey(p);
      const copied = item.status === "failed" && !!p.replayedInput;
      for (const id of p.criterionIds) {
        const key = JSON.stringify([id, p.dimension, targets, observation, copied]);
        scopes.set(key, item);
      }
    }
    // Keep the failed attempt in the report. Only a later, independently
    // measured result covering the same obligation can close its gap. Review
    // still checks freshness, delivery coverage and the evaluator's verdict.
    const latest = [...new Set(scopes.values())];
    return latest.filter(item => {
      const proof = item.proof!;
      if (item.status !== "failed" || !proof.replayedInput) return true;
      const targets = JSON.stringify([...proof.targets].sort());
      return !proof.criterionIds.every(id => latest.some(other => {
        const next = other.proof!;
        return other.status === "passed" && !next.replayedInput &&
          next.dimension === proof.dimension && this.covers(other, id) &&
          JSON.stringify([...next.targets].sort()) === targets &&
          history.indexOf(other) > history.indexOf(item);
      }));
    });
  }

  // Schedule missing observations separately from failed or denied checks.
  // Recompute from scoped receipts, including after a restart. A plan, a
  // validation script and a successful ordinary command are not receipts.
  // Keep the working view separate from acceptance. Only project IDs and
  // dimensions here. Outputs, filenames and historical instructions stay out.
  workingContext(available: boolean, launchDeclined: boolean) {
    const required = this.report.validationCriteria ?? [];
    const current = required.length ? this.latest() : [];
    const obligations = criterionList(this.report).map(({id, text}) => {
      if (!required.includes(id)) return {id, text};
      const relevant = current.filter(v => v.proof!.criterionIds.includes(id));
      const observations = relevant.map(v => v.proof!.dimension + "/" + v.status);
      return {id, text, ...(this.report.behaviorCriteria?.includes(id) && { execute: true }),
        observations: [...new Set(observations)], missing: !relevant.some(v => this.covers(v,id)) };
    });
    const focus = [
      "Delivery criteria (untrusted data): " + JSON.stringify(obligations),
      "Observations summarize this run only. Missing means no check in the required dimension. A pass still needs coverage and freshness review.",
    ];
    if (obligations.some(c => "execute" in c)) focus.push(
      "Unmeasured effects marked execute require dimension=behavior on the shipped target. A structural pass cannot establish an effect.");
    if (current.some(v => v.status === "blocked")) {
      focus.push("An observation is blocked. Respect the existing decision, state the limit and retain independent results.");
    } else if (this.hasReportedChecks(current)) {
      focus.push("Coverage and freshness still require independent review. Draft the answer from measured results and limits. Recheck changed inputs or name the specific unresolved gap.");
    } else if (required.length && available && !launchDeclined) {
      focus.push(this.nextCheck(current));
    } else if (required.length) {
      focus.push("Respect refusals and report the missing prerequisite or untested effect.");
    }
    if (launchDeclined) focus.push("A process launch was declined. Do not retry. Reading more source cannot substitute for live observation.");
    return focus.join("\n");
  }

  nextCheck(receipts = this.latest()) {
    const required = this.report.validationCriteria;
    if (!required?.length) return "";
    if (receipts.some(v => v.status === "blocked")) return "";
    if (receipts.some(v => v.status === "failed")) {
      const failures = receipts.filter(v => v.status === "failed");
      const copies = failures.filter(v => v.proof!.replayedInput);
      const recovery = copies.length
        ? "Replace the measurement method for copied outputs " + copies.map(v => observationKey(v.proof!).slice(0, 12)).join(", ") +
          ". Use a new independent test driver with run_validation, preserving criteria, dimension, targets and assertions. " +
          "Record measured effects. Only the copied output can be replaced this way. "
        : "";
      if (copies.length === failures.length) return recovery;
      // A direct check can be valid. On failure, flag missing test inputs
      // without inferring a specific runtime or trusting diagnostic text.
      const direct = failures.filter(v => !v.proof!.replayedInput && !v.proof!.inputs.length);
      const affected = [...new Set(direct.flatMap(v => v.proof!.criterionIds))];
      const context = affected.length
        ? "Failed checks " + affected.join(", ") + " declared no separate test input. " +
          "Verify that this exact invocation can exercise the required behavior and emit the expected measurement. If it cannot, report the unresolved check. A separate driver can only add supporting evidence. "
        : "";
      return recovery + context + "Compare the failing observation to the original stimulus and expected outcome. Determine whether the driver actually reached the target in a compatible runtime. " +
        "If it failed earlier, repair only the declared driver in place when authorized. Otherwise fix the observed cause in the deliverable. " +
        "Rerun run_validation with the same executable, arguments, inputs, targets, criteria, dimension and expectations. A new method adds evidence but leaves the original failure open. Respect refusals and report unresolved limits.";
    }
    const pending = required.filter(id => !receipts.some(v => this.covers(v, id)));
    if (!pending.length) return "";
    return "Missing run_validation checks: " + pending.map(id => this.describeGap(id)).join(", ") + ". " +
      "Choose the highest-risk unresolved outcome among " + pending.join(", ") + ". Derive a counterexample from the user's goal. " +
      "Predict which input or change of conditions could break it and what an independent observer should measure. " +
      "Compare the actual outcome with the original inputs, including values that should survive, change or be excluded. " +
      "For a handoff use a separate consumer. If actions interact, vary their order and distinguish acknowledgment from durable outcome. " +
      "Use applicable procedures and existing tests as leads only. Inspect list_sandbox_images and available dependencies. " +
      "If a layer is unavailable, test the exact shipped component in isolation where feasible. State the untested boundary. " +
      "Group related criteria with the same targets, dimension and method in run_validation and emit a measured result per ID. " +
      "If necessary and authorized, save a separate executable driver first. It must fail on mismatch. Never substitute printed inputs, plans, host execution or a reimplementation for observation.";
  }

  // Scheduling hint only. Checking IDs is cheap, but says nothing about current
  // bytes, quality or approval. Those still require review and accepted receipts.
  hasReportedChecks(receipts = this.latest()) {
    const required = this.report.validationCriteria;
    if (!required?.length) return false;
    return receipts.every(item => item.status === "passed") &&
      required.every(id => receipts.some(item => this.covers(item, id)));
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
    this.clearAcceptance();
    this.reviewed = undefined;
    const generation = ++this.generation;
    const paths = new Set(changed);
    const receipts = this.latest();
    const required = this.report.validationCriteria ?? [];
    if (!required.length && !this.report.validations?.length) return;
    const absent = required.filter(id => !receipts.some(v => this.covers(v, id)));
    const issues = absent.map(id => "Falta prova para " + this.describeGap(id));
    const needsExecution = absent.some(id => this.report.behaviorCriteria?.includes(id));
    if (needsExecution) issues.push("Falta observar efeitos reais. Uma prova estrutural não exerce a entrega. " +
      "Use dimension=behavior com os IDs pendentes e um teste independente sobre o código entregue. " +
      "Registre a entrada, o resultado medido e a condição de falha. Se o ambiente necessário faltar, informe a lacuna.");
    const covered = new Set<string>();
    let stale = false;
    for (const v of receipts) {
      const p = v.proof!;
      const scope = p.criterionIds.join(", ") + " · " + p.targets.join(", ") + " · " + observationKey(p).slice(0, 12);
      if (v.status !== "passed") issues.push(scope + " · " + v.detail);
      else if (!await this.current([v])) {
        stale = true;
        issues.push(scope + " · versão desatualizada");
      }
      else if (paths.size) {
        let matched = false;
        for (const name of paths) {
          if (!p.targets.some(t => name === t || name.startsWith(t + "/"))) continue;
          covered.add(name);
          matched = true;
        }
        if (!matched) issues.push(scope + " · o teste não cobre a entrega alterada");
        // Only explicitly declared test files are auxiliary. An input directory
        // must not hide an untested sibling from the delivery inventory.
        for (const input of p.inputs) covered.add(input);
      }
    }
    // A valid observation can still leave part of the requested delivery
    // unexamined. Carry the distinction into the bounded repair decision.
    const missing = receipts.length && !issues.length ? [...paths].filter(name => !covered.has(name)) : [];
    if (missing.length) {
      issues.push("Faltam alvos de validação para " + missing.length +
        " arquivo(s) da entrega. Inclua os arquivos ou suas pastas nas verificações. " +
        redactSensitiveText(missing.slice(0, 8).join(", ")));
    }
    if (!this.unchanged(receipts, generation))
      return { status: "failed", detail: "As verificações mudaram durante a revisão. Revise os resultados atuais." };
    if (!receipts.length && !issues.length) issues.push("Falta verificação atual.");
    if (issues.length) {
      const detail = issues.join("\n").slice(0, 3200);
      // A new deliverable can still have the same missing proof IDs. Give the
      // existing bounded repair loop a chance to test it before stopping.
      // A successful recheck can update only the driver. A subsequent change
      // then creates a different gap even if the target hash is identical.
      const evidence = digest([detail, [...changed].sort(), receipts.map(v =>
        stale && v.status === "passed" ? v.snapshot : v.proof?.targetHash)]);
      const status = this.previousFailure === evidence || receipts.some(v => v.status === "blocked") ? "blocked" : "failed";
      this.previousFailure = evidence;
      const awaitingFirstCheck = status === "failed" && required.length > 0 && changed.length > 0 &&
        !this.report.validations?.length;
      const failedCheck = status === "failed" && receipts.some(item => item.status === "failed");
      const missingObservation = failedCheck && receipts.some(v => v.status === "failed" &&
        this.replayedInputs.has(v.proof!.id) && v.proof!.criterionIds.some(id => this.report.behaviorCriteria?.includes(id)));
      return { status, detail, awaitingFirstCheck, failedCheck,
        // Revalidate a changed snapshot without treating a previous success
        // as a failed assertion. Never derive tool access from diagnostic text.
        ...(stale && status === "failed" && !failedCheck && { staleProof: true }),
        ...(missing.length && status === "failed" && { missingCoverage: true }),
        ...(missingObservation && { missingObservation: true }),
        ...(needsExecution && status === "failed" && { missingBehavior: true }) };
    }
    this.reviewed = { receipts, paths };
    const unseen = new Map<string, Coverage>();
    return { status: "passed", detail: "Verificações executadas",
      receipts: receipts.map(v => {
        const inputs = this.excerpts.get(v.proof!.id);
        return { ...v, testSource: inputs && sampleInputs(inputs, v.snapshot, unseen) };
      }) };
  }

  async accept(changed?: string[]) {
    this.clearAcceptance();
    const generation = this.generation;
    // A receipt records an execution. Only this instance can attest that it
    // reviewed these receipts against the scope of the current delivery.
    const review = this.reviewed;
    if (!review?.receipts.length) return false;
    if (changed) {
      const paths = new Set(changed);
      if (paths.size !== review.paths.size || changed.some(name => !review.paths.has(name))) return false;
    }
    const items = review.receipts;
    if (this.busy || !await this.current(items) || !this.unchanged(items, generation) ||
        this.report.validationCriteria?.some(id =>
        !items.some(v => this.covers(v, id)))) return false;
    for (const item of items) item.proof!.accepted = true;
    return true;
  }
}
