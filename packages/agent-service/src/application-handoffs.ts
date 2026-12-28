import { AgentError, errors, type Registration } from "../../contracts/src/index";
import { handoffFinish, handoffId, handoffOffer, type Handoff } from "../../contracts/src/application";
import { canonical, contentHash } from "../../contracts/src/identity";
import type { Store } from "./store";

type Row = { owner: string; recipient: string; binding: string; payload: string | null; result: string | null };

// A named, revocable envelope. There is deliberately no profile discovery, inbox scan,
// credential forwarding, conversation import or automatic execution on the recipient.
export class ApplicationHandoffs {
  constructor(private readonly store: Store) {
    store.db.exec(`CREATE TABLE IF NOT EXISTS app_handoffs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, recipient TEXT NOT NULL,
      binding TEXT NOT NULL, payload TEXT, result TEXT
    )`);
  }

  dispatch(reg: Registration, method: string, input: unknown): Handoff | { revoked: true } {
    if (reg.product !== "companion-app" || !reg.workspace)
      throw new AgentError(errors.forbidden, "A registered application project is required.");
    return this.store.db.transaction(() => {
      const offer = method === "app.handoff.offer" ? handoffOffer.parse(input) : undefined;
      const finish = method === "app.handoff.finish" ? handoffFinish.parse(input) : undefined;
      const { id } = offer ?? finish ?? handoffId.parse(input);
      const row = this.store.db.prepare("SELECT * FROM app_handoffs WHERE id=?").get(id) as Row | undefined;
      const owner = row?.owner === reg.id;
      const recipient = row?.recipient === reg.id;
      if (offer) {
        if (row && !owner)
          throw new AgentError(errors.conflict, "Request identity unavailable.");
        const target = this.store.clientRegistration(offer.targetClientId);
        if (!target || target.product !== "companion-app" || target.profile === reg.profile ||
            target.workspace !== reg.workspace)
          throw new AgentError(errors.forbidden, "Choose a different application in this project.");
        const binding = contentHash(offer);
        if (row && row.binding !== binding)
          throw new AgentError(errors.conflict, "Changed request. Compare revisions and approve a new identity.");
        if (!row) {
          const { approved, targetClientId, ...authorized } = offer;
          const payload = { ...authorized, sourceClientId: reg.id };
          this.store.db.prepare("INSERT INTO app_handoffs(id,owner,recipient,binding,payload,result) VALUES(?,?,?,?,?,NULL)")
            .run(id, reg.id, targetClientId, binding, JSON.stringify(payload));
          return payload;
        }
      }
      if (!row || (!owner && !recipient))
        throw new AgentError(errors.missing, "Handoff unavailable.");
      if (method === "app.handoff.revoke") {
        if (!owner) throw new AgentError(errors.forbidden, "Only the originating host may revoke.");
        this.store.db.prepare("UPDATE app_handoffs SET payload=NULL,result=NULL WHERE id=?").run(id);
        return { revoked: true as const };
      }
      if (!row.payload || !this.store.clientRegistration(row.owner) || !this.store.clientRegistration(row.recipient))
        throw new AgentError(errors.forbidden, "Handoff revoked.");
      const payload = JSON.parse(row.payload) as Handoff;
      if (finish) {
        if (!recipient) throw new AgentError(errors.forbidden, "Only the receiving host may return a receipt.");
        const { result } = finish;
        if (row.result && canonical(result) !== row.result)
          throw new AgentError(errors.conflict, "The original receipt is immutable.");
        this.store.db.prepare("UPDATE app_handoffs SET result=? WHERE id=?").run(canonical(result), id);
        return { ...payload, result };
      }
      return row.result ? { ...payload, result: JSON.parse(row.result) } : payload;
    })();
  }
}
