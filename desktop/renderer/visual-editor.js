// Transient UI state belongs to one conversation. The vault keeps immutable render recipes.
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);
const line = (...kids) => {
  const row = el("div", { className: "art-line" });
  row.append(...kids);
  return row;
};
const label = (text, input) => {
  const l = el("label", { textContent: text });
  l.append(input);
  return l;
};
const choose = (choices) => {
  const s = el("select");
  for (const [key, title] of Object.entries(choices)) s.add(new Option(title, key));
  return s;
};
const limit = (x) => Math.min(1, Math.max(0, x));
export function editable(i) {
  return (
    i &&
    !i.restricted &&
    !["hold", "discarded"].includes(i.state) &&
    (i.kind === "image" || (i.kind === "video" && !["slice", "depth", "import"].includes(i.engine)))
  );
}

function interpolate(stroke, frame) {
  const keys = stroke.keys,
    b = keys.find((k) => k.at > frame);
  if (!b) return keys.at(-1).points;
  const a = keys[keys.indexOf(b) - 1];
  if (!a) return b.points;
  const t = (frame - a.at) / (b.at - a.at);
  return a.points.map((p, i) => p.map((v, j) => v + (b.points[i][j] - v) * t));
}

function translate(points, dx, dy) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  dx = Math.max(-Math.min(...xs), Math.min(1 - Math.max(...xs), dx));
  dy = Math.max(-Math.min(...ys), Math.min(1 - Math.max(...ys), dy));
  return points.map(([x, y]) => [x + dx, y + dy]);
}

function setKey(s, at, points) {
  s.keys = s.keys
    .filter((k) => k.at !== at)
    .concat({ at, points })
    .sort((a, b) => a.at - b.at);
}

// Short, local translation estimate. Reject textureless patches and large discontinuities.
function shift(a, b, w, h, points) {
  const cx = Math.round((points.reduce((v, p) => v + p[0], 0) * w) / points.length);
  const cy = Math.round((points.reduce((v, p) => v + p[1], 0) * h) / points.length);
  const score = [];
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      let d = 0,
        n = 0;
      for (let j = cy - 9; j <= cy + 9; j += 2)
        for (let i = cx - 9; i <= cx + 9; i += 2) {
          if (i < 0 || j < 0 || i + x < 0 || j + y < 0 || i >= w || j >= h || i + x >= w || j + y >= h) continue;
          d += Math.abs(a[4 * (j * w + i) + 1] - b[4 * ((j + y) * w + i + x) + 1]);
          n++;
        }
      if (n >= 36) score.push({ x, y, d: d / n });
    }
  score.sort((p, q) => p.d - q.d);
  const best = score[0],
    other = score.find((p) => Math.hypot(p.x - best.x, p.y - best.y) > 3);
  if (!other || best.d > 25 || best.d + 1 >= other.d * 0.9) return null;
  return translate(points, best.x / w, best.y / h);
}

