import { z } from "zod";

const id = z.string().uuid();
const label = z.string().trim().min(1).max(160);
const role = z.enum(["direcao", "prisma", "tinta", "orbita", "eco", "chat"]);
const kind = z.enum([
  "scene",
  "shot",
  "character",
  "variant",
  "presence",
  "image",
  "take",
  "sound",
  "use",
  "decision",
  "proposal",
  "issue",
  "adoption",
]);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const change = z
  .object({
    id,
    revision: z.number().int().min(0),
    kind,
    title: label,
    detail: z.string().max(4000).default(""),
    links: z.array(id).max(48).default([]),
    origin: z
      .object({
        editor: role.exclude(["chat"]),
        document: digest,
        native: digest,
        version: label,
        stamp: digest,
        sha256: digest.optional(),
        relative: z
          .string()
          .min(1)
          .max(500)
          .regex(/^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\:\0]+$/)
          .optional(),
      })
      .strict()
      .optional(),
    presence: z.enum(["follow", "local", "absent"]).optional(),
    file: z
      .object({
        path: z
          .string()
          .max(500)
          .regex(/^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\:\0]+$/),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict()
      .optional(),
    timing: z
      .object({
        start: z.number().nonnegative(),
        end: z.number().positive(),
        track: label,
        position: z.number().nonnegative(),
      })
      .strict()
      .refine((v) => v.start < v.end)
      .optional(),
  })
  .strict();
const project = { project: id };
const film = { ...project, role };
export const projectCommand = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }).strict(),
  z.object({ action: z.literal("current") }).strict(),
  z
    .object({
      action: z.literal("create"),
      name: label,
      type: z.enum(["film", "game", "code"]),
      dimension: z.enum(["2d", "3d"]).optional(),
    })
    .strict(),
  z.object({ action: z.literal("archive"), ...project, hidden: z.boolean() }).strict(),
  z.object({ action: z.literal("branches"), ...project }).strict(),
  z
    .object({
      action: z.literal("note"),
      ...project,
      branch: label,
      text: z.string().max(8000),
      revision: z.number().int().nonnegative(),
    })
    .strict(),
  z.object({ action: z.literal("reconnect"), ...project }).strict(),
  z
    .object({
      action: z.literal("network"),
      query: z.string().max(500).optional(),
      focus: z.string().max(128).optional(),
      offset: z.number().int().nonnegative().optional(),
    })
    .strict(),
  z
    .object({ action: z.literal("grant"), ...film, client: z.string().min(1).max(128), enabled: z.boolean() })
    .strict(),
  z.object({ action: z.literal("read"), ...film, after: z.number().int().nonnegative().optional() }).strict(),
  z
    .object({
      action: z.literal("prepare"),
      ...film,
      key: id,
      reason: label,
      changes: z.array(change).min(1).max(32),
    })
    .strict(),
  z.object({ action: z.literal("undo"), ...film, key: id, original: id }).strict(),
  z
    .object({
      action: z.literal("apply"),
      ...film,
      key: id,
      proof: z.string().regex(/^[a-f0-9]{64}$/),
      confirmed: z.boolean(),
    })
    .strict(),
]);
export type ProjectCommand = z.input<typeof projectCommand>;
export type FilmChange = z.output<typeof change>;
export type FilmRole = z.infer<typeof role>;
