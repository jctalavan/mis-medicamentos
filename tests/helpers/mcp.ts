import { expect } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { API_KEY } from "./api";

// Llamadas JSON-RPC al servidor MCP a través de la ruta /api/mcp (con su
// autenticación), como haría un cliente con el protocolo 2025.

let siguienteId = 1;

export function peticionMcp(
  method: string,
  params: unknown,
  apiKey: string | null = API_KEY,
) {
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(apiKey && { "X-API-Key": apiKey }),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: siguienteId++, method, params }),
  });
}

/** Mensaje JSON-RPC de la respuesta (JSON o un evento SSE). */
async function leerMensaje(response: Response) {
  expect(response.status).toBe(200);
  const texto = await response.text();
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const datos = texto
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .filter(Boolean);
    return JSON.parse(datos.at(-1)!);
  }
  return JSON.parse(texto);
}

export async function rpc(method: string, params: unknown = {}) {
  return leerMensaje(await POST(peticionMcp(method, params)));
}

export interface ResultadoHerramienta {
  isError: boolean;
  /** Texto devuelto por la herramienta. */
  texto: string;
  /** El texto como JSON (si lo es). */
  datos: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Llama a una herramienta y devuelve su resultado ya interpretado. */
export async function herramienta(
  nombre: string,
  args: Record<string, unknown> = {},
): Promise<ResultadoHerramienta> {
  const mensaje = await rpc("tools/call", { name: nombre, arguments: args });
  expect(mensaje.error).toBeUndefined();
  const texto: string = mensaje.result.content[0].text;
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    datos = undefined;
  }
  return { isError: mensaje.result.isError === true, texto, datos };
}

/** Llama a una herramienta que debe ir bien y devuelve su JSON. */
export async function ok(nombre: string, args: Record<string, unknown> = {}) {
  const r = await herramienta(nombre, args);
  expect(r.isError, r.texto).toBe(false);
  return r.datos;
}

/** Llama a una herramienta que debe fallar y devuelve su mensaje. */
export async function error(
  nombre: string,
  args: Record<string, unknown> = {},
) {
  const r = await herramienta(nombre, args);
  expect(r.isError, r.texto).toBe(true);
  return r.texto;
}
