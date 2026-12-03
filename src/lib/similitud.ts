// Detección de medicamentos que probablemente son el mismo aunque se hayan
// escrito distinto: mayúsculas y tildes, erratas, dosis o tamaño del envase
// en el nombre ("Ibuprofeno 600 mg 20 comprimidos"), laboratorio
// ("Ibuprofeno Cinfa") o marca en lugar del principio activo ("Espidifen",
// con principio activo ibuprofeno).
//
// Es lógica pura (sin base de datos ni dependencias): un botiquín doméstico
// tiene pocos medicamentos, así que se comparan todos en memoria.

/** Palabras que no identifican al medicamento: formas, envase, unidades… */
const PALABRAS_VACIAS = new Set([
  // artículos y preposiciones
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "con",
  "sin",
  "y",
  "en",
  "para",
  "por",
  "al",
  "a",
  // envase y presentación
  "comprimidos",
  "comprimido",
  "comp",
  "comps",
  "capsulas",
  "capsula",
  "caps",
  "sobres",
  "sobre",
  "ampollas",
  "ampolla",
  "parches",
  "parche",
  "supositorios",
  "supositorio",
  "unidades",
  "unidad",
  "uds",
  "ud",
  "envase",
  "caja",
  "blister",
  "recubiertos",
  "recubierto",
  "recubiertas",
  "recubierta",
  "pelicula",
  "efg",
  "x",
  // unidades sueltas (las que acompañan a un número se leen como dosis)
  "mg",
  "g",
  "gr",
  "mcg",
  "ug",
  "ml",
  "ui",
  // laboratorios habituales de genéricos
  "cinfa",
  "normon",
  "kern",
  "stada",
  "teva",
  "sandoz",
  "mylan",
  "viatris",
  "ratiopharm",
  "pensa",
  "aurobindo",
  "sabater",
  "tarbis",
  "qualigen",
  "apotex",
  "accord",
  "zentiva",
  "combix",
  "alter",
  "vir",
  "bexal",
  "actavis",
  "almus",
  "edigen",
  "davur",
  "aristo",
  "pharma",
  "farma",
  "pharmaceuticals",
  "laboratorios",
  "lab",
]);

/** Palabras que, detrás de un número, indican tamaño de envase, no dosis. */
const ENVASE = new Set([
  "comprimidos",
  "comprimido",
  "comp",
  "comps",
  "capsulas",
  "capsula",
  "caps",
  "sobres",
  "sobre",
  "ampollas",
  "ampolla",
  "parches",
  "parche",
  "supositorios",
  "supositorio",
  "unidades",
  "unidad",
  "uds",
  "ud",
]);

/** Factor para pasar a mg; el resto de unidades se comparan tal cual. */
const A_MG: Record<string, number> = {
  mg: 1,
  g: 1000,
  gr: 1000,
  mcg: 0.001,
  ug: 0.001,
};
const OTRAS_UNIDADES = new Set(["ml", "ui", "%"]);

export interface Analisis {
  /** Palabras que identifican el nombre (sin dosis, envase ni laboratorio). */
  nombre: string[];
  /** Palabras del principio activo. */
  principio: string[];
  /** Dosis normalizadas, p. ej. "600mg", "5ml". Sin unidad se asume mg. */
  dosis: Set<string>;
}

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // tildes
    .replace(/[µμ]g/g, "ug")
    .replace(/(\d),(\d)/g, "$1.$2") // decimales con coma
    .replace(/(\d)([a-z%])/g, "$1 $2") // "600mg" -> "600 mg"
    .replace(/[^a-z0-9.%]+/g, " ")
    .trim();
}

function analizarTexto(texto: string) {
  const palabras = normalizar(texto).split(" ").filter(Boolean);
  const nombre: string[] = [];
  const dosis = new Set<string>();

  for (let i = 0; i < palabras.length; i++) {
    const p = palabras[i];
    if (/^x\d+$/.test(p)) continue; // "x20": envase
    if (/^\d+(\.\d+)?$/.test(p)) {
      const valor = Number(p);
      const siguiente = palabras[i + 1];
      if (siguiente && ENVASE.has(siguiente)) {
        i++; // "20 comprimidos": envase
      } else if (siguiente && siguiente in A_MG) {
        dosis.add(`${+(valor * A_MG[siguiente]).toFixed(4)}mg`);
        i++;
      } else if (siguiente && OTRAS_UNIDADES.has(siguiente)) {
        dosis.add(`${valor}${siguiente}`);
        i++;
      } else {
        dosis.add(`${valor}mg`);
      }
      continue;
    }
    // Las letras sueltas cuentan: "Vitamina D" no es "Vitamina C".
    if (!PALABRAS_VACIAS.has(p)) nombre.push(p);
  }
  return { nombre, dosis };
}

