import { z } from "zod";

// Intent belongs to the author. An effect is not evidence that the renderer achieved it.
export const effects = {
  still: ["Imagem", "flux", "qwen", "sd"],
  appearance: ["Aparência", "flux", "qwen", "sd"],
  palette: ["Paleta", "finish"],
  motion: ["Movimento", "depth", "ltx"],
  trajectory: ["Percurso", "finish", "depth", "ltx"],
  camera: ["Enquadramento", "camera"],
  opening: ["Partida", "ltx", "wan"],
  arrival: ["Chegada", "ltx"],
  moment: ["Estado intermediário", "ltx"],
  action: ["Ação", "ltx", "wan"],
  sequence: ["Continuidade", "ltx", "wan"],
  cut: ["Montagem", "camera", "compose"],
  repair: ["Refazer intervalo", "retake"],
  continue: ["Prolongar", "extend"],
  erase: ["Remover numa área", "finish"],
  overlay: ["Substituição na área", "finish"],
  light: ["Luz local", "finish"],
  timing: ["Marcar evento", "finish"],
  rhythm: ["Guiar com áudio", "a2v"],
  sync: ["Som da cena", "ltx", "foley"],
  speech: ["Voz", "kokoro", "qwen-tts"],
  sound: ["Efeito sonoro", "sfx"],
  cleanup: ["Limpar gravação", "df", "separar"],
  mix: ["Mixagem", "mix"],
  delivery: ["Versão de entrega SDR", "finish"],
  transcript: ["Tempos de fala", "whisper"],
  adapter: ["Adaptador estrutural de perfil fixo", "ltx"],
  specialization: ["Ajustar intensidade do adaptador Union", "ltx"],
  training: ["Treinar adaptador"],
  lipSync: ["Sincronia labial"],
  hdr: ["HDR / ACES / EXR"],
  alpha: ["Canal alfa"],
  performance: ["Transferência dedicada de atuação"],
  outpaint: ["Expandir quadro por geração"],
  twoPass: ["Refino em duas passagens com ampliador neural"],
  pose: ["Guia de esqueleto dedicado"],
  extrapolate: ["Gerar antes do início"],
  editList: ["Linha do tempo para intercâmbio"],
  matte: ["Recorte temporal com borda suave"],
  relight: ["Reiluminação física"],
  restore: ["Restauração generativa"],
  dub: ["Dublagem sincronizada"],
} as const;
export const effect = z.enum(Object.keys(effects) as [keyof typeof effects, ...(keyof typeof effects)[]]);
const label = z.string().trim().min(1).max(280);
export const brief = z
  .object({
    summary: label,
    scene: z.string().trim().min(1).max(80).default("Cena atual"),
    shot: z.string().trim().min(1).max(80).optional(),
    controls: z
      .array(
        z
          .object({
            effect,
            intent: label,
            rule: z.enum(["preserve", "guide", "free"]),
            input: z
              .enum([
                "base",
                "endFrame",
                "keyframe",
                "style",
                "view1",
                "view2",
                "clip",
                "guide",
                "audio",
                "second",
                "third",
                "fourth",
                "replacement",
              ])
              .optional(),
            interval: z
              .tuple([z.number().int().nonnegative(), z.number().int().positive()])
              .refine(([a, b]) => a < b)
              .optional(),
          })
          .strict(),
      )
      .min(1)
      .max(20),
    recommendation: label,
    alternatives: z.array(label).max(2).default([]),
    concession: label.optional(),
    uncertainty: label.optional(),
    decision: label.optional(),
    stage: z.enum(["option", "preview", "final"]),
    review: z.array(label).max(8).default([]),
  })
  .strict();
export const directionActions = [
  z.object({ action: z.literal("read-direction"), thread: z.string().min(1).max(128) }).strict(),
  z
    .object({
      action: z.literal("direct"),
      thread: z.string().min(1).max(128),
      expected: z.number().int().nonnegative(),
      plan: brief.nullable(),
      scopeOfChoice: z.enum(["shot", "scene", "project"]).default("scene"),
      source: z.string().uuid().optional(),
    })
    .strict(),
] as const;
export const finishing = z
  .object({
    operation: z.enum(["erase", "overlay", "light", "palette", "timing", "trajectory", "delivery"]),
    // End-exclusive; motion between the first and last rectangle is linear.
    destination: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
    points: z
      .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
      .min(2)
      .max(32)
      .optional(),
    event: z.enum(["all", "last"]).optional(),
    gain: z.number().min(0.1).max(3).optional(),
  })
  .strict();
export const directionGuide = [
  "Start with the desired visible/audible change, what must remain, role of each supplied input, interval and review evidence. No required subject, scene type or cast. Use creation_catalog({effects:[...]}) to compare routes. Respect current direction unless explicitly revised. Preserve unrelated properties. For a new scene ignore prior scene or shot choices.",
  "Summarize in the author's language. Recommend one path with at most two useful alternatives. For open briefs prepare visual options now using ready local profiles. For ambiguous roles make one distinct preview per interpretation, respecting reference grants. Suggest an optional authorized movement guide or visual anchors when they add control. Never assume a URL grants use.",
  "For a conflict build a staged preview, identify the seam and concession. For uncertain movement prefer a short study up to 5 s. Send brief with each proposal. Pause before final for a meaningful decision, concession or uncertainty. A selected preview is direction, not permission to publish. Only say verified for evidence actually inspected.",
  "Use the configured first choice per task. External calls need individual confirmation. No silent substitution. Compare approved recipes on fresh inputs, preserving seed, resolution and all but one variable. Distinguish available, installed and verified.",
].join(" ");
