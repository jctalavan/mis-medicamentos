// Lectura del Código Nacional (C.N.) de un medicamento a partir de lo que
// venga de la caja, escrito a mano o leído con un escáner:
//
// - C.N. de 6 dígitos: "712729".
// - C.N. con el dígito de control (7 dígitos), con o sin separador ni
//   prefijo: "7127291", "712729.1", "C.N. 712729-1".
// - Código de barras EAN-13 (NTIN): "8470007127291" = prefijo 847000 de
//   Farmaindustria + C.N. + dígito de control.
// - El mismo NTIN como GTIN-14: "08470007127291".
// - Contenido del DataMatrix (GS1): "(01)08470007127291(17)271231(10)L123"
//   o la cadena en bruto del escáner, con separadores GS
//   ("01084700071272911727123110L123<GS>21ABC"), y también con el prefijo
//   de simbología (]d2). Si el producto se identifica con un GTIN
//   extranjero, el C.N. va en el identificador 712 (NHRN de España).
// - GS1 Digital Link: "https://id.gs1.org/01/08470007127291/10/L123?17=271231".
//
// Del DataMatrix también se sacan la caducidad (17), el lote (10) y el
// número de serie (21).
//
// El dígito de control del C.N. es el del EAN-13 completo (847000 + C.N.):
// el C.N. de 7 dígitos impreso en la caja son las 7 últimas cifras del
// código de barras.
//
// Es lógica pura, sin dependencias: se usa tanto en el servidor como en el
// formulario web.

export type OrigenCodigo =
  "cn" | "cn_con_control" | "ean13" | "gtin14" | "datamatrix";

export interface CodigoLeido {
  /** Código Nacional, 6 dígitos sin el de control. */
  cn: string;
  origen: OrigenCodigo;
  /** Caducidad (AAAA-MM-DD), solo si venía en el DataMatrix. */
  caducidad?: string;
  /** Lote, solo si venía en el DataMatrix. */
  lote?: string;
  /** Número de serie del envase, solo si venía en el DataMatrix. */
  serie?: string;
}

export type ResultadoCodigo =
  { ok: true; codigo: CodigoLeido } | { ok: false; error: string };

const PREFIJO_NTIN = "847000";

const FORMATOS =
  "Formatos admitidos: C.N. de 6 dígitos (712729), C.N. con dígito de control (712729.1), " +
  "código de barras EAN-13 (8470007127291) o el contenido del DataMatrix.";

/** Dígito de control GS1 (EAN-13, GTIN-14…) de los dígitos dados. */
export function digitoControlGs1(digitos: string): number {
  let suma = 0;
  for (let i = 0; i < digitos.length; i++) {
    // Desde la derecha, pesos 3, 1, 3, 1…
    const peso = (digitos.length - i) % 2 === 1 ? 3 : 1;
    suma += Number(digitos[i]) * peso;
  }
  return (10 - (suma % 10)) % 10;
}

/** Dígito de control del C.N. (el del NTIN 847000 + C.N.). */
export function digitoControlCn(cn: string): number {
  return digitoControlGs1(PREFIJO_NTIN + cn);
}

function controlCorrecto(conControl: string): boolean {
  const cuerpo = conControl.slice(0, -1);
  return digitoControlGs1(cuerpo) === Number(conControl.slice(-1));
}

const error = (mensaje: string): ResultadoCodigo => ({
  ok: false,
  error: mensaje,
});

/** C.N. a partir de un GTIN-14 o EAN-13 (con su dígito de control). */
function cnDeGtin(gtin: string): ResultadoCodigo | null {
  const ean = gtin.length === 14 && gtin.startsWith("0") ? gtin.slice(1) : gtin;
  if (ean.length !== 13 || !ean.startsWith(PREFIJO_NTIN)) return null;
  if (!controlCorrecto(ean)) {
    return error(
      `El dígito de control del código de barras ${gtin} no cuadra: revisa que esté bien copiado.`,
    );
  }
  return {
    ok: true,
    codigo: {
      cn: ean.slice(6, 12),
      origen: gtin.length === 14 ? "gtin14" : "ean13",
    },
  };
}

/** C.N. de 6 dígitos o de 7 (con el de control). */
function cnDeDigitos(d: string): ResultadoCodigo | null {
  if (d.length === 6) return { ok: true, codigo: { cn: d, origen: "cn" } };
  if (d.length === 7) {
    const cn = d.slice(0, 6);
    if (digitoControlCn(cn) !== Number(d[6])) {
      return error(
        `El dígito de control de ${cn}.${d[6]} no cuadra (debería ser ${cn}.${digitoControlCn(cn)}). ` +
          "Revisa el número o escribe solo los 6 primeros dígitos.",
      );
    }
    return { ok: true, codigo: { cn, origen: "cn_con_control" } };
  }
  return null;
}

