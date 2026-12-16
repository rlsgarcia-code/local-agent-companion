import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, mkdtemp, open, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { z } from "zod";
import type { DesktopReport } from "../../contracts/src/desktop";
import { eligible, local } from "./desktop-artifacts";
import { redactSensitiveText } from "./redaction";

export type Validation = NonNullable<DesktopReport["validations"]>[number];
const result = z.object({ status: z.enum(["passed", "failed", "warning"]), detail: z.string().min(1).max(3200) }).strict();
const format = /\.(pbip|zip)$/i;

// The change survey is intentionally shallow. Walk only the selected projects'
// data trees independently, so nested visuals are checked even on large builds.
async function snapshot(root: string, paths: string[], destination?: string) {
  const files = new Set(paths);
  let budget = 3000, bytes = 0;
  async function walk(dir: string, top: boolean) {
    if (!eligible(dir) || dir.split(path.sep).length > 40) throw Error("Diretório não permitido.");
    for (const entry of await readdir(await local(root, dir), { withFileTypes: true })) {
      if (--budget < 0) throw Error("Inventário muito grande.");
      if (top && !/\.(Report|SemanticModel)$/i.test(entry.name)) continue;
      if (entry.name === ".pbi") continue;
      const name = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(name, false);
      else if (entry.isFile()) files.add(name);
      else throw Error("Entrada indireta no projeto.");
    }
  }
  for (const dir of new Set(paths.filter(name => /\.pbip$/i.test(name)).map(name => path.dirname(name)))) await walk(dir, true);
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

export class ArtifactReview {
  private paths: string[] = [];
  private last?: Validation;
  constructor(private readonly root: string, private readonly report: DesktopReport) {}

  async current() {
    if (!this.last) return !this.report.validations?.length;
    try { return this.last.snapshot === await snapshot(this.root, this.paths); }
    catch { return false; }
  }

  async review(names: string[], options: {
    enabled: boolean; configured: boolean; signal: AbortSignal;
    approve: (paths: string[]) => Promise<boolean>;
    validate: (directory: string) => Promise<unknown>;
    publish: (value: Validation) => void;
  }): Promise<Validation | undefined> {
    const paths = [...new Set(names.filter(name => format.test(name)))].sort();
    const previous = this.last ?? this.report.validations?.at(-1);
    if (!paths.length && !previous) return;
    if (!options.configured && !previous && !paths.some(name => /\.pbip$/i.test(name))) return;
    let digest = "";
    const save = (status: Validation["status"], detail: string) => {
      const item: Validation = { status, validator: "ZIP / PBIR", snapshot: digest, detail: redactSensitiveText(detail).slice(0, 3200) };
      this.last = item;
      this.report.validations = [...(this.report.validations ?? []), item].slice(-4);
      options.publish(item);
      return item;
    };
    if (!paths.length || this.paths.some(name => !paths.includes(name)))
      return save("blocked", "A entrega anterior desapareceu durante a revisão.");
    if (!options.enabled || !options.configured) return save("blocked", "Validação indisponível. Confira o Docker e a imagem do validador.");
    options.signal.throwIfAborted();
    if (previous && this.last && paths.length === this.paths.length && (previous.status === "failed" || previous.status === "warning") && await this.current())
      return save("blocked", "A entrega continua com o mesmo erro. " + previous.detail);
    this.paths = paths;
    if (!await options.approve(paths)) return save("blocked", "Validação não autorizada.");
    let directory: string | undefined;
    try {
      directory = await mkdtemp(path.join(tmpdir(), "companion-validation-"));
      digest = await snapshot(this.root, paths, directory);
      options.signal.throwIfAborted();
      if (previous?.snapshot === digest && (previous.status === "failed" || previous.status === "warning"))
        return save("blocked", "A entrega continua com o mesmo erro. " + previous.detail);
      const check = result.parse(await options.validate(directory));
      options.signal.throwIfAborted();
      if (digest !== await snapshot(this.root, paths)) return save("blocked", "A entrega mudou durante a verificação.");
      return save(check.status, check.detail);
    } catch (error) {
      options.signal.throwIfAborted();
      return save("blocked", "Não foi possível verificar a entrega. " + String(error).slice(0, 350));
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  }
}
