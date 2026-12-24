import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { generateThirdPartyNotices } from "./generate-third-party-notices.mjs";
import {copyGameModelRuntime} from "./copy-game-model-runtime.mjs";

if (process.env.COMPANION_USE_EXISTING_SDK !== "1")
  execFileSync(process.execPath, ["scripts/build-sdks.mjs"], { stdio: "inherit" });

const explicitOutput = process.argv[2]?.startsWith("--output=") ? process.argv[2].slice(9) : undefined;
if (process.argv.length > 3 || (process.argv.length === 3 && !explicitOutput))
  throw new Error("Usage: build-desktop.mjs [--output=<new-directory>]");
const output = path.resolve(explicitOutput ?? "desktop-dist");
const sdkRoot = path.resolve("release/sdk");
const sdkEntries = new Map([
  ["@companion/client-sdk", path.join(sdkRoot, "typescript/client-ts/src/index.cjs")],
  ["@companion/client-sdk/bootstrap", path.join(sdkRoot, "typescript/client-ts/src/bootstrap.cjs")],
  ["@companion/client-sdk/contracts", path.join(sdkRoot, "typescript/contracts/src/index.cjs")],
  ["@companion/client-sdk/desktop", path.join(sdkRoot, "typescript/contracts/src/desktop.cjs")],
]);
const installedSdkPlugin = {
  name: "installed-companion-sdk",
  setup(build) {
    // Preview stays a host adapter. Its three runtime schema imports must use
    // the same published contract bytes as the client, not raw monorepo sources.
    build.onResolve({ filter: /^(?:\.\.\/)+contracts\/src\/(?:identity|games|game-assets)$/ }, (args) => {
      const previewRoot = path.resolve("packages/adapter-game-browser/src") + path.sep;
      if (!path.resolve(args.importer).startsWith(previewRoot)) return undefined;
      return { path: sdkEntries.get("@companion/client-sdk/contracts") };
    });
    build.onResolve({ filter: /^@companion\/client-sdk(?:\/.*)?$/ }, (args) => {
      const resolved = sdkEntries.get(args.path);
      return resolved ? { path: resolved } : { errors: [{ text: `Unknown Companion SDK entry: ${args.path}` }] };
    });
  },
};
if (explicitOutput) await mkdir(output);
else await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "renderer"), { recursive: true });

const [mainBuild, rendererBuild] = await Promise.all([
  esbuild.build({
    entryPoints: ["desktop/main.ts"],
    outfile: path.join(output, "main.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron","playwright-core"],
    sourcemap: true,
    metafile: true,
    plugins: [installedSdkPlugin],
    logLevel: "info"
  }),
  esbuild.build({
    entryPoints: ["desktop/renderer/renderer.js"],
    outfile: path.join(output, "renderer", "renderer.js"),
    bundle: true,
    platform: "browser",
    format: "iife",
    sourcemap: true,
    metafile: true,
    logLevel: "info",
  }),
  esbuild.build({
    entryPoints: ["desktop/preload.ts"],
    outfile: path.join(output, "preload.cjs"),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    external: ["electron"],
    sourcemap: true,
    plugins: [installedSdkPlugin],
    logLevel: "info"
  })
]);
await esbuild.build({entryPoints:["desktop/game-studio-preload.ts"],outfile:path.join(output,"game-studio-preload.cjs"),bundle:true,platform:"node",format:"cjs",target:"node22",external:["electron"]});
await esbuild.build({entryPoints:["desktop/player-preload.ts"],outfile:path.join(output,"player-preload.cjs"),bundle:true,platform:"node",format:"cjs",target:"node22",external:["electron"]});
const inputs = Object.keys(mainBuild.metafile.inputs);
if (!inputs.some((name) => name.includes("release/sdk/typescript/client-ts/src/bootstrap.cjs"))) {
  throw new Error("The Mac client did not consume the packaged Companion SDK.");
}
if (inputs.some((name) => /packages\/(?:client-ts|contracts)\/src/.test(name))) {
  throw new Error("The Mac client bypassed the packaged Companion SDK.");
}
if (inputs.some((name) => /node_modules\/(?:langchain|deepagents|@langchain)\//.test(name))) {
  throw new Error("The Mac client contains an agent runtime. Keep execution inside the shared engine.");
}
await writeFile(path.join(output, "dependencies.json"), JSON.stringify({ inputs, rendererInputs: Object.keys(rendererBuild.metafile.inputs) }, null, 2) + "\n");
await generateThirdPartyNotices({ metafile: { inputs: { ...mainBuild.metafile.inputs, ...rendererBuild.metafile.inputs } }, additionalPackages:["playwright-core"], outputDirectory: path.join(output, "licenses") });
await cp("node_modules/playwright-core",path.join(output,"node_modules/playwright-core"),{recursive:true,filter:(source)=>!source.split(path.sep).includes("types")&&!source.split(path.sep).includes("bin")});
await cp("packages/game-studio-ui",path.join(output,"game-studio"),{recursive:true});
await copyGameModelRuntime(path.join(output,"game-model-runtime"));

for (const file of ["index.html", "styles.css", "player.html", "player.css", "player.js"])
  await copyFile(path.join("desktop", "renderer", file), path.join(output, "renderer", file));
await cp("ops/searxng", path.join(output, "ops", "searxng"), { recursive: true });
await copyFile("desktop/assets/icon.png", path.join(output, "icon.png"));
await copyFile("LICENSE", path.join(output, "LICENSE"));
const desktopPackage = {
  name: "local-companion-desktop",
  version: JSON.parse(await readFile("package.json", "utf8")).version,
  private: true,
  description: "Local Ollama coding companion for macOS",
  author: "Local Agent Companion contributors",
  license: "MIT",
  dependencies: {"playwright-core":JSON.parse(await readFile("node_modules/playwright-core/package.json","utf8")).version},
  main: "main.cjs"
};
await writeFile(path.join(output, "package.json"), `${JSON.stringify(desktopPackage, null, 2)}\n`, "utf8");
await writeFile(path.join(output, "package-lock.json"), `${JSON.stringify({
  name: desktopPackage.name,
  version: desktopPackage.version,
  lockfileVersion: 3,
  requires: true,
  packages: { "": desktopPackage,"node_modules/playwright-core":JSON.parse(await readFile("package-lock.json","utf8")).packages["node_modules/playwright-core"] }
}, null, 2)}\n`, "utf8");

console.log(`DESKTOP_APP_READY ${output}`);
