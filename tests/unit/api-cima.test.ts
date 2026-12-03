import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as rutaCima from "@/app/api/cima/route";
import * as rutaCimaCodigo from "@/app/api/cima/[codigo]/route";
import * as rutaProspecto from "@/app/api/cima/prospecto/route";
import { getMedicamentoById, listParecidos } from "@/lib/services/medicamentos";
import { API_KEY, peticion, respuesta } from "../helpers/api";
import { medicamento, UUID } from "../helpers/datos";
import {
  CN_IBUPROFENO,
  NREG_DALSY,
  NREG_IBUPROFENO,
  simularCima,
  urlsPedidas,
} from "../helpers/cima";

// Rutas REST de CIMA con CIMA simulada y los servicios del botiquín
// simulados.

vi.mock("@/lib/services/medicamentos");

let cima: ReturnType<typeof simularCima>;

beforeEach(() => {
  vi.stubEnv("API_KEY", API_KEY);
  cima = simularCima();
  vi.mocked(listParecidos).mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const get = async (ruta: string) =>
  respuesta(await rutaCima.GET(peticion(`/api/cima${ruta}`)));
const prospecto = async (ruta: string) =>
  respuesta(await rutaProspecto.GET(peticion(`/api/cima/prospecto${ruta}`)));

describe("autenticación", () => {
  it("las tres rutas exigen la API key", async () => {
    const sinClave = (ruta: string) => peticion(ruta, { apiKey: null });
    expect(
      (await rutaCima.GET(sinClave("/api/cima?codigo=712729"))).status,
    ).toBe(401);
    expect(
      (
        await rutaCimaCodigo.GET(sinClave("/api/cima/712729"), {
          params: Promise.resolve({ codigo: "712729" }),
        })
      ).status,
    ).toBe(401);
    expect(
      (await rutaProspecto.GET(sinClave("/api/cima/prospecto?nregistro=1")))
        .status,
    ).toBe(401);
    expect(cima).not.toHaveBeenCalled();
  });
});

describe("GET /api/cima", () => {
  it("por código: ficha, lo leído del código y sugerencia lista para POST", async () => {
    const { status, json } = await get(
      `?codigo=${encodeURIComponent("(01)08470007127291(17)280500(10)L1")}`,
    );
    expect(status).toBe(200);
    expect(json).toMatchObject({
      codigo_leido: {
        cn: CN_IBUPROFENO,
        origen: "datamatrix",
        caducidad: "2028-05-31",
        lote: "L1",
      },
      nregistro: NREG_IBUPROFENO,
      presentacion: { cn: CN_IBUPROFENO },
      en_botiquin: [],
    });
    expect(json.sugerencia).toEqual({
      nombre: "Ibuprofeno Cinfa 600 mg",
      principio_activo: "ibuprofeno",
      categoria: "antiinflamatorio",
      unidad: "comprimidos",
      cantidad: 40,
      fecha_caducidad: "2028-05-31",
      cn: CN_IBUPROFENO,
      nregistro: NREG_IBUPROFENO,
    });
  });

  it("la sugerencia no lleva campos nulos", async () => {
    const { json } = await get(`?nregistro=${NREG_IBUPROFENO}`);
    expect(json.codigo_leido).toBeUndefined();
    expect(json.sugerencia).toEqual({
      nombre: "Ibuprofeno Cinfa 600 mg",
      principio_activo: "ibuprofeno",
      categoria: "antiinflamatorio",
      unidad: "comprimidos",
      nregistro: NREG_IBUPROFENO,
    });
  });

  it("incluye los medicamentos del botiquín que son o podrían ser este", async () => {
    vi.mocked(listParecidos).mockResolvedValue([
      {
        medicamento: medicamento({ cn: CN_IBUPROFENO }),
        nivel: "probable",
        motivo: "mismo código nacional (C.N.)",
      },
    ]);
    const { json } = await get(`?codigo=${CN_IBUPROFENO}`);
    expect(json.en_botiquin).toEqual([
      expect.objectContaining({
        id: UUID,
        cn: CN_IBUPROFENO,
        parecido: "probable",
        motivo: "mismo código nacional (C.N.)",
      }),
    ]);
  });

  it("por nombre: búsqueda (comercializados=true filtra)", async () => {
    const todos = await get("?nombre=dalsy");
    expect(todos.status).toBe(200);
    expect(todos.json.total).toBe(2);

    const venta = await get("?nombre=dalsy&comercializados=true");
    expect(venta.json).toEqual({
      total: 1,
      resultados: [expect.objectContaining({ nregistro: NREG_DALSY })],
    });
  });

  it.each([[""], ["?codigo=712729&nombre=dalsy"], ["?nombre=%20"]])(
    "exige uno y solo uno de codigo, nregistro o nombre (%s)",
    async (ruta) => {
      const { status, json } = await get(ruta);
      expect(status).toBe(400);
      expect(json.error).toContain("codigo, nregistro o nombre");
    },
  );

  it("código mal escrito: 400 con la explicación", async () => {
    const { status, json } = await get("?codigo=712729.2");
    expect(status).toBe(400);
    expect(json.error).toContain("712729.1");
  });

  it("no está en CIMA: 404", async () => {
    const { status, json } = await get("?codigo=999999");
    expect(status).toBe(404);
    expect(json.error).toContain("999999");
  });

  it("CIMA caída: 502", async () => {
    simularCima({ forzar: () => new Response("", { status: 500 }) });
    const { status, json } = await get(`?codigo=${CN_IBUPROFENO}`);
    expect(status).toBe(502);
    expect(json.error).toContain("CIMA");
  });
});

describe("GET /api/cima/[codigo]", () => {
  it("es un atajo de ?codigo= (decodifica la ruta)", async () => {
    const codigo = "712729.1";
    const { status, json } = await respuesta(
      await rutaCimaCodigo.GET(
        peticion(`/api/cima/${encodeURIComponent(codigo)}`),
        { params: Promise.resolve({ codigo: encodeURIComponent(codigo) }) },
      ),
    );
    expect(status).toBe(200);
    expect(json.codigo_leido).toEqual({
      cn: CN_IBUPROFENO,
      origen: "cn_con_control",
    });
  });
});

describe("GET /api/cima/prospecto", () => {
  it("sin sección: lista de secciones y enlace a CIMA", async () => {
    const { status, json } = await prospecto(`?nregistro=${NREG_IBUPROFENO}`);
    expect(status).toBe(200);
    expect(json).toEqual({
      nregistro: NREG_IBUPROFENO,
      documento: "prospecto",
      secciones: [
        expect.objectContaining({ seccion: "1" }),
        expect.objectContaining({ seccion: "2" }),
        expect.objectContaining({ seccion: "3" }),
      ],
      url_cima: expect.stringContaining(`nregistro=${NREG_IBUPROFENO}`),
    });
  });

  it("con sección: su texto", async () => {
    const { json } = await prospecto(`?codigo=${CN_IBUPROFENO}&seccion=3`);
    expect(json).toMatchObject({
      nregistro: NREG_IBUPROFENO,
      documento: "prospecto",
      seccion: "3",
      titulo: "Cómo tomar Ibuprofeno Cinfa",
      texto: expect.stringContaining("cada 6 a 8 horas"),
    });
  });

  it("de un medicamento del botiquín, por su nº de registro", async () => {
    vi.mocked(getMedicamentoById).mockResolvedValue(
      medicamento({ nregistro: NREG_IBUPROFENO }),
    );
    const { status } = await prospecto(`?medicamento_id=${UUID}`);
    expect(status).toBe(200);
    expect(getMedicamentoById).toHaveBeenCalledWith(UUID);
    expect(urlsPedidas(cima)).toEqual([
      `/docSegmentado/secciones/2?nregistro=${NREG_IBUPROFENO}`,
    ]);
  });

  it("medicamento del botiquín inexistente: 404", async () => {
    vi.mocked(getMedicamentoById).mockResolvedValue(null);
    const { status, json } = await prospecto(`?medicamento_id=${UUID}`);
    expect(status).toBe(404);
    expect(json.error).toBe("Medicamento no encontrado");
  });

  it("medicamento del botiquín sin códigos de CIMA: 400", async () => {
    vi.mocked(getMedicamentoById).mockResolvedValue(medicamento());
    const { status, json } = await prospecto(`?medicamento_id=${UUID}`);
    expect(status).toBe(400);
    expect(json.error).toContain("no tiene C.N. ni nº de registro");
  });

  it("sin prospecto por secciones: 404 que remite al PDF", async () => {
    const { status, json } = await prospecto(`?nregistro=${NREG_DALSY}`);
    expect(status).toBe(404);
    expect(json.error).toContain("PDF");
  });

  it.each([
    ["", "nregistro, codigo o medicamento_id"],
    [
      `?nregistro=1&codigo=${CN_IBUPROFENO}`,
      "nregistro, codigo o medicamento_id",
    ],
    ["?nregistro=1&documento=otro", "prospecto o ficha_tecnica"],
    ["?nregistro=1&seccion=tres", "número de sección"],
  ])("valida los parámetros (%s)", async (ruta, mensaje) => {
    const { status, json } = await prospecto(ruta);
    expect(status).toBe(400);
    expect(json.error).toContain(mensaje);
    expect(cima).not.toHaveBeenCalled();
  });

  it("documento=ficha_tecnica consulta el documento 1", async () => {
    await prospecto(`?nregistro=${NREG_IBUPROFENO}&documento=ficha_tecnica`);
    expect(urlsPedidas(cima)).toEqual([
      `/docSegmentado/secciones/1?nregistro=${NREG_IBUPROFENO}`,
    ]);
  });
});
