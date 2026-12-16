// Run explicitly with a locally built, immutable image. No inference or live project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const image = process.env.COMPANION_VALIDATOR_IMAGE_ID;
assert.match(image, /^sha256:[a-f0-9]{64}$/);
const input = await mkdtemp(path.join(tmpdir(), "companion-validator-smoke-"));
const validate = () => JSON.parse(execFileSync("docker", [
  "run", "--rm", "--pull=never", "--network=none", "--read-only", "--cap-drop=ALL",
  "--security-opt=no-new-privileges", "--tmpfs", "/tmp:rw,noexec,nosuid,size=256m",
  "--user", process.getuid() + ":" + process.getgid(), "--env", "HOME=/tmp",
  "--mount", "type=bind,src=" + input + ",dst=/input,readonly", image,
], { encoding: "utf8", timeout: 30000 }));
async function add(name, schema, value) {
  const file = path.join(input, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({
    ...(schema ? { $schema: "https://developer.microsoft.com/json-schemas/fabric/" + schema + "/schema.json" } : {}),
    ...value,
  }));
}
try {
  const def = "Test.Report/definition/";
  const ref = "item/report/definition/";
  await add("Test.pbip", "pbip/pbipProperties/1.0.0", { version: "1.0", artifacts: [{ report: { path: "Test.Report" } }] });
  await add("Test.Report/definition.pbir", "item/report/definitionProperties/2.0.0",
    { version: "4.0", datasetReference: { byConnection: { connectionString: "test" } } });
  await add(def + "version.json", ref + "versionMetadata/1.0.0", { version: "2.0.0" });
  await add("Test.Report/.platform", "gitIntegration/platformProperties/2.0.0", {
    metadata: { type: "Report", displayName: "Test" },
    config: { version: "2.0", logicalId: "e96b1419-417a-4294-a64d-178510e472c6" },
  });
  const theme = "Test.Report/StaticResources/RegisteredResources/theme.json";
  await add(def + "report.json", ref + "report/3.0.0", {
    themeCollection: { customTheme: { reportVersionAtImport: { visual: "1.8.89", report: "2.0.89", page: "1.3.89" }, name: "theme.json", type: "RegisteredResources" } },
    resourcePackages: [{ name: "RegisteredResources", type: "RegisteredResources",
      items: [{ name: "theme.json", type: "CustomTheme", path: "theme.json" }] }],
  });
  await add(def + "pages/pages.json", ref + "pagesMetadata/1.0.0", { pageOrder: ["p1"], activePageName: "p1" });
  await add(def + "pages/p1/page.json", ref + "page/2.0.0",
    { name: "p1", displayName: "Page", width: 1280, height: 720, displayOption: "FitToPage" });
  await add(theme, null, { name: "wrong" });
  const failure = validate();
  assert.equal(failure.status, "failed");
  assert.match(failure.detail, /PBIR_THEME_FILE_NAME_MISMATCH/);
  await add(theme, null, { name: "theme.json" });
  const success = validate();
  assert.equal(success.status, "passed", success.detail);
  await writeFile(path.join(input, "Test.zip"), "truncated");
  assert.equal(validate().status, "failed");
  console.log("PBIR diagnostic, positive control and broken ZIP passed.");
} finally {
  await rm(input, { recursive: true, force: true });
}
