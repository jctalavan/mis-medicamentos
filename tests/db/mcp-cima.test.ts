import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { crearMedicamento } from "../helpers/db";
import { error, ok } from "../helpers/mcp";
import {
  CN_IBUPROFENO,
  dalsy,
  ibuprofeno,
  NREG_DALSY,
  NREG_IBUPROFENO,
  simularCima,
} from "../helpers/cima";

// Herramientas MCP de CIMA de extremo a extremo (ruta /api/mcp →
// herramientas → servicios → PostgreSQL), con CIMA simulada.

const DATAMATRIX = "(01)08470007127291(17)280500(10)L123";

beforeEach(() => {
  simularCima();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("consultar_cima", () => {
  it("por DataMatrix: ficha compacta y datos para crear con la caducidad", async () => {
    const r = await ok("consultar_cima", { codigo: DATAMATRIX });
    expect(r).toEqual({
      codigo_leido: {
        cn: CN_IBUPROFENO,
        caducidad: "2028-05-31",
        lote: "L123",
      },
      nregistro: NREG_IBUPROFENO,
      nombre:
        "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG",
      envase:
        "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG, 40 comprimidos",
      principio_activo: "ibuprofeno",
      dosis: "600 mg",
      forma: "COMPRIMIDO RECUBIERTO CON PELÍCULA",
      laboratorio: "Laboratorios Cinfa, S.A.",
      receta: true,
      avisos: ["Necesita receta médica."],
      prospecto_pdf: expect.stringContaining(`P_${NREG_IBUPROFENO}.pdf`),
      url_cima: expect.stringContaining(`nregistro=${NREG_IBUPROFENO}`),
      datos_para_crear: {
        nombre: "Ibuprofeno Cinfa 600 mg",
        principio_activo: "ibuprofeno",
        categoria: "antiinflamatorio",
        unidad: "comprimidos",
        stock: 40,
        fecha_caducidad: "2028-05-31",
        cn: CN_IBUPROFENO,
        nregistro: NREG_IBUPROFENO,
      },
      mensaje: expect.stringContaining(
        "La fecha de caducidad viene del DataMatrix.",
      ),
    });
    expect(r.mensaje).toContain("crear_medicamento con datos_para_crear");
  });

  it("sin caducidad en el código, pide preguntarla", async () => {
    const r = await ok("consultar_cima", { codigo: "712729.1" });
    expect(r.codigo_leido).toEqual({ cn: CN_IBUPROFENO });
    expect(r.datos_para_crear.fecha_caducidad).toBeUndefined();
    expect(r.mensaje).toContain("Pregunta la fecha de caducidad");
  });

  it("por nº de registro (sin envase concreto)", async () => {
    const r = await ok("consultar_cima", { nregistro: NREG_DALSY });
    expect(r.codigo_leido).toBeUndefined();
    expect(r.nregistro).toBe(NREG_DALSY);
    expect(r.avisos).toBeUndefined();
  });

  it("los datos para crear sirven tal cual para crear_medicamento", async () => {
    const { datos_para_crear } = await ok("consultar_cima", {
      codigo: DATAMATRIX,
    });
    await ok("crear_medicamento", datos_para_crear);
    expect(await prisma.medicamento.findFirstOrThrow()).toMatchObject({
      nombre: "Ibuprofeno Cinfa 600 mg",
      cantidad: 40,
      fecha_caducidad: new Date("2028-05-31"),
      cn: CN_IBUPROFENO,
      nregistro: NREG_IBUPROFENO,
    });
  });

  it("avisa de lo que ya hay en el botiquín (solo activos)", async () => {
    const mismo = await crearMedicamento({
      nombre: "Ibuprofeno del cajón",
      cn: CN_IBUPROFENO,
    });
    await crearMedicamento({
      nombre: "Ibuprofeno viejo",
      nregistro: NREG_IBUPROFENO,
      activo: false,
    });
    const r = await ok("consultar_cima", { codigo: CN_IBUPROFENO });
    expect(r.en_botiquin).toEqual([
      expect.objectContaining({
        id: mismo.id,
        parecido: "probable",
        motivo: "mismo código nacional (C.N.)",
      }),
    ]);
    expect(r.mensaje).toContain("Ya hay en el botiquín");
  });

  it.each([
    [{}, "uno de los dos"],
    [{ codigo: CN_IBUPROFENO, nregistro: NREG_IBUPROFENO }, "uno de los dos"],
    [{ codigo: "712729.2" }, "712729.1"],
    [
      { codigo: "999999" },
      "CIMA no tiene ningún medicamento con el C.N. 999999",
    ],
    [{ nregistro: "1" }, "nº de registro 1"],
  ])("errores con mensaje útil: %j", async (args, mensaje) => {
    expect(await error("consultar_cima", args)).toContain(mensaje);
  });

  it("valida que el nº de registro sean cifras", async () => {
    expect(await error("consultar_cima", { nregistro: "abc" })).toContain(
      "solo cifras",
    );
  });

  it("CIMA caída: error que pide reintentar", async () => {
    simularCima({ forzar: () => new Response("", { status: 503 }) });
    expect(await error("consultar_cima", { codigo: CN_IBUPROFENO })).toContain(
      "Inténtalo de nuevo más tarde",
    );
  });
});

describe("buscar_en_cima", () => {
  it("lista los comercializados con su nº de registro", async () => {
    const r = await ok("buscar_en_cima", { texto: "dalsy" });
    expect(r).toEqual({
      total: 1,
      resultados: [
        {
          nregistro: NREG_DALSY,
          nombre: "DALSY 20 mg/ml SUSPENSION ORAL",
          principio_activo: "ibuprofeno",
          laboratorio: "Viatris Healthcare Limited",
          receta: false,
        },
      ],
      mensaje:
        "Para ver la ficha de uno o añadirlo al botiquín, llama a consultar_cima con su nregistro.",
    });
  });

  it("con solo_comercializados = false marca los retirados", async () => {
    const r = await ok("buscar_en_cima", {
      texto: "dalsy",
      solo_comercializados: false,
    });
    expect(r.total).toBe(2);
    expect(r.resultados[1]).toMatchObject({
      nregistro: "70001",
      comercializado: false,
    });
  });

  it("sin resultados, sugiere cómo ampliar la búsqueda", async () => {
    const r = await ok("buscar_en_cima", { texto: "dalsy 400" });
    expect(r.total).toBe(0);
    expect(r.mensaje).toContain("solo_comercializados = false");
  });

  it("exige al menos 2 letras", async () => {
    expect(await error("buscar_en_cima", { texto: "a" })).toContain(
      "al menos 2 letras",
    );
  });
});

describe("leer_prospecto", () => {
  it("sin sección: la lista de secciones", async () => {
    expect(await ok("leer_prospecto", { nregistro: NREG_IBUPROFENO })).toEqual({
      nregistro: NREG_IBUPROFENO,
      documento: "prospecto",
      secciones: [
        "1. Qué es Ibuprofeno Cinfa y para qué se utiliza",
        "2. Qué necesita saber antes de empezar a tomar Ibuprofeno Cinfa",
        "3. Cómo tomar Ibuprofeno Cinfa",
      ],
      mensaje:
        "Vuelve a llamar con 'seccion' (el número) para leer la que necesites.",
    });
  });

  it("con sección: el texto oficial", async () => {
    const r = await ok("leer_prospecto", {
      codigo: CN_IBUPROFENO,
      seccion: "3",
    });
    expect(r).toMatchObject({
      nregistro: NREG_IBUPROFENO,
      seccion: "3",
      titulo: "Cómo tomar Ibuprofeno Cinfa",
      texto: expect.stringContaining("No tome más de 2.400 mg al día."),
    });
    expect(r.parte).toBeUndefined();
    expect(r.mensaje).toContain("no inventes nada");
  });

  it("de un medicamento del botiquín por su id", async () => {
    const med = await crearMedicamento({
      nombre: "Ibuprofeno",
      nregistro: NREG_IBUPROFENO,
    });
    const r = await ok("leer_prospecto", { id: med.id, seccion: "1" });
    expect(r.texto).toBe(
      "El ibuprofeno pertenece al grupo de los antiinflamatorios no esteroideos (AINE).",
    );
  });

  it("un medicamento del botiquín sin códigos: cómo arreglarlo", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno" });
    expect(await error("leer_prospecto", { id: med.id })).toContain(
      "no tiene C.N. ni nº de registro",
    );
  });

  it("id inexistente", async () => {
    expect(
      await error("leer_prospecto", {
        id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
      }),
    ).toContain("buscar_medicamentos");
  });

  it("sin prospecto por secciones: remite al PDF", async () => {
    expect(await error("leer_prospecto", { nregistro: NREG_DALSY })).toContain(
      "PDF",
    );
  });

  it("exige uno y solo uno de id, nregistro o codigo", async () => {
    expect(await error("leer_prospecto", {})).toContain("uno (y solo uno)");
    expect(
      await error("leer_prospecto", {
        nregistro: NREG_IBUPROFENO,
        codigo: CN_IBUPROFENO,
      }),
    ).toContain("uno (y solo uno)");
  });

  it("valida el número de sección", async () => {
    expect(
      await error("leer_prospecto", {
        nregistro: NREG_IBUPROFENO,
        seccion: "Cómo tomar",
      }),
    ).toContain("número de una sección");
  });

  it("divide las secciones largas en partes", async () => {
    const parrafo = "Texto del prospecto. ".repeat(20).trim();
    simularCima({
      medicamentos: [ibuprofeno(), dalsy()],
      contenido: {
        [NREG_IBUPROFENO]: {
          "4": [
            {
              seccion: "4",
              titulo: "Posibles efectos adversos",
              // ~8.400 caracteres: dos partes de como mucho 6.000
              contenido: `<p>${parrafo}</p>`.repeat(20),
            },
          ],
        },
      },
    });
    const args = { nregistro: NREG_IBUPROFENO, seccion: "4" };
    const primera = await ok("leer_prospecto", args);
    expect(primera).toMatchObject({ parte: 1, total_partes: 2 });
    expect(primera.texto.length).toBeLessThanOrEqual(6000);
    expect(primera.mensaje).toContain("pide parte = 2");

    const segunda = await ok("leer_prospecto", { ...args, parte: 2 });
    expect(segunda).toMatchObject({ parte: 2, total_partes: 2 });
    expect(segunda.mensaje).not.toContain("pide parte");

    expect(await error("leer_prospecto", { ...args, parte: 3 })).toContain(
      "solo tiene 2 parte(s)",
    );
  });
});

describe("relación con registrar_toma", () => {
  it("dos medicamentos con el mismo nº de registro bloquean la toma", async () => {
    const elegido = await crearMedicamento({
      nombre: "Pastillas de la cabeza",
      nregistro: NREG_IBUPROFENO,
      cantidad: 5,
    });
    await crearMedicamento({
      nombre: "Caja nueva",
      nregistro: NREG_IBUPROFENO,
    });
    const texto = await error("registrar_toma", {
      medicamento_id: elegido.id,
    });
    expect(texto).toContain("NO se ha registrado la toma");
    expect(texto).toContain("mismo nº de registro");
    expect(await prisma.administracion.count()).toBe(0);
  });
});
