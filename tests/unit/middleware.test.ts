import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// El middleware guarda si ya avisó por consola: se importa de nuevo en cada
// test para empezar sin estado.
async function cargar() {
  vi.resetModules();
  return import("@/middleware");
}

function basic(credenciales: string) {
  const bytes = new TextEncoder().encode(credenciales);
  return `Basic ${btoa(String.fromCharCode(...bytes))}`;
}

function peticion(authorization?: string) {
  return new NextRequest("http://localhost/medicamentos", {
    headers: authorization ? { authorization } : {},
  });
}

/** NextResponse.next() se marca con esta cabecera. */
function dejaPasar(response: Response) {
  return response.headers.get("x-middleware-next") === "1";
}

describe("middleware (Basic Auth de la web)", () => {
  describe("con APP_USER y APP_PASSWORD", () => {
    beforeEach(() => {
      vi.stubEnv("APP_USER", "admin");
      vi.stubEnv("APP_PASSWORD", "se:cre:ta");
    });

    it("deja pasar con las credenciales correctas (la contraseña puede tener ':')", async () => {
      const { middleware } = await cargar();
      expect(dejaPasar(middleware(peticion(basic("admin:se:cre:ta"))))).toBe(
        true,
      );
    });

    it.each([
      ["sin cabecera", undefined],
      ["con otra contraseña", basic("admin:otra")],
      ["con otro usuario", basic("root:se:cre:ta")],
      ["sin ':' en las credenciales", basic("admin")],
      ["con base64 inválido", "Basic %%%"],
      ["con otro esquema", "Bearer se:cre:ta"],
    ])("pide autenticación %s", async (_, authorization) => {
      const { middleware } = await cargar();
      const response = middleware(peticion(authorization));
      expect(response.status).toBe(401);
      expect(response.headers.get("WWW-Authenticate")).toBe(
        'Basic realm="Mis medicamentos", charset="UTF-8"',
      );
      expect(await response.text()).toBe("Autenticación requerida");
    });

    it("admite credenciales con caracteres no ASCII (UTF-8)", async () => {
      vi.stubEnv("APP_USER", "señor");
      vi.stubEnv("APP_PASSWORD", "contraseña€");
      const { middleware } = await cargar();
      expect(dejaPasar(middleware(peticion(basic("señor:contraseña€"))))).toBe(
        true,
      );
    });
  });

  describe("sin APP_USER/APP_PASSWORD", () => {
    beforeEach(() => {
      vi.stubEnv("APP_USER", "");
      vi.stubEnv("APP_PASSWORD", "");
    });

    it("en desarrollo deja pasar y avisa una sola vez", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { middleware } = await cargar();
      expect(dejaPasar(middleware(peticion()))).toBe(true);
      expect(dejaPasar(middleware(peticion()))).toBe(true);
      expect(aviso).toHaveBeenCalledTimes(1);
    });

    it("en producción lo bloquea todo", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const { middleware } = await cargar();
      const response = middleware(peticion(basic("admin:x")));
      expect(response.status).toBe(500);
      expect(await response.text()).toBe(
        "Autenticación no configurada: define APP_USER y APP_PASSWORD.",
      );
    });

    it("en producción también bloquea si solo falta uno", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("APP_USER", "admin");
      const { middleware } = await cargar();
      expect(middleware(peticion()).status).toBe(500);
    });
  });

  describe("config.matcher", () => {
    it.each([
      ["/", true],
      ["/medicamentos", true],
      ["/medicamentos/nuevo", true],
      ["/api/medicamentos", false],
      ["/api/mcp", false],
      ["/_next/static/chunk.js", false],
      ["/_next/image", false],
      ["/favicon.ico", false],
    ])("%s → protegida: %s", async (ruta, protegida) => {
      const { config } = await cargar();
      const regex = new RegExp(`^${config.matcher[0]}$`);
      expect(regex.test(ruta)).toBe(protegida);
    });
  });
});
