import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateApiKey } from "@/lib/api-auth";

const CLAVE = "clave-secreta";

function peticion(headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/medicamentos", { headers });
}

async function cuerpo(response: Response | null) {
  expect(response).not.toBeNull();
  return { status: response!.status, json: await response!.json() };
}

describe("validateApiKey", () => {
  beforeEach(() => {
    vi.stubEnv("API_KEY", CLAVE);
  });

  it("acepta la clave en X-API-Key", () => {
    expect(validateApiKey(peticion({ "X-API-Key": CLAVE }))).toBeNull();
  });

  it("acepta la clave en Authorization: Bearer", () => {
    expect(
      validateApiKey(peticion({ Authorization: `Bearer ${CLAVE}` })),
    ).toBeNull();
  });

  it.each([
    ["sin clave", {}],
    ["con una clave errónea", { "X-API-Key": "otra-clave-xx" }],
    ["con una clave de otra longitud", { "X-API-Key": "x" }],
    ["con Bearer erróneo", { Authorization: "Bearer otra" }],
    ["con otro esquema de autorización", { Authorization: `Basic ${CLAVE}` }],
    ["con Bearer vacío", { Authorization: "Bearer " }],
  ])("rechaza con 401 %s", async (_, headers) => {
    expect(await cuerpo(validateApiKey(peticion(headers)))).toEqual({
      status: 401,
      json: { error: "No autorizado. API key inválida o no proporcionada." },
    });
  });

  it("da prioridad a X-API-Key sobre Authorization", async () => {
    const response = validateApiKey(
      peticion({ "X-API-Key": "mala", Authorization: `Bearer ${CLAVE}` }),
    );
    expect((await cuerpo(response)).status).toBe(401);
  });

  it("responde 500 si no está configurada la API_KEY", async () => {
    vi.stubEnv("API_KEY", "");
    expect(
      await cuerpo(validateApiKey(peticion({ "X-API-Key": CLAVE }))),
    ).toEqual({
      status: 500,
      json: {
        error: "API no configurada. Falta la variable de entorno API_KEY.",
      },
    });
  });
});