export function analizar(
  nombre: string,
  principioActivo?: string | null,
): Analisis {
  const n = analizarTexto(nombre);
  const pa = principioActivo ? analizarTexto(principioActivo).nombre : [];
  return { nombre: n.nombre, principio: pa, dosis: n.dosis };
}

function levenshtein(a: string, b: string): number {
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const actual = [i];
    for (let j = 1; j <= b.length; j++) {
      actual[j] = Math.min(
        previa[j] + 1,
        actual[j - 1] + 1,
        previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previa = actual;
  }
  return previa[b.length];
}

/** Dos palabras "son la misma" admitiendo erratas y abreviaturas. */
export function palabrasParecidas(a: string, b: string): boolean {
  if (a === b) return true;
  // Con números (b12, d3) o muy cortas, solo vale la igualdad exacta.
  if (/\d/.test(a + b) || Math.min(a.length, b.length) < 4) return false;
  const [corta, larga] = a.length <= b.length ? [a, b] : [b, a];
  if (corta.length >= 5 && larga.startsWith(corta)) return true; // "paracet"
  const tolerancia = larga.length >= 8 ? 2 : 1;
  return levenshtein(a, b) <= tolerancia;
}

/**
 * Todas las palabras del conjunto más corto aparecen (con erratas) en el
 * otro. Así "Ibuprofeno" encaja con "Ibuprofeno Cinfa 600", pero
 * "Frenadol Complex" no con "Frenadol Junior".
 */
function cubre(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const [corto, largo] = a.length <= b.length ? [a, b] : [b, a];
  return corto.every((p) => largo.some((q) => palabrasParecidas(p, q)));
}

export type NivelParecido = "probable" | "posible";

export interface Parecido {
  nivel: NivelParecido;
  motivo: string;
}

function describirDosis(d: Set<string>) {
  return [...d].join("/").replace(/mg/g, " mg").replace(/ml/g, " ml");
}

/**
 * Compara dos medicamentos y dice si podrían ser el mismo:
 * - "probable": el nombre coincide (con erratas, dosis, envase o
 *   laboratorio de más o de menos) y la dosis no se contradice.
 * - "posible": el nombre coincide pero ambos indican dosis distintas
 *   (Ibuprofeno 400 frente a Ibuprofeno 600), o coincide solo el principio
 *   activo (marca frente a genérico, p. ej. Espidifen e Ibuprofeno).
 * - null: no se parecen. También cuando solo coincide el principio activo
 *   y las dosis se contradicen (Espidifen 400 frente a Ibuprofeno 600):
 *   distinto nombre y distinta dosis es, casi seguro, otro producto.
 */
export function comparar(a: Analisis, b: Analisis): Parecido | null {
  const mismoNombre = cubre(a.nombre, b.nombre);
  const mismoPrincipio =
    cubre(a.principio, b.principio) ||
    cubre(a.principio, b.nombre) ||
    cubre(a.nombre, b.principio);
  if (!mismoNombre && !mismoPrincipio) return null;

  const dosisDistinta =
    a.dosis.size > 0 &&
    b.dosis.size > 0 &&
    ![...a.dosis].some((d) => b.dosis.has(d));
  const notaDosis = dosisDistinta
    ? ` pero con distinta dosis (${describirDosis(a.dosis)} frente a ${describirDosis(b.dosis)})`
    : "";

  if (mismoNombre) {
    return {
      nivel: dosisDistinta ? "posible" : "probable",
      motivo: `nombre parecido${notaDosis}`,
    };
  }
  if (dosisDistinta) return null;
  return { nivel: "posible", motivo: "mismo principio activo" };
}
