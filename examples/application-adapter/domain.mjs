import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

const read = (name, description) => ({
  name, description, effect: "read",
  schema: { type: "object", properties: {}, additionalProperties: false },
});
const write = (name, description, fields) => ({
  name, description, effect: "write", evidenceKind: "diff",
  schema: {
    type: "object", additionalProperties: false, required: Object.keys(fields),
    properties: Object.fromEntries(Object.entries(fields).map(([key, type]) =>
      [key, type === "integer" ? { type, minimum: 0 } : { type, minLength: 1, maxLength: 500 }])),
  },
});

// The interrupt is owned by the graph. Only this explicit opt-in adds it to the catalog.
const clarify = {
  ...read("ask_user", "Perguntar ao usuário por uma escolha de domínio."),
  host: "service-input",
  schema: {
    type: "object", required: ["prompt", "options"], additionalProperties: false,
    properties: {
      prompt: { type: "string", minLength: 1, maxLength: 300 },
      options: { type: "array", minItems: 2, maxItems: 3, items: {
        type: "object", required: ["label", "description"], additionalProperties: false,
        properties: { label: { type: "string", maxLength: 80 }, description: { type: "string", maxLength: 220 },
          recommended: { type: "boolean" } },
      } },
    },
  },
};

export const applications = {
  editor: {
    profile: "org.example.documents", focus: ["manual", "s2"],
    instructions: "Você é revisor editorial. Leia o documento, cite as decisões e suas revisões. " +
      "Mostre as diferenças. Para preparar duas seções use uma única operação save_drafts com a revisão lida. " +
      "Um rascunho salvo ainda depende do autor. Nunca declare aprovação pelo autor.",
    tools: [
      read("read_sections", "Consultar o original, rascunhos e revisão do manual."),
      write("save_drafts", "Preparar os dois rascunhos reversíveis na revisão informada.",
        { revision: "integer", first: "string", second: "string" }),
      clarify,
    ],
  },
  tasks: {
    profile: "org.example.tasks", focus: ["backlog"],
    instructions: "Você organiza tarefas. Consulte a lista e informe pendências. Use os dois trechos autorizados " +
      "como títulos na ordem recebida. Crie dois itens com prazos ISO, deixe a atribuição para o responsável.",
    tools: [
      read("list_tasks", "Consultar os itens, responsáveis e prazos atuais."),
      write("create_tasks", "Criar dois itens com prazos YYYY-MM-DD para a solicitação recebida.",
        { first: "string", second: "string", due1: "string", due2: "string" }),
      clarify,
    ],
  },
};

const validDate = day => /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(Date.parse(day)) && new Date(day).toISOString().startsWith(day);

const initial = {
  editor: { revision: 1, sections: ["Introdução ao projeto.", "The safety checklist."], drafts: [] },
  tasks: { revision: 1, tasks: [{ id: "initial", title: "Ler pauta", owner: "Ana", revision: 1 }] },
};

