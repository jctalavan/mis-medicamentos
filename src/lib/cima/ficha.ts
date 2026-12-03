// Tipos de la API de CIMA (AEMPS) y su conversión a la ficha que devuelve
// la app: campos en español y snake_case, como el resto de la API, y una
// `sugerencia` con los datos para crear el medicamento en el botiquín.
// Lógica pura, sin dependencias.

import type { CategoriaValue, UnidadValue } from "@/lib/types";

// ─── Respuesta de CIMA (solo los campos que se usan) ───────────

export interface CimaEstado {
  /** Fecha de autorización (ms). */
  aut?: number;
  /** Fecha de suspensión (ms), si está suspendido. */
  susp?: number;
  /** Fecha de revocación (ms), si está anulado. */
  rev?: number;
}

export interface CimaDoc {
  /** 1 ficha técnica, 2 prospecto, 3 informe público de evaluación… */
  tipo: number;
  url?: string;
  urlHtml?: string;
  /** Si está disponible por secciones (docSegmentado). */
  secc?: boolean;
}

export interface CimaPresentacion {
  cn: string;
  nombre: string;
  comerc?: boolean;
  psum?: boolean;
}

export interface CimaMedicamento {
  nregistro: string;
  nombre: string;
  pactivos?: string;
  labtitular?: string;
  cpresc?: string;
  estado?: CimaEstado;
  comerc?: boolean;
  receta?: boolean;
  generico?: boolean;
  conduc?: boolean;
  triangulo?: boolean;
  psum?: boolean;
  docs?: CimaDoc[];
  fotos?: { tipo: string; url: string }[];
  atcs?: { codigo: string; nombre: string; nivel?: number }[];
  principiosActivos?: { nombre: string; cantidad?: string; unidad?: string }[];
  viasAdministracion?: { nombre: string }[];
  presentaciones?: CimaPresentacion[];
  formaFarmaceutica?: { nombre: string };
  formaFarmaceuticaSimplificada?: { nombre: string };
  vtm?: { nombre: string };
  dosis?: string;
}

// ─── Ficha de la app ───────────────────────────────────────────

export type EstadoCima = "autorizado" | "suspendido" | "anulado";

export interface EnlacesDocumento {
  pdf: string | null;
  html: string | null;
  /** Se puede leer por secciones (herramienta MCP leer_prospecto). */
  por_secciones: boolean;
}

/** Datos para crear el medicamento en el botiquín a partir de CIMA. */
export interface SugerenciaCima {
  nombre: string;
  principio_activo: string | null;
  categoria: CategoriaValue | null;
  unidad: UnidadValue | null;
  /** Unidades del envase (stock de una caja nueva), si se conoce. */
  cantidad: number | null;
  cn: string | null;
  nregistro: string;
}

export interface PresentacionCima {
  cn: string;
  nombre: string;
  comercializada: boolean;
  problemas_suministro: boolean;
}

export interface FichaCima {
  nregistro: string;
  nombre: string;
  laboratorio: string | null;
  principios_activos: {
    nombre: string;
    cantidad: string | null;
    unidad: string | null;
  }[];
  forma_farmaceutica: string | null;
  vias_administracion: string[];
  dosis: string | null;
  /** Clasificación ATC más específica. */
  atc: { codigo: string; nombre: string } | null;
  estado: EstadoCima;
  comercializado: boolean;
  receta: boolean;
  condiciones_prescripcion: string | null;
  generico: boolean;
  afecta_conduccion: boolean;
  /** Triángulo negro: medicamento sujeto a seguimiento adicional. */
  seguimiento_adicional: boolean;
  problemas_suministro: boolean;
  /** La presentación (envase) del C.N. consultado, si se consultó por C.N. */
  presentacion: PresentacionCima | null;
  presentaciones: PresentacionCima[];
  prospecto: EnlacesDocumento | null;
  ficha_tecnica: EnlacesDocumento | null;
  fotos: { caja: string | null; forma: string | null };
  url_cima: string;
  sugerencia: SugerenciaCima;
}

/** Resultado de una búsqueda por nombre (sin presentaciones ni documentos). */
export interface ResultadoBusquedaCima {
  nregistro: string;
  nombre: string;
  laboratorio: string | null;
  principio_activo: string | null;
  comercializado: boolean;
  receta: boolean;
  generico: boolean;
  problemas_suministro: boolean;
}

