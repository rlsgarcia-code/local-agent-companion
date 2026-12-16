// Runs only inside the offline validator image. Never import project code.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { crc32 } = require("node:zlib");
const yauzl = require("yauzl");

const errors = [], warnings = [];
const root = "/input";
const json = file => JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const projects = dir => fs.readdirSync(dir, { recursive: true }).filter(name => /\.pbip$/i.test(name));
const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
let checked = 0, archives = 0, bytes = 0, entries = 0;

function reference(base, from, relative) {
  const target = path.resolve(from, relative.replaceAll("\\", "/"));
  if (!target.startsWith(base + "/") || !fs.statSync(target).isDirectory())
    throw Error("Invalid project reference: " + relative);
  return target;
}

function validateProject(base, name) {
  if (++checked > 12) throw Error("Project count exceeds the validation limit");
  const project = path.join(base, name);
  const reports = json(project).artifacts.filter(item => item.report);
  if (reports.length !== 1) throw Error("Expected one report in " + name);
  const report = reference(base, path.dirname(project), reports[0].report.path);
  const model = json(path.join(report, "definition.pbir")).datasetReference?.byPath;
  const trees = [report];
  if (model) {
    const dir = reference(base, report, model.path);
    if (!["model.bim", "definition/model.tmdl"].some(file => fs.existsSync(path.join(dir, file))))
      throw Error("Missing model in " + model.path);
    trees.push(dir);
  }
  const cli = spawnSync(process.execPath, [path.join(__dirname, "node_modules/@microsoft/powerbi-report-authoring-cli/dist/cli.js"),
    "validate", project, "--no-schema", "--format", "json"], { encoding: "utf8", timeout: 15000, maxBuffer: 2000000 });
  if (cli.error) throw cli.error;
  let data;
  try { data = JSON.parse(cli.stdout).data; } catch { /* Report malformed results below. */ }
  if (!data || !Number.isInteger(data.errorCount) || !Number.isInteger(data.warningCount))
    throw Error("PBIR CLI: " + (cli.stderr || cli.stdout || "missing result").slice(0, 600));
  for (const [code, diagnostic] of Object.entries(data.diagnostics || {})) {
    const list = diagnostic.severity === "warning" ? warnings : errors;
    // One example per rule so repeated visuals do not crowd out other fixes.
    if (!list.some(line => line.startsWith(code + " ")))
      list.push(code + " (" + diagnostic.items.length + ") " + diagnostic.items[0].message.slice(0, 420));
  }
  if (cli.status !== 0 || !["succeeded", "succeededWithWarnings"].includes(data.result) || data.errorCount)
    errors.push("PBIR failed: " + name);
  if (data.result === "succeededWithWarnings" && !data.warningCount) warnings.push("PBIR warnings: " + name);
  if (data.warningCount && !warnings.length) warnings.push(data.warningCount + " PBIR warnings");
  const files = [project];
  for (const dir of trees) for (const rel of fs.readdirSync(dir, { recursive: true })) {
    const file = path.join(dir, rel);
    if (fs.statSync(file).isFile()) files.push(file);
  }
  return files.map(file => [path.relative(path.dirname(project), file), digest(file)]).sort();
}

async function unpack(file, dir) {
  const zip = await yauzl.openPromise(file, { strictFileNames: true });
  try {
    for await (const entry of zip.eachEntry()) {
      const target = path.resolve(dir, entry.fileName);
      if (++entries > 3000 || !target.startsWith(dir + "/") || entry.isEncrypted() ||
          (entry.externalFileAttributes >>> 28) === 10) throw Error("Unsupported ZIP entry");
      if (entry.fileName.endsWith("/")) continue;
      const stream = await zip.openReadStreamPromise(entry);
      const chunks = [];
      let crc = 0;
      for await (const chunk of stream) {
        if ((bytes += chunk.length) > 96 * 1024 * 1024) throw Error("ZIP exceeds validation limit");
        crc = crc32(chunk, crc);
        chunks.push(chunk);
      }
      if (crc !== entry.crc32) throw Error("CRC mismatch: " + entry.fileName);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.concat(chunks), { flag: "wx" });
    }
  } finally { zip.close(); }
}

async function run() {
  const loose = projects(root);
  const verified = new Map(loose.map(name => [name, validateProject(root, name)]));
  for (const archive of fs.readdirSync(root, { recursive: true }).filter(name => /\.zip$/i.test(name))) {
    const dir = fs.mkdtempSync("/tmp/archive-");
    await unpack(path.join(root, archive), dir);
    archives++;
    const packed = projects(dir);
    if (!packed.length && loose.some(name => path.basename(name, ".pbip") === path.basename(archive, ".zip")))
      errors.push("Missing PBIP in " + archive);
    for (const name of packed) {
      const files = validateProject(dir, name);
      const matches = loose.filter(other => path.basename(other) === path.basename(name));
      if (matches.length && !matches.some(other => JSON.stringify(verified.get(other)) === JSON.stringify(files)))
        errors.push("ZIP and workspace project differ: " + archive + " / " + name);
    }
  }
}

if (process.argv.length !== 2 || !fs.existsSync(root)) {
  console.error("Private verification image. Submit the deliverable for automatic review.");
  process.exit(2);
}
run().catch(error => errors.push(String(error.message).slice(0, 700))).then(() => {
  const scope = [archives && (archives + " ZIP (CRC)"), checked && (checked + " PBIP (referências e CLI PBIR offline, sem schemas ou execução no Desktop)")].filter(Boolean).join(", ");
  console.log(JSON.stringify({ status: errors.length ? "failed" : warnings.length ? "warning" : "passed",
    detail: [scope, ...errors.slice(0, 6), ...warnings.slice(0, 6)].join("\n").slice(0, 3200) }));
});
