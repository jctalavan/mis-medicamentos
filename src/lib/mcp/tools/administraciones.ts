import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { listHistorialTomas } from "@/lib/services/administraciones";
import { fechaDia, idMedicamento, parametros } from "../schemas";
import { handleToolError, ok, tomaResumen } from "../results";

const NOT_FOUND =
  "no existe ningún medicamento con ese id. Búscalo con buscar_medicamentos para obtener el id correcto.";

export function registerAdministracionTools(server: McpServer) {
  server.registerTool(
    "historial_tomas",
    {
      title: "Historial de tomas",
      description:
        "Lista las tomas registradas, de la más reciente a la más antigua. Sin medicamento_id devuelve " +
        "las de todos los medicamentos. Úsala para responder '¿cuándo tomé...?' o '¿qué he tomado hoy?'.",
      inputSchema: parametros({
        medicamento_id: idMedicamento
          .optional()
          .describe(
            "Id (UUID) del medicamento, obtenido con buscar_medicamentos. Omítelo para ver las tomas de todos.",
          ),
        desde: fechaDia()
          .optional()
          .describe(
            "Solo tomas de este día en adelante (AAAA-MM-DD, incluido).",
          ),
        hasta: fechaDia()
          .optional()
          .describe("Solo tomas hasta este día (AAAA-MM-DD, incluido)."),
        limite: z
          .number({ invalid_type_error: "Debe ser un número entero" })
          .int("Debe ser un número entero")
          .min(1, "Mínimo 1")
          .max(100, "Máximo 100")
          .default(20)
          .describe(
            "Número máximo de tomas a devolver (1-100). Por defecto 20.",
          ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      if (args.desde && args.hasta && args.desde > args.hasta) {
        return ok({
          total: 0,
          tomas: [],
          mensaje: "'desde' es posterior a 'hasta'.",
        });
      }
      try {
        // Los días se interpretan en la zona horaria del servidor: "hasta"
        // incluye todo ese día, así que se filtra por < día siguiente.
        const desde = args.desde ? new Date(`${args.desde}T00:00`) : undefined;
        let hasta: Date | undefined;
        if (args.hasta) {
          hasta = new Date(`${args.hasta}T00:00`);
          hasta.setDate(hasta.getDate() + 1);
        }

        const tomas = await listHistorialTomas({
          medicamentoId: args.medicamento_id,
          desde,
          hasta,
          limite: args.limite,
        });
        return ok({
          total: tomas.length,
          tomas: tomas.map((t) => ({
            ...tomaResumen(t),
            medicamento_id: t.medicamento_id,
            medicamento: t.medicamento.nombre,
            unidad: t.medicamento.unidad,
          })),
          ...(tomas.length === 0 && {
            mensaje: "No hay tomas registradas con esos filtros.",
          }),
        });
      } catch (error) {
        return handleToolError(
          error,
          "obtener el historial de tomas",
          NOT_FOUND,
        );
      }
    },
  );
}
