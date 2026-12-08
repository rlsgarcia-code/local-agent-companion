import assert from "node:assert/strict";
import test from "node:test";
import { renderMessageMarkdown } from "../desktop/renderer/message-markdown";

test("formats an answer before its final chunk, including GFM tables and open code fences", () => {
  const draft = "## Por onde começar\n\n| Componente | Arquivo |\n| --- | --- |\n| Motor | [`README.md`](README.md) |";
  assert.match(renderMessageMarkdown(draft), /<h2>Por onde começar<\/h2>[\s\S]*<th>Componente<\/th>[\s\S]*<td>Motor<\/td>/);
  assert.match(renderMessageMarkdown(draft), /data-link-target="README\.md"><code>README\.md<\/code>/);
  const code = `${draft}\n\n- **Verifique** o resultado.\n\n\`\`\`sh\nnpm test`;
  const html = renderMessageMarkdown(code);
  assert.match(html, /<li><strong>Verifique<\/strong> o resultado\.<\/li>/);
  assert.match(html, /<pre><code class="language-sh">npm test\n<\/code><\/pre>/);
  assert.equal(renderMessageMarkdown(code + "\n```"), html);
});

test("uses explicit app actions for local and web links and treats HTML, images and unsafe schemes as text", () => {
  const html = renderMessageMarkdown([
    "[Guia](./docs/Como%20começar.md#inicio)",
    "[Site](https://example.org/docs?a=1&b=2)",
    "[fora](../README.md) [script](javascript:alert(1)) [rede](//example.org/)",
    "[arquivo](file:///tmp/my-file) [escape](%2e%2e/private) [credenciais](https://user@example.org/)",
    "![Imagem](https://example.org/image.png) <img src=x onerror=alert(1)>",
    "<script>alert(1)</script>",
  ].join("\n\n"));
  assert.match(html, /data-link-kind="workspace" data-link-target="\.\/docs\/Como começar\.md"/);
  assert.match(html, /data-link-kind="web" data-link-target="https:\/\/example\.org\/docs\?a=1&amp;b=2"/);
  assert.equal((html.match(/data-link-target=/g) ?? []).length, 2);
  assert.doesNotMatch(html, /<(?:a|img|script)\b/);
  assert.match(html, /&lt;script&gt;/);
});
