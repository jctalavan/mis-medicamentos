import { describe, expect, it } from "vitest";
import { decodificarEntidades, htmlATexto, trocear } from "@/lib/cima/texto";

// HTML de los documentos de CIMA → texto plano (lib/cima/texto.ts).

describe("decodificarEntidades", () => {
  it("decodifica entidades con nombre, decimales y hexadecimales", () => {
    expect(
      decodificarEntidades("m&aacute;s &#241; &#xF3; &lt;5&gt; &euro;"),
    ).toBe("más ñ ó <5> €");
  });

  it("deja tal cual las desconocidas o inválidas", () => {
    expect(decodificarEntidades("&inventada; &#0; a &b")).toBe(
      "&inventada; &#0; a &b",
    );
  });
});

describe("htmlATexto", () => {
  it("un párrafo por línea, sin líneas vacías", () => {
    expect(
      htmlATexto("<p>Uno</p>\n<p>&nbsp;</p><p></p><div>Dos<br>Tres</div>"),
    ).toBe("Uno\nDos\nTres");
  });

  it("listas con guion", () => {
    expect(
      htmlATexto("<ul><li>uno</li><li><p>dos</p></li><li></li></ul>"),
    ).toBe("- uno\n- dos");
  });

  it("celdas de tabla separadas por |", () => {
    expect(
      htmlATexto(
        "<table><tr><th>Edad</th><th>Dosis</th></tr><tr><td>Adultos</td><td>600 mg</td></tr></table>",
      ),
    ).toBe("Edad | Dosis\nAdultos | 600 mg");
  });

  it("quita scripts, estilos y espacios de sobra", () => {
    expect(
      htmlATexto(
        "<style>p{}</style><script>alert(1)</script><p>  Hola \t  <b>mundo</b>  </p>",
      ),
    ).toBe("Hola mundo");
  });
});

describe("trocear", () => {
  it("no parte un texto corto", () => {
    expect(trocear("hola", 10)).toEqual(["hola"]);
    expect(trocear("", 10)).toEqual([]);
  });

  it("corta por saltos de línea", () => {
    expect(trocear("aaaa\nbbbb\ncccc", 10)).toEqual(["aaaa\nbbbb", "cccc"]);
  });

  it("si no hay salto de línea cerca, corta por un espacio", () => {
    expect(trocear("aaa bbb ccc ddd", 8)).toEqual(["aaa bbb", "ccc ddd"]);
  });

  it("si no hay dónde cortar, corta en el máximo", () => {
    expect(trocear("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });
});