export function visualEditor({ rpc, preview, open, report, snapshot, refresh, states }) {
  const root = document.getElementById("visual-editor"),
    chip = document.getElementById("visual-source");
  const prompt = document.getElementById("prompt");
  let current,
    session = 0,
    seen,
    displayed = false;
  function reset() {
    ++session;
    current?.dispose();
    current = null;
    chip.replaceChildren();
    chip.hidden = true;
    root.replaceChildren();
    root.hidden = true;
    seen = snapshot()
      ?.threads.find((t) => t.id === snapshot()?.activeThreadId)
      ?.messages.at(-1)?.id;
  }
  function visible(show) {
    displayed = show;
    if (!show && current) current.pause();
  }
  function offer(items, message) {
    if (seen === message || !message) return;
    // Order in the vault is newest-first. Prefer the reviewed output to masks or model context.
    const primary = items.find(
      (i) => editable(i) && i.state === "inbox" && i.engine !== "import" && i.engine !== "study",
    );
    if (!primary) return;
    seen = message;
    if (current) {
      current.offer(primary);
      if (!displayed) current.notify(primary);
    } else load(primary.id).catch(report);
  }
  async function load(id, saved, after, transfer = false) {
    if (current?.id === id && !saved) {
      root.hidden = false;
      open();
      return;
    }
    if (current?.dirty() && !transfer && !confirm("Trocar a origem e remover as marcas em rascunho?")) return;
    const token = ++session;
    const item = await rpc("inspect", { id });
    if (token !== session) return;
    if (!editable(item)) throw Error("Escolha uma origem liberada na galeria.");
    const owned = [];
    let media;
    try {
      media = await preview(item, false, owned);
      if (item.kind === "image") await media.decode();
      else {
        media.muted = true;
        media.controls = false;
        media.preload = "auto";
        if (media.readyState < 2)
          await new Promise((resolve, reject) => {
            media.onloadeddata = resolve;
            media.onerror = () => reject(Error("A tomada não pôde ser decodificada."));
          });
      }
      if (token !== session) return;
      if (saved && (item.hash !== saved.hash || item.id !== saved.id))
        throw Error("A receita pertence a outra mídia.");
      current?.dispose();
      current = null;
      chip.replaceChildren();
      chip.hidden = true;
      current = mount(item, media, owned, saved);
      if (after) current.compareTo(after).catch(report);
      root.hidden = false;
      open();
    } finally {
      if (current?.media !== media) owned.forEach((url) => URL.revokeObjectURL(url));
    }
  }
  function mount(item, media, owned, saved) {
    const video = item.kind === "video",
      width = video ? media.videoWidth : media.naturalWidth,
      height = video ? media.videoHeight : media.naturalHeight;
    const thread = snapshot().activeThreadId;
    if (
      video &&
      (!Number.isFinite(media.duration) ||
        (item.metadata?.fps && item.metadata.fps.split("/").reduce((a, b) => a / b) !== 24))
    )
      throw Error("Use vídeo de projeto a 24 fps.");
    if (!width || !height || width * height > 32000000) throw Error("Escolha uma origem de até 32 MP.");
    const total = video ? (item.metadata?.frames ?? Math.round(media.duration * 24)) : 1;
    const m = {
      id: item.id,
      hash: item.hash,
      revision: item.revision,
      usage: "edit",
      width,
      height,
      start: 0,
      frames: Math.min(total, 96),
      feather: 0,
      margin: 0,
      invert: false,
      strokes: [],
    };
    if (saved) {
      if (saved.width !== width || saved.height !== height)
        throw Error("Nova geometria. Marque a origem novamente.");
      Object.assign(m, structuredClone(saved), { revision: item.revision });
    }
    const instruction = el("textarea", {
      rows: 2,
      placeholder: video ? "Descreva a nova ação e o que preservar…" : "Descreva a alteração na área azul…",
    });
    const feedback = el("output", { role: "status" }),
      status = el("output"),
      stage = el("div", { className: "ve-stage" });
    const mask = el("canvas", { width, height, ariaLabel: "Área editável em azul e proteção em laranja" });
    const pen = mask.getContext("2d");
    const range = (min, max, value, step = 1) => el("input", { type: "range", min, max, value, step });
    const number = (min, max, value) => el("input", { type: "number", min, max, value, step: 1 });
    const head = range(0, total - 1, 0),
      from = number(0, total - 1, 0),
      to = number(0, total - 1, m.frames - 1);
    const tool = choose({
      box: "Retângulo",
      brush: "Pincel",
      lasso: "Laço",
      ...(!video ? { sample: "Cor contígua" } : {}),
      ...(video ? { move: "Mover marca" } : {}),
    });
    const layer = choose({ edit: "Alterar", protect: "Proteger" }),
      layers = choose({});
    const controls = choose(
      video
        ? {
            edit: "Editar trecho",
            relative: "Guia · profundidade",
            canny: "Guia · bordas",
            luminance: "Guia · luminância",
          }
        : { edit: "Editar imagem" },
    );
    const radius = range(1, 50, 5),
      feather = range(0, 32, 0),
      margin = range(-32, 32, 0);
    const invert = el("input", { type: "checkbox" }),
      show = el("input", { type: "checkbox", checked: true });
    const effects = choose(
      video
        ? { retake: "Refazer · LTX Retake", light: "Luz · ganho local", erase: "Remover · OpenCV" }
        : { flux: "FLUX · composição", sd: "SD · máscara", qwen: "Qwen · máscara" },
    );
    const gain = range(0.1, 3, 1.35, 0.05);
    let frame = 0,
      drag,
      active = 0,
      past = [],
      future = [],
      pending,
      compared,
      closed = false,
      revision = 0;
    let timer,
      playing = false,
      tracking = false,
      busy = false,
      trackVersion = 0;
    const name = el("strong", { textContent: item.title + " · v" + item.version });
    const note = el("small"),
      track = el("div", { className: "ve-keys" });
    const resultActions = el("div", { className: "ve-results" }),
      help = el("small"),
      operations = el("div", { className: "ve-section" });
    const markerTrack = el("div", { className: "ve-track" });
    const paint = el("div", { className: "ve-section" });
    const wrap = (fn) => async () => {
      try {
        await fn();
      } catch (e) {
        feedback.textContent = e.message;
        report(e);
      }
    };
    const button = (title, fn, style = "") =>
      el("button", { type: "button", textContent: title, onclick: wrap(fn), className: style });
    const leave = () => {
      if (!dirty() || confirm("Fechar e limpar as marcas deste pedido?")) {
        reset();
        refresh();
      }
    };
    const dirty = () =>
      !!(m.strokes.length || pending || instruction.value || m.start || m.frames !== Math.min(total, 96));
    const pause = () => {
      playing = false;
      cancelAnimationFrame(loop);
      media.pause?.();
      compared?.pause?.();
      play.textContent = "▶ Trecho";
    };
    let loop;
    function updateTime() {
      if (!playing || closed) return;
      const at = Math.floor(media.currentTime * 24);
      if (at >= m.start + m.frames) seek(m.start);
      else if (at !== frame) {
        frame = at;
        head.value = String(at);
        paintMask();
        if (compared) compared.currentTime = (frame + 0.25) / 24;
      }
      loop = requestAnimationFrame(updateTime);
    }
    function dispose() {
      closed = true;
      trackVersion++;
      pause();
      clearTimeout(timer);
      owned.forEach((url) => URL.revokeObjectURL(url));
    }
    const play = button("▶ Trecho", async () => {
      if (playing) {
        pause();
        return;
      }
      seek(m.start);
      playing = true;
      play.textContent = "Ⅱ Pausa";
      try {
        await media.play();
        updateTime();
      } catch (e) {
        pause();
        throw e;
      }
    });
    function seek(at) {
      frame = Math.min(total - 1, Math.max(0, at));
      head.value = String(frame);
      if (video) media.currentTime = (frame + 0.25) / 24;
      if (compared && video) compared.currentTime = (frame + 0.25) / 24;
      paintMask();
    }
    if (video) {
      media.onended = () => {
        if (playing) {
          seek(m.start);
          media.play().catch(report);
        }
      };
      head.oninput = () => {
        pause();
        seek(+head.value);
      };
    }
    const anchorName = (s) => ({ box: "Área", brush: "Pincel", lasso: "Laço", sample: "Amostra" })[s.tool];
    const inspectMask = el("div", { className: "ve-matte", hidden: true });
    function clearMatte() {
      inspectMask.replaceChildren();
      inspectMask.hidden = true;
    }
    async function revealMask() {
      pause();
      if (inProgress || drag || tracking || !m.strokes.length || frame < m.start || frame >= m.start + m.frames)
        throw Error("Marque uma área e posicione o cursor dentro do trecho.");
      const at = frame,
        atRevision = revision;
      inProgress = true;
      feedback.textContent = "Conferindo a máscara local…";
      try {
        const { png } = await rpc("editor-mask", { thread, selection: structuredClone(m), at });
        if (closed || at !== frame || revision !== atRevision) {
          feedback.textContent = "Seleção alterada. Confira novamente.";
          return;
        }
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(png), (v) => v.charCodeAt(0))], { type: "image/png" }),
        );
        const matte = el("img", { alt: "Opacidade aplicada à edição", src: url });
        try {
          await matte.decode();
        } finally {
          URL.revokeObjectURL(url);
        }
        if (closed || at !== frame || revision !== atRevision) return;
        inspectMask.hidden = false;
        inspectMask.replaceChildren(
          matte,
          line(
            el("small", {
              textContent:
                "Máscara" + (video ? " · quadro " + at : "") + " · branco altera, preto preserva, cinza mistura.",
            }),
            button("×", clearMatte),
          ),
        );
        feedback.textContent = "Máscara calculada localmente. A proteção tem prioridade.";
      } finally {
        inProgress = false;
      }
    }
    let inProgress = false;
    function paintMask() {
      clearMatte();
      pen.clearRect(0, 0, width, height);
      const inside = frame >= m.start && frame < m.start + m.frames;
      status.textContent = video
        ? "Quadro " +
          frame +
          " / " +
          (total - 1) +
          " · " +
          (frame / 24).toFixed(2) +
          " s" +
          (inside ? "" : " · protegido")
        : "";
      if (!inside || !show.checked) return;
      const strokes = m.strokes.slice().sort((a, b) => Number(a.protect) - Number(b.protect));
      if (drag?.stroke) strokes.push(drag.stroke);
      for (const s of strokes) {
        const pts = (s === m.strokes[active] && drag?.moving ? drag.moving : interpolate(s, frame)).map(
          ([x, y]) => [x * (width - 1), y * (height - 1)],
        );
        const ink = s.protect ? "255,145,38" : "35,143,255";
        pen.strokeStyle = "rgb(" + ink + ")";
        pen.fillStyle = "rgba(" + ink + ",.32)";
        pen.lineWidth = Math.max(1, width / 350);
        pen.beginPath();
        const [[x, y], [u, v] = [x, y]] = pts;
        if (s.tool === "box") pen.rect(x, y, u - x, v - y);
        else if (s.tool === "lasso") {
          pts.forEach(([a, b]) => pen.lineTo(a, b));
          pen.closePath();
        } else {
          pen.lineWidth = s.tool === "sample" ? Math.max(3, width / 40) : 2 * s.radius * Math.min(width, height);
          pen.lineCap = "round";
          pen.lineJoin = "round";
          pen.strokeStyle = "rgba(" + ink + ",.58)";
          pen.moveTo(x, y);
          for (const [a, b] of pts) pen.lineTo(a + 0.01, b + 0.01);
        }
        if (["lasso", "box"].includes(s.tool)) pen.fill();
        pen.stroke();
      }
    }
    const point = (e) => {
      const r = mask.getBoundingClientRect();
      return [limit((e.clientX - r.left) / r.width), limit((e.clientY - r.top) / r.height)];
    };
    mask.onpointerdown = (e) => {
      if (e.button !== 0 || tracking || controls.value !== "edit") return;
      pause();
      if (frame < m.start || frame >= m.start + m.frames) {
        feedback.textContent = "Mova o cursor para dentro do intervalo.";
        return;
      }
      const p = point(e);
      if (tool.value === "move") {
        if (!m.strokes[active]) return;
        drag = { p, original: interpolate(m.strokes[active], frame) };
      } else {
        drag = {
          p,
          stroke: {
            tool: tool.value,
            protect: layer.value === "protect",
            radius: +radius.value / 100,
            keys: [{ at: frame, points: [p] }],
          },
        };
      }
      mask.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    mask.onpointermove = (e) => {
      if (!drag) return;
      const p = point(e),
        [x, y] = drag.p;
      if (drag.original) drag.moving = translate(drag.original, p[0] - x, p[1] - y);
      else {
        const s = drag.stroke,
          k = s.keys[0];
        if (s.tool === "box")
          k.points = [
            [Math.min(x, p[0]), Math.min(y, p[1])],
            [Math.max(x, p[0]), Math.max(y, p[1])],
          ];
        if (["lasso", "brush"].includes(s.tool) && k.points.length < 128) k.points.push(p);
      }
      paintMask();
    };
    mask.onpointercancel = () => {
      drag = null;
      paintMask();
    };
    mask.onpointerup = () => {
      if (!drag) return;
      const { stroke, moving } = drag;
      drag = null;
      if (moving) modify(() => setKey(m.strokes[active], frame, moving));
      if (stroke) {
        const pts = stroke.keys[0].points;
        if (
          (stroke.tool === "box" && (pts.length < 2 || pts[0][0] === pts[1][0] || pts[0][1] === pts[1][1])) ||
          (stroke.tool === "lasso" && pts.length < 3)
        )
          return paintMask();
        modify(() => {
          active = m.strokes.push(stroke) - 1;
        });
      }
    };
    function modify(fn) {
      if (tracking) {
        sync();
        return;
      }
      const before = structuredClone(m);
      const previousIssues = [...markers];
      fn();
      if (
        m.strokes.length > 64 ||
        m.strokes.reduce((t, s) => t + s.keys.length * s.keys[0].points.length, 0) > 2048 ||
        m.strokes.some((s) => s.keys.length > 24)
      ) {
        Object.assign(m, before);
        feedback.textContent = "Simplifique a máscara ou divida o trecho.";
      } else {
        past.push({ selection: before, issues: previousIssues });
        if (past.length > 25) past.shift();
        future = [];
        revision++;
      }
      sync();
    }
    function restore(a, b) {
      if (!a.length || tracking) return;
      b.push({ selection: structuredClone(m), issues: [...markers] });
      const previous = a.pop();
      Object.assign(m, previous.selection);
      markers.clear();
      previous.issues.forEach((n) => markers.add(n));
      refreshIssues();
      revision++;
      sync();
    }
    function trim() {
      const a = Number(from.value),
        b = Number(to.value);
      if (
        !Number.isInteger(a) ||
        !Number.isInteger(b) ||
        a > b ||
        a < 0 ||
        b >= total ||
        m.strokes.some((s) => s.keys.some((k) => k.at < a || k.at > b))
      ) {
        feedback.textContent = "Mantenha as marcas dentro do trecho.";
        sync();
        return;
      }
      modify(() => {
        m.start = a;
        m.frames = b - a + 1;
      });
    }
    from.onchange = to.onchange = trim;
    function sync() {
      from.value = m.start;
      to.value = m.start + m.frames - 1;
      margin.value = m.margin;
      feather.value = m.feather;
      invert.checked = m.invert;
      active = Math.min(Math.max(0, active), Math.max(0, m.strokes.length - 1));
      layers.replaceChildren(
        ...m.strokes.map(
          (s, i) => new Option(i + 1 + " · " + anchorName(s) + (s.protect ? " · proteger" : ""), String(i)),
        ),
      );
      layers.value = String(active);
      track.replaceChildren();
      if (video)
        for (const k of m.strokes[active]?.keys ?? [])
          track.append(
            button("◆ " + k.at, () => {
              pause();
              seek(k.at);
            }),
          );
      const segment = markerTrack.firstChild;
      if (segment)
        Object.assign(segment.style, {
          width: (100 * m.frames) / total + "%",
          marginLeft: (100 * m.start) / total + "%",
        });
      note.textContent = video ? "24 fps · " + m.frames + " quadros · " + (m.frames / 24).toFixed(2) + " s" : "";
      paint.hidden = operations.hidden = controls.value !== "edit";
      paintMask();
    }
    layers.onchange = () => {
      active = +layers.value;
      paintMask();
      sync();
    };
    show.onchange = paintMask;
    controls.onchange = () => {
      if (controls.value !== "edit" && m.strokes.length) {
        controls.value = "edit";
        feedback.textContent = "Use Limpar antes de mudar para guia.";
        return;
      }
      modify(() => {});
      sync();
    };
    invert.onchange = () =>
      modify(() => {
        m.invert = invert.checked;
      });
    margin.onchange = () =>
      modify(() => {
        m.margin = +margin.value;
      });
    feather.onchange = () =>
      modify(() => {
        m.feather = +feather.value;
      });
    function freeze() {
      if ([...markers].some((n) => n >= m.start && n < m.start + m.frames))
        throw Error("Confira os quadros com bandeira e retire a marca de falha antes de enviar.");
      if (drag || tracking) throw Error("Conclua a marcação.");
      const guides = controls.value !== "edit";
      if (!guides && video && effects.value === "retake" && m.frames > 96)
        throw Error("Marque até 96 quadros para refazer ou selecione um acabamento.");
      if (!guides && (!video || effects.value !== "retake") && !m.strokes.some((s) => !s.protect))
        throw Error("Marque uma área para alterar.");
      if (video && m.frames < 8) throw Error("Selecione pelo menos 8 quadros.");
      if (m.strokes.length && m.strokes.every((s) => s.protect)) throw Error("Marque também a área de edição.");

      const selection = structuredClone(m);
      if (guides) {
        selection.margin = selection.feather = 0;
        if (m.frames % 8 > 1) throw Error("Escolha um guia de 8n ou 8n+1 quadros.");
        Object.assign(selection, { usage: "guide", guides: controls.value });
      }
      return selection;
    }
    function attach() {
      const selection = freeze();
      pending = { selection, revision };
      chip.hidden = false;
      chip.replaceChildren(
        button(
          "▧  " +
            item.title +
            " · v" +
            item.version +
            (video ? " · " + m.start + "–" + (m.start + m.frames - 1) : "") +
            " · " +
            (selection.guides || m.strokes.length + " marcas"),
          () => {
            root.hidden = false;
            open();
          },
        ),
        button("×", () => {
          pending = null;
          chip.hidden = true;
          chip.replaceChildren();
        }),
      );
      feedback.textContent = "Seleção congelada para o próximo envio. Para atualizar, anexe de novo.";
      prompt.focus();
    }
    // A mask holds its first and last keys beyond their time. Require review
    // at either untracked edge instead of silently extending a moving object.
    function reviewEdges(stroke) {
      if (!video || stroke.keys.length < 2) return false;
      const a = stroke.keys[0].at,
        b = stroke.keys.at(-1).at;
      if (a > m.start) markers.add(a - 1);
      if (b < m.start + m.frames - 1) markers.add(b + 1);
      refreshIssues();
      return a > m.start || b < m.start + m.frames - 1;
    }
    async function segment(direction = 0) {
      const stroke = m.strokes[active];
      if (tracking || drag || stroke?.tool !== "box" || stroke.keys.length !== 1)
        throw Error("Desenhe uma caixa em torno de um objeto, com uma pequena borda de fundo.");
      if (frame < m.start || frame >= m.start + m.frames) throw Error("Posicione o cursor dentro do trecho.");
      pause();
      const begin = frame,
        index = active,
        version = ++trackVersion;
      const until = Math.max(m.start, Math.min(m.start + m.frames - 1, begin + direction * 23));
      tracking = true;
      feedback.textContent = "Separando o objeto do fundo localmente…";
      try {
        const result = await rpc("editor-contour", {
          thread,
          id: m.id,
          revision: m.revision,
          hash: m.hash,
          width,
          height,
          box: stroke.keys[0].points,
          at: begin,
          until,
        });
        if (closed || version !== trackVersion) return;
        if (!result.keys.length) throw Error(result.detail || "Refaça a caixa em torno do objeto.");
        tracking = false;
        const before = revision;
        modify(() => {
          active = index;
          m.strokes[index] = { ...stroke, tool: "lasso", keys: result.keys.sort((a, b) => a.at - b.at) };
        });
        if (revision === before) return;
        const partial = reviewEdges(m.strokes[index]);
        if (result.issue !== undefined) {
          seek(result.issue);
          if (!markers.has(frame)) markIssue();
          feedback.textContent =
            "Reveja o quadro " + frame + " · " + result.detail + " Corrija a marca ou ajuste o trecho.";
        } else {
          seek(until);
          feedback.textContent = partial
            ? "O contorno cobre parte do trecho. Confira as bandeiras ou ajuste a entrada e o fim."
            : "Contorno local em " +
              result.keys.length +
              " quadro(s). Confira o resultado. Desfazer restaura a caixa.";
        }
      } finally {
        tracking = false;
      }
    }
    async function follow(direction = 1) {
      const s = m.strokes[active];
      if (!s || tracking || (direction === 1 ? frame >= m.start + m.frames - 1 : frame <= m.start))
        throw Error("Selecione uma marca com espaço na direção solicitada.");
      pause();
      const end = direction > 0 ? Math.min(m.start + m.frames - 1, frame + 24) : Math.max(m.start, frame - 24);
      const version = ++trackVersion,
        begin = frame;
      const scratch = el("canvas", { width: 192, height: Math.max(12, Math.round((height / width) * 192)) });
      const ctx = scratch.getContext("2d", { willReadFrequently: true });
      async function sample(at) {
        seek(at);
        if (media.seeking)
          await new Promise((resolve) => media.addEventListener("seeked", resolve, { once: true }));
        ctx.drawImage(media, 0, 0, scratch.width, scratch.height);
        return ctx.getImageData(0, 0, scratch.width, scratch.height).data;
      }
      let pts = interpolate(s, frame),
        at = frame;
      const stroke = structuredClone(s);
      tracking = true;
      try {
        let a = await sample(at);
        for (let i = at + direction; direction === 1 ? i <= end : i >= end; i += direction) {
          if (version !== trackVersion) return;
          if (s.keys.some((k) => k.at === i)) break;
          const b = await sample(i);
          pts = shift(a, b, scratch.width, scratch.height, pts);
          if (!pts) break;
          at = i;
          a = b;
          setKey(stroke, at, pts);
          if (Math.abs(at - begin) > 1 && (at - direction - begin) % 6 !== 0)
            stroke.keys = stroke.keys.filter((k) => k.at !== at - direction);
        }
        if (closed || version !== trackVersion) return;
        tracking = false;
        if (JSON.stringify(stroke.keys) !== JSON.stringify(s.keys))
          modify(() => {
            m.strokes[active] = stroke;
          });
        const partial = reviewEdges(m.strokes[active]);
        if (at !== end && !s.keys.some((k) => k.at === at + direction)) {
          frame = at + direction;
          if (!markers.has(frame)) markIssue();
          feedback.textContent =
            "Rastreamento interrompido por baixa confiança no quadro " + frame + ". Confira o marcador e corrija.";
          seek(frame);
          return;
        }
        seek(at);
        feedback.textContent = partial
          ? "Falta conferir a área fora do acompanhamento. Revise as bandeiras."
          : "Estimativa local até " + at + ". Confira o trecho e corrija com Mover marca.";
      } finally {
        tracking = false;
      }
    }
    const markers = new Set();
    function timeline() {
      const panel = el("div", { className: "ve-section" });
      const ruler = el("div", { className: "ve-ruler" });
      const rail = markerTrack;
      rail.append(el("div"));
      const unit = choose({ 1: "1×", 2: "2×", 4: "4×", 8: "8×" });
      const scroll = el("div", { className: "ve-scroll" });
      unit.onchange = () => {
        ruler.style.width = +unit.value * 100 + "%";
        scroll.scrollLeft = (frame / (total - 1)) * scroll.scrollWidth - scroll.clientWidth / 2;
      };
      ruler.append(head, rail);
      scroll.append(ruler);
      panel.append(
        line(play, unit),
        scroll,
        line(
          status,
          button("−1", () => {
            pause();
            seek(frame - 1);
          }),
          button("+1", () => {
            pause();
            seek(frame + 1);
          }),
        ),
        line(
          label("Entrada", from),
          button("Marcar início", () => {
            from.value = frame;
            trim();
          }),
          label("Fim incluso", to),
          button("Marcar fim", () => {
            to.value = frame;
            trim();
          }),
        ),
        note,
        track,
      );
      return panel;
    }
    const slider = range(0, 100, 50);
    const compare = line();
    const view = choose({ split: "Divisão", original: "Original", preview: "Resultado", diff: "Diferença RGB" });
    function clearComparison() {
      if (compared) {
        URL.revokeObjectURL(compared.src);
        compared.remove();
        compared = null;
      }
      compare.replaceChildren();
      show.checked = true;
      paintMask();
    }
    async function compareTo(id) {
      const result = await rpc("inspect", { id });
      if (closed) return;
      if (
        result.kind !== item.kind ||
        !editable(result) ||
        (result.request?.selection && result.request.selection.id !== item.id)
      )
        throw Error("Compare a versão com a origem correta.");
      const other = await preview(result, false, owned);
      if (video) {
        other.preload = "auto";
        if (other.readyState < 1)
          await new Promise((resolve, reject) => {
            other.onloadedmetadata = resolve;
            other.onerror = () => reject(Error("O formato da versão não pôde ser exibido."));
          });
        if (
          Math.round(other.duration * 24) !== total ||
          other.videoWidth !== width ||
          other.videoHeight !== height
        ) {
          URL.revokeObjectURL(other.src);
          throw Error("Compare somente versões na mesma resolução e duração.");
        }
      } else {
        await other.decode();
        if (other.naturalWidth !== width || other.naturalHeight !== height) {
          URL.revokeObjectURL(other.src);
          throw Error("Escolha uma versão com as dimensões da origem.");
        }
      }
      if (closed) {
        URL.revokeObjectURL(other.src);
        return;
      }
      if (compared) URL.revokeObjectURL(compared.src);
      compared?.remove();
      compared = other;
      other.className = "ve-after";
      other.controls = false;
      other.muted = true;
      if (video) other.currentTime = (frame + 0.25) / 24;
      stage.insertBefore(other, mask);
      body.scrollTop = 0;
      show.checked = false;
      paintMask();
      const updateComparison = () => {
        const mode = view.value;
        slider.hidden = mode !== "split";
        other.classList.toggle("ve-diff", mode === "diff");
        other.style.clipPath =
          "inset(0 0 0 " + (mode === "original" ? 100 : mode === "split" ? slider.value : 0) + "%)";
      };
      slider.oninput = view.onchange = updateComparison;
      updateComparison();
      compare.replaceChildren(
        view,
        slider,
        button("×", () => {
          clearComparison();
          resultActions.replaceChildren();
        }),
      );
      const afterReview = (state) => {
        if (state === "accepted") {
          resultActions.replaceChildren(
            button("Editar versão aceita", () => {
              clearMarks();
              return load(result.id);
            }),
          );
          feedback.textContent = "Versão aceita no acervo.";
        } else {
          clearComparison();
          resultActions.replaceChildren();
          feedback.textContent = "Prévia retirada do visor.";
        }
      };
      resultActions.replaceChildren(
        el("strong", { textContent: result.title + " · v" + result.version }),
        line(
          button("Editar esta versão", () => load(result.id)),
          ...states([result], afterReview),
        ),
      );
      feedback.textContent = "Compare antes de aceitar. A versão original está preservada.";
    }
    function notify(result) {
      if (pending) return;
      chip.hidden = false;
      chip.replaceChildren(
        button("Comparar · " + result.title, () => {
          root.hidden = false;
          open();
          return compareTo(result.id);
        }),
        button("×", () => {
          chip.hidden = true;
          chip.replaceChildren();
        }),
      );
    }
    function offer(result) {
      if (result.kind !== item.kind || !result.inputs?.includes(item.id)) {
        resultActions.replaceChildren(button("Abrir · " + result.title, () => load(result.id)));
        return;
      }
      if (!displayed) feedback.textContent = "Resultado disponível para comparar.";
      resultActions.replaceChildren(
        button("Comparar · " + result.title, () => compareTo(result.id), "art-main"),
        button("Abrir versão", () => load(result.id)),
      );
    }
    async function render() {
      if (controls.value !== "edit") throw Error("Prepare o guia pelo chat.");
      const selection = freeze(),
        operation = effects.value,
        text = instruction.value.trim();
      if (
        !selection.strokes.length &&
        !confirm("Refazer todos os pixels do trecho? Para limitar a edição, cancele e marque a área.")
      )
        return;
      if (!["erase", "light"].includes(operation) && !text) throw Error("Descreva o resultado da geração.");
      if (
        operation === "retake" &&
        (total < 25 || width % 64 || height % 64 || Math.min(width, height) < 128 || width * height > 901120)
      )
        throw Error(
          "Retake exige 25 quadros na origem e lados múltiplos de 64, mínimo de 128 e até 901.120 pixels. Ajuste a entrega antes de marcar.",
        );
      if (busy) return;
      busy = true;
      pause();
      const frozenRevision = revision;
      const preset = effects.value;

      try {
        const job = await rpc("editor-preview", {
          thread,
          selection,
          operation,
          prompt: ["light", "erase"].includes(operation) ? "" : text,
          op: crypto.randomUUID(),
          ...(operation === "light" ? { gain: +gain.value } : {}),
        });
        if (closed) return;
        const stop = button("Cancelar prévia", () => rpc("cancel", { id: job.id }));
        resultActions.replaceChildren(stop);
        const again = () => {
          timer = setTimeout(wrap(poll), 1500);
        };
        async function poll() {
          let j;
          try {
            j = (await rpc("jobs")).find((j) => j.id === job.id);
          } catch (e) {
            if (closed) return;
            feedback.textContent = "Aguardando o motor local. Consultando a mesma prévia…";
            again();
            return;
          }
          if (closed) return;
          feedback.textContent = j?.detail || "Consulte Pedidos na galeria.";
          if (j && ["waiting", "working"].includes(j.status)) {
            timer = setTimeout(wrap(poll), 1200);
            return;
          }
          busy = false;
          resultActions.replaceChildren();
          refresh();
          if (j?.status === "complete") {
            await compareTo(j.items.at(-1));
            if (frozenRevision !== revision || preset !== effects.value)
              feedback.textContent = "A prévia utiliza as marcas congeladas ao iniciar. O rascunho atual mudou.";
          }
        }
        await poll();
      } catch (e) {
        busy = false;
        throw e;
      }
    }
    function explain() {
      const step = effects.value;
      help.textContent = {
        retake: "LTX regenera o trecho. Com marcas, a composição local conserva o exterior. Até 96 quadros.",
        light: "Ganho de luminância na máscara · " + gain.value + "×",
        erase: "Preenchimento local quadro a quadro. Confira possíveis oscilações.",
        sd: "Geração local SD com máscara. Compare bordas e textura.",
        flux: "FLUX altera a referência e o editor recompõe a região marcada.",
        qwen: "Qwen edita a imagem com máscara local.",
      }[step];
      if (video && step === "retake" && !m.strokes.length)
        help.textContent += " Sem máscara, todo o quadro dentro do trecho pode mudar.";
      instruction.hidden = ["erase", "light"].includes(step);
      gain.hidden = step !== "light";
    }
    gain.oninput = effects.onchange = explain;
    stage.style.aspectRatio = width + " / " + height;
    stage.append(media, mask);
    paint.append(
      line(tool, layer, label("Raio / tolerância", radius)),
      line(
        button("Desfazer", () => restore(past, future)),
        button("Refazer", () => restore(future, past)),
        button("Limpar", () =>
          modify(() => {
            m.strokes = [];
            m.feather = m.margin = 0;
            m.invert = false;
          }),
        ),
        label("Marcas", show),
      ),
      line(
        layers,
        button("Remover marca", () => modify(() => m.strokes.splice(active, 1))),
        label("Inverter", invert),
      ),
      line(label("Margem (px)", margin), label("Suavizar (px)", feather), button("Conferir máscara", revealMask)),
      inspectMask,
      el("small", {
        textContent: "Azul altera · laranja protege. Contornos indicativos. A proteção prevalece após os ajustes.",
      }),
    );
    paint.append(
      line(
        button("Segmentar caixa", () => segment()),
        ...(video ? [button("← Segmentar 24", () => segment(-1)), button("Segmentar 24 →", () => segment(1))] : []),
      ),
      el("small", {
        textContent:
          "Desenhe uma caixa com uma borda de fundo. A segmentação cria um laço editável. Fora das chaves, o contorno fica parado. Revise o trecho.",
      }),
    );
    if (video)
      paint.append(
        line(
          button("Mover no quadro", () => {
            tool.value = "move";
          }),
          button("← Seguir 24", () => follow(-1)),
          button("Seguir 24 →", () => follow(1)),
          button("Excluir chave", () => {
            const s = m.strokes[active];
            if (s?.keys.length > 1)
              modify(() => {
                s.keys = s.keys.filter((k) => k.at !== frame);
              });
          }),
        ),
        el("small", { textContent: "A posição entre marcas é interpolada. Revise o acompanhamento no trecho." }),
      );
    operations.append(
      line(effects, gain),
      help,
      instruction,
      button("Renderizar prévia local", render, "art-main"),
    );
    const dismiss = () => {
      pause();
      root.hidden = true;
      refresh();
    };
    const title = line(name, button("Galeria", dismiss), button("Fechar", leave));
    const actions = line(
      button("Anexar ao chat", attach, "art-main"),
      button("Retirar seleção", () => {
        pending = null;
        chip.hidden = true;
        chip.replaceChildren();
        feedback.textContent = "Seleção removida do chat.";
      }),
    );
    const body = el("div", { className: "ve-body" });
    const zoom = choose({ fit: "Ajustar", one: "1:1", two: "2×", four: "4×" });
    const viewport = el("div", { className: "ve-viewport" });
    const opacity = range(0, 100, 82);
    opacity.oninput = () => {
      mask.style.opacity = String(opacity.value / 100);
    };
    zoom.onchange = () => {
      stage.style.width = zoom.value === "fit" ? "100%" : width * { one: 1, two: 2, four: 4 }[zoom.value] + "px";
      stage.style.maxWidth = zoom.value === "fit" ? "min(100%," + (36 * width) / height + "cqh)" : "none";
    };
    const problems = el("div", { className: "ve-keys" });
    function markIssue() {
      if (markers.has(frame)) markers.delete(frame);
      else markers.add(frame);
      refreshIssues();
    }
    function refreshIssues() {
      problems.replaceChildren(
        ...[...markers]
          .sort((x, y) => x - y)
          .map((n) =>
            button("⚑ " + n, () => {
              pause();
              seek(n);
            }),
          ),
      );
    }
    const mute = button("Ouvir original", () => {
      media.muted = !media.muted;
      mute.textContent = media.muted ? "Ouvir original" : "Silenciar";
    });
    viewport.append(stage);
    zoom.onchange();
    opacity.oninput();
    const clearMarks = () => {
      pending = null;
      chip.hidden = true;
      chip.replaceChildren();
    };
    if (item.request?.selection && !saved) {
      const savedSelection = item.request.selection;
      resultActions.append(
        button("Reabrir marcas da edição", () => load(savedSelection.id, savedSelection, item.id)),
      );
    }
    body.append(
      compare,
      line(zoom, label("Opacidade", opacity), ...(video ? [mute, button("⚑ Marcar falha", markIssue)] : [])),
      problems,
    );
    if (video) body.append(timeline());
    const extra = el("details"),
      post = el("summary", { textContent: "Outras operações pelo chat" });
    const routes = video
      ? {
          extend: "Estender a tomada mantendo o movimento no fim",
          control: "Usar a estrutura deste trecho como guia de uma nova tomada",
          anchor: "Extrair o quadro atual para editar como imagem",
          overlay: "Compor uma substituição da galeria dentro das marcas",
          audio: "Editar o som e preservar a imagem",
          delivery: "Preparar a entrega",
        }
      : {
          mask: "Substituir uma região preservando o exterior",
          camera: "Animar esta imagem",
          arrival: "Usar como quadro de chegada",
        };
    const direction = choose(routes);
    const prepare = button("Preparar no chat", async () => {
      const route = direction.value;
      if (route === "anchor") {
        pause();
        if (tracking || busy || pending || drag || controls.value !== "edit")
          throw Error("Conclua a operação e retire o anexo antes de extrair.");
        const at = frame;
        if (m.strokes.length && (at < m.start || at >= m.start + m.frames))
          throw Error("Escolha um quadro dentro da seleção.");
        const marks = m.strokes.map((s) => ({ ...s, keys: [{ at: 0, points: interpolate(s, at) }] }));
        const transfer = marks.length && at >= m.start && at < m.start + m.frames;

        const still = await rpc("editor-frame", { id: item.id, thread, revision: item.revision, at });
        if (closed) return;
        await refresh();
        const image = await rpc("inspect", { id: still.id });
        if (closed) return;
        await load(
          image.id,
          transfer
            ? {
                ...m,
                id: image.id,
                hash: image.hash,
                revision: image.revision,
                start: 0,
                frames: 1,
                strokes: marks,
              }
            : undefined,
          undefined,
          true,
        );
        return;
      }
      if (route === "control") {
        feedback.textContent = "Escolha um guia acima e anexe o trecho.";
        return;
      }
      if (["mask", "overlay"].includes(route)) attach();
      else {
        if (pending || m.strokes.length)
          throw Error("Remova a seleção ou abra outra versão antes de usar a origem integral.");
        await rpc("attach", { id: item.id, thread });
      }
      const text = routes[route] + ". ";
      prompt.setRangeText(text, prompt.selectionStart, prompt.selectionEnd, "end");
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
      prompt.focus();
    });
    direction.onchange = () => {
      prepare.textContent = direction.value === "anchor" ? "Extrair e abrir" : "Preparar no chat";
    };
    extra.append(
      post,
      line(direction, prepare),
      el("small", { textContent: "Revise a proposta no chat. Uma marca só acompanha o envio quando anexada." }),
    );
    body.append(extra);
    body.append(
      line(controls, el("small", { textContent: width + " × " + height })),
      paint,
      operations,
      resultActions,
    );
    root.replaceChildren(title, viewport, body, feedback, actions);
    if (saved && video) seek(m.start);
    sync();
    explain();
    return {
      id: item.id,
      media,
      dirty,
      pause,
      dispose,
      offer,
      compareTo,
      notify,
      selection: () => pending?.selection,
      sent: (s) => {
        if (s && pending?.selection === s) {
          pending = null;
          chip.hidden = true;
          chip.replaceChildren();
          feedback.textContent = "Seleção enviada. Anexe novamente para outro pedido.";
        }
      },
    };
  }
  return { load, reset, visible, offer, selection: () => current?.selection(), sent: (s) => current?.sent(s) };
}
