import { expect, it } from "vite-plus/test";
import { formattedBody, markdownAllowed, markdownLinks } from "../src/google/markdown";

const markdown = (body: string) => formattedBody({ body, format: "markdown" });

it("joins the lines of a paragraph and renders lists, emphasis and links with CRLF", () => {
  const source = [
    "Hola **Martín**,",
    "",
    "Te resumo los puntos de la reunión de hoy con la directiva, que  ",
    "   quedaron pendientes antes del cierre:",
    "",
    "- Cerrar el *presupuesto*",
    "- Revisar [el informe](https://example.com/informe?a=1&b=2)",
    "  1. Ventas",
    "  2. Costos",
    "",
    "Saludos,\\",
    "Luis",
  ].join("\n");
  expect(markdown(source)).toEqual({
    html: [
      "<p>Hola <strong>Martín</strong>,</p>",
      "<p>Te resumo los puntos de la reunión de hoy con la directiva, que  ",
      "   quedaron pendientes antes del cierre:</p>",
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
    ].join("\r\n"),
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
    ].join("\r\n"),
  });
});

it("keeps a plain body unchanged and adds no HTML", () => {
  expect(formattedBody({ body: "**a**\n- b" })).toEqual({ body: "**a**\n- b" });
  expect(formattedBody({ body: "**a**\n- b", format: "plain" })).toEqual({ body: "**a**\n- b" });
});

it("keeps raw HTML and other Markdown as escaped text, and image syntax as a link", () => {
  const { html } = markdown(
    '# Title\n\n<script>alert(1)</script> <img src="https://x.test/a.png"> ![i](https://x.test/i.png) &amp; `code`\n\n> quote',
  );
  expect(html).toBe(
    [
      "<p># Title</p>",
      '<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=&quot;https://x.test/a.png&quot;&gt; !<a href="https://x.test/i.png">i</a> &amp;amp; `code`</p>',
      "<p>&gt; quote</p>",
      "",
    ].join("\r\n"),
  );
  expect(html).not.toMatch(/<(?:script|img)/);
});

it("numbers ordered lists from their start and separates loose items", () => {
  expect(markdown("3. tres\n\n4. cuatro\n\n- [a@example.com](mailto:a@example.com)").body).toBe(
    "3. tres\r\n\r\n4. cuatro\r\n\r\n- a@example.com",
  );
});

it("gives the plain copy and the link list the exact address that the HTML links to", () => {
  const source = "[Agenda](https://example.org/docs/reunion%20mensual.pdf?mes=abril&amp;dia=4)";
  const href = "https://example.org/docs/reunion%20mensual.pdf?mes=abril&dia=4";
  expect(markdown(source)).toEqual({
    body: `Agenda (${href})`,
    html: `<p><a href="${href.replace("&", "&amp;")}">Agenda</a></p>\r\n`,
  });
  expect(markdownLinks(source)).toEqual([{ label: "Agenda", href }]);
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
  expect(markdownAllowed(source)).toBe(allowed);
});

const nested = (depth: number) =>
  Array.from({ length: depth }, (_, i) => `${"  ".repeat(i)}- Nivel ${i + 1}`).join("\n") +
  "\n\nCierre";

it("refuses lists nested deeper than the parser keeps whole", () => {
  expect(markdownAllowed(nested(5))).toBe(true);
  expect(markdown(nested(5)).body).toMatch(/- Nivel 5\r\n\r\nCierre$/);
  expect(markdownAllowed(nested(6))).toBe(false);
  expect(markdownAllowed(nested(10))).toBe(false);
});
