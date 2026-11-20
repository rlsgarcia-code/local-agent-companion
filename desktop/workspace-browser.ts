import { realpath, readdir, stat } from "node:fs/promises";
import * as path from "node:path";

const MAX_DIRECTORY_ENTRIES = 500;

export type DesktopWorkspaceEntryKind = "directory" | "file" | "link";

export interface DesktopWorkspaceEntry {
  name: string;
  relativePath: string;
  kind: DesktopWorkspaceEntryKind;
}

export interface DesktopWorkspaceDirectory {
  relativePath: string;
  entries: DesktopWorkspaceEntry[];
  truncated: boolean;
}

export async function listDesktopWorkspaceDirectory(
  workspacePath: string,
  relativePath: unknown
): Promise<DesktopWorkspaceDirectory> {
  const root = await workspaceRoot(workspacePath);
  const relative = validRelativePath(relativePath, true);
  const target = await containedRealPath(root, relative);
  const targetStat = await stat(target);
  if (!targetStat.isDirectory()) throw new Error("O item selecionado não é uma pasta.");

  const children = await readdir(target, { withFileTypes: true });
  const entries = children
    .map((entry): DesktopWorkspaceEntry => ({
      name: entry.name,
      relativePath: portablePath(relative ? path.join(relative, entry.name) : entry.name),
      kind: entry.isDirectory() ? "directory" : entry.isFile() ? "file" : "link"
    }))
    .sort((left, right) => {
      const leftGroup = left.kind === "directory" ? 0 : left.kind === "file" ? 1 : 2;
      const rightGroup = right.kind === "directory" ? 0 : right.kind === "file" ? 1 : 2;
      return leftGroup - rightGroup || left.name.localeCompare(right.name, "pt-BR", { sensitivity: "base", numeric: true });
    });

  return {
    relativePath: portablePath(relative),
    entries: entries.slice(0, MAX_DIRECTORY_ENTRIES),
    truncated: entries.length > MAX_DIRECTORY_ENTRIES
  };
}

export async function resolveDesktopWorkspaceFile(workspacePath: string, relativePath: unknown): Promise<string> {
  const root = await workspaceRoot(workspacePath);
  const relative = validRelativePath(relativePath, false);
  const target = await containedRealPath(root, relative);
  if (!(await stat(target)).isFile()) throw new Error("O item selecionado não é um arquivo.");
  return target;
}

async function workspaceRoot(workspacePath: string): Promise<string> {
  if (typeof workspacePath !== "string" || !workspacePath.trim()) throw new Error("Escolha um workspace antes de abrir os arquivos.");
  const root = await realpath(path.resolve(workspacePath));
  if (!(await stat(root)).isDirectory()) throw new Error("O workspace selecionado não é uma pasta.");
  return root;
}

async function containedRealPath(root: string, relativePath: string): Promise<string> {
  const lexicalTarget = path.resolve(root, relativePath || ".");
  if (!isInside(root, lexicalTarget)) throw new Error("O caminho solicitado sai do workspace atual.");
  const target = await realpath(lexicalTarget);
  if (!isInside(root, target)) throw new Error("O item solicitado aponta para fora do workspace atual.");
  return target;
}

function validRelativePath(value: unknown, allowRoot: boolean): string {
  if (typeof value !== "string" || value.includes("\0")) throw new Error("Caminho de workspace inválido.");
  const normalized = path.normalize(value.replaceAll("\\", "/"));
  if ((!allowRoot && (!value || normalized === ".")) || path.isAbsolute(value) || normalized === ".." || normalized.startsWith(`..${path.sep}`)) {
    throw new Error("Caminho de workspace inválido.");
  }
  return normalized === "." ? "" : normalized;
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function portablePath(value: string): string {
  return value.split(path.sep).join("/");
}