// ─── GS1 (DataMatrix) ──────────────────────────────────────────

/** Identificadores de aplicación (AI) de longitud fija: AI → longitud del dato. */
const AI_FIJOS: Record<string, number> = {
  "00": 18,
  "01": 14,
  "02": 14,
  "11": 6,
  "12": 6,
  "13": 6,
  "15": 6,
  "16": 6,
  "17": 6,
  "20": 2,
};
/** AI de longitud variable (terminan en GS o al final). */
const AI_VARIABLES_2 = new Set([
  "10",
  "21",
  "22",
  "30",
  "37",
  "90",
  "91",
  "92",
  "93",
  "94",
  "95",
  "96",
  "97",
  "98",
  "99",
]);
const AI_VARIABLES_3 = new Set([
  "240",
  "241",
  "242",
  "250",
  "251",
  "253",
  "254",
  "710",
  "711",
  "712",
  "713",
  "714",
  "715",
]);

const GS = "\x1d";

/**
 * Separa una cadena GS1 en bruto en sus campos. Si el escáner no ha
 * conservado los separadores GS, los campos de longitud fija (01, 17) se
 * leen bien pero un lote puede "comerse" lo que va detrás.
 */
function camposGs1Bruto(cadena: string): Map<string, string> | null {
  const campos = new Map<string, string>();
  let i = 0;
  while (i < cadena.length) {
    if (cadena[i] === GS) {
      i++;
      continue;
    }
    const ai2 = cadena.slice(i, i + 2);
    const ai3 = cadena.slice(i, i + 3);
    if (ai2 in AI_FIJOS) {
      const valor = cadena.slice(i + 2, i + 2 + AI_FIJOS[ai2]);
      if (valor.length !== AI_FIJOS[ai2]) return null;
      campos.set(ai2, valor);
      i += 2 + AI_FIJOS[ai2];
    } else if (AI_VARIABLES_2.has(ai2) || AI_VARIABLES_3.has(ai3)) {
      const ai = AI_VARIABLES_2.has(ai2) ? ai2 : ai3;
      const fin = cadena.indexOf(GS, i + ai.length);
      const valor = cadena.slice(i + ai.length, fin === -1 ? undefined : fin);
      campos.set(ai, valor);
      i = fin === -1 ? cadena.length : fin + 1;
    } else {
      // AI desconocido: se deja de leer, quedándose con lo que ya hay.
      break;
    }
  }
  return campos.size > 0 ? campos : null;
}

