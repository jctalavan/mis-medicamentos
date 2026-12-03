import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarCima,
  consultarNregistroCima,
  fichaCimaGuardado,
} from "@/actions/cima";
import {
  CN_IBUPROFENO,
  NREG_DALSY,
  NREG_IBUPROFENO,
  simularCima,
  urlsPedidas,
} from "../helpers/cima";

// Server Actions de CIMA para la web, con CIMA simulada. No lanzan: devuelven
// { ok: false, error } con el mensaje para mostrarlo en la página.

vi.mock("@/lib/services/medicamentos");

let cima: ReturnType<typeof simularCima>;

beforeEach(() => {
  cima = simularCima();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buscarCima", () => {
  it("un código de la caja devuelve su ficha", async () => {
    const r = await buscarCima(" 712729.1 ");
    expect(r).toMatchObject({
      ok: true,
      datos: {
        tipo: "ficha",
        consulta: {
          codigo: { cn: CN_IBUPROFENO },
          ficha: { nregistro: NREG_IBUPROFENO },
        },
      },
    });
  });

  it("un texto busca por nombre, solo comercializados", async () => {
    const r = await buscarCima("dalsy");
    expect(r).toMatchObject({
      ok: true,
      datos: {
        tipo: "lista",
        busqueda: { total: 1, resultados: [{ nregistro: NREG_DALSY }] },
      },
    });
    expect(urlsPedidas(cima)).toEqual(["/medicamentos?nombre=dalsy&comerc=1"]);
  });

  it("un número mal escrito da el error del código, no una búsqueda vacía", async () => {
    const r = await buscarCima("712729.2");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("712729.1");
    expect(cima).not.toHaveBeenCalled();
  });

  it("los errores de CIMA llegan como mensaje", async () => {
    const r = await buscarCima("999999");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain("CIMA no tiene ningún medicamento");
  });

  it("un error inesperado da un mensaje genérico", async () => {
    simularCima({ forzar: () => new Response("no es JSON") });
    expect(await buscarCima(CN_IBUPROFENO)).toEqual({
      ok: false,
      error: "No se ha podido consultar CIMA.",
    });
  });
});

describe("consultarNregistroCima y fichaCimaGuardado", () => {
  it("ficha por nº de registro", async () => {
    const r = await consultarNregistroCima(NREG_DALSY);
    expect(r).toMatchObject({ ok: true, datos: { nregistro: NREG_DALSY } });
  });

  it("ficha de un medicamento guardado; null si no tiene códigos", async () => {
    expect(
      await fichaCimaGuardado({ cn: CN_IBUPROFENO, nregistro: null }),
    ).toMatchObject({ ok: true, datos: { nregistro: NREG_IBUPROFENO } });
    expect(await fichaCimaGuardado({ cn: null, nregistro: null })).toEqual({
      ok: true,
      datos: null,
    });
  });
});
