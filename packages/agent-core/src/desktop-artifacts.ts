import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import * as path from "node:path";
import { resolveReadablePath } from "../../adapter-workspace/src/workspace";
import { isSensitiveWorkspacePath } from "../../adapter-workspace/src/sensitive-files";
import type { DesktopChange, DesktopReport } from "../../contracts/src/desktop";

type Artifact = DesktopReport["artifacts"][number];
type Snapshot = { files: Map<string, string>; complete: Set<string>; directories: Set<string> };
const ignored = new Set([".git", "node_modules", ".venv", ".cache", ".ssh", ".aws"]);
export const eligible = (name: string) => name.length <= 4096 && !path.isAbsolute(name)
  && !name.split(/[\\/]/).some(part => ignored.has(part) || part === "..")
  && !isSensitiveWorkspacePath(name) && !/[\u0000-\u001f]/.test(name);

export async function local(root: string, name: string) {
  const resolved = await resolveReadablePath(root, name);
  if (resolved !== path.resolve(await realpath(root), name)) throw new Error("Indirect path");
  return resolved;
}

// A bounded, breadth-first metadata survey. A missing entry in an incomplete
// directory is unknown, never proof that a command created the file.
export async function survey(root: string, cwd = ""): Promise<Snapshot> {
  const files = new Map<string, string>(), complete = new Set<string>();
  const directories = new Set(["."]);
  const queue = new Set([".", cwd || "."]);
  let remaining = 1500;
  for (const directory of queue) {
    if (remaining <= 0 || complete.size >= 64) break;
    if (!eligible(directory)) continue;
    try {
      const entries = await readdir(await local(root, directory), { withFileTypes: true });
      const page = entries.slice(0, remaining);
      remaining -= Math.max(1, page.length);
      if (entries.length === page.length) complete.add(directory);
      for (let i = 0; i < page.length; i += 24) {
        await Promise.all(page.slice(i, i + 24).map(async entry => {
          const name = path.join(directory, entry.name);
          if (!eligible(name)) return;
          if (entry.isDirectory()) { directories.add(name); queue.add(name); }
          if (!entry.isFile()) return;
          try {
            const info = await lstat(path.join(root, name), { bigint: true });
            if (info.isFile()) files.set(name, [info.ino, info.size, info.mtimeNs, info.ctimeNs].join("-"));
          } catch { complete.delete(directory); }
        }));
      }
    } catch { /* Inaccessible entries cannot supply evidence. */ }
  }
  return { files, complete, directories };
}

export async function version(root: string, name: string) {
  if (!eligible(name)) return;
  try {
    const file = await open(await local(root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 64 * 1024 * 1024) return;
      const hash = createHash("sha256");
      if (stat.size) for await (const chunk of file.createReadStream({ autoClose: false, end: stat.size - 1 })) hash.update(chunk);
      const after = await file.stat();
      if (after.ctimeMs === stat.ctimeMs && after.size === stat.size) return { bytes: stat.size, sha256: hash.digest("hex") };
    } finally { await file.close(); }
  } catch { /* Deleted, replaced or unavailable. */ }
}

export class ArtifactLedger {
  private readonly observed = new Map<string, Artifact>();
  limited = false;
  constructor(private readonly root: string, artifacts: Artifact[] = []) {
    for (const item of artifacts) this.observed.set(item.path, item);
  }
  list(targets: string[] = []) {
    const items = [...this.observed.values()];
    if (!targets.length) return items;
    const selected = (name: string) => Number(targets.some(target => name === target || name.startsWith(target + "/")));
    return items.sort((a,b) => selected(b.path) - selected(a.path));
  }

  async revalidate() {
    for (const artifact of this.list()) {
      const info = await version(this.root, artifact.path);
      if (artifact.sha256 !== info?.sha256) this.observed.delete(artifact.path);
    }
  }

  async observe(before: Snapshot, cwd: string, command: number) {
    const after = await survey(this.root, cwd);
    if (before.complete.size < before.directories.size || after.complete.size < after.directories.size) this.limited = true;
    for (const name of this.observed.keys()) {
      if (!after.files.has(name) && after.complete.has(path.dirname(name))) this.observed.delete(name);
    }
    const changed = [...after.files].filter(([name, stamp]) => {
      if (before.files.has(name)) return before.files.get(name) !== stamp;
      let dir = path.dirname(name);
      while (dir !== "." && !before.directories.has(dir)) dir = path.dirname(dir);
      return before.complete.has(dir);
    });
    await this.refresh(changed.map(([name]) => ({ path: name, kind: before.files.has(name) ? "modified" : "created" })), command);
  }

  async refresh(changes: DesktopChange[], command?: number) {
    for (const change of changes) {
      const prior = this.observed.get(change.path);
      if (!prior && this.observed.size >= 100) { this.limited = true; continue; }
      const info = await version(this.root, change.path);
      if (!info) {
        this.observed.delete(change.path);
        if (change.kind !== "deleted") this.limited = true;
        continue;
      }
      if (prior?.sha256 === info.sha256 || change.kind === "deleted") continue;
      this.observed.set(change.path, { ...info, path: change.path, kind: prior?.kind ?? change.kind,
        origin: command ? "docker" : "edit", ...(command ? { command } : {}) });
    }
  }
}
