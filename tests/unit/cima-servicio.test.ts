import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarEnCima,
  CimaError,
  consultarCodigo,
  consultarGuardado,
  consultarNregistro,
  leerSeccion,
  listEnBotiquin,
  resolverNregistro,
  seccionesDocumento,
} from "@/lib/services/cima";
import { listParecidos } from "@/lib/services/medicamentos";
import {
  CN_IBUPROFENO,
  dalsy,
  EAN_IBUPROFENO,
  ibuprofeno,
  NREG_DALSY,
  NREG_IBUPROFENO,
  simularCima,
  urlsPedidas,
} from "../helpers/cima";

// Cliente de CIMA (lib/services/cima.ts) contra una CIMA simulada.

vi.mock("@/lib/services/medicamentos");

let cima: ReturnType<typeof simularCima>;

beforeEach(() => {
  cima = simularCima();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function errorCima(promesa: Promise<unknown>) {
  const error = await promesa.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(CimaError);
  return error as CimaError;
}

describe("consultarCodigo", () => {
  it("consulta CIMA por el C.N. leído de cualquier formato", async () => {
    const { codigo, ficha } = await consultarCodigo(EAN_IBUPROFENO);
    expect(codigo).toEqual({ cn: CN_IBUPROFENO, origen: "ean13" });
    expect(ficha.nregistro).toBe(NREG_IBUPROFENO);
    expect(ficha.presentacion?.cn).toBe(CN_IBUPROFENO);
    expect(urlsPedidas(cima)).toEqual([`/medicamento?cn=${CN_IBUPROFENO}`]);
  });

  it("pide JSON, con tiempo límite y caché de una hora", async () => {
    await consultarCodigo(CN_IBUPROFENO);
    const [url, opciones] = cima.mock.calls[0] as unknown as [
      string,
      RequestInit & { next?: { revalidate: number } },
    ];
    expect(url).toMatch(
      /^https:\/\/cima\.aemps\.es\/cima\/rest\/medicamento\?/,
    );
    expect(opciones.headers).toEqual({ Accept: "application/json" });
    expect(opciones.signal).toBeInstanceOf(AbortSignal);
    expect(opciones.next).toEqual({ revalidate: 3600 });
  });

  it("devuelve la caducidad y el lote del DataMatrix", async () => {
    const { codigo } = await consultarCodigo(
      "(01)08470007127291(17)280500(10)L123",
    );
    expect(codigo).toMatchObject({ caducidad: "2028-05-31", lote: "L123" });
  });

  it("un código mal escrito no llega a consultar CIMA", async () => {
    const error = await errorCima(consultarCodigo("712729.2"));
    expect(error.tipo).toBe("codigo_invalido");
    expect(cima).not.toHaveBeenCalled();
  });

  it("CIMA responde 204: no encontrado, con una pista sobre parafarmacia", async () => {
    const error = await errorCima(consultarCodigo("999999"));
    expect(error.tipo).toBe("no_encontrado");
    expect(error.message).toContain("999999");
    expect(error.message).toContain("parafarmacia");
  });

  it("error de CIMA o de red: no disponible", async () => {
    cima = simularCima({
      forzar: () => new Response("Error", { status: 503 }),
    });
    const caida = await errorCima(consultarCodigo(CN_IBUPROFENO));
    expect(caida.tipo).toBe("no_disponible");
    expect(caida.message).toContain("503");

    cima = simularCima({
      forzar: () => Promise.reject(new TypeError("fetch failed")),
    });
    const sinRed = await errorCima(consultarCodigo(CN_IBUPROFENO));
    expect(sinRed.tipo).toBe("no_disponible");
    expect(sinRed.message).toContain("No se ha podido conectar");
  });
});

describe("consultarNregistro y consultarGuardado", () => {
  it("consulta por nº de registro (sin presentación concreta)", async () => {
    const ficha = await consultarNregistro(` ${NREG_IBUPROFENO} `);
    expect(ficha.nregistro).toBe(NREG_IBUPROFENO);
    expect(ficha.presentacion).toBeNull();
    expect(urlsPedidas(cima)).toEqual([
      `/medicamento?nregistro=${NREG_IBUPROFENO}`,
    ]);
  });

  it("nº de registro inexistente", async () => {
    expect((await errorCima(consultarNregistro("1"))).tipo).toBe(
      "no_encontrado",
    );
  });

  it("un medicamento guardado se consulta por C.N. si lo tiene", async () => {
    const ficha = await consultarGuardado({
      cn: CN_IBUPROFENO,
      nregistro: NREG_IBUPROFENO,
    });
    expect(ficha?.presentacion?.cn).toBe(CN_IBUPROFENO);
    expect(urlsPedidas(cima)).toEqual([`/medicamento?cn=${CN_IBUPROFENO}`]);
  });

  it("si no, por nº de registro; sin ninguno de los dos, null", async () => {
    const ficha = await consultarGuardado({ cn: null, nregistro: NREG_DALSY });
    expect(ficha?.nregistro).toBe(NREG_DALSY);
    expect(await consultarGuardado({ cn: null, nregistro: null })).toBeNull();
    expect(cima).toHaveBeenCalledTimes(1);
  });
});

describe("buscarEnCima", () => {
  const nombres = (r: Awaited<ReturnType<typeof buscarEnCima>>) =>
    r.resultados.map((m) => m.nombre);

  it("pide a CIMA la palabra más larga y filtra por el resto", async () => {
    const r = await buscarEnCima("Cinfa ibuprofeno 600");
    expect(nombres(r)).toEqual([
      "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG",
    ]);
    expect(urlsPedidas(cima)).toEqual(["/medicamentos?nombre=ibuprofeno"]);
  });

  it("no distingue tildes ni mayúsculas y separa '600mg'", async () => {
    const r = await buscarEnCima("IBUPRÓFENO 600mg");
    expect(r.total).toBe(1);
  });

  it("los números cuentan enteros: 'dalsy 20' no encuentra 'DALSY 200'", async () => {
    expect(nombres(await buscarEnCima("dalsy 20"))).toEqual([
      "DALSY 20 mg/ml SUSPENSION ORAL",
    ]);
    expect(nombres(await buscarEnCima("dalsy 200"))).toEqual([
      "DALSY 200 mg GRANULADO EFERVESCENTE",
    ]);
  });

  it("si solo hay números, se le pide a CIMA el número", async () => {
    await buscarEnCima("600");
    expect(urlsPedidas(cima)[0]).toBe("/medicamentos?nombre=600");
  });

  it("los comercializados van primero y luego por nombre", async () => {
    expect(nombres(await buscarEnCima("dalsy"))).toEqual([
      "DALSY 20 mg/ml SUSPENSION ORAL",
      "DALSY 200 mg GRANULADO EFERVESCENTE",
    ]);
  });

  it("solo comercializados: lo pide a CIMA con comerc=1", async () => {
    const r = await buscarEnCima("dalsy", { soloComercializados: true });
    expect(nombres(r)).toEqual(["DALSY 20 mg/ml SUSPENSION ORAL"]);
    expect(urlsPedidas(cima)).toEqual(["/medicamentos?nombre=dalsy&comerc=1"]);
  });

  it("si no hay nada por nombre, busca por principio activo", async () => {
    const r = await buscarEnCima("ibuprofeno dalsy");
    expect(nombres(r)).toEqual([
      "DALSY 20 mg/ml SUSPENSION ORAL",
      "DALSY 200 mg GRANULADO EFERVESCENTE",
    ]);
    expect(urlsPedidas(cima)).toEqual([
      "/medicamentos?nombre=ibuprofeno",
      "/medicamentos?practiv1=ibuprofeno",
    ]);
  });

  it("limita los resultados pero cuenta el total", async () => {
    const r = await buscarEnCima("dalsy", { limite: 1 });
    expect(r.total).toBe(2);
    expect(r.resultados).toHaveLength(1);
  });

  it("texto vacío: sin resultados y sin consultar CIMA", async () => {
    expect(await buscarEnCima("   ")).toEqual({ total: 0, resultados: [] });
    expect(cima).not.toHaveBeenCalled();
  });

  it("sin resultados en ningún sitio", async () => {
    expect(await buscarEnCima("noexiste")).toEqual({
      total: 0,
      resultados: [],
    });
  });
});

describe("prospecto por secciones", () => {
  it("lista las secciones", async () => {
    expect(await seccionesDocumento(NREG_IBUPROFENO)).toEqual([
      { seccion: "1", titulo: "Qué es Ibuprofeno Cinfa y para qué se utiliza" },
      {
        seccion: "2",
        titulo: "Qué necesita saber antes de empezar a tomar Ibuprofeno Cinfa",
      },
      { seccion: "3", titulo: "Cómo tomar Ibuprofeno Cinfa" },
    ]);
    expect(urlsPedidas(cima)).toEqual([
      `/docSegmentado/secciones/2?nregistro=${NREG_IBUPROFENO}`,
    ]);
  });

  it("CIMA responde { error } si no hay secciones: sin_documento", async () => {
    const error = await errorCima(seccionesDocumento(NREG_DALSY));
    expect(error.tipo).toBe("sin_documento");
    expect(error.message).toContain("El prospecto");
    expect(error.message).toContain("PDF");
  });

  it("la ficha técnica es el documento 1", async () => {
    const error = await errorCima(
      seccionesDocumento(NREG_IBUPROFENO, "ficha_tecnica"),
    );
    expect(error.message).toContain("La ficha técnica");
    expect(urlsPedidas(cima)).toEqual([
      `/docSegmentado/secciones/1?nregistro=${NREG_IBUPROFENO}`,
    ]);
  });

  it("lee una sección como texto, con sus subsecciones", async () => {
    expect(await leerSeccion(NREG_IBUPROFENO, "3")).toEqual({
      seccion: "3",
      titulo: "Cómo tomar Ibuprofeno Cinfa",
      texto:
        "Adultos: 1 comprimido cada 6 a 8 horas.\n" +
        "- No tome más de 2.400 mg al día.\n" +
        "3.1 Si toma más del que debe\n" +
        "Consulte a su médico.",
    });
  });

  it("una sección que no existe: sin_documento", async () => {
    const error = await errorCima(leerSeccion(NREG_IBUPROFENO, "9"));
    expect(error.tipo).toBe("sin_documento");
    expect(error.message).toContain("La sección 9 no existe");
  });
});

describe("relación con el botiquín", () => {
  it("listEnBotiquin busca parecidos activos por nombre, principio, C.N. y nº de registro", async () => {
    vi.mocked(listParecidos).mockResolvedValue([]);
    const { ficha } = await consultarCodigo(CN_IBUPROFENO);
    await listEnBotiquin(ficha);
    expect(listParecidos).toHaveBeenCalledWith(
      {
        nombre: "Ibuprofeno Cinfa 600 mg",
        principio_activo: "ibuprofeno",
        cn: CN_IBUPROFENO,
        nregistro: NREG_IBUPROFENO,
      },
      { soloActivos: true },
    );
  });

  it("resolverNregistro: el nº dado, el del código o el del medicamento", async () => {
    expect(await resolverNregistro({ nregistro: "123" })).toBe("123");
    expect(await resolverNregistro({ codigo: EAN_IBUPROFENO })).toBe(
      NREG_IBUPROFENO,
    );
    expect(
      await resolverNregistro({
        medicamento: { cn: CN_IBUPROFENO, nregistro: "456" },
      }),
    ).toBe("456");
    expect(
      await resolverNregistro({
        medicamento: { cn: CN_IBUPROFENO, nregistro: null },
      }),
    ).toBe(NREG_IBUPROFENO);
  });

  it("resolverNregistro: un medicamento sin códigos explica qué hacer", async () => {
    const error = await errorCima(
      resolverNregistro({ medicamento: { cn: null, nregistro: null } }),
    );
    expect(error.tipo).toBe("codigo_invalido");
    expect(error.message).toContain("no tiene C.N. ni nº de registro");
  });
});

describe("datos simulados", () => {
  it("la búsqueda de CIMA no trae presentaciones (como la real)", async () => {
    const r = await fetch(
      "https://cima.aemps.es/cima/rest/medicamentos?nombre=dalsy",
    );
    const { resultados } = await r.json();
    expect(resultados[0].presentaciones).toBeUndefined();
    expect(dalsy().presentaciones).toHaveLength(1);
    expect(ibuprofeno().presentaciones).toHaveLength(2);
  });
});
