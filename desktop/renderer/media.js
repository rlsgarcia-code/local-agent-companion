const $ = (id) => document.getElementById(id);
const node = (tag, text, css) => {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (css) el.className = css;
  return el;
};
const request = (action, args) => window.companion.home(action, args);
const tool = async (tool, input) => (await request("tool", { tool, input })).data;
const row = (...children) => {
  const el = node("div", "", "home-row");
  el.append(...children);
  return el;
};
function button(title, fn, fail) {
  const b = node("button", title);
  b.type = "button";
  b.onclick = () => Promise.resolve().then(fn).catch(fail);
  return b;
}
function form(title, fields, submit, fail) {
  const dialog = $("home-dialog"),
    body = $("home-form");
  body.replaceChildren(node("h2", title));
  for (const [label, key, value] of fields) {
    const input = Array.isArray(value) ? node("select") : node("input");
    if (Array.isArray(value)) for (const [id, title] of value) input.append(new Option(title, id));
    else {
      input.value = value;
      input.maxLength = key === "summary" ? 480 : 120;
    }
    input.name = key;
    const wrap = node("label", label);
    wrap.append(input);
    body.append(wrap);
  }
  body.append(
    row(
      button("Cancelar", () => dialog.close(), fail),
      node("button", "Salvar"),
    ),
  );
  body.onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(body));
    dialog.close();
    void Promise.resolve()
      .then(() => submit(data))
      .catch(fail);
  };
  dialog.showModal();
}
export async function renderPersonal(tree, query, valid, reload) {
  const fail = (e) => {
    if (valid()) tree.prepend(node("p", e.message, "workspace-tree-message error"));
  };
  async function page(target, params) {
    const result = await request("profile", params);
    if (!valid()) return;
    if (!result.items.length)
      target.append(node("p", "Nenhuma lembrança pessoal aqui.", "workspace-tree-message"));
    for (const n of result.items) {
      const branch = node("details", "", "memory-branch");
      const title = node("summary");
      title.append(
        node("span", (n.pinned ? "★ " : "") + n.title),
        node("small", n.leaf ? "" : String(n.childCount)),
      );
      branch.append(title);
      const body = node("div", "", "personal-detail");
      if (n.summary) body.append(node("p", n.summary));
      if (n.leaf) {
        const update = async (action, summary) => {
          if (!valid()) return;
          await request("edit", { id: n.id, revision: n.revision, action, summary });
          if (valid()) await reload();
        };
        body.append(
          node(
            "small",
            n.path.slice(0, -1).join(" › ") +
              " · " +
              (n.manual ? "Manual" : "Aprendida") +
              " · " +
              new Date(n.updated).toLocaleDateString("pt-BR"),
          ),
          row(
            button(n.pinned ? "Desafixar" : "Fixar", () => update(n.pinned ? "unpin" : "pin"), fail),
            button(
              "Editar",
              () =>
                form(n.title, [["Lembrança", "summary", n.summary]], (v) => update("edit", v.summary), fail),
              fail,
            ),
            button("Excluir", () => update("delete"), fail),
          ),
        );
      } else {
        let loaded = false;
        branch.ontoggle = () => {
          if (branch.open && !loaded) {
            loaded = true;
            void page(body, { mode: "children", nodeId: n.id }).catch(fail);
          }
        };
      }
      branch.append(body);
      target.append(branch);
    }
    if (result.next != null) {
      const more = button(
        "Mais",
        () => {
          more.remove();
          return page(target, { ...params, cursor: result.next });
        },
        fail,
      );
      target.append(more);
    }
  }
  tree.replaceChildren();
  await page(tree, { mode: query.trim() ? "search" : "overview", query });
}

