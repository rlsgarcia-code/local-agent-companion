import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import test from "node:test";
import { OLLAMA_CATALOG } from "../src/ollama-catalog";
import {
  mergeOllamaCandidates,
  OllamaRecommendationEngine,
  OLLAMA_RECOMMENDATION_SCHEMA_VERSION,
  publicOllamaCatalogSchema,
  detectAcceleration,
  type MachineProfile
} from "../src/ollama-recommendation";
import { fetchPublicOllamaCatalog, OLLAMA_PUBLIC_CATALOG_URL } from "../src/ollama-public-catalog";
import { managedDockerImageAliases } from "../src/docker-recommendation";

const machine: MachineProfile = {
  platform: "darwin",
  architecture: "arm64",
  totalMemoryGb: 32,
  cpuCount: 10,
  availableDiskGb: 100,
  acceleration: "apple-metal",
  ollamaVersion: "0.4.0"
};

test("machine acceleration classification is cross-platform and anonymous", () => {
  assert.equal(detectAcceleration("darwin", "arm64"), "apple-metal");
  assert.equal(detectAcceleration("win32", "x64", "0"), "cuda");
  assert.equal(detectAcceleration("linux", "x64", "-1"), "cpu");
});

test("managed Docker preparation is a fixed architecture-aware allowlist", () => {
  assert.deepEqual(managedDockerImageAliases("arm64"), [
    "node:22-bookworm-slim",
    "python:3.13-slim",
    "alpine/socat:1.8.0.3",
  ]);
  assert.deepEqual(managedDockerImageAliases("x64"), managedDockerImageAliases("arm64"));
  assert.deepEqual(managedDockerImageAliases("riscv64"), []);
});

test("bundled, public and installed Ollama facts merge with local facts taking precedence", async () => {
  const catalog = publicOllamaCatalogSchema.parse(JSON.parse(await readFile(path.join(process.cwd(), "catalogs/ollama-models.json"), "utf8")));
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    publicCatalog: catalog,
    installed: [{ name: "qwen3-coder:30b", size: 123, capabilities: ["tools", "vision"], contextLength: 999 }]
  });
  const installed = candidates.find((candidate) => candidate.alias === "qwen3-coder:30b");
  assert.equal(installed?.source, "installed");
  assert.equal(installed?.sizeBytes, 123);
  assert.equal(installed?.contextTokens, 999);
  assert.deepEqual(installed?.capabilities, ["tools", "vision"]);
  assert.ok(candidates.some((candidate) => candidate.alias === "deepseek-r1:14b"));
});

test("recommendation uses a declared baseline when no local advisor is usable", async () => {
  const candidates = mergeOllamaCandidates({ bundled: OLLAMA_CATALOG });
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor", "planner", "evaluator", "vision", "embedding"]
  });
  assert.equal(plan.source, "baseline");
  assert.equal(plan.schemaVersion, OLLAMA_RECOMMENDATION_SCHEMA_VERSION);
  assert.ok(plan.roles.executor);
  assert.equal(plan.roles.planner, "deepseek-r1:32b");
  assert.equal(plan.docker.image, "node:22-bookworm-slim");
  assert.equal(plan.docker.installed, false);
  assert.equal(plan.docker.pullCommand, "docker pull node:22-bookworm-slim");
  assert.equal(plan.docker.proxyImage, "alpine/socat:1.8.0.3");
  assert.equal(plan.docker.memoryLimitGb, 8);
  assert.equal(plan.docker.cpuLimit, 4);
  assert.ok(plan.warnings.some((warning) => warning.includes("Estimativa")));
});

test("speed profile selects smaller role models while quality preserves the stronger baseline", async () => {
  const candidates = mergeOllamaCandidates({ bundled: OLLAMA_CATALOG });
  const engine = new OllamaRecommendationEngine();
  const speed = await engine.recommend({ machine, candidates, supportedRoles: ["executor", "planner", "vision"], optimizationProfile: "speed" });
  const quality = await engine.recommend({ machine, candidates, supportedRoles: ["executor", "planner", "vision"], optimizationProfile: "quality" });
  assert.equal(speed.roles.executor, "qwen2.5-coder:7b");
  assert.equal(speed.roles.planner, "deepseek-r1:14b");
  assert.equal(speed.roles.vision, "qwen3-vl:8b");
  assert.equal(quality.roles.executor, "qwen3-coder:30b");
  assert.equal(quality.roles.planner, "deepseek-r1:32b");
});

test("baseline separates the best catalog setup from the zero-download installed setup", async () => {
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    installed: [
      { name: "granite4.2:8b", size: 5_000_000_000, capabilities: ["tools", "coding"] },
      { name: "nomic-embed-text:latest", size: 300_000_000, capabilities: ["embedding"] }
    ]
  });
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor", "planner", "evaluator", "embedding"]
  });
  assert.equal(plan.source, "baseline");
  assert.equal(plan.roles.executor, "qwen3-coder:30b");
  assert.ok(plan.requiredPulls.includes("qwen3-coder:30b"));
  assert.equal(plan.installedAlternative?.roles.executor, "granite4.2:8b");
  assert.equal(plan.installedAlternative?.roles.embedding, "nomic-embed-text:latest");
  assert.deepEqual(plan.installedAlternative?.requiredPulls, []);
  assert.equal(plan.installedAlternative?.downloadBytes, 0);
});

