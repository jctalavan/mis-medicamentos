import { vi } from "vitest";
import type { CimaMedicamento } from "@/lib/cima/ficha";

// CIMA (AEMPS) simulada para los tests: se sustituye `fetch` por una
// función que responde como la API real (204 si no existe, `{ error }` si
// no hay documento por secciones, búsqueda por subcadena literal…) con
// datos de ejemplo. Así se prueban los servicios, las rutas, las acciones
// y el servidor MCP sin red.

export const CN_IBUPROFENO = "712729"; // en la caja, 712729.1
export const EAN_IBUPROFENO = "8470007127291";
export const NREG_IBUPROFENO = "62386";
export const NREG_DALSY = "62480";

const BASE_FOTOS = "https://cima.aemps.es/cima/fotos/thumbnails";
const BASE_DOCS = "https://cima.aemps.es/cima";

export function ibuprofeno(
  datos: Partial<CimaMedicamento> = {},
): CimaMedicamento {
  return {
    nregistro: NREG_IBUPROFENO,
    nombre: "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG",
    pactivos: "IBUPROFENO",
    labtitular: "Laboratorios Cinfa, S.A.",
    cpresc: "Medicamento Sujeto A Prescripción Médica",
    estado: { aut: 1104537600000 },
    comerc: true,
    receta: true,
    generico: true,
    conduc: false,
    triangulo: false,
    psum: false,
    docs: [
      {
        tipo: 1,
        url: `${BASE_DOCS}/pdfs/ft/${NREG_IBUPROFENO}/FT_${NREG_IBUPROFENO}.pdf`,
        urlHtml: `${BASE_DOCS}/dochtml/ft/${NREG_IBUPROFENO}/FT_${NREG_IBUPROFENO}.html`,
        secc: true,
      },
      {
        tipo: 2,
        url: `${BASE_DOCS}/pdfs/p/${NREG_IBUPROFENO}/P_${NREG_IBUPROFENO}.pdf`,
        urlHtml: `${BASE_DOCS}/dochtml/p/${NREG_IBUPROFENO}/P_${NREG_IBUPROFENO}.html`,
        secc: true,
      },
    ],
    fotos: [
      {
        tipo: "materialas",
        url: `${BASE_FOTOS}/materialas/${NREG_IBUPROFENO}/${NREG_IBUPROFENO}_materialas.jpg`,
      },
    ],
    atcs: [
      {
        codigo: "M01A",
        nombre: "ANTIINFLAMATORIOS Y ANTIRREUMÁTICOS NO ESTEROIDEOS",
        nivel: 3,
      },
      { codigo: "M01AE01", nombre: "Ibuprofeno", nivel: 5 },
    ],
    principiosActivos: [
      { nombre: "IBUPROFENO", cantidad: "600", unidad: "mg" },
    ],
    viasAdministracion: [{ nombre: "VÍA ORAL" }],
    presentaciones: [
      {
        cn: CN_IBUPROFENO,
        nombre:
          "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG, 40 comprimidos",
        comerc: true,
        psum: false,
      },
      {
        cn: "712730",
        nombre:
          "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG, 20 comprimidos",
        comerc: false,
        psum: true,
      },
    ],
    formaFarmaceutica: { nombre: "COMPRIMIDO RECUBIERTO CON PELÍCULA" },
    vtm: { nombre: "ibuprofeno" },
    dosis: "600 mg",
    ...datos,
  };
}

export function dalsy(datos: Partial<CimaMedicamento> = {}): CimaMedicamento {
  return {
    nregistro: NREG_DALSY,
    nombre: "DALSY 20 mg/ml SUSPENSION ORAL",
    pactivos: "IBUPROFENO",
    labtitular: "Viatris Healthcare Limited",
    comerc: true,
    receta: false,
    generico: false,
    docs: [
      {
        tipo: 2,
        url: `${BASE_DOCS}/pdfs/p/${NREG_DALSY}/P_${NREG_DALSY}.pdf`,
        secc: false,
      },
    ],
    atcs: [{ codigo: "M01AE01", nombre: "Ibuprofeno" }],
    presentaciones: [
      {
        cn: "654321",
        nombre: "DALSY 20 mg/ml SUSPENSION ORAL, 1 frasco de 200 ml",
        comerc: true,
      },
    ],
    formaFarmaceutica: { nombre: "SUSPENSIÓN ORAL" },
    vtm: { nombre: "ibuprofeno" },
    dosis: "20 mg/ml",
    ...datos,
  };
}

/** Otro medicamento con "dalsy" en el nombre, retirado del mercado. */
export function dalsy200(): CimaMedicamento {
  return {
    nregistro: "70001",
    nombre: "DALSY 200 mg GRANULADO EFERVESCENTE",
    pactivos: "IBUPROFENO",
    labtitular: "Viatris Healthcare Limited",
    comerc: false,
    receta: false,
    presentaciones: [
      {
        cn: "700010",
        nombre: "DALSY 200 mg GRANULADO EFERVESCENTE, 20 sobres",
      },
    ],
    formaFarmaceutica: { nombre: "GRANULADO EFERVESCENTE" },
    vtm: { nombre: "ibuprofeno" },
  };
}

