import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as path from "node:path";
import test from "node:test";
import {
  extractDesktopDecisionRequest,
  stripDesktopDecisionProtocol,
  withDesktopDecisionProtocol,
} from "../desktop/decision-request";

test("desktop extracts a validated contextual decision request from the assistant response", () => {
  const visible = "O ambiente está pronto. Escolha como devo avançar.";
  const encoded = JSON.stringify({
    prompt: "Qual etapa deve vir primeiro?",
    options: [
      {
        label: "Modelo 3D",
        description: "Integra o dragão e suas animações antes das demais telas.",
        value: "Comece pelo modelo 3D e pelas animações do dragão.",
        recommended: true,
      },
      {
        label: "Persistência",
        description: "Prioriza o banco e as entidades de jogador e dragão.",
        value: "Comece pela persistência e pelo modelo de dados.",
      },
    ],
  });
  const result = extractDesktopDecisionRequest(`${visible}\n<companion_decision>${encoded}</companion_decision>`);

  assert.equal(result.text, visible);
  assert.equal(result.decisionRequest?.prompt, "Qual etapa deve vir primeiro?");
  assert.equal(result.decisionRequest?.options[0]?.recommended, true);
  assert.equal(result.decisionRequest?.options[1]?.value, "Comece pela persistência e pelo modelo de dados.");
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

test("desktop supplies the structured choice capability without changing stored user text", () => {
  const request = withDesktopDecisionProtocol("Continue o projeto");
  assert.match(request, /^Continue o projeto/);
  assert.match(request, /<companion_decision>/);
  assert.match(request, /context-specific options/);
  assert.match(request, /free-form Other direction/);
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
  assert.match(renderer, /submitDecision\(option\.value/);
  assert.match(styles, /\.decision-option/);
  assert.match(contracts, /desktopDecisionRequestSchema/);
  assert.match(main, /withDesktopDecisionProtocol\(text\)/);
  assert.match(main, /extractDesktopDecisionRequest/);
});