test("advisor selects only compatible catalog aliases and receives anonymous facts", async () => {
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    installed: [{ name: "qwen3-coder:30b", size: 18_000_000_000, capabilities: ["tools", "coding"] }]
  });
  let prompt = "";
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor", "planner", "evaluator"],
    installedDockerImages: ["python:3.13-slim"],
    advisorModel: "qwen3-coder:30b",
    invokeAdvisor: async (value) => {
      prompt = value;
      return JSON.stringify({
        roles: { executor: "qwen3-coder:30b", planner: "deepseek-r1:14b", evaluator: "deepseek-r1:14b" },
        installedRoles: { executor: "qwen3-coder:30b", planner: "qwen3-coder:30b" },
        dockerImage: "python:3.13-slim",
        dockerRationale: "Already installed and suitable for local HTTP applications.",
        rationaleByRole: { executor: "Installed coding model.", planner: "Reasoning model.", evaluator: "Independent review." },
        installedRationaleByRole: { executor: "Best installed executor.", planner: "Best installed planner.", evaluator: "Best installed evaluator." },
        warnings: []
      });
    }
  });
  assert.equal(plan.source, "advisor");
  assert.equal(plan.roles.planner, "deepseek-r1:14b");
  assert.equal(plan.installedAlternative?.roles.planner, "qwen3-coder:30b");
  assert.deepEqual(plan.installedAlternative?.requiredPulls, []);
  assert.equal(plan.docker.image, "python:3.13-slim");
  assert.equal(plan.docker.installed, true);
  assert.equal(plan.docker.proxyInstalled, false);
  assert.ok(plan.consideredCandidates?.planner?.includes("deepseek-r1:32b"));
  assert.ok(plan.consideredCandidates?.planner?.includes("gpt-oss:20b"));
  assert.match(prompt, /regardless of whether models are installed/i);
  assert.match(prompt, /using only candidates whose installed field is true/i);
  assert.match(prompt, /installed status only as a tiebreaker/i);
  assert.match(prompt, /complementary specialists/i);
  assert.match(prompt, /DeepSeek catalog entries are intentional candidates/i);
  assert.match(prompt, /Docker candidates/i);
  assert.doesNotMatch(prompt, /workspace|conversation|\/Users\//i);
});

test("advisor cannot collapse the ideal plan into installed generalists while compatible specialists are available", async () => {
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    installed: [{ name: "qwen3.5:latest", size: 7_000_000_000, capabilities: ["tools", "vision"] }]
  });
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor", "planner", "evaluator", "vision", "embedding"],
    advisorModel: "qwen3.5:latest",
    invokeAdvisor: async () => JSON.stringify({
      roles: { executor: "qwen3.5:latest", planner: "qwen3.5:latest", evaluator: "qwen3.5:latest", vision: "qwen3.5:latest", embedding: "nomic-embed-text:latest" },
      installedRoles: { executor: "qwen3.5:latest", planner: "qwen3.5:latest", evaluator: "qwen3.5:latest", vision: "qwen3.5:latest" },
      rationaleByRole: {},
      installedRationaleByRole: {},
      warnings: []
    })
  });
  assert.equal(plan.source, "baseline");
  assert.equal(plan.roles.planner, "deepseek-r1:32b");
  assert.ok(plan.requiredPulls.includes("deepseek-r1:32b"));
  assert.ok(plan.consideredCandidates?.planner?.includes("deepseek-r1:14b"));
  assert.ok(plan.warnings.some((warning) => warning.includes("ignorou especialistas")));
});

test("invented advisor aliases fall back safely", async () => {
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    installed: [{ name: "qwen3-coder:30b", capabilities: ["tools"] }]
  });
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor"],
    advisorModel: "qwen3-coder:30b",
    invokeAdvisor: async () => JSON.stringify({ roles: { executor: "invented:900b" }, rationaleByRole: {}, warnings: [] })
  });
  assert.equal(plan.source, "baseline");
  assert.ok(plan.warnings.some((warning) => warning.includes("não pôde ser validada")));
});

test("advisor cannot place an absent model in the installed-only setup", async () => {
  const candidates = mergeOllamaCandidates({
    bundled: OLLAMA_CATALOG,
    installed: [{ name: "qwen3-coder:30b", capabilities: ["tools", "coding"] }]
  });
  const plan = await new OllamaRecommendationEngine().recommend({
    machine,
    candidates,
    supportedRoles: ["executor", "planner", "evaluator"],
    advisorModel: "qwen3-coder:30b",
    invokeAdvisor: async () => JSON.stringify({
      roles: { executor: "qwen3-coder:30b", planner: "deepseek-r1:14b", evaluator: "deepseek-r1:14b" },
      installedRoles: { executor: "qwen3-coder:30b", planner: "deepseek-r1:14b" },
      rationaleByRole: {},
      installedRationaleByRole: {},
      warnings: []
    })
  });
  assert.equal(plan.source, "baseline");
  assert.deepEqual(plan.installedAlternative?.requiredPulls, []);
  assert.ok(plan.warnings.some((warning) => warning.includes("não pôde ser validada")));
});

test("public catalog request is exact, no-cache and redirect-blocked", async () => {
  let request: { url: string; init?: RequestInit } | undefined;
  const payload = await readFile(path.join(process.cwd(), "catalogs/ollama-models.json"), "utf8");
  const catalog = await fetchPublicOllamaCatalog(async (input, init) => {
    request = { url: input.toString(), init };
    return new Response(payload, { status: 200, headers: { "content-type": "application/json" } });
  });
  assert.equal(request?.url, OLLAMA_PUBLIC_CATALOG_URL);
  assert.equal(new Headers(request?.init?.headers).get("cache-control"), "no-cache");
  assert.equal(request?.init?.redirect, "manual");
  assert.equal(catalog.version, 1);
  await assert.rejects(
    fetchPublicOllamaCatalog(async () => new Response("", { status: 302, headers: { location: "https://example.com" } })),
    /redirect/i
  );
  await assert.rejects(
    fetchPublicOllamaCatalog(async () => new Response("{}", { status: 200, headers: { "content-length": String(512 * 1024 + 1) } })),
    /512 KB/
  );
});
