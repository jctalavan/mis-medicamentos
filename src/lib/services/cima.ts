import { leerCodigo, type CodigoLeido } from "@/lib/cima/codigos";
import {
  fichaDesdeCima,
  resultadoBusqueda,
  type CimaMedicamento,
  type FichaCima,
  type ResultadoBusquedaCima,
} from "@/lib/cima/ficha";
import { htmlATexto } from "@/lib/cima/texto";
import { listParecidos } from "@/lib/services/medicamentos";

// Cliente de CIMA, la API REST pública de la AEMPS con la información
// oficial de los medicamentos autorizados en España. No necesita clave.
// Documentación: https://sede.aemps.gob.es/docs/CIMA-REST-API_1_19.pdf
//
// Lo comparten la web, la API REST y el servidor MCP. No guarda nada en la
// base de datos: el botiquín solo almacena el C.N. y el nº de registro.

const BASE = "https://cima.aemps.es/cima/rest";
const TIMEOUT_MS = 10_000;
/** Los datos de CIMA cambian poco: se cachean una hora (caché de datos de Next). */
const REVALIDAR_S = 3600;

export type TipoErrorCima =
  "codigo_invalido" | "no_encontrado" | "sin_documento" | "no_disponible";

export class CimaError extends Error {
  constructor(
    public tipo: TipoErrorCima,
    message: string,
  ) {
    super(message);
    this.name = "CimaError";
  }
}

/** GET a CIMA. Devuelve null si CIMA responde 204 (no existe). */
async function get<T>(
  ruta: string,
  params: Record<string, string>,
): Promise<T | null> {
  const url = `${BASE}${ruta}?${new URLSearchParams(params)}`;
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: REVALIDAR_S },
    });
  } catch (error) {
    console.error("[cima] Error de red:", url, error);
    throw new CimaError(
      "no_disponible",
      "No se ha podido conectar con CIMA (AEMPS). Inténtalo de nuevo más tarde.",
    );
  }
  if (respuesta.status === 204) return null;
  if (!respuesta.ok) {
    console.error("[cima] Respuesta", respuesta.status, url);
    throw new CimaError(
      "no_disponible",
      `CIMA (AEMPS) ha respondido con un error (${respuesta.status}). Inténtalo de nuevo más tarde.`,
    );
  }
  const texto = await respuesta.text();
  if (!texto) return null;
  return JSON.parse(texto) as T;
}

export interface ConsultaCodigo {
  /** Lo que se ha leído del código (C.N. y, del DataMatrix, caducidad y lote). */
  codigo: CodigoLeido;
  ficha: FichaCima;
}

/**
 * Ficha de CIMA a partir de un código de la caja en cualquier formato
 * (C.N. con o sin dígito de control, código de barras, DataMatrix…; ver
 * lib/cima/codigos.ts). La sugerencia incluye la caducidad si venía en el
 * DataMatrix.
 */
export async function consultarCodigo(
  entrada: string,
): Promise<ConsultaCodigo> {
  const leido = leerCodigo(entrada);
  if (!leido.ok) throw new CimaError("codigo_invalido", leido.error);
  const { codigo } = leido;

  const m = await get<CimaMedicamento>("/medicamento", { cn: codigo.cn });
  if (!m) {
    throw new CimaError(
      "no_encontrado",
      `CIMA no tiene ningún medicamento con el C.N. ${codigo.cn}. Comprueba el número en la caja; ` +
        "los productos de parafarmacia (cosméticos, suplementos, productos sanitarios) no están en CIMA.",
    );
  }
  return { codigo, ficha: fichaDesdeCima(m, codigo.cn) };
}

export async function consultarNregistro(
  nregistro: string,
): Promise<FichaCima> {
  const m = await get<CimaMedicamento>("/medicamento", {
    nregistro: nregistro.trim(),
  });
  if (!m) {
    throw new CimaError(
      "no_encontrado",
      `CIMA no tiene ningún medicamento con el nº de registro ${nregistro}.`,
    );
  }
  return fichaDesdeCima(m);
}

