import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import test from "node:test";
import {
  extractDesktopDecisionRequest,
  stripDesktopDecisionProtocol,
  withDesktopHostCapabilities,
} from "../desktop/decision-request";
import { gameAgentDescriptions } from "../packages/contracts/src/game-agent";

test("desktop extracts a validated contextual decision request from the assistant response", () => {
  const visible = "O ambiente está pronto. Escolha como devo avançar.";
  const encoded = JSON.stringify({
    prompt: "Qual etapa deve vir primeiro?",
    options: [
      {
        label: "Modelo 3D",
        description: "Integra o dragão e suas animações antes das demais telas.",
        recommended: true,
      },
      {
        label: "Persistência",
        description: "Prioriza o banco e as entidades de jogador e dragão.",
      },
    ],
  });
  const result = extractDesktopDecisionRequest(`${visible}\n<companion_decision>${encoded}</companion_decision>`);

  assert.equal(result.text, visible);
  assert.equal(result.decisionRequest?.prompt, "Qual etapa deve vir primeiro?");
  assert.equal(result.decisionRequest?.options[0]?.recommended, true);
  assert.equal(result.decisionRequest?.options[1]?.label, "Persistência");
  assert.equal(result.decisionRequest?.options[1]?.value, undefined);
});

test("desktop removes invalid or incomplete decision protocol without inventing choices", () => {
  const malformed = "Resposta visível.\n<companion_decision>{not-json}</companion_decision>";
  const incomplete = "Resposta visível.\n<companion_decision>{\"prompt\":\"Escolha\"";
  const partialMarker = "Resposta visível.\n<companion_dec";

  assert.deepEqual(extractDesktopDecisionRequest(malformed), { text: "Resposta visível." });
  assert.equal(stripDesktopDecisionProtocol(incomplete), "Resposta visível.");
  assert.equal(stripDesktopDecisionProtocol(partialMarker), "Resposta visível.");
  assert.deepEqual(extractDesktopDecisionRequest("Resposta sem escolha."), { text: "Resposta sem escolha." });
});

test("desktop supplies host capabilities without changing stored user text", () => {
  const request = withDesktopHostCapabilities("Continue o projeto");
  assert.match(request, /^Continue o projeto/);
  assert.match(request, /<companion_decision>/);
  assert.match(request, /context-specific options/);
  assert.match(request, /free-form Other direction/);
  assert.match(request, /3D browser game use babylon/);
  assert.match(request, /exactly one root field named document/);
});

test("game creation guidance distinguishes adapter engines from rendering libraries", () => {
  assert.match(gameAgentDescriptions.game_create, /exactly one field named document/);
  assert.match(gameAgentDescriptions.game_create, /use babylon for a 3D browser game/);
  assert.match(gameAgentDescriptions.game_create, /Three\.js, React Three Fiber, WebGL and WebGPU/);
});

test("desktop renderer exposes contextual options, a recommendation and a free direction", async () => {
  const [renderer, styles, contracts, main] = await Promise.all([
    readFile(path.join(process.cwd(), "desktop", "renderer", "renderer.js"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "renderer", "styles.css"), "utf8"),
    readFile(path.join(process.cwd(), "packages", "contracts", "src", "desktop.ts"), "utf8"),
    readFile(path.join(process.cwd(), "desktop", "main.ts"), "utf8"),
  ]);

  assert.match(renderer, /createDecisionRequestElement/);
  assert.match(renderer, /Recomendado/);
  assert.match(renderer, /Outra direção/);
  assert.match(renderer, /decisionSelectionText\(request, option\)/);
  assert.match(renderer, /Em resposta a/);
  assert.doesNotMatch(renderer, /submitDecision\(option\.value/);
  assert.match(styles, /\.decision-option/);
  assert.match(contracts, /desktopDecisionRequestSchema/);
  assert.match(main, /withDesktopHostCapabilities\(text\)/);
  assert.match(main, /extractDesktopDecisionRequest/);
});