interface SeccionCima {
  seccion: string;
  titulo: string;
  orden?: number;
  contenido?: string;
}

/** Prospecto por secciones del ibuprofeno de ejemplo. */
export const PROSPECTO_IBUPROFENO: SeccionCima[] = [
  { seccion: "1", titulo: "Qué es Ibuprofeno Cinfa y para qué se utiliza" },
  {
    seccion: "2",
    titulo: "Qué necesita saber antes de empezar a tomar Ibuprofeno Cinfa",
  },
  { seccion: "3", titulo: "Cómo tomar Ibuprofeno Cinfa" },
];

const CONTENIDO_IBUPROFENO: Record<string, SeccionCima[]> = {
  "1": [
    {
      seccion: "1",
      titulo: PROSPECTO_IBUPROFENO[0].titulo,
      contenido:
        "<p>El ibuprofeno pertenece al grupo de los antiinflamatorios no esteroideos (AINE).</p><p>&nbsp;</p>",
    },
  ],
  "3": [
    {
      seccion: "3",
      titulo: PROSPECTO_IBUPROFENO[2].titulo,
      contenido:
        "<p>Adultos: 1 comprimido cada 6 a 8 horas.</p><ul><li>No tome m&aacute;s de 2.400 mg al d&iacute;a.</li></ul>",
    },
    {
      seccion: "3.1",
      titulo: "Si toma más del que debe",
      contenido: "<p>Consulte a su m&eacute;dico.</p>",
    },
  ],
};

export interface CimaSimulada {
  medicamentos?: CimaMedicamento[];
  /** Prospecto (tipo 2) por secciones, por nº de registro. */
  secciones?: Record<string, SeccionCima[]>;
  contenido?: Record<string, Record<string, SeccionCima[]>>;
  /** Respuesta forzada (p. ej. un 500 o un error de red). */
  forzar?: () => Response | Promise<Response>;
}

const contiene = (texto: string | undefined, buscado: string) =>
  (texto ?? "").toLowerCase().includes(buscado.toLowerCase());

/**
 * Sustituye `fetch` por una CIMA simulada. Por defecto tiene el ibuprofeno,
 * Dalsy y Dalsy 200, y el prospecto del ibuprofeno por secciones. Devuelve
 * el mock para comprobar las URL pedidas (ver `urlsPedidas`).
 */
export function simularCima(opciones: CimaSimulada = {}) {
  const medicamentos = opciones.medicamentos ?? [
    ibuprofeno(),
    dalsy(),
    dalsy200(),
  ];
  const secciones = opciones.secciones ?? {
    [NREG_IBUPROFENO]: PROSPECTO_IBUPROFENO,
  };
  const contenido = opciones.contenido ?? {
    [NREG_IBUPROFENO]: CONTENIDO_IBUPROFENO,
  };

  const responder = (url: URL): Response => {
    const p = url.searchParams;
    const ruta = url.pathname.replace("/cima/rest", "");
    const sinContenido = () => new Response(null, { status: 204 });

    if (ruta === "/medicamento") {
      const m = medicamentos.find((m) =>
        p.has("cn")
          ? m.presentaciones?.some((pr) => pr.cn === p.get("cn"))
          : m.nregistro === p.get("nregistro"),
      );
      return m ? Response.json(m) : sinContenido();
    }
    if (ruta === "/medicamentos") {
      const lista = medicamentos
        .filter((m) =>
          p.has("nombre")
            ? contiene(m.nombre, p.get("nombre")!)
            : contiene(m.pactivos, p.get("practiv1")!),
        )
        .filter((m) => p.get("comerc") !== "1" || m.comerc === true)
        // La búsqueda no trae presentaciones ni documentos.
        .map(({ presentaciones, docs, ...resto }) => resto); // eslint-disable-line @typescript-eslint/no-unused-vars
      return Response.json({
        totalFilas: lista.length,
        pagina: 1,
        tamanioPagina: 25,
        resultados: lista,
      });
    }
    const doc = /^\/docSegmentado\/(secciones|contenido)\/([12])$/.exec(ruta);
    if (doc) {
      const nreg = p.get("nregistro")!;
      const sinSecciones = Response.json({
        error: "No hay secciones para el documento solicitado",
      });
      // Solo hay prospectos (2); la ficha técnica (1) no tiene secciones.
      if (doc[2] === "1") return sinSecciones;
      if (doc[1] === "secciones") {
        return secciones[nreg] ? Response.json(secciones[nreg]) : sinSecciones;
      }
      const partes = contenido[nreg]?.[p.get("seccion")!];
      return partes ? Response.json(partes) : sinSecciones;
    }
    return new Response("No encontrado", { status: 404 });
  };

  const mock = vi.fn(async (entrada: string | URL | Request) => {
    if (opciones.forzar) return opciones.forzar();
    const url = new URL(entrada instanceof Request ? entrada.url : entrada);
    return responder(url);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

/** Ruta y parámetros de cada petición hecha a CIMA (simulada). */
export function urlsPedidas(mock: ReturnType<typeof simularCima>) {
  return mock.mock.calls.map(([entrada]) => {
    const url = new URL(String(entrada));
    return `${url.pathname.replace("/cima/rest", "")}${url.search}`;
  });
}
