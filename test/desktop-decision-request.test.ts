import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import test from "node:test";
import {
  withDesktopHostCapabilities,
} from "../desktop/decision-request";
import { gameAgentDescriptions } from "../packages/contracts/src/game-agent";

test("desktop supplies host capabilities without changing stored user text", () => {
  const request = withDesktopHostCapabilities("Continue o projeto");
  assert.match(request, /^Continue o projeto/);
  assert.doesNotMatch(request, /<companion_decision>/);
  assert.match(request, /3D browser game use babylon/);
  assert.match(request, /exactly one root field named document/);
});

test("game creation guidance distinguishes adapter engines from rendering libraries", () => {
  assert.match(gameAgentDescriptions.game_create, /exactly one field named document/);
  assert.match(gameAgentDescriptions.game_create, /use babylon for a 3D browser game/);
  assert.match(gameAgentDescriptions.game_create, /Three\.js, React Three Fiber, WebGL and WebGPU/);
});

test("desktop renderer answers durable human input without starting another request", async () => {
  const [renderer, styles, contracts, main, preload, core] = await Promise.all([
    readFile(path.join(process.cwd(), "desktop", "renderer", "renderer.js"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "renderer", "styles.css"), "utf8"),
    readFile(path.join(process.cwd(), "packages", "contracts", "src", "desktop.ts"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "main.ts"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "preload.ts"), "utf8"),
    readFile(path.join(process.cwd(), "packages", "agent-core", "src", "human-input.ts"), "utf8"),
  ]);

  assert.match(renderer, /createDecisionRequestElement/);
  assert.match(renderer, /Recomendado/);
  assert.match(renderer, /Outra direção/);
  assert.match(renderer, /submitHumanInput/);
  assert.match(renderer, /answerHumanInput/);
  assert.doesNotMatch(renderer, /submitHumanInput[\s\S]{0,500}send\(\)/);
  assert.match(styles, /\.decision-option/);
  assert.match(contracts, /humanInput/);
  assert.match(main, /request: withDesktopHostCapabilities\(sources\.length/);
  assert.match(main, /companion:human-input/);
  assert.doesNotMatch(main, /extractDesktopDecisionRequest/);
  assert.match(preload, /answerHumanInput/);
  assert.match(core, /interrupt<.*HumanInputResponse>/);
});
