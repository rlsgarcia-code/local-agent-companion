const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const time = (s) => {
  s = Math.max(0, Math.floor(s));
  return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + pad(Math.floor(s / 60) % 60) + ":" + pad(s % 60);
};
let state,
  lastVolume = 100,
  timer,
  signature;
const report = (error) => {
  $("error").textContent = error.message.replace(/^.*?Error: /, "");
  $("error").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("error").hidden = true), 3200);
};
const command = (name, value) => window.deck.command(name, state?.revision, value).catch(report);
function pressed(name, on) {
  $(name).setAttribute("aria-pressed", String(on));
}
function slider(name, value) {
  const input = $(name);
  if (!input.matches(":active")) input.value = value;
  input.style.setProperty("--pct", (100 * input.valueAsNumber) / Number(input.max) + "%");
}
function position(s) {
  $("clock").textContent = time(s);
  $("clock").classList.toggle("long", s >= 3600);
  slider("seek", s);
  $("seek").setAttribute("aria-valuetext", time(s));
}
window.deck.onTime((data) => {
  if (state?.revision !== data.revision) return;
  if (!state.playing && state.tracks.length) {
    $("state").textContent = data.position ? "EM PAUSA" : "PARADO";
    $("indicator").textContent = data.position ? "Ⅱ" : "■";
    $("pause").classList.toggle("active", Boolean(data.position));
  }
  $("seek").disabled = !data.duration;
  $("seek").max = data.duration || 1;
  $("duration").textContent = data.duration ? time(data.duration) : "--:--";
  position(data.position);
  const percent = Math.round(data.volume * 100);
  slider("volume", percent);
  $("level").textContent = percent + "%";
  if (percent) lastVolume = percent;
  pressed("mute", !percent);
  pressed("loop", data.loop);
});
window.deck.onState((next) => {
  const { tracks, index, playing, compact, expanded, pinned } = (state = next);
  const current = tracks[index];
  document.body.classList.toggle("compact", compact);
  document.body.classList.toggle("playing", playing);
  pressed("pin", pinned);
  pressed("compact", compact);
  $("playlist").hidden = compact || !expanded;
  $("list").setAttribute("aria-expanded", String(expanded));
  $("title").textContent = current?.title ?? "Fila vazia";
  $("title").title = $("title").textContent;
  $("artist").textContent =
    current?.artist ||
    (current ? (current.type === "video" ? "Vídeo local" : "Áudio local") : "Abra a Biblioteca para começar");
  $("state").textContent = !current
    ? "COMPANION"
    : playing
      ? "TOCANDO"
      : next.position
        ? "EM PAUSA"
        : "PARADO";
  $("indicator").textContent = playing ? "▶" : next.position ? "Ⅱ" : "■";
  $("track").textContent = current ? pad(index + 1) + " / " + pad(tracks.length) : "";
  $("count").textContent = tracks.length + (tracks.length === 1 ? " ITEM" : " ITENS");
  $("play").disabled = !current || playing;
  $("play").classList.toggle("active", playing);
  $("pause").disabled = !playing;
  $("pause").classList.toggle("active", Boolean(next.position && !playing));
  $("stop").disabled = !current;
  $("next").disabled = index + 1 >= tracks.length;
  $("prev").disabled = !current;
  position(next.position);
  const newSignature = JSON.stringify([tracks, index, playing]);
  if (newSignature !== signature) {
    signature = newSignature;
    $("tracks").replaceChildren(
      ...tracks.map((t, i) => {
        const button = document.createElement("button");
        button.title = t.title;
        button.setAttribute("aria-current", String(i === index));
        for (const [tag, text] of [
          ["span", pad(i + 1)],
          ["strong", t.title],
          ["b", i === index && playing ? "▶" : ""],
        ]) {
          const part = document.createElement(tag);
          part.textContent = text;
          button.append(part);
        }
        button.onclick = () => command("select", i);
        return button;
      }),
    );
  }
  if (expanded && !compact)
    $("tracks").querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
});
for (const name of ["close", "pin", "compact", "library", "list", "play", "pause", "stop"])
  $(name).onclick = () => command(name);
$("next").onclick = () => command("select", state.index + 1);
$("prev").onclick = () => command("select", Math.max(0, state.index - 1));
$("loop").onclick = () => command("loop", Number($("loop").getAttribute("aria-pressed") !== "true"));
$("mute").onclick = () => command("volume", $("volume").valueAsNumber ? 0 : lastVolume / 100);
$("volume").oninput = (e) => command("volume", e.target.valueAsNumber / 100);
$("seek").oninput = (e) => position(e.target.valueAsNumber);
$("seek").onchange = (e) => command("seek", e.target.valueAsNumber);
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey || !state) return;
  if (e.key === "Escape") command("close");
  else if (e.code === "Space" && e.target === document.body) {
    e.preventDefault();
    $(state.playing ? "pause" : "play").click();
  }
});
