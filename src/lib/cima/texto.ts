// Conversión del HTML de los documentos de CIMA (prospecto y ficha técnica
// por secciones) a texto plano compacto, para el servidor MCP y la API.
// Lógica pura, sin dependencias.

const ENTIDADES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  ntilde: "ñ",
  Ntilde: "Ñ",
  uuml: "ü",
  Uuml: "Ü",
  iexcl: "¡",
  iquest: "¿",
  ordf: "ª",
  ordm: "º",
  deg: "°",
  micro: "µ",
  middot: "·",
  laquo: "«",
  raquo: "»",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  bull: "•",
  le: "≤",
  ge: "≥",
  plusmn: "±",
  times: "×",
  reg: "®",
  copy: "©",
  trade: "™",
  euro: "€",
};

export function decodificarEntidades(texto: string): string {
  return texto.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (entidad, cuerpo: string) => {
      if (cuerpo[0] === "#") {
        const codigo =
          cuerpo[1] === "x" || cuerpo[1] === "X"
            ? parseInt(cuerpo.slice(2), 16)
            : parseInt(cuerpo.slice(1), 10);
        return Number.isFinite(codigo) && codigo > 0 && codigo <= 0x10ffff
          ? String.fromCodePoint(codigo)
          : entidad;
      }
      return ENTIDADES[cuerpo] ?? entidad;
    },
  );
}

/**
 * HTML → texto: un párrafo por línea, listas con "- ", celdas de tabla
 * separadas por " | " y sin líneas vacías (el HTML de CIMA usa párrafos
 * vacíos como espaciado).
 */
export function htmlATexto(html: string): string {
  const texto = html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<\/t[dh]>/gi, " | ")
    .replace(/<\/(p|div|h\d|tr|li|ul|ol|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]*\r?\n[ \t]*/g, "\n");

  return decodificarEntidades(texto)
    .replace(/[ \t   ]+/g, " ")
    .split("\n")
    .map((linea) => linea.replace(/(\s*\|\s*)+$/, "").trim())
    .filter((linea) => linea && linea !== "-")
    .join("\n");
}

/**
 * Parte un texto largo en trozos de como mucho `max` caracteres, cortando
 * por saltos de línea siempre que se pueda.
 */
export function trocear(texto: string, max: number): string[] {
  const partes: string[] = [];
  let resto = texto;
  while (resto.length > max) {
    let corte = resto.lastIndexOf("\n", max);
    if (corte < max / 2) corte = resto.lastIndexOf(" ", max);
    if (corte <= 0) corte = max;
    partes.push(resto.slice(0, corte).trim());
    resto = resto.slice(corte).trim();
  }
  if (resto) partes.push(resto);
  return partes;
}
