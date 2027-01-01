import { z } from "zod";
import { AgentError, errors, type Registration } from "../../contracts/src";
import type { Store } from "./store";

export const guidanceInput = z
  .object({
    id: z.string().uuid(),
    messageId: z.string().min(1).max(128),
    key: z.string().uuid(),
    text: z.string().trim().min(1).max(2000),
  })
  .strict();
export type Guidance = { key: string; text: string; applied: number };

export class RunGuidance {
  constructor(private readonly store: Store) {
    store.db.exec(`CREATE TABLE IF NOT EXISTS desktop_guidance(
      run TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
      key TEXT NOT NULL, text TEXT NOT NULL, applied INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(run,key))`);
  }
  list(reg: Registration, id: string) {
    if (reg.product !== "companion-mac") throw new AgentError(errors.forbidden, "Somente Companion Mac.");
    this.store.run(reg, id);
    return this.store.db
      .prepare("SELECT key,text,applied FROM desktop_guidance WHERE run=? ORDER BY rowid")
      .all(id) as Guidance[];
  }
  add(reg: Registration, raw: unknown) {
    const { id, messageId, key, text } = guidanceInput.parse(raw);
    return this.store.db.transaction(() => {
      const all = this.list(reg, id);
      const spec = this.store.receipt(reg, `spec:${id}`)?.value as
        | { spec?: { assistantMessageId?: string } }
        | undefined;
      if (spec?.spec?.assistantMessageId !== messageId)
        throw new AgentError(errors.conflict, "A tarefa mudou.");
      const existing = all.find((v) => v.key === key);
      if (existing && existing.text !== text) throw new AgentError(errors.conflict, "Orientação divergente.");
      if (!existing) {
        if (this.store.run(reg, id).state !== "running")
          throw new AgentError(errors.conflict, "A execução não está ativa. Guarde o rascunho.");
        if (all.length >= 16 || all.reduce((n, g) => n + g.text.length, text.length) > 8000)
          throw new AgentError(errors.conflict, "Limite de orientações nesta tarefa.");
        this.store.db.prepare("INSERT INTO desktop_guidance(run,key,text) VALUES(?,?,?)").run(id, key, text);
      }
      return { key, applied: Boolean(existing?.applied) };
    })();
  }
  confirm(reg: Registration, id: string, keys: string[]) {
    return this.store.db.transaction(() => {
      const pending = this.list(reg, id).filter((g) => !g.applied && keys.includes(g.key));
      const mark = this.store.db.prepare("UPDATE desktop_guidance SET applied=1 WHERE run=? AND key=?");
      for (const g of pending) mark.run(id, g.key);
      return pending.map((g) => g.key);
    })();
  }
}