export const urlCima = (nregistro: string) =>
  `https://cima.aemps.es/cima/publico/detalle.html?nregistro=${encodeURIComponent(nregistro)}`;

// ─── Conversión ────────────────────────────────────────────────

function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Formas farmacéuticas habituales en los nombres de CIMA (sin tildes). */
const FORMAS = [
  "comprimido",
  "capsula",
  "sobre",
  "solucion",
  "suspension",
  "granulado",
  "polvo",
  "crema",
  "pomada",
  "gel",
  "jarabe",
  "colirio",
  "supositorio",
  "parche",
  "gotas",
  "inyectable",
  "pluma",
  "aerosol",
  "pulverizacion",
  "emulsion",
  "locion",
  "champu",
  "ovulo",
  "pastilla",
  "chicle",
  "colutorio",
  "inhalador",
  "dispersion",
  "liofilizado",
  "concentrado",
  "espuma",
  "unguento",
];

function esPlural(palabra: string, base: string) {
  return palabra === base || palabra === `${base}s` || palabra === `${base}es`;
}

function esForma(palabra: string, formaOficial: string) {
  if (FORMAS.some((f) => esPlural(palabra, f))) return true;
  if (!formaOficial) return false;
  return formaOficial.length <= 5
    ? esPlural(palabra, formaOficial)
    : palabra.startsWith(formaOficial.slice(0, -2));
}

const MINUSCULAS = new Set([
  "de",
  "del",
  "la",
  "el",
  "y",
  "con",
  "en",
  "para",
  "sin",
  "a",
]);
const UNIDADES_MEDIDA = new Set(["mg", "g", "ml", "mcg", "µg", "kg", "l"]);

function capitalizar(trozo: string, primera: boolean): string {
  // Solo se tocan las palabras escritas enteras en mayúsculas.
  if (!/\p{Lu}/u.test(trozo) || trozo !== trozo.toUpperCase()) return trozo;
  const minus = trozo.toLowerCase();
  if (UNIDADES_MEDIDA.has(minus)) return minus;
  if (!primera && MINUSCULAS.has(minus)) return minus;
  if (trozo.length <= 3 || /\d/.test(trozo)) return trozo; // "C", "EFG", "UI", "D3"
  return minus[0].toUpperCase() + minus.slice(1);
}

/**
 * Nombre oficial de CIMA → nombre para el botiquín: sin la forma
 * farmacéutica y sin las mayúsculas. "IBUPROFENO CINFA 600 mg COMPRIMIDOS
 * RECUBIERTOS CON PELICULA EFG" → "Ibuprofeno Cinfa 600 mg".
 */
export function nombreComercial(nombre: string, forma?: string | null): string {
  const palabras = nombre.trim().split(/\s+/);
  const formaOficial = forma ? sinTildes(forma).split(/\s+/)[0] : "";
  const corte = palabras.findIndex(
    (p, i) =>
      i > 0 && esForma(sinTildes(p).replace(/[^a-z]/g, ""), formaOficial),
  );
  const elegidas = corte > 0 ? palabras.slice(0, corte) : palabras;
  return elegidas
    .map((palabra, i) =>
      palabra
        .split(/([/().,\-])/)
        .map((trozo) => capitalizar(trozo, i === 0))
        .join(""),
    )
    .join(" ")
    .replace(/[\s,]+$/, "");
}

/** Principio activo legible: "ácido acetilsalicílico + ácido ascórbico". */
function principioActivo(
  m: Pick<CimaMedicamento, "vtm" | "pactivos">,
): string | null {
  const vtm = m.vtm?.nombre?.trim();
  if (vtm && vtm.toLowerCase() !== "multicomponente") return vtm;
  const pactivos = m.pactivos?.trim();
  return pactivos ? pactivos.toLowerCase().replace(/\s*,\s*/g, " + ") : null;
}

/** Prefijo ATC → categoría del botiquín (el prefijo más largo gana). */
const ATC_CATEGORIA: [string, CategoriaValue][] = [
  ["N02", "analgesico"],
  ["M01A", "antiinflamatorio"],
  ["J01", "antibiotico"],
  ["R06", "antihistaminico"],
  ["A02", "antiacido"],
  ["R05", "antitusivo"],
  ["A06", "laxante"],
  ["A11", "vitamina"],
  ["A12", "vitamina"],
  ["B03", "vitamina"],
];