/** "(01)0847…(17)271231(10)L123" → campos. */
function camposGs1Parentesis(cadena: string): Map<string, string> | null {
  const campos = new Map<string, string>();
  for (const m of cadena.matchAll(/\((\d{2,4})\)\s*([^(]*)/g)) {
    campos.set(m[1], m[2].trim());
  }
  return campos.size > 0 ? campos : null;
}

/** GS1 Digital Link: https://dominio/01/<gtin>/10/<lote>/21/<serie>?17=AAMMDD */
function camposDigitalLink(cadena: string): Map<string, string> | null {
  let url: URL;
  try {
    url = new URL(cadena);
  } catch {
    return null;
  }
  const campos = new Map<string, string>();
  const partes = url.pathname.split("/").filter(Boolean);
  for (let i = 0; i + 1 < partes.length; i += 1) {
    if (/^\d{2,4}$/.test(partes[i])) {
      campos.set(partes[i], decodeURIComponent(partes[i + 1]));
      i++;
    }
  }
  for (const [clave, valor] of url.searchParams) {
    if (/^\d{2,4}$/.test(clave)) campos.set(clave, valor);
  }
  return campos.has("01") ? campos : null;
}

/** AAMMDD (GS1) → AAAA-MM-DD. El día 00 significa "fin de mes". */
export function fechaGs1(aammdd: string): string | undefined {
  if (!/^\d{6}$/.test(aammdd)) return undefined;
  const anio = 2000 + Number(aammdd.slice(0, 2));
  const mes = Number(aammdd.slice(2, 4));
  let dia = Number(aammdd.slice(4, 6));
  if (mes < 1 || mes > 12) return undefined;
  const diasMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  if (dia === 0) dia = diasMes;
  if (dia > diasMes) return undefined;
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function desdeCamposGs1(campos: Map<string, string>): ResultadoCodigo {
  const gtin = campos.get("01");
  const nhrn = campos.get("712")?.replace(/\D/g, "");

  let resultado: ResultadoCodigo | null = null;
  if (gtin && /^\d{14}$/.test(gtin)) resultado = cnDeGtin(gtin);
  if ((!resultado || !resultado.ok) && nhrn) {
    resultado = cnDeDigitos(nhrn) ?? resultado;
  }
  if (!resultado) {
    return error(
      "El DataMatrix no contiene un Código Nacional español (ni un GTIN 847000… ni el campo 712). " +
        "Escribe el C.N. que aparece impreso en la caja.",
    );
  }
  if (!resultado.ok) return resultado;

  const codigo: CodigoLeido = { cn: resultado.codigo.cn, origen: "datamatrix" };
  const caducidad = campos.get("17") && fechaGs1(campos.get("17")!);
  if (caducidad) codigo.caducidad = caducidad;
  if (campos.get("10")) codigo.lote = campos.get("10");
  if (campos.get("21")) codigo.serie = campos.get("21");
  return { ok: true, codigo };
}

// ─── Entrada principal ─────────────────────────────────────────

/**
 * Interpreta un código de la caja de un medicamento y devuelve su C.N. (y,
 * si es un DataMatrix, caducidad, lote y serie), o un error que explica
 * cómo corregirlo.
 */
export function leerCodigo(entrada: string): ResultadoCodigo {
  let cadena = entrada
    .replace(/[\r\n]+/g, "")
    // Separador GS escrito de otras formas por algunos escáneres o al copiar
    .replace(/<GS>|\{GS\}|\[GS\]|␝|\\x1d|\\u001d/gi, GS)
    .trim();
  // Prefijo de simbología (]d2 DataMatrix, ]C1 GS1-128, ]Q3 QR, ]E0 EAN…)
  cadena = cadena.replace(/^\][A-Za-z]\d/, "");
  // FNC1 inicial que algunos escáneres envían como GS
  cadena = cadena.replace(new RegExp(`^${GS}+`), "");

  if (!cadena) return error(`Falta el código. ${FORMATOS}`);

  if (/^https?:\/\//i.test(cadena)) {
    const campos = camposDigitalLink(cadena);
    if (campos) return desdeCamposGs1(campos);
    return error(
      `No se reconoce el enlace como un GS1 Digital Link. ${FORMATOS}`,
    );
  }

  if (cadena.startsWith("(")) {
    const campos = camposGs1Parentesis(cadena);
    if (campos) return desdeCamposGs1(campos);
  }

  // C.N. escrito a mano, con o sin prefijo y separadores
  const sinPrefijo = cadena
    .replace(
      /^(c\.?\s*n\.?|c[oó]digo\s+nacional|cod\.?\s*nac\.?)\s*[:.#º]?\s*/i,
      "",
    )
    .trim();
  if (/^[\d\s.\-]+$/.test(sinPrefijo)) {
    const digitos = sinPrefijo.replace(/\D/g, "");
    const porCn = cnDeDigitos(digitos);
    if (porCn) return porCn;
    if (digitos.length === 13 || digitos.length === 14) {
      const porGtin = cnDeGtin(digitos);
      if (porGtin) return porGtin;
      // 14 dígitos que no son un NTIN: puede ser un GTIN extranjero.
      return error(
        `${digitos} no es un código de barras de medicamento español (deberían empezar por 847000). ` +
          "Escribe el C.N. que aparece impreso en la caja.",
      );
    }
    // Cadena GS1 en bruto sin separadores, solo con dígitos
    if (digitos.length > 14 && digitos.startsWith("01")) {
      const campos = camposGs1Bruto(digitos);
      if (campos) return desdeCamposGs1(campos);
    }
    return error(
      `"${entrada.trim()}" tiene ${digitos.length} dígitos y no encaja con ningún formato. ${FORMATOS} ` +
        "Si es un número de registro, búscalo por número de registro.",
    );
  }

  // Cadena GS1 en bruto del escáner (empieza por un AI: 01 o 712…)
  if (/^(01\d{14}|712)/.test(cadena)) {
    const campos = camposGs1Bruto(cadena);
    if (campos) return desdeCamposGs1(campos);
  }

  return error(
    `No se reconoce "${entrada.trim()}" como un código de medicamento. ${FORMATOS}`,
  );
}