function audioDiagnostics() {
  const panel = $("audio-diagnostics"), report = $("audio-report"), help = $("audio-help");
  const local = $("audio-check"), online = $("audio-update-check");
  const cacheKey = "companion.homebrew.yt-dlp";
  function showRelease(info) {
    if (!info.homebrew) return;
    const current = info.stable && { version: info.stable, checked: Date.now() };
    let release = current;
    try {
      if (current) localStorage.setItem(cacheKey, JSON.stringify(current));
      else release = JSON.parse(localStorage.getItem(cacheKey));
    } catch { /* Local storage is optional. */ }
    if (!release || !/^20\d\d\.\d{1,2}\.\d{1,2}$/.test(release.version) ||
        !Number.isSafeInteger(release.checked) || release.checked <= 0 || release.checked > Date.now()) return;
    const time = new Date(release.checked).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    const result = node("div", "Homebrew " + release.version +
      (info.update ? " · Atualização disponível" : current && info.version ? " · Sem versão mais recente" : ""));
    result.dataset.release = "";
    result.append(node("small", "Última consulta em " + time));
    report.append(result);
  }
  async function refresh(remote) {
    if (local.disabled) return;
    local.disabled = online.disabled = true;
    help.textContent = remote ? "Consultando formulae.brew.sh…" : "Verificando neste dispositivo…";
    try {
      const info = await request(remote ? "audio-update-check" : "audio-check");
      online.hidden = !info.homebrew;
      const summary = info.blocked && info.videoBlocked ? "Aquisição indisponível" :
        info.blocked ? "Áudio indisponível" : info.videoBlocked ? "Vídeo indisponível" : info.issues.length ? "Verifique as ferramentas" : "Ferramentas prontas";
      report.replaceChildren(node("strong", summary),
        node("div", "yt-dlp " + (info.version || "—") + " · Testado com " + info.testedRelease),
        node("div", (info.runtime === "node" ? "Node " : "Deno ") + (info.js || "—") +
          " · EJS " + (info.ejs || "—") + " · FFmpeg " + (info.ffmpeg || "—") + (info.mp3 ? " · MP3 ✓" : "") +
          (info.hasProbe ? " · FFprobe ✓" : "")));
      for (const issue of info.issues) report.append(node("div", issue));
      showRelease(info);
      help.textContent = info.homebrew
        ? "A consulta acessa formulae.brew.sh. Para atualizar no Terminal, use"
        : "Para atualizar as ferramentas, atualize o aplicativo pelo Flatpak.";
      if (info.homebrew) help.append(node("code", info.version ? "brew upgrade --formula yt-dlp" : "brew install yt-dlp"));
    } catch (error) {
      if (!remote) report.replaceChildren();
      else if (report.firstChild) {
        // Keep the local inventory and label the previous lookup as historical.
        report.querySelector("[data-release]")?.remove();
        showRelease({ homebrew: true });
      }
      help.textContent = String(error.message || error).replace(/^Error invoking remote method 'home:request': Error:\s*/i, "");
    } finally {
      local.disabled = online.disabled = false;
    }
  }
  panel.ontoggle = () => { if (panel.open) void refresh(false); };
  local.onclick = () => refresh(false);
  online.onclick = () => refresh(true);
}