export function openDomain(project, name) {
  if (!Object.hasOwn(applications, name)) throw Error("Escolha um perfil instalado.");
  const db = new DatabaseSync(join(project, name + ".sqlite"));
  db.exec("PRAGMA busy_timeout=5000");
  db.exec(`CREATE TABLE IF NOT EXISTS domain (id INTEGER PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY, binding TEXT, receipt TEXT);
    CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, value TEXT)`);
  db.prepare("INSERT OR IGNORE INTO domain VALUES(1,?)").run(JSON.stringify(initial[name]));
  const get = () => JSON.parse(db.prepare("SELECT value FROM domain WHERE id=1").get().value);
  function persist(data) {
    db.prepare("UPDATE domain SET value=? WHERE id=1").run(JSON.stringify(data));
  }
  function update(change) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const data = get();
      const result = change(data);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const receipt = id => {
    const row = db.prepare("SELECT receipt FROM operations WHERE id=?").get(id);
    return row && JSON.parse(row.receipt);
  };
  function perform(tool, input, id, delegation) {
    const definition = applications[name].tools.find(item => item.name === tool);
    if (!definition || !id || !input || typeof input !== "object" || Array.isArray(input))
      throw Error("Operação indisponível");
    const fields = Object.entries(definition.schema.properties);
    if (Object.keys(input).length !== fields.length || fields.some(([key, rule]) =>
      rule.type === "integer" ? !Number.isSafeInteger(input[key]) || input[key] < 0 :
        typeof input[key] !== "string" || !input[key].trim() || input[key].length > 500))
      throw Error("Argumentos inválidos");
    if (definition.host === "service-input") throw Error("A pergunta pertence ao motor.");
    if (definition.effect === "read") return get();
    const { revision, first, second, due1, due2 } = input;
    if (tool === "create_tasks") {
      if (delegation && (delegation.result || JSON.stringify([first, second]) !== JSON.stringify(delegation.excerpts)))
        throw Error("Trechos não autorizados");
      if (![due1, due2].every(validDate))
        throw Error("Prazo inválido");
    }
    // The receiver owns the business key. A retry can use another model call or graph.
    const key = delegation ? "handoff:" + delegation.id : id;
    const binding = JSON.stringify([tool, ...fields.map(([field]) => input[field])]);
    return update(data => {
      const prior = db.prepare("SELECT binding FROM operations WHERE id=?").get(key);
      if (prior) {
        if (prior.binding !== binding) throw Error("Compare o pedido alterado antes de prosseguir.");
        const original = receipt(key);
        if (delegation) db.prepare("INSERT OR IGNORE INTO operations VALUES(?,?,?)").run(id, binding, JSON.stringify(original));
        return original;
      }
      let items;
      if (tool === "save_drafts") {
        if (data.revision !== revision || data.drafts.length)
          return { conflict: true, current: data, proposed: [first, second] };
        items = data.drafts = [first, second].map((text, index) => ({
          id: "draft-" + (index + 1), revision: data.revision, original: data.sections[index], text,
        }));
      } else {
        const prefix = delegation?.id ?? randomUUID();
        items = [first, second].map((title, index) => ({
          id: prefix + "-" + (index + 1),
          revision: 1, title, due: [due1, due2][index], owner: null,
        }));
        data.tasks.push(...items);
      }
      data.revision++;
      // Read the actual saved revisions back inside the same transaction as the journal.
      persist(data);
      const saved = get();
      const result = {
        items: items.map(({ id }) => {
          const row = (saved.tasks ?? saved.drafts).find(entry => entry.id === id);
          if (!row) throw Error("Gravação sem leitura confirmada");
          return { id, revision: row.revision };
        }),
        pending: [name === "editor" ? "author-review" : "choose-owners"] };
      const log = db.prepare("INSERT INTO operations VALUES(?,?,?)");
      log.run(key, binding, JSON.stringify(result));
      if (delegation) log.run(id, binding, JSON.stringify(result));
      return result;
    });
  }
  function edit(id, changes, revision) {
    return update(data => {
      const item = (data.tasks ?? data.drafts).find(row => row.id === id);
      if (!item || item.revision !== revision) throw Error("Releia o item e compare as revisões.");
      const allowed = name === "editor" ? ["text"] : ["owner", "due"];
      for (const [field, value] of Object.entries(changes)) {
        if (field === "due" && (typeof value !== "string" || !validDate(value)))
          throw Error("Prazo inválido");
        if (!allowed.includes(field) || typeof value !== "string" || !value.trim() || value.length > 500)
          throw Error("Campo inválido");
        item[field] = value;
      }
      data.revision++;
      item.revision++;
      persist(data);
      return item;
    });
  }
  return {
    get, perform, edit, receipt,
    discard(revision) {
      return update(data => {
        if (!data.drafts?.length || revision !== data.revision)
          throw Error("Compare a revisão atual antes de descartar.");
        data.drafts = [];
        data.revision++;
        persist(data);
        return data;
      });
    },
    save: (id, value) => db.prepare("INSERT OR REPLACE INTO conversations VALUES(?,?)").run(id, JSON.stringify(value)),
    load: id => JSON.parse(db.prepare("SELECT value FROM conversations WHERE id=?").get(id)?.value ?? "null"),
    close: () => db.close(),
  };
}
