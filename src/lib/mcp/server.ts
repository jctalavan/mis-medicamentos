import { McpServer } from "@modelcontextprotocol/server";
import { registerMedicamentoTools } from "./tools/medicamentos";
import { registerAdministracionTools } from "./tools/administraciones";

const INSTRUCTIONS = `Servidor del botiquín doméstico "Mis medicamentos".
- Casi todas las herramientas necesitan el id (UUID) del medicamento: obtenlo siempre con buscar_medicamentos; nunca lo inventes.
- Si una búsqueda devuelve varios medicamentos parecidos, pregunta al usuario cuál es antes de modificar nada.
- Puede haber varios medicamentos que sean el mismo o casi (otra caja, otra forma de escribirlo, otra marca con el mismo principio activo). registrar_toma no registra nada en ese caso hasta que confirmes, con confirmar = true, el que ha elegido el usuario.
- "stock" es el número de unidades que quedan (comprimidos, ml, sobres...). Al registrar una toma se descuenta solo.
- Fechas: caducidad en AAAA-MM-DD; tomas en AAAA-MM-DDTHH:MM (hora local).
- No hay herramientas de borrado: para retirar un medicamento, márcalo como oculto (activo = false).
- Caducados con stock: retirar_caducados primero los lista; solo con confirmar = true, y tras preguntar al usuario, pone su stock a 0 y los oculta.`;

/**
 * Crea un servidor MCP con todas las herramientas registradas. Es barato,
 * así que la ruta /api/mcp crea uno por petición (modo sin estado).
 */
export function createMcpServer() {
  const server = new McpServer(
    { name: "mis-medicamentos", version: "0.1.0" },
    { instructions: INSTRUCTIONS },
  );
  registerMedicamentoTools(server);
  registerAdministracionTools(server);
  return server;
}