const FORMAS_CREMA = /\b(crema|pomada|gel|unguento|locion|espuma cutanea)\b/;

export function categoriaSugerida(
  m: Pick<CimaMedicamento, "atcs" | "formaFarmaceutica">,
): CategoriaValue | null {
  if (FORMAS_CREMA.test(sinTildes(m.formaFarmaceutica?.nombre ?? ""))) {
    return "crema";
  }
  let mejor: [string, CategoriaValue] | null = null;
  for (const { codigo } of m.atcs ?? []) {
    for (const par of ATC_CATEGORIA) {
      if (
        codigo.startsWith(par[0]) &&
        (!mejor || par[0].length > mejor[0].length)
      ) {
        mejor = par;
      }
    }
  }
  return mejor?.[1] ?? null;
}

/** Palabra del envase → unidad del botiquín. */
const UNIDAD_ENVASE: [string, UnidadValue][] = [
  ["comprimido", "comprimidos"],
  ["capsula", "capsulas"],
  ["sobre", "sobres"],
  ["ampolla", "ampollas"],
  ["parche", "parches"],
  ["supositorio", "supositorios"],
  ["gota", "gotas"],
  ["ml", "ml"],
  ["dosis", "inhalaciones"],
  ["pulsacion", "inhalaciones"],
  ["inhalacion", "inhalaciones"],
];

function unidadDePalabra(palabra: string): UnidadValue | null {
  const p = sinTildes(palabra);
  return UNIDAD_ENVASE.find(([base]) => esPlural(p, base))?.[1] ?? null;
}

/**
 * Unidad y número de unidades de un envase a partir del nombre de la
 * presentación: "…, 40 comprimidos" → 40 comprimidos; "…, 1 frasco de
 * 150 ml" → 150 ml; "…, 1 pluma precargada de 1,5 ml" → 1 unidades.
 */
export function envaseDePresentacion(
  nombre: string,
): { unidad: UnidadValue; cantidad: number } | null {
  const comas = [...nombre.matchAll(/,\s+(?=\d)/g)];
  if (comas.length === 0) return null;
  const ultima = comas[comas.length - 1];
  const envase = nombre.slice(ultima.index! + ultima[0].length).trim();

  const m = /^(\d+)\s+(\S+)(.*)$/.exec(envase);
  if (!m) return null;
  const numero = Number(m[1]);
  const directa = unidadDePalabra(m[2]);
  if (directa) return { unidad: directa, cantidad: numero };

  // Contenedor ("frasco", "tubo", "inhalador"…): mira su contenido.
  const contenido = /\bde\s+(\d+)\s+([a-záéíóúñ]+)/i.exec(m[3]);
  if (contenido) {
    const unidad = unidadDePalabra(contenido[2]);
    if (unidad) return { unidad, cantidad: numero * Number(contenido[1]) };
  }
  return { unidad: "unidades", cantidad: numero };
}

/** Unidad a partir de la forma farmacéutica, cuando no hay presentación. */
function unidadDeForma(forma?: string | null): UnidadValue | null {
  const f = sinTildes(forma ?? "").split(/\s+/)[0];
  return f ? unidadDePalabra(f) : null;
}

function estado(e?: CimaEstado): EstadoCima {
  if (e?.rev) return "anulado";
  if (e?.susp) return "suspendido";
  return "autorizado";
}

function documento(
  docs: CimaDoc[] | undefined,
  tipo: number,
): EnlacesDocumento | null {
  const doc = docs?.find((d) => d.tipo === tipo);
  if (!doc || (!doc.url && !doc.urlHtml)) return null;
  return {
    pdf: doc.url ?? null,
    html: doc.urlHtml ?? null,
    por_secciones: doc.secc === true,
  };
}

function presentacion(p: CimaPresentacion): PresentacionCima {
  return {
    cn: p.cn,
    nombre: p.nombre,
    comercializada: p.comerc === true,
    problemas_suministro: p.psum === true,
  };
}

