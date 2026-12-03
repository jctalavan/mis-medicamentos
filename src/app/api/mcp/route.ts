import { createMcpHandler } from "@modelcontextprotocol/server";
import { validateApiKey } from "@/lib/api-auth";
import { createMcpServer } from "@/lib/mcp/server";

/**
 * Servidor MCP (transporte Streamable HTTP) en /api/mcp.
 *
 * `createMcpHandler` (SDK v2) crea un servidor por petición con la factoría:
 * - Clientes con la revisión 2026-07-28 del protocolo: sin estado por
 *   diseño (cada petición lleva su propio sobre).
 * - Clientes con revisiones 2025: modo "stateless" heredado, sin sesiones;
 *   GET y DELETE responden 405.
 *
 * Las herramientas no emiten progreso ni notificaciones intermedias, así
 * que en la práctica las respuestas son un único mensaje JSON (o un evento
 * SSE con ese mensaje, según lo que acepte el cliente).
 *
 * Autenticación: la misma API key que la API REST (X-API-Key o
 * Authorization: Bearer), comprobada antes de entregar la petición al SDK.
 */

export const dynamic = "force-dynamic";

const handler = createMcpHandler(() => createMcpServer(), {
  onerror: (error) => console.error("[mcp]", error),
});

async function handle(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;
  return handler.fetch(request);
}

export { handle as GET, handle as POST, handle as DELETE };