export function libraryPanel(open, report, discuss) {
  audioDiagnostics();
  const panel = $("home-library"),
    results = $("home-results"),
    status = $("home-status"),
    video = $("home-video");
  const source = $("home-source"),
    list = $("home-list"),
    query = $("home-query");
  const selected = new Map();
  let visible = false,
    started = false,
    generation = 0,
    queue,
    collections = [],
    queueView = false,
    loadedId = "",
    lastPosition = 0;
  const fail = (error) => {
    if (visible) status.textContent = String(error.message || error).replace(/^Error invoking remote method 'home:request': Error:\s*/i, "");
    else report(error);
  };
  const run = (fn) => (event) => {
    event?.preventDefault();
    void Promise.resolve().then(fn).catch(fail);
  };
  const click = (id, fn) => {
    $(id).onclick = run(fn);
  };
  const btn = (title, fn) => button(title, fn, fail);
  const player = (action, itemIds) =>
    tool("media_player", { action, itemIds, expectedRevision: queue?.revision });
  const interruption = $("home-interruption");
  function showInterruption(text = "") {
    interruption.textContent = text;
    interruption.hidden = !text;
    $("mini-open").title = text || "Abrir fila";
  }
  function warnNext(current) {
    showInterruption("A fila parou antes do item " + (current.index + 2) + " de " + current.ids.length +
      ". Confira a cópia local e use Avançar para tentar novamente.");
  }
  async function advance() {
    const current = queue;
    try { await player("next"); }
    catch (error) {
      if (current && !current.playing && current.revision === queue?.revision && current.index + 1 < current.ids.length)
        warnNext(current);
      throw error;
    }
  }
  const playback = () => player(queue?.playing ? "pause" : "play");
  const search = () => {
    queueView = false;
    list.value = "";
    return load();
  };
  const reset = () => {
    source.value = "library";
    query.value = "";
    list.value = "";
    queueView = false;
  };
  const checked = () => {
    $("home-selected").classList.toggle("hidden", !selected.size);
    $("home-save").hidden = source.value !== "youtube";
    $("home-add").hidden = $("home-enqueue").hidden = source.value === "youtube";
  };
  async function acquire(item, play, format = "audio") {
    const expectedRevision = queue?.revision;
    const result = await tool("media_acquire", {sourceId:item.id,format});
    reset();
    await load();
    status.textContent = (format === "video" ? "Vídeo" : "Áudio") + (result.duplicate ? " já disponível no acervo." : " salvo no acervo.");
    if (play) await tool("media_player", {action:"play",itemIds:[result.itemId],expectedRevision});
  }
  function renderItem(item) {
    const wrap = node("div", "", "home-item");
    const choice = node("input");
    choice.type = "checkbox";
    choice.setAttribute("aria-label", "Selecionar " + item.title);
    choice.onchange = () => {
      if (choice.checked) selected.set(item.id, item);
      else selected.delete(item.id);
      checked();
    };
    const title = node("div");
    title.append(
      node("strong", item.title),
      node(
        "small",
        [
          item.available === false
            ? "Indisponível"
            : { copy: item.type === "video" ? "Vídeo local" : "Áudio local", link: "Vinculado", reference: "YouTube · Link" }[item.mode],
          item.artist,
          item.year,
          item.duration && item.sourceId ? "Fonte · " + item.duration : item.duration,
          ...(item.tags ?? []),
          item.inferred?.length ? "Sugestão da IA" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    );
    const play = item.url
      ? btn("Abrir ↗", () => request("external", { id: item.id }))
      : item.available === false && item.mode === "link"
        ? btn("Localizar", () => request("import", { id: item.id }))
        : btn("▷", () => player("play", [item.id]));
    play.title = item.url
      ? "Abrir no YouTube"
      : play.textContent === "Localizar"
        ? "Localizar novamente"
        : "Reproduzir " + item.title;
    play.setAttribute("aria-label", play.title);
    const actions = node("details");
    actions.append(node("summary", "Opções"));
    actions.append(
      btn("Editar dados", () =>
        form(
          "Dados da mídia",
          [
            ["Título", "title", item.title],
            ["Artista ou canal", "artist", item.artist ?? ""],
            ["Ano", "year", item.year ?? ""],
            ["Tags separadas por vírgula", "tags", (item.tags ?? []).join(", ")],
          ],
          (v) =>
            tool("media_update", {
              itemId: item.id,
              revision: item.revision,
              patch: {
                title: v.title,
                ...(v.artist ? { artist: v.artist } : {}),
                ...(v.year ? { year: Number(v.year) } : {}),
                tags: v.tags
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean),
              },
            }),
          fail,
        ),
      ),
      btn("Remover", () => request("remove", { id: item.id })),
    );
    if (item.mode==="copy"&&item.type==="video"&&item.available!==false){
      actions.append(btn("Usar como guia…",async()=>{
        const file=await window.companion.creation({action:"library",id:item.id});
        if(file)window.dispatchEvent(new CustomEvent("creation-import",{detail:file.id}));
      }));
    }
    if (item.mode === "copy")
      actions.append(btn("Apagar cópia", () => request("remove", { id: item.id, erase: true })));
    wrap.append(row(choice, title, play));
    if (item.mode === "reference") {
      const download = btn("Baixar áudio", () => acquire(item, false));
      const listen = btn("Baixar e ouvir", () => acquire(item, true));
      const video = btn("Baixar vídeo", () => acquire(item, false, "video"));
      wrap.append(row(download, listen, video));
    }
    if (source.value !== "youtube") wrap.append(actions);
    results.append(wrap);
  }
  async function load(cursor, collectionId) {
    const id = ++generation;
    if (!visible) return;
    if (!cursor) {
      selected.clear();
      checked();
      results.replaceChildren();
      status.textContent = source.value === "youtube" ? "Aguardando a pesquisa no navegador…" : "Consultando…";
      const chosen = collectionId ?? list.value;
      const current = await tool("media_collection", { action: "list" });
      if (id !== generation) return;
      collections = current;
      list.replaceChildren(
        new Option("Todas as mídias", ""),
        ...current.map(
          (c) =>
            new Option(
              c.title + " · " + { smart: "dinâmica", fixed: "fixa", playlist: "playlist" }[c.kind],
              c.id,
            ),
        ),
      );
      list.value = chosen;
      if (collectionId && list.value !== collectionId) {
        status.textContent = "Coleção indisponível nesta instalação.";
        return;
      }
    }
    let items, next;
    if (queueView) {
      const ids = queue?.ids ?? [];
      items = [];
      for (let i = 0; i < ids.length; i += 100)
        items.push(...(await tool("media_get", { ids: ids.slice(i, i + 100) })));
    } else if (list.value)
      ({ items, next } = await tool("media_collection", { action: "get", id: list.value, cursor }));
    else ({ items, next } = await tool("media_search", { source: source.value, query: query.value, cursor }));
    if (id !== generation || !visible) return;
    status.textContent = queueView
      ? "Fila de reprodução"
      : !items.length
        ? source.value === "library"
          ? "Nenhuma mídia encontrada. Importe arquivos ou pesquise no YouTube."
          : "Nenhum vídeo encontrado."
        : "";
    if (list.value && items.some((i) => !i.url))
      results.append(
        btn(cursor || next ? "Reproduzir esta página" : "Reproduzir seleção local", () =>
          player(
            "play",
            items.filter((i) => !i.url).map((i) => i.id),
          ),
        ),
      );
    items.forEach(renderItem);
    if (next) {
      const more = btn("Carregar mais", () => {
        more.remove();
        return load(next);
      });
      results.append(more);
    }
  }
  let observing = false;
  function clock(seconds) {
    const ticks = Math.round(seconds * 10);
    return Math.floor(ticks / 600) + ":" + String(Math.floor(ticks / 10) % 60).padStart(2,"0") + "," + ticks % 10;
  }
  function updateTime() {
    const known = loadedId && loadedId === queue?.ids[queue.index] && Number.isFinite(video.duration);
    $("home-time").textContent = known ? clock(video.currentTime) + " / " + clock(video.duration) : "";
  }
  video.addEventListener("durationchange", updateTime);
  const meter = () => {
    updateTime();
    $("home-loop").setAttribute("aria-pressed", String(video.loop));
    $("home-volume").value = String(Math.round(video.volume * 100));
    if (!observing || !queue) return;
    const current = queue.ids[queue.index] === loadedId;
    void request("meter", {
      revision: queue.revision,
      position: current && !video.ended ? video.currentTime : queue.position,
      duration: current && Number.isFinite(video.duration) ? video.duration : 0,
      loop: video.loop,
      volume: video.volume,
    }).catch(fail);
  };
  const saveTime = (seek = false) =>
    request("position", { id: loadedId, position: video.currentTime, seek, revision: queue?.revision });
  window.companion.onDeck?.(({ action, value, revision }) => {
    if (action === "library") {
      open();
      return;
    }
    if (action === "observe") {
      observing = Boolean(value);
      for (const key of ["mini-detach", "home-detach"]) {
        $(key).title = observing ? "Mostrar player destacado" : "Destacar player";
        $(key).setAttribute("aria-label", $(key).title);
      }
      $("home-detach").textContent = observing ? "↗ Mostrar" : "↗ Destacar";
    } else if (queue?.revision !== revision) return;
    else if (action === "volume") video.volume = value;
    else if (action === "loop") video.loop = Boolean(value);
    else if (action === "seek" && loadedId === queue.ids[queue.index] && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(value, video.duration);
      void saveTime(true).catch(fail);
    }
    meter();
  });
  $("home-volume").oninput = (e) => {
    video.volume = e.target.valueAsNumber / 100;
    meter();
  };
  click("home-loop", () => {
    video.loop = !video.loop;
    meter();
  });
  click("home-detach", () => request("detach"));
  click("mini-detach", () => request("detach"));
  // A read can cross a later command with the same stored revision:
  // persistence waits for the renderer's acknowledgement. Invalidate both
  // pending reads and metadata lookups at dispatch, even for an empty result.
  let observation = 0;
  async function sync() {
    const ticket = ++observation;
    const q = await player("state");
    if (ticket !== observation) return;
    const previous = queue;
    queue = q;
    const id = q.ids[q.index];
    $("home-player").classList.toggle("hidden", !id);
    $("home-mini").classList.toggle("hidden", !id || visible);
    if (!id || q.playing || previous?.index !== q.index || previous?.ids[q.index + 1] !== q.ids[q.index + 1]) showInterruption();
    if (!id) {
      video.pause();
      video.removeAttribute("src");
      video.loop = false;
      loadedId = "";
      meter();
      return;
    }
    const [item] = await tool("media_get", { ids: [id] });
    if (ticket !== observation || queue !== q) return;
    $("home-now").textContent =
      q.index + 1 + "/" + q.ids.length + " · " + (item?.title ?? "Mídia indisponível");
    $("mini-title").textContent = item?.title ?? "Fila";
    $("mini-open").title = interruption.textContent || (item?.title ? "Abrir fila · " + item.title : "Abrir fila");
    $("mini-open").setAttribute("aria-label", $("mini-open").title);
    $("mini-play").classList.toggle("playing", q.playing);
    $("mini-play").title = q.playing ? "Pausar" : "Reproduzir";
    $("mini-play").setAttribute("aria-label", $("mini-play").title);
    $("mini-next").disabled = q.index + 1 >= q.ids.length;
    $("home-play").textContent = q.playing ? "Pausar" : "Reproduzir";
    if (!q.playing && loadedId === id && video.paused && q.position === 0 && video.currentTime > 0)
      video.currentTime = 0;
    meter();
    $("home-next").disabled = q.index + 1 >= q.ids.length;
    video.hidden = item?.type !== "video";
    $("home-position").value = String(q.position);
  }
  // Even a short operation can finish before its start receipt reaches
  // storage. Keep the event tied to that occurrence until the write settles.
  let committing;
  window.companion.onHomeControlCancelled?.(id => {
    const pending = committing;
    if (!pending || pending.id !== id || !pending.q.playing) return;
    // pause() also aborts a pending play(). Never seek or send another play
    // while handling an expiration, even if the next command uses the same file.
    committing = undefined;
    pending.release(false);
    video.pause();
  });
  window.companion.onHomeControl?.(async (id, q) => {
    ++observation;
    const progress = () => {
      if (committing === operation) void request("control-progress", { id }).catch(fail);
    };
    let release;
    const done = new Promise(resolve => { release = resolve; });
    const operation = { id, q, done, release };
    committing = operation;
    let ok = false;
    try {
      const item = q.ids[q.index];
      if (q.playing) {
        // A previous command may have expired while this resource buffered.
        // Reusing it will not emit loadedmetadata again. Report only preparation
        // for this request. Playback still needs its own start and receipt.
        if (loadedId !== item || video.ended || video.error || !video.src) {
          loadedId = item;
          video.addEventListener("loadedmetadata", progress, { once: true });
          video.src = "companion-media://local/" + item;
        } else if (video.readyState >= video.HAVE_METADATA) {
          progress();
        } else {
          video.addEventListener("loadedmetadata", progress, { once: true });
        }
        video.currentTime = q.position;
        await video.play();
        if (committing !== operation) return;
        ok = !video.paused;
        // Metadata only confirms preparation. An observed start is a distinct
        // milestone, still not permission to advance or credit completion.
        if (ok) void request("control-progress", { id, phase: "started" }).catch(fail);
      } else {
        video.pause();
        if (loadedId === item) await saveTime();
        ok = video.paused;
      }
    } catch (e) {
      // The host already settled a cancelled operation. A late rejection
      // belongs to that operation, not to any subsequent command.
      if (committing !== operation) return;
      fail(e);
    } finally {
      video.removeEventListener("loadedmetadata", progress);
    }
    let confirmed = false;
    let failure;
    let owner;
    try {
      const acknowledged = await request("control-result", { id, ok });
      confirmed = ok && acknowledged === true;
    } catch (error) {
      // A lost reply can follow a successful write. Check once without
      // dispatching the effect again. onended still verifies the live revision.
      failure = error;
      if (ok && q.playing && committing === operation) {
        confirmed = (await request("control-status", { id }).catch(() => false)) === true;
      }
    } finally {
      // Compensate only the provisional effect that we still own. A newer
      // command may have selected the very same resource.
      owner = committing === operation;
      if (owner) committing = undefined;
      release(owner && confirmed);
      if (owner && !confirmed && q.playing && loadedId === q.ids[q.index]) video.pause();
    }
    if (owner && !confirmed && failure) fail(failure);
  });
  video.ontimeupdate = () => {
    meter();
    if (!Number.isFinite(video.duration) || !loadedId) return;
    $("home-position").max = String(video.duration);
    $("home-position").value = String(video.currentTime);
    if (!video.paused && Date.now() - lastPosition > 1500) {
      lastPosition = Date.now();
      void saveTime().catch(fail);
    }
  };
  const stopped = (position = 0, ended = false) =>
    request("position", { id: loadedId, position, stopped: true, ended, revision: queue?.revision }).catch(fail);
  video.onended = async () => {
    const pending = committing;
    if (pending) {
      const expected = pending.q;
      if (!expected.playing || !await pending.done) return;
      // Read back the committed version. Never promote a proposed queue or an
      // unrelated replacement, including one with the same item at its head.
      try {
        const actual = await player("state");
        if (committing || actual.revision !== expected.revision + 1 || actual.index !== expected.index ||
            actual.ids[actual.index] !== expected.ids[expected.index] || !actual.playing) return;
        queue = actual;
      } catch (e) {
        fail(e);
        return;
      }
    }
    const finished = queue;
    if (!finished?.playing || loadedId !== finished.ids[finished.index] || !video.ended || video.error) return;
    if (finished.index + 1 < finished.ids.length) {
      try {
        const result = await request("tool", { tool:"media_player", naturalAdvance:true, id:loadedId,
          input:{action:"next", expectedRevision:finished.revision} });
        if (!result.ok) throw Error(result.error || result.detail);
        return;
      } catch (e) {
        // A different command or a replacement queue wins over a late end event.
        if (queue?.revision !== finished.revision) return;
        warnNext(finished);
      }
    }
    await stopped(0, finished.index + 1 === finished.ids.length);
  };
  video.onerror = () => {
    if (loadedId && queue?.playing) void stopped(video.currentTime || 0);
  };
  $("home-position").oninput = (e) => {
    if (loadedId) {
      video.currentTime = Number(e.target.value);
      void saveTime(true).catch(fail);
    }
  };
  function renderPermissions({ search, audio, video }) {
    const box = $("home-permissions");
    const parts = [];
    if (search) parts.push(search === "all" ? "Todas as pesquisas" : "Pesquisas restantes · " + search);
    if (audio) parts.push(audio === "all" ? "Todos os áudios" : "Áudios restantes · " + audio);
    if (video) parts.push(video === "all" ? "Todos os vídeos" : "Vídeos restantes · " + video);
    box.querySelector("span").textContent = ["YouTube · Nesta execução", ...parts].join("\n");
    box.classList.toggle("hidden", !parts.length);
  }
  window.companion.onMediaPermissions?.(renderPermissions);
  click("home-apps", () => request("application-permissions"));
  click("home-revoke", () => request("revoke-permissions"));
  window.companion.onHomeTransfer?.((active) => {
    $("home-cancel").hidden = !active;
    $("home-cancel").textContent = active ? "Cancelar download" : "Cancelar importação";
    $("home-import").disabled = active;
    if (active) status.textContent = "Aguardando autorização…";
    else status.textContent = "";
  });
  window.companion.onHomeProgress?.((text) => (status.textContent = text));
  window.companion.onHomeChanged?.(
    run(async () => {
      await sync();
      if (source.value === "library") await load();
    }),
  );
  $("home-search").onsubmit = run(search);
  list.onchange = run(() => {
    queueView = false;
    source.value = "library";
    query.value = "";
    return load();
  });
  source.onchange = run(() => {
    list.value = "";
    queueView = false;
    selected.clear();
    checked();
    results.replaceChildren();
    generation++;
    if (source.value === "library") return load();
    status.textContent = "Pesquise por tema. Confirme a consulta para abrir o YouTube no navegador.";
  });
  click("home-import", async () => {
    $("home-cancel").hidden = false;
    try {
      reset();
      const r = await request("import", { folder: $("home-folder").checked, link: $("home-link").checked });
      await load();
      if (r)
        status.textContent =
          r.added + " adicionados · " + r.duplicates + " repetidos · " + r.failed + " falhas";
    } finally {
      $("home-cancel").hidden = true;
    }
  });
  click("home-cancel", () => request("cancel-import"));
  click("home-save", async () => {
    const result = await tool("media_import", { sourceIds: [...selected.keys()], mode: "reference" });
    reset();
    await load();
    status.textContent =
      result.added.length +
      " adicionados · " +
      result.duplicates.length +
      " repetidos · " +
      result.failed.length +
      " pendentes";
  });
  click("home-discuss",()=>discuss([...selected.values()].map(item=>({id:item.id,title:item.title}))));
  click("home-new", () =>
    form(
      "Nova coleção",
      [
        ["Nome", "title", ""],
        [
          "Tipo",
          "kind",
          [
            ["fixed", "Fixa"],
            ["smart", "Dinâmica"],
            ["playlist", "Playlist"],
          ],
        ],
        ["Filtro para coleção dinâmica", "text", query.value],
      ],
      async (v) => {
        if (selected.size && source.value === "youtube" && v.kind !== "playlist") throw Error("Guarde as referências primeiro.");
        await tool("media_collection", {
          action: "create",
          title: v.title,
          kind: v.kind,
          ...(v.kind === "smart" ? { filters: { text: v.text } } : { members: [...selected.keys()] }),
        });
        reset();
        await load();
      },
      fail,
    ),
  );
  click("home-add", () => {
    const choices = collections.filter((c) => c.kind !== "smart");
    if (!choices.length) throw Error("Use Nova coleção para guardar a seleção.");
    form(
      "Adicionar à coleção",
      [["Destino", "id", choices.map((c) => [c.id, c.title])]],
      (v) =>
        tool("media_collection", {
          action: "add",
          id: v.id,
          revision: choices.find((c) => c.id === v.id).revision,
          members: [...selected.keys()],
        }),
      fail,
    );
  });
  click("home-enqueue", () => player("enqueue", [...selected.keys()]));
  click("home-queue", () => {
    reset();
    queueView = true;
    return load();
  });
  click("home-clear", () => request("clear-queue"));
  click("home-play", playback);
  click("mini-play", playback);
  click("home-next", advance);
  click("mini-next", advance);
  click("mini-open", open);
  return {
    openCollection(id) {
      reset();
      open();
      void load(undefined, id).catch(fail);
    },
    show(enabled, next) {
      if (!enabled) return;
      if (!started) {
        started = true;
        void sync().catch(fail);
      }
      if (next === visible) return;
      visible = next;
      panel.classList.toggle("hidden", !visible);
      $("home-mini").classList.toggle("hidden", !queue?.ids.length || visible);
      if (visible) void request("permissions").then(renderPermissions).catch(fail);
      if (visible && source.value === "library") void load().catch(fail);
      if (!visible) generation++;
    },
  };
}