/** Respuesta de /medicamento → ficha de la app. `cn`: el C.N. consultado. */
export function fichaDesdeCima(m: CimaMedicamento, cn?: string): FichaCima {
  const presentaciones = (m.presentaciones ?? []).map(presentacion);
  const actual =
    (cn && presentaciones.find((p) => p.cn === cn)) ||
    (presentaciones.length === 1 ? presentaciones[0] : null);
  // Sin el envase concreto, vale lo que tengan en común todos los envases.
  const envases = (actual ? [actual] : presentaciones).map((p) =>
    envaseDePresentacion(p.nombre),
  );
  const comun = <T>(valores: (T | undefined)[]): T | null =>
    valores.length > 0 &&
    valores[0] !== undefined &&
    valores.every((v) => v === valores[0])
      ? valores[0]
      : null;
  const envase = {
    unidad: comun(envases.map((e) => e?.unidad)),
    cantidad: comun(envases.map((e) => e?.cantidad)),
  };

  const atcs = [...(m.atcs ?? [])].sort(
    (a, b) => b.codigo.length - a.codigo.length,
  );
  const forma = m.formaFarmaceutica?.nombre ?? null;

  return {
    nregistro: m.nregistro,
    nombre: m.nombre,
    laboratorio: m.labtitular ?? null,
    principios_activos: (m.principiosActivos ?? []).map((pa) => ({
      nombre: pa.nombre,
      cantidad: pa.cantidad ?? null,
      unidad: pa.unidad ?? null,
    })),
    forma_farmaceutica: forma,
    vias_administracion: (m.viasAdministracion ?? []).map((v) => v.nombre),
    dosis: m.dosis ?? null,
    atc: atcs[0] ? { codigo: atcs[0].codigo, nombre: atcs[0].nombre } : null,
    estado: estado(m.estado),
    comercializado: actual ? actual.comercializada : m.comerc === true,
    receta: m.receta === true,
    condiciones_prescripcion: m.cpresc ?? null,
    generico: m.generico === true,
    afecta_conduccion: m.conduc === true,
    seguimiento_adicional: m.triangulo === true,
    problemas_suministro: actual
      ? actual.problemas_suministro
      : m.psum === true,
    presentacion: actual,
    presentaciones,
    prospecto: documento(m.docs, 2),
    ficha_tecnica: documento(m.docs, 1),
    fotos: {
      caja: m.fotos?.find((f) => f.tipo === "materialas")?.url ?? null,
      forma: m.fotos?.find((f) => f.tipo === "formafarmac")?.url ?? null,
    },
    url_cima: urlCima(m.nregistro),
    sugerencia: {
      nombre: nombreComercial(m.nombre, forma),
      principio_activo: principioActivo(m),
      categoria: categoriaSugerida(m),
      unidad: envase.unidad ?? unidadDeForma(forma),
      cantidad: envase.unidad ? envase.cantidad : null,
      cn: actual?.cn ?? null,
      nregistro: m.nregistro,
    },
  };
}

/** Elemento de /medicamentos (búsqueda) → resultado resumido. */
export function resultadoBusqueda(m: CimaMedicamento): ResultadoBusquedaCima {
  return {
    nregistro: m.nregistro,
    nombre: m.nombre,
    laboratorio: m.labtitular ?? null,
    principio_activo: principioActivo(m),
    comercializado: m.comerc === true,
    receta: m.receta === true,
    generico: m.generico === true,
    problemas_suministro: m.psum === true,
  };
}

export interface AvisoCima {
  texto: string;
  /** Grave: anulado/suspendido o problemas de suministro. */
  grave: boolean;
}

/** Avisos importantes de la ficha, en frases cortas. */
export function avisosFicha(f: FichaCima): AvisoCima[] {
  const avisos: AvisoCima[] = [];
  if (f.estado !== "autorizado") {
    avisos.push({
      texto: `Medicamento ${f.estado} por la AEMPS: no debería usarse.`,
      grave: true,
    });
  }
  if (f.problemas_suministro) {
    avisos.push({ texto: "Tiene problemas de suministro.", grave: true });
  }
  if (!f.comercializado) {
    avisos.push({ texto: "No se comercializa actualmente.", grave: false });
  }
  if (f.receta) avisos.push({ texto: "Necesita receta médica.", grave: false });
  if (f.afecta_conduccion) {
    avisos.push({
      texto: "Puede afectar a la capacidad de conducir.",
      grave: false,
    });
  }
  if (f.seguimiento_adicional) {
    avisos.push({
      texto: "Sujeto a seguimiento adicional (triángulo negro).",
      grave: false,
    });
  }
  return avisos;
}
