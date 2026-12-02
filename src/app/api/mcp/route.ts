import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { validateApiKey } from "@/lib/api-auth";
import { createMcpServer } from "@/lib/mcp/server";

/**
 * Servidor MCP (transporte Streamable HTTP) en /api/mcp.
 *
 * Funciona sin estado: cada POST crea su propio servidor y transporte, sin
 * sesiones ni streams SSE, y responde con JSON. Encaja con un despliegue
 * serverless o con varias instancias y no necesita memoria compartida.
 *
 * Autenticación: la misma API key que la API REST (X-API-Key o
 * Authorization: Bearer).
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    // Con enableJsonResponse la respuesta ya está completa al resolverse,
    // así que se puede cerrar el servidor justo después.
    return await transport.handleRequest(request);
  } catch (error) {
    console.error("[mcp] Error al atender la petición:", error);
    return Response.json(
      {
        jsonrpc: "2.0",
        error: { code: -32603, message: "Error interno del servidor" },
        id: null,
      },
      { status: 500 },
    );
  } finally {
    await server.close();
  }
}

// Sin sesiones no hay stream SSE que abrir (GET) ni sesión que cerrar
// (DELETE). La especificación permite responder 405 en ambos casos.
function methodNotAllowed(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  return Response.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Método no permitido: usa POST." },
      id: null,
    },
    { status: 405, headers: { Allow: "POST" } },
  );
}

export function GET(request: Request) {
  return methodNotAllowed(request);
}

export function DELETE(request: Request) {
  return methodNotAllowed(request);
}
