import { Marked, Renderer } from "marked";

const markdown = new Marked({
  gfm: true,
  renderer: {
    // Model output is untrusted. Only Markdown-generated elements enter the DOM.
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text),
    link({ href, tokens }) {
      const label = this.parser.parseInline(tokens);
      const target = messageLinkTarget(href);
      if (!target) return label;
      return `<button type="button" class="message-link" data-link-kind="${target.kind}" data-link-target="${escapeHtml(target.value)}">${label}</button>`;
    },
    table(token) {
      return `<div class="message-table" tabindex="0" role="region" aria-label="Tabela da resposta">${Renderer.prototype.table.call(this, token)}</div>`;
    },
  },
});

function messageLinkTarget(value: string): { kind: "web" | "workspace"; value: string } | undefined {
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password)
        return { kind: "web", value: url.href };
    } catch { return undefined; }
    return undefined;
  }
  try {
    // Anchors describe positions within the file. The native opener uses the file path.
    const file = decodeURIComponent(value.split(/[?#]/, 1)[0] ?? "");
    if (file && !/[:\\\u0000-\u001f\u007f]/.test(file) && !file.startsWith("/") && !file.endsWith("/") &&
        !file.split("/").includes("..") && file !== ".")
      return { kind: "workspace", value: file };
  } catch { return undefined; }
  return undefined;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]!);
}

export function renderMessageMarkdown(text: string): string {
  return markdown.parse(text, { async: false });
}

/** Preserve existing blocks when the streamed text only extends the end. */
export function updateMarkdownContent(container: HTMLElement, text: string): void {
  const template = document.createElement("template");
  try {
    template.innerHTML = renderMessageMarkdown(text);
  } catch {
    container.textContent = text;
    return;
  }
  reconcileChildren(container, template.content);
}

function reconcileChildren(container: Node, source: Node): void {
  let current = container.firstChild;
  for (const next of Array.from(source.childNodes)) {
    if (!current) {
      container.appendChild(next);
      continue;
    }
    const following = current.nextSibling;
    if (!current.isEqualNode(next)) {
      if (current instanceof Element && next instanceof Element && current.matches(".message-table") && next.matches(".message-table")) {
        reconcileChildren(current, next);
      } else {
        container.replaceChild(next, current);
      }
    }
    current = following;
  }
  while (current) {
    const following = current.nextSibling;
    container.removeChild(current);
    current = following;
  }
}
