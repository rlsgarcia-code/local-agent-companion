const byId = (id) => document.getElementById("art-" + id);
const node = (tag, style, text) => {
  const n = document.createElement(tag);
  if (style) n.className = style;
  if (text !== undefined) n.textContent = text;
  return n;
};
const status = { inbox: "Entrada", accepted: "Acervo", hold: "Em espera" };
const fields = ["query", "tag", "date", "kind", "origin", "content"];
export function artifactPanel(snapshot, open, report) {
  const root = document.getElementById("artifacts"),
    viewer = byId("viewer"),
    grid = byId("grid");
  let page = "inbox",
    stamp = "",
    thread = "",
    generation = 0,
    list = [],
    selected = new Map(),
    until,
    request = "",
    visible = false;
  let urls = [],
    previousJobs = [],
    timer,
    sequence = 0,
    lazy;
  window.addEventListener("creation-import", (e) => {
    open();
    rpc("inspect", { id: e.detail })
      .then((i) => {
        page = "inbox";
        reset();
        refresh();
        return inspect([i]);
      })
      .catch(report);
  });
  const rpc = async (action, data = {}) => {
    const now = stamp,
      result = await window.companion.creation({ action, ...data });
    if (stamp !== now) throw Error("O projeto mudou.");
    return result;
  };
  const line = (...children) => {
    const row = node("div", "art-line");
    row.append(...children);
    return row;
  };
  function event(cb) {
    return async (e) => {
      const b = e.currentTarget;
      try {
        b.disabled = true;
        await cb(e);
      } catch (error) {
        report(error);
      } finally {
        b.disabled = false;
      }
    };
  }
  function button(text, cb, style = "") {
    const el = node("button", style, text);
    el.type = "button";
    el.onclick = event(cb);
    return el;
  }
  const note = (text) => {
    const el = byId("notice");
    el.hidden = !text;
    el.textContent = text;
  };
  const child = (tag, props) => Object.assign(node(tag), props);
  const field = (text, input) => {
    const l = node("label", "", text);
    l.append(input);
    return l;
  };
  const sizes = (size) => (size / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MB";
  const values = () => Object.fromEntries(fields.map((id) => [id, byId(id).value]));
  function reset() {
    for (const k of fields) byId(k).value = "";
    request = "";
    selected.clear();
  }
  for (const [k, s] of Object.entries({ report: "Relatório", changes: "Mudanças", import: "Importação" }))
    byId("origin").add(new Option(s, k));
  const all = new Option("Todas as origens", "", true, true);
  byId("origin").add(all, 0);
  let filters = "companion.artifact-filters";
  function saved() {
    const select = byId("saved");
    select.replaceChildren(new Option("Filtros salvos", ""));
    for (const [index, item] of JSON.parse(localStorage.getItem(filters) || "[]").entries())
      select.add(new Option(item.name, String(index)));
  }
  byId("save").onclick = event(() => {
    const entries = JSON.parse(localStorage.getItem(filters) || "[]");
    const f = values();
    const name = Object.values(f).filter(Boolean).join(" · ");
    if (!name) return note("Escolha um filtro antes de salvar.");
    localStorage.setItem(
      filters,
      JSON.stringify([{ name, f }, ...entries.filter((i) => i.name !== name)].slice(0, 20)),
    );
    saved();
    note("Filtro salvo.");
  });
  byId("saved").onchange = (e) => {
    const f = JSON.parse(localStorage.getItem(filters) || "[]")[e.target.value]?.f;
    if (f) {
      for (const id of fields) byId(id).value = f[id] || "";
      refresh();
    }
  };
  byId("filter").onclick = (e) => {
    const hidden = byId("filters").classList.toggle("hidden");
    e.currentTarget.setAttribute("aria-expanded", String(!hidden));
  };
  byId("clear").onclick = () => {
    reset();
    refresh();
  };
  byId("refresh").onclick = () => refresh();
  byId("more").onclick = () => refresh(true);
  for (const k of fields)
    byId(k).oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(() => refresh(), 220);
    };
  for (const b of byId("tabs").querySelectorAll("button"))
    b.onclick = () => {
      page = b.dataset.tab;
      reset();
      refresh();
    };
  const cleanup = () => {
    for (const url of urls) URL.revokeObjectURL(url);
    urls = [];
  };
  function close() {
    viewer.close();
    byId("preview").replaceChildren();
    byId("details").replaceChildren();
    cleanup();
  }
  byId("close").onclick = close;
  viewer.oncancel = close;
  const states = (items) =>
    Object.keys(status)
      .concat("discarded")
      .filter((k) => k !== "inbox" && items.some((i) => i.state !== k))
      .map((k) =>
        button(
          { accepted: "Aceitar", hold: "Em espera", discarded: "Descartar" }[k],
          async () => {
            await rpc("review", {
              change: { ids: items.map((i) => i.id), expected: items.map((i) => i.revision), state: k },
            });
            selected.clear();
            close();
            await refresh();
          },
          k === "accepted" ? "art-main" : k === "discarded" ? "art-danger" : "",
        ),
      );
  async function preview(item, small = false) {
    if (item.bytes > 128 * 1024 * 1024) throw Error("A prévia suporta até 128 MiB.");
    const bytes = new Uint8Array(item.bytes);
    for (let offset = 0; offset < item.bytes; ) {
      const p = await rpc("read", { id: item.id, offset, length: 512 * 1024 });
      if (p.total !== item.bytes || p.end <= offset) throw Error("Prévia interrompida.");
      const raw = atob(p.data);
      for (let i = 0; i < raw.length; i++) bytes[i + offset] = raw.charCodeAt(i);
      offset = p.end;
    }
    if (!["image", "audio", "video"].includes(item.kind))
      return node("pre", "art-text", new TextDecoder().decode(bytes).slice(0, 500000));
    const el = node(item.kind === "image" ? "img" : item.kind);
    if (el.tagName === "IMG") el.alt = item.title;
    else {
      el.controls = !small;
      el.preload = "metadata";
      el.muted = small;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: item.mime }));
    el.src = url;
    if (!small) urls.push(url);
    else el.onload = () => URL.revokeObjectURL(url);
    return el;
  }
  function select(i) {
    const check = child("input", { type: "checkbox", checked: selected.has(i.id) });
    check.setAttribute("aria-label", "Selecionar " + i.title + " · " + i.stage);
    check.onchange = () => {
      check.checked ? selected.set(i.id, i) : selected.delete(i.id);
      actions();
    };
    return check;
  }
  async function inspect(items) {
    close();
    const count = ++sequence;
    viewer.showModal();
    byId("title").textContent = items.length > 1 ? "Comparar versões" : items[0].title;
    const previewBox = byId("preview"),
      info = byId("details");
    previewBox.classList.toggle("art-compare", items.length === 2);
    for (const i of items) {
      const item = await rpc("inspect", { id: i.id }),
        el = await preview(i);
      if (!viewer.open || count !== sequence) return;
      previewBox.append(el);
      if (items.length === 2) continue;
      info.append(
        node(
          "p",
          "art-sub",
          i.stage +
            "  ·  v" +
            i.version +
            "  ·  " +
            i.engine +
            "  ·  " +
            sizes(i.bytes) +
            "  ·  " +
            new Date(i.created).toLocaleString(),
        ),
      );
      const attached = button("Usar no chat", async () => {
        await rpc("attach", { id: i.id, thread });
        close();
        note(i.title + " · v" + i.version + " vinculada ao próximo pedido.");
        document.getElementById("prompt").focus();
      });
      const row = line(...states([i]));
      if (!i.restricted) row.append(attached);
      if (i.kind === "video")
        row.append(
          button("Revogar guia", async () => {
            await rpc("revoke", { id: i.id });
            close();
            note("Autorização de guia revogada.");
          }),
        );
      if (i.state === "accepted" && !i.restricted)
        row.append(
          button("Definir referência", async () => {
            const impact = await rpc("pin", { id: i.id });
            info.append(node("h3", "", "Itens afetados"));
            if (!impact.length)
              info.append(node("p", "art-sub", "Referência definida. Nenhuma versão anterior vinculada."));
            for (const group of impact) {
              const marked = new Set();
              for (const d of group.dependents) {
                const input = child("input", { type: "checkbox" });
                input.onchange = () => (input.checked ? marked.add(d.id) : marked.delete(d.id));
                info.append(field(d.title + " · " + d.stage, input));
              }
              if (group.dependents.length)
                info.append(
                  button("Atualizar selecionados", async () => {
                    if (!marked.size) return;
                    await rpc("rerun", { ids: [...marked], before: group.before, after: group.after });
                    close();
                    refresh();
                  }),
                );
            }
          }),
          button("Compartilhar…", async () => {
            await rpc("share", { id: i.id });
            close();
            note("Cópia pessoal criada.");
          }),
        );
      info.append(row);
      if (i.kind === "image") {
        let start,
          regions = [];
        const canvas = node("canvas");
        canvas.width = 1000;
        canvas.height = 1000;
        canvas.setAttribute("aria-label", "Pinte a área a editar");
        const draw = canvas.getContext("2d");
        draw.fillStyle = "rgba(36,147,255,.32)";
        const point = (e) => {
          const r = canvas.getBoundingClientRect();
          return [
            Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
            Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
          ];
        };
        const wrap = node("div", "art-area");
        wrap.append(el, canvas);
        previewBox.append(wrap);
        canvas.onpointerdown = (e) => {
          start = point(e);
          canvas.setPointerCapture(e.pointerId);
        };
        canvas.onpointerup = (e) => {
          if (!start || regions.length >= 64) return;
          const [a, b] = start,
            [x, y] = point(e);
          start = null;
          if (Math.abs(x - a) < 0.003 || Math.abs(y - b) < 0.003) return;
          regions.push([Math.min(x, a), Math.min(y, b), Math.max(x, a), Math.max(y, b)]);
          draw.fillRect(1000 * a, 1000 * b, (x - a) * 1000, (y - b) * 1000);
        };
        info.append(
          node("p", "art-sub", "Arraste sobre a imagem para delimitar uma ou mais áreas."),
          line(
            button("Marcar no chat", async () => {
              if (!regions.length) throw Error("Arraste para marcar a área.");
              await rpc("attach", { id: i.id, thread });
              compose(i, { region: regions });
            }),
            button("Limpar marca", () => {
              draw.clearRect(0, 0, 1000, 1000);
              regions = [];
            }),
          ),
        );
      }
      if (i.kind === "video") {
        const usage = child("select", {});
        for (const [id, label] of Object.entries({
          movement: "Movimento",
          camera: "Só câmera 2D",
          both: "Movimento e câmera",
        }))
          usage.add(new Option(label, id));
        info.append(field("Uso do trecho", usage));
        const start = child("input", { type: "number", min: 0, value: "0", step: 1 / 24 });
        const end = child("input", { type: "number", min: 0, value: "2", step: 1 / 24 });
        const interval = () => {
          const a = Math.round(+start.value * 24),
            n = Math.round(+end.value * 24) - a;
          if (n < 8 || n > 2160 || a < 0 || (el.duration && a + n > Math.round(el.duration * 24)))
            throw Error("Escolha de 8 a 2.160 quadros (90 s) dentro da cena.");
          return { start: a, frames: n };
        };
        info.append(
          line(
            field("Início (s)", start),
            button("Marcar início", () => {
              start.value = String(el.currentTime);
            }),
            field("Fim (s)", end),
            button("Marcar fim", () => {
              end.value = String(el.currentTime);
            }),
          ),
          line(
            button("Usar como guia…", async () => {
              const segment = interval();
              await rpc("guide", { id: i.id, ...segment, thread, usage: usage.value });
              compose(i, { ...segment, usage: usage.value });
            }),
            button("Ver trecho", () => {
              const seg = interval();
              el.currentTime = seg.start / 24;
              el.ontimeupdate = () => {
                if (el.currentTime >= (seg.start + seg.frames) / 24) {
                  el.pause();
                  el.ontimeupdate = null;
                }
              };
              return el.play();
            }),
          ),
        );
        if (!i.restricted)
          info.append(
            button("Editar trecho no chat", async () => {
              const segment = interval();
              await rpc("attach", { id: i.id, thread });
              compose(i, segment);
            }),
          );
      }
      const tags = child("input", { value: i.tags.join(", "), placeholder: "Ex. ponte, manhã" });
      info.append(
        line(
          field("Etiquetas", tags),
          button("Salvar", async () => {
            await rpc("tag", {
              id: i.id,
              expected: i.revision,
              tags: tags.value
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            });
            close();
            await refresh();
          }),
        ),
      );
      info.append(
        node("p", "art-sub", "Observado no Mac · " + (i.observed.join(", ") || "Análise pendente")),
      );
      if (item.request) info.append(node("p", "", item.request.prompt));
      for (const id of i.inputs)
        info.append(
          button("Abrir origem · " + id.slice(0, 8), async () => inspect([await rpc("inspect", { id })])),
        );
      const details = node("details");
      details.append(
        node("summary", "", "Parâmetros e origem"),
        node(
          "pre",
          "art-text",
          JSON.stringify(
            {
              id: i.id,
              hash: item.hash,
              revision: item.revisionId,
              request: item.request,
              metadata: item.metadata,
              dependents: (item.dependents || []).map((v) => v.title),
            },
            null,
            2,
          ),
        ),
      );
      info.append(details);
    }
    if (items.length === 2) {
      const [a, b] = previewBox.children;
      if (items.every((i) => i.kind === "video")) {
        const sync = () => {
          if (Math.abs(a.currentTime - b.currentTime) > 0.06) b.currentTime = a.currentTime;
        };
        a.onseeked = sync;
        a.ontimeupdate = sync;
        a.onplay = () => {
          sync();
          b.muted = true;
          b.play().catch(report);
        };
        a.onpause = () => b.pause();
      }
      info.append(line(...items.map((i) => button("Abrir · " + i.stage, () => inspect([i])))));
    }
  }
  function compose(item, parameters) {
    close();
    const prompt = document.getElementById("prompt");
    prompt.value += "\n" + item.title + " · " + JSON.stringify({ id: item.id, ...parameters }) + "\n";
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
    prompt.focus();
  }
  function card(i) {
    const card = node("article", "art-card");
    const action = button(
      i.kind === "image"
        ? ""
        : { video: "▶ Vídeo", audio: "♪ Áudio", changes: "{ } Código", report: "≡ Relatório" }[i.kind] ||
            "Abrir",
      () => inspect([i]),
      "art-thumb",
    );
    action.setAttribute("aria-label", "Abrir " + i.title);
    action.dataset.id = i.id;
    if (i.kind === "image") lazy.observe(action);
    card.append(
      action,
      line(select(i), node("strong", "", i.title)),
      node("small", "", i.stage + " · v" + i.version + (i.pinned ? " · Referência" : "")),
      node("small", "", i.engine + " · " + new Date(i.created).toLocaleDateString()),
    );
    return card;
  }
  function actions() {
    const bar = byId("actions");
    bar.replaceChildren();
    const group = Array.from(selected.values());
    if (group.length) {
      bar.append(
        button("× " + group.length, () => {
          selected.clear();
          refresh();
        }),
        ...states(group),
      );
      if (group.length === 2) bar.append(button("Comparar", () => inspect(group)));
    } else {
      bar.append(
        button("Importar…", async () => {
          const file = await rpc("import");
          if (file) {
            page = "inbox";
            reset();
            await refresh();
            await inspect([file]);
          }
        }),
        button("Compartilhados", async () => {
          const { items } = await rpc("shared");
          grid.replaceChildren(node("h3", "", "Área pessoal"));
          for (const item of items)
            grid.append(
              button(item.title + " · " + item.stage, async () => {
                await rpc("copy", { id: item.id });
                page = "accepted";
                refresh();
              }),
            );
        }),
        button("Geradores", () => {
          page = "catalog";
          refresh();
        }),
      );
    }
  }
  function catalog() {
    return rpc("catalog").then(async (profiles) => {
      grid.replaceChildren();
      for (const p of profiles) {
        if (![...byId("origin").options].some((x) => x.value === p.key))
          byId("origin").add(new Option(p.name, p.key));
        const section = node("section", "art-engine");
        if (p.key === "openai") {
          section.append(
            node("strong", "", p.name),
            node("p", "art-sub", p.guide),
            button("Consultar variantes na OpenAI…", async () => {
              const variants = await rpc("variants");
              if (variants)
                section.append(
                  node("p", "art-sub", variants.join(" · ") || "Nenhuma variante disponível para a conta."),
                );
            }),
          );
          grid.append(section);
          continue;
        }
        section.append(
          node("strong", "", p.name),
          node("p", "art-sub", p.guide),
          node("small", "", p.system + " · " + sizes(p.bytes) + " · " + sizes(p.free) + " livres"),
          node(
            "p",
            "art-sub",
            p.revision.slice(0, 12) +
              " · " +
              p.models.join(" + ") +
              " · " +
              p.cost +
              " · mínimo livre " +
              sizes(p.tempBytes),
          ),
          line(
            node(
              "span",
              p.ready ? "art-ready" : "",
              p.ready ? "Disponível" : p.missing ? p.missing + " arquivos faltando" : "Prepare o ambiente",
            ),
            button(p.ready ? "Reinstalar…" : "Instalar…", async () => {
              await rpc("install", { engine: p.key });
              await refresh();
            }),
          ),
        );
        grid.append(section);
      }
      for (const adapter of await rpc("blocked")) {
        const section = node("section", "art-engine");
        section.append(
          node("strong", "", adapter.name + " · Bloqueado"),
          node("p", "art-sub", adapter.reason),
        );
        grid.append(section);
      }
    });
  }
  async function outbound(job) {
    close();
    const { refs, request: r, revision } = await rpc("outbound", { id: job.id });
    viewer.showModal();
    byId("title").textContent = "Revisar envio · OpenAI";
    const info = byId("details");
    info.append(
      node("strong", "", r.remoteModel + " · " + r.format + " · " + r.quality + " · 1 PNG"),
      node("pre", "art-text", r.prompt),
      node(
        "p",
        "art-sub",
        "Confira a instrução e as referências antes de autorizar o envio pago para api.openai.com.",
      ),
    );
    for (const i of refs) {
      const img = await preview(i);
      await img.decode();
      byId("preview").append(node("strong", "", i.title + " · v" + i.version), img);
    }
    if (r.region) {
      const base = byId("preview").querySelector("img");
      const mask = child("canvas", { width: base.naturalWidth, height: base.naturalHeight });
      const ctx = mask.getContext("2d");
      ctx.drawImage(base, 0, 0);
      ctx.fillStyle = "rgba(18,123,255,.65)";
      for (const [l, t, u, b] of r.region)
        ctx.fillRect(l * mask.width, t * mask.height, (u - l) * mask.width, (b - t) * mask.height);
      mask.style.maxWidth = "100%";
      byId("preview").append(node("p", "", "Máscara · área editável em azul"), mask);
    }
    info.append(
      line(
        button("Recusar", async () => {
          await rpc("cancel", { id: job.id });
          close();
          refresh();
        }),
        button("Confirmar envio…", async () => {
          await rpc("send-image", { id: job.id, revision });
          close();
          page = "inbox";
          refresh();
        }),
      ),
    );
  }
  let jobTimer;
  async function jobs() {
    clearTimeout(jobTimer);
    const work = await rpc("jobs");
    if (!visible) return;
    byId("jobs").replaceChildren();
    for (const j of work
      .filter((x) => ["setup", "approval", "sending", "waiting", "working", "failed"].includes(x.status))
      .slice(0, 12)) {
      const lineItem = line(node("strong", "", j.title), node("small", "", j.detail));
      if (j.status === "setup")
        lineItem.append(
          button("Instalar e continuar…", async () => {
            await rpc("install", { engine: j.engine, resume: j.id });
            refresh();
          }),
        );
      if (j.status === "approval") lineItem.append(button("Revisar envio…", () => outbound(j)));
      if (j.status !== "failed" && j.status !== "sending")
        lineItem.append(
          button("Cancelar", async () => {
            await rpc("cancel", { id: j.id });
            refresh();
          }),
        );
      byId("jobs").append(lineItem);
    }
    const active = work.some((j) => ["sending", "waiting", "working"].includes(j.status));
    const delivered = previousJobs.some(
      (j) =>
        ["waiting", "working"].includes(j.status) && work.some((w) => w.id === j.id && j.status !== w.status),
    );
    previousJobs = work;
    if (delivered) refresh();
    else if (active) jobTimer = setTimeout(() => visible && jobsPoll(), 2500);
  }
  const jobsPoll = () => jobs().catch(report);
  function draw() {
    lazy?.disconnect();
    lazy = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            lazy.unobserve(e.target);
            const i = list.find((i) => i.id === e.target.dataset.id);
            if (i && i.bytes <= 16 * 1024 * 1024)
              preview(i, true)
                .then((img) => {
                  if (e.target.isConnected) e.target.replaceChildren(img);
                })
                .catch(() => {
                  e.target.textContent = "Abrir";
                });
          }
      },
      { root: byId("body") },
    );
    grid.replaceChildren();
    for (const item of list) grid.append(card(item));
    if (!list.length)
      grid.append(
        node(
          "p",
          "art-sub",
          page === "inbox"
            ? "Imagens, tomadas, faixas e relatórios aguardam sua revisão aqui."
            : page === "accepted"
              ? "Aceite uma versão para usá-la em outras conversas do projeto."
              : "Os itens em espera ficam aqui até você decidir.",
        ),
      );
    byId("more").hidden = !until;
    actions();
  }
  function chat(article, id, source = list) {
    const items = source.filter((i) => i.message === id);
    const old = article.querySelector(".art-chat");
    if (!items.length) {
      old?.remove();
      return;
    }
    const actions = node("div", "art-chat");
    for (const item of items.slice(0, 6)) {
      const row = line(button(item.stage + " · " + item.title, () => inspect([item])));
      row.append(...states([item]));
      actions.append(row);
    }
    actions.append(
      button("Ver pedido · " + items.length, () => {
        request = id;
        page = "inbox";
        open();
        refresh();
      }),
    );
    if (old) old.replaceWith(actions);
    else article.append(actions);
  }
  async function refresh(more = false) {
    if (!stamp || !snapshot()?.workspacePath) return;
    const seq = ++generation;
    try {
      if (visible) {
        for (const b of byId("tabs").children) b.setAttribute("aria-pressed", String(b.dataset.tab === page));
        byId("more").hidden = true;
        note("");
        byId("context").replaceChildren();
        if (request)
          byId("context").append(
            button("Pedido ×", () => {
              request = "";
              refresh();
            }),
          );
        if (page === "catalog") {
          grid.replaceChildren();
          await catalog();
          jobsPoll();
          return;
        }
        const v = values();
        const result = await rpc("list", {
          filter: {
            state: page,
            search: v.query,
            kind: v.kind || undefined,
            tag: v.tag || undefined,
            origin: v.origin || undefined,
            from: v.date ? new Date(v.date + "T00:00:00").getTime() : undefined,
            content: v.content || undefined,
            message: request || undefined,
            until: more ? until : undefined,
          },
        });
        if (seq !== generation) return;
        list = more ? list.concat(result.items) : result.items;
        until = result.until;
        draw();
        jobsPoll();
      }
      const messages = (await rpc("list", { filter: { thread, limit: 100 } })).items;
      if (seq !== generation) return;
      for (const article of document.querySelectorAll(".message.assistant"))
        chat(article, article.dataset.messageId, messages);
    } catch (e) {
      if (seq === generation) note(e.message);
    }
  }
  function show(opened) {
    const snap = snapshot();
    const token = (snap?.workspacePath || "") + "\n" + (snap?.activeThreadId || "");
    if (visible === opened && stamp === token) return;
    if (stamp !== token) {
      ++generation;
      close();
      list = [];
      previousJobs = [];
      grid.replaceChildren();
      byId("jobs").replaceChildren();
      reset();
      page = "inbox";
      thread = snap?.activeThreadId;
      filters = "companion.artifact-filters." + encodeURIComponent(snap?.workspacePath || "");
      saved();
    }
    stamp = token;
    visible = opened;
    root.classList.toggle("hidden", !opened);
    refresh();
  }
  return {
    refresh,
    show,
    chat,
    catalog: () => {
      page = "catalog";
      reset();
      refresh();
    },
  };
}
