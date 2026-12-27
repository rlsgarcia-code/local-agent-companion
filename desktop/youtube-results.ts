// Only public metadata from a rendered results page crosses back to the host.
export type VideoReference = { id: string; title: string; artist?: string; duration?: string };
export function resultsURL(query: string) {
  const value = query.trim();
  if (!value || value.length > 240 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value))
    throw Error("Digite uma pesquisa pública em uma linha.");
  return "https://www.youtube.com/results?" + new URLSearchParams({ search_query: value });
}

export function searchResource(url: string, type: string, target: string) {
  if (type === "mainFrame") return url === target;
  if (!["script", "stylesheet", "xhr", "font"].includes(type)) return false;
  try {
    const u = new URL(url);
    return u.origin === "https://www.youtube.com" && !u.username && !u.password &&
      !u.pathname.includes("videoplayback") && !u.pathname.startsWith("/youtubei/v1/player");
  } catch { return false; }
}

export function references(rows: unknown): VideoReference[] {
  const byId = new Map<string, VideoReference>();
  const clean = (s: unknown) => typeof s === "string" ?
    s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0,120) : "";
  if (!Array.isArray(rows)) return [];
  for (const row of rows.slice(0, 80)) {
    if (typeof row?.href !== "string" || row.href.length > 2048) continue;
    let url: URL;
    try { url = new URL(row.href, "https://www.youtube.com"); } catch { continue; }
    if (url.origin !== "https://www.youtube.com" || url.username || url.password) continue;
    const id = url.pathname === "/watch" ? url.searchParams.get("v") : /^\/shorts\/([\w-]{11})$/.exec(url.pathname)?.[1];
    const title = clean(row.title);
    if (!id || !/^[\w-]{11}$/.test(id) || !title || byId.has(id)) continue;
    // Some cards repeat the same visible and accessibility label.
    const duration = clean(row.duration).replace(/^(.+?:[0-5]\d)\s*\1$/, "$1");
    byId.set(id, {id, title, artist: clean(row.artist) || undefined,
      duration: /^(?:\d+:[0-5]\d|\d{1,3}):[0-5]\d$/.test(duration) ? duration : undefined });
  }
  return [...byId.values()];
}

// Static code evaluated in an isolated world. Never interpolate a query or page data.
export const readResults = `(() => {
  const rows = [];
  const visible = el => !!el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  for (const card of document.querySelectorAll('ytd-video-renderer, yt-lockup-view-model, ytm-video-with-context-renderer')) {
    if (rows.length >= 80) break;
    if (card.closest('ytd-ad-slot-renderer,ytd-promoted-video-renderer,ytd-promoted-sparkles-web-renderer')) continue;
    const link = card.querySelector('a#video-title, h3 a[href*="/watch?"], a.yt-lockup-metadata-view-model__title, a[href^="/shorts/"]');
    if (!visible(link)) continue;
    const artist = card.querySelector('ytd-channel-name a, a[href^="/@"], a[href^="/channel/"]');
    const duration = card.querySelector('ytd-thumbnail-overlay-time-status-renderer, .yt-badge-shape__text');
    rows.push({href: link.href.slice(0,2049), title: (link.innerText || link.title || '').trim().slice(0,180),
      artist: artist?.innerText?.trim().slice(0,150), duration: duration?.innerText?.trim().slice(0,18)});
  }
  return { rows, empty: visible(document.querySelector('ytd-search ytd-background-promo-renderer')),
    blocked: !!document.querySelector('form[action*="/sorry/"], #captcha, iframe[src*="recaptcha"], ytd-consent-bump-v2-lightbox') };
})()`;

// Only transport failures from loading a read-only public page qualify.
// No matching on the displayed error message, URL or user input.
export function transientNavigationFailure(error: unknown): boolean {
  const code = (error as {code?: unknown} | null)?.code;
  return code === "ERR_CONNECTION_RESET" || code === "ERR_NETWORK_CHANGED" ||
    code === "ERR_TIMED_OUT" || code === "ERR_CONNECTION_TIMED_OUT";
}

// Electron errors also include the full URL and search terms. Retain only the network code.
export function navigationFailure(error: unknown): string {
  const info = error as { code?: unknown; errno?: unknown } | undefined;
  if (typeof info?.code === "string" && /^ERR_[A-Z0-9_]{1,64}$/.test(info.code)) return info.code;
  if (typeof info?.errno === "number" && Number.isSafeInteger(info.errno)) return "Chromium " + info.errno;
  return "Confira a conexão ou restrições de acesso.";
}
