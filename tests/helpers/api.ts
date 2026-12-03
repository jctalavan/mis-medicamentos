// Ayudas para llamar a los handlers de las rutas de la API sin servidor HTTP.

export const API_KEY = "clave-de-test";

export function peticion(
  ruta: string,
  {
    method = "GET",
    body,
    apiKey = API_KEY,
  }: { method?: string; body?: unknown; apiKey?: string | null } = {},
) {
  const headers: Record<string, string> = {};
  if (apiKey) headers["X-API-Key"] = apiKey;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(`http://localhost${ruta}`, {
    method,
    headers,
    body:
      body === undefined
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body),
  });
}

/** Segundo argumento de los handlers de rutas dinámicas ([id]). */
export function params(id: string) {
  return { params: Promise.resolve({ id }) };
}

export async function respuesta(response: Response) {
  return { status: response.status, json: await response.json() };
}
