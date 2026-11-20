import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import test from "node:test";
import { listDesktopWorkspaceDirectory, resolveDesktopWorkspaceFile } from "../desktop/workspace-browser";

test("desktop workspace browser lists lazily and opens only files contained by the workspace", async () => {
  const parent = await mkdtemp(path.join(tmpdir(), "companion-workspace-browser-"));
  const root = path.join(parent, "project");
  const outside = path.join(parent, "outside.txt");
  try {
    await mkdir(path.join(root, "src"), { recursive: true });
    await writeFile(path.join(root, "z.txt"), "z", "utf8");
    await writeFile(path.join(root, "a.txt"), "a", "utf8");
    await writeFile(path.join(root, "src", "index.ts"), "export {};\n", "utf8");
    await writeFile(outside, "private", "utf8");
    await symlink(outside, path.join(root, "outside-link"));

    const rootListing = await listDesktopWorkspaceDirectory(root, "");
    assert.equal(rootListing.relativePath, "");
    assert.equal(rootListing.entries[0]?.kind, "directory");
    assert.deepEqual(rootListing.entries.filter((entry) => entry.kind === "file").map((entry) => entry.name), ["a.txt", "z.txt"]);
    assert.equal(rootListing.entries.at(-1)?.kind, "link");

    const sourceListing = await listDesktopWorkspaceDirectory(root, "src");
    assert.deepEqual(sourceListing.entries, [{ name: "index.ts", relativePath: "src/index.ts", kind: "file" }]);
    assert.equal(await resolveDesktopWorkspaceFile(root, "src/index.ts"), await realpath(path.join(root, "src", "index.ts")));
    await assert.rejects(resolveDesktopWorkspaceFile(root, "src"), /não é um arquivo/);
    await assert.rejects(resolveDesktopWorkspaceFile(root, "../outside.txt"), /inválido/);
    await assert.rejects(resolveDesktopWorkspaceFile(root, "outside-link"), /fora do workspace/);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("desktop presents explicit Web and Files destinations with workspace switching", async () => {
  const [html, renderer, styles, preload, main] = await Promise.all([
    readFile(path.join(process.cwd(), "desktop", "renderer", "index.html"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "renderer", "renderer.js"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "renderer", "styles.css"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "preload.ts"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "main.ts"), "utf8")
  ]);

  assert.match(html, /data-context-destination="context"/);
  assert.match(html, /data-context-destination="files"/);
  assert.match(html, /data-inspector-mode="files"/);
  assert.match(html, /id="files-change-workspace"/);
  assert.match(html, /clique duas vezes para abrir arquivos/i);
  assert.match(renderer, /listWorkspaceDirectory/);
  assert.match(renderer, /openWorkspaceFile/);
  assert.match(renderer, /addEventListener\("dblclick", open\)/);
  assert.match(styles, /\.workspace-files-view/);
  assert.match(styles, /\.context-launcher/);
  assert.match(preload, /companion:workspace-list/);
  assert.match(preload, /companion:workspace-open-file/);
  assert.match(main, /listDesktopWorkspaceDirectory/);
  assert.match(main, /resolveDesktopWorkspaceFile/);
  assert.match(main, /contextBrowser\.close\(\)/);
});
