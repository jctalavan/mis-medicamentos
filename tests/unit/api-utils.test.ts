import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  handleApiError,
  jsonError,
  readJson,
  validationError,
} from "@/lib/api-utils";
import { errorPrisma } from "../helpers/datos";

async function cuerpo(response: Response) {
  return { status: response.status, json: await response.json() };
}

describe("jsonError", () => {
  it("responde { error } con el estado indicado", async () => {
    expect(await cuerpo(jsonError("No encontrado", 404))).toEqual({
      status: 404,
      json: { error: "No encontrado" },
    });
  });

  it("añade campos extra", async () => {
    expect(
      await cuerpo(jsonError("Datos inválidos", 400, { details: { a: 1 } })),
    ).toEqual({
      status: 400,
      json: { error: "Datos inválidos", details: { a: 1 } },
    });
  });
});

describe("validationError", () => {
  it("devuelve 400 con los errores por campo", async () => {
    const schema = z.object({ nombre: z.string().min(1, "Obligatorio") });
    const { error } = schema.safeParse({ nombre: "" });
    expect(await cuerpo(validationError(error!))).toEqual({
      status: 400,
      json: { error: "Datos inválidos", details: { nombre: ["Obligatorio"] } },
    });
  });

  it("incluye los errores generales en '_'", async () => {
    const schema = z
      .object({ a: z.number().optional() })
      .refine((v) => v.a !== undefined, { error: "Falta algo" });
    const { error } = schema.safeParse({});
    expect((await cuerpo(validationError(error!))).json.details).toEqual({
      _: ["Falta algo"],
    });
  });
});

describe("readJson", () => {
  it("lee un cuerpo JSON", async () => {
    const request = new Request("http://localhost", {
      method: "POST",
      body: '{"a":1}',
    });
    expect(await readJson(request)).toEqual({ a: 1 });
  });

  it("devuelve null si el cuerpo no es JSON", async () => {
    const request = new Request("http://localhost", {
      method: "POST",
      body: "no es json",
    });
    expect(await readJson(request)).toBeNull();
  });

  it("devuelve null si no hay cuerpo", async () => {
    expect(
      await readJson(new Request("http://localhost", { method: "POST" })),
    ).toBeNull();
  });
});

describe("handleApiError", () => {
  it.each(["P2025", "P2003"])("traduce %s a 404", async (code) => {
    expect(
      await cuerpo(
        handleApiError(
          errorPrisma(code),
          "borrar",
          "Medicamento no encontrado",
        ),
      ),
    ).toEqual({ status: 404, json: { error: "Medicamento no encontrado" } });
  });

  it("usa un mensaje de no encontrado genérico por defecto", async () => {
    expect(
      (await cuerpo(handleApiError(errorPrisma("P2025"), "borrar"))).json,
    ).toEqual({ error: "Recurso no encontrado" });
  });

  it("traduce P2007 (id con formato inválido) a 400", async () => {
    expect(await cuerpo(handleApiError(errorPrisma("P2007"), "ver"))).toEqual({
      status: 400,
      json: {
        error: "Identificador con formato inválido (se espera un UUID)",
      },
    });
  });

  it("registra el resto de errores y responde 500", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("fallo");
    expect(await cuerpo(handleApiError(error, "obtener medicamentos"))).toEqual(
      {
        status: 500,
        json: { error: "Error al obtener medicamentos" },
      },
    );
    expect(consola).toHaveBeenCalledWith(
      "Error al obtener medicamentos:",
      error,
    );
  });

  it("responde 500 a otros códigos de Prisma", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      (await cuerpo(handleApiError(errorPrisma("P2002"), "crear"))).status,
    ).toBe(500);
  });
});
