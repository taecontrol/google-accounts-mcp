import { expect, it } from "vite-plus/test";
import { markdownBody, markdownLinksAllowed } from "../src/google/markdown";

it("joins the lines of a paragraph and renders lists, emphasis and links", () => {
  const source = [
    "Hola **Martín**,",
    "",
    "Te resumo los puntos de la reunión de hoy con la directiva, que",
    "quedaron pendientes antes del cierre:",
    "",
    "- Cerrar el *presupuesto*",
    "- Revisar [el informe](https://example.com/informe?a=1&b=2)",
    "  1. Ventas",
    "  2. Costos",
    "",
    "Saludos,\\",
    "Luis",
  ].join("\n");
  expect(markdownBody(source)).toEqual({
    html: [
      "<p>Hola <strong>Martín</strong>,</p>",
      "<p>Te resumo los puntos de la reunión de hoy con la directiva, que",
      "quedaron pendientes antes del cierre:</p>",
      "<ul>",
      "<li>Cerrar el <em>presupuesto</em></li>",
      '<li>Revisar <a href="https://example.com/informe?a=1&amp;b=2">el informe</a>',
      "<ol>",
      "<li>Ventas</li>",
      "<li>Costos</li>",
      "</ol>",
      "</li>",
      "</ul>",
      "<p>Saludos,<br>",
      "Luis</p>",
      "",
    ].join("\n"),
    body: [
      "Hola Martín,",
      "",
      "Te resumo los puntos de la reunión de hoy con la directiva, que quedaron pendientes antes del cierre:",
      "",
      "- Cerrar el presupuesto",
      "- Revisar el informe (https://example.com/informe?a=1&b=2)",
      "  1. Ventas",
      "  2. Costos",
      "",
      "Saludos,",
      "Luis",
    ].join("\n"),
  });
});

it("keeps raw HTML, images and other Markdown as escaped text", () => {
  const { html } = markdownBody(
    '# Title\n\n<script>alert(1)</script> <img src="https://x.test/a.png"> ![i](https://x.test/i.png) &amp; `code`\n\n> quote',
  );
  expect(html).toBe(
    [
      "<p># Title</p>",
      '<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=&quot;https://x.test/a.png&quot;&gt; !<a href="https://x.test/i.png">i</a> &amp;amp; `code`</p>',
      "<p>&gt; quote</p>",
      "",
    ].join("\n"),
  );
  expect(html).not.toMatch(/<(?:script|img)/);
});

it("numbers ordered lists from their start and separates loose items", () => {
  expect(markdownBody("3. tres\n\n4. cuatro\n\n- [a@example.com](mailto:a@example.com)").body).toBe(
    "3. tres\n\n4. cuatro\n\n- a@example.com",
  );
});

it.each([
  ["[x](https://example.com)", true],
  ["[x](MAILTO:a@example.com)", true],
  ["plain https://example.com", true],
  ["[x](http://example.com)", false],
  ["[x](javascript:alert(1))", false],
  ["[x](/relative)", false],
  ["[x](data:text/html,hi)", false],
  ["- [x](ftp://example.com)", false],
])("allows %s: %s", (source, allowed) => {
  expect(markdownLinksAllowed(source)).toBe(allowed);
});