/** Ficha de un medicamento del botiquín, por su nº de registro o su C.N. */
export async function consultarGuardado(m: {
  cn: string | null;
  nregistro: string | null;
}): Promise<FichaCima | null> {
  if (m.cn) return (await consultarCodigo(m.cn)).ficha;
  if (m.nregistro) return consultarNregistro(m.nregistro);
  return null;
}

function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export interface BusquedaCima {
  total: number;
  resultados: ResultadoBusquedaCima[];
}

/**
 * Busca en CIMA por nombre. CIMA solo busca el texto literal ("ibuprofeno
 * 600" no encuentra "IBUPROFENO CINFA 600 mg"), así que se le pide la
 * palabra más larga y aquí se filtra por el resto. Si no hay nada por
 * nombre, se prueba como principio activo.
 */
export async function buscarEnCima(
  texto: string,
  opciones: { soloComercializados?: boolean; limite?: number } = {},
): Promise<BusquedaCima> {
  const palabras = normalizar(texto)
    .replace(/(\d)([a-z])/g, "$1 $2") // "600mg" -> "600 mg"
    .split(/\s+/)
    .filter(Boolean);
  if (palabras.length === 0) return { total: 0, resultados: [] };
  // A CIMA se le pide la palabra más larga, mejor si no es un número.
  const principal = [...palabras].sort(
    (a, b) =>
      Number(/^[\d.,]+$/.test(a)) - Number(/^[\d.,]+$/.test(b)) ||
      b.length - a.length,
  )[0];
  // Los números cuentan enteros: "dalsy 20" no encuentra "DALSY 200".
  const patrones = palabras.map((p) =>
    /^[\d.,]+$/.test(p)
      ? new RegExp(`(?<![\\d.,])${p.replace(/[.,]/g, "[.,]")}(?![\\d])`)
      : new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  );
  const contieneTodas = (texto: string) =>
    patrones.every((patron) => patron.test(normalizar(texto)));
  const filtros: Record<string, string> = opciones.soloComercializados
    ? { comerc: "1" }
    : {};

  type Pagina = { totalFilas: number; resultados: CimaMedicamento[] };
  let pagina = await get<Pagina>("/medicamentos", {
    nombre: principal,
    ...filtros,
  });
  let encontrados = (pagina?.resultados ?? []).filter((m) =>
    contieneTodas(m.nombre),
  );

  if (encontrados.length === 0) {
    pagina = await get<Pagina>("/medicamentos", {
      practiv1: principal,
      ...filtros,
    });
    encontrados = (pagina?.resultados ?? []).filter((m) =>
      contieneTodas(`${m.nombre} ${m.pactivos ?? ""}`),
    );
  }

  // Primero los comercializados y, dentro, por nombre.
  encontrados.sort(
    (a, b) =>
      Number(b.comerc === true) - Number(a.comerc === true) ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
  return {
    total: encontrados.length,
    resultados: encontrados
      .slice(0, opciones.limite ?? 20)
      .map(resultadoBusqueda),
  };
}

// ─── Prospecto y ficha técnica por secciones ───────────────────

export type TipoDocumento = "prospecto" | "ficha_tecnica";

const TIPO_DOC: Record<TipoDocumento, number> = {
  ficha_tecnica: 1,
  prospecto: 2,
};

export interface SeccionDocumento {
  seccion: string;
  titulo: string;
}

interface SeccionCima {
  seccion: string;
  titulo: string;
  orden?: number;
  contenido?: string;
}

const NOMBRE_DOC: Record<TipoDocumento, string> = {
  prospecto: "el prospecto",
  ficha_tecnica: "la ficha técnica",
};

/** CIMA responde 200 con { error } cuando no hay documento por secciones. */
function comprobarSecciones<T>(
  respuesta: T[] | { error: string } | null,
  tipo: TipoDocumento,
): T[] {
  if (!respuesta || !Array.isArray(respuesta) || respuesta.length === 0) {
    throw new CimaError(
      "sin_documento",
      `${NOMBRE_DOC[tipo][0].toUpperCase()}${NOMBRE_DOC[tipo].slice(1)} de este medicamento no está disponible por secciones en CIMA; ` +
        "consulta el PDF (enlace en la ficha del medicamento).",
    );
  }
  return respuesta;
}

export async function seccionesDocumento(
  nregistro: string,
  tipo: TipoDocumento = "prospecto",
): Promise<SeccionDocumento[]> {
  const respuesta = await get<SeccionCima[] | { error: string }>(
    `/docSegmentado/secciones/${TIPO_DOC[tipo]}`,
    { nregistro },
  );
  return comprobarSecciones(respuesta, tipo).map(({ seccion, titulo }) => ({
    seccion,
    titulo,
  }));
}

export interface ContenidoSeccion {
  seccion: string;
  titulo: string;
  /** Texto plano de la sección y sus subsecciones. */
  texto: string;
}

export async function leerSeccion(
  nregistro: string,
  seccion: string,
  tipo: TipoDocumento = "prospecto",
): Promise<ContenidoSeccion> {
  const respuesta = await get<SeccionCima[] | { error: string }>(
    `/docSegmentado/contenido/${TIPO_DOC[tipo]}`,
    { nregistro, seccion },
  );
  if (respuesta && !Array.isArray(respuesta)) {
    throw new CimaError(
      "sin_documento",
      `La sección ${seccion} no existe en ${NOMBRE_DOC[tipo]} o no está disponible por secciones. ` +
        "Consulta antes la lista de secciones.",
    );
  }
  const partes = comprobarSecciones(respuesta, tipo);
  // La sección pedida y sus subsecciones (4.2 → 4.2.1, 4.2.2…)
  const texto = partes
    .map((p) => {
      const cuerpo = p.contenido ? htmlATexto(p.contenido) : "";
      return p.seccion === seccion
        ? cuerpo
        : `${p.seccion} ${p.titulo}\n${cuerpo}`;
    })
    .filter(Boolean)
    .join("\n")
    .trim();
  const principal = partes.find((p) => p.seccion === seccion) ?? partes[0];
  return { seccion, titulo: principal.titulo, texto };
}

// ─── Relación con el botiquín ──────────────────────────────────

/**
 * Medicamentos activos del botiquín que son o podrían ser el de la ficha:
 * mismo C.N., mismo nº de registro o nombre/principio activo parecidos.
 */
export function listEnBotiquin(ficha: FichaCima) {
  return listParecidos(
    {
      nombre: ficha.sugerencia.nombre,
      principio_activo: ficha.sugerencia.principio_activo,
      cn: ficha.presentacion?.cn ?? null,
      nregistro: ficha.nregistro,
    },
    { soloActivos: true },
  );
}

/**
 * Nº de registro de un medicamento a partir de lo que se tenga: el propio
 * nº, un código de la caja o un medicamento del botiquín.
 */
export async function resolverNregistro(ref: {
  nregistro?: string | null;
  codigo?: string | null;
  medicamento?: { cn: string | null; nregistro: string | null } | null;
}): Promise<string> {
  if (ref.nregistro) return ref.nregistro;
  if (ref.codigo) return (await consultarCodigo(ref.codigo)).ficha.nregistro;
  if (ref.medicamento?.nregistro) return ref.medicamento.nregistro;
  if (ref.medicamento?.cn) {
    return (await consultarCodigo(ref.medicamento.cn)).ficha.nregistro;
  }
  throw new CimaError(
    "codigo_invalido",
    "Este medicamento del botiquín no tiene C.N. ni nº de registro de CIMA. " +
      "Añádeselo (está en la caja) o busca el medicamento en CIMA por su nombre.",
  );
}
