import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  createAdministracion,
  listHistorialTomas,
} from "@/lib/services/administraciones";
import {
  booleano,
  fechaDia,
  fechaHora,
  idMedicamento,
  parametros,
  texto,
} from "../schemas";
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

  server.registerTool(
    "registrar_toma",
    {
      title: "Registrar toma",
      description:
        "Apunta que alguien se ha tomado un medicamento y, por defecto, descuenta esas unidades del stock " +
        "(nunca baja de 0). Necesita el id del medicamento (obtenlo con buscar_medicamentos). " +
        "Si no se indica fecha, se registra con la fecha y hora actuales. Devuelve el stock que queda.",
      inputSchema: parametros({
        medicamento_id: idMedicamento,
        cantidad: z
          .number({ invalid_type_error: "Debe ser un número entero" })
          .int("Debe ser un número entero")
          .min(1, "La cantidad mínima es 1")
          .max(1000, "Cantidad demasiado alta")
          .default(1)
          .describe(
            "Unidades tomadas, en la unidad del medicamento (p. ej. 1 comprimido, 2 sobres, 5 ml). Por defecto 1.",
          ),
        fecha: fechaHora
          .optional()
          .describe(
            "Cuándo se tomó, en hora local: AAAA-MM-DDTHH:MM (p. ej. 2026-12-01T09:00). Omítela si fue ahora.",
          ),
        descontar_stock: booleano()
          .default(true)
          .describe(
            "true (por defecto) para restar la cantidad del stock; false si la toma no sale de este botiquín.",
          ),
        notas: texto(500)
          .optional()
          .describe("Notas opcionales, p. ej. 'por dolor de cabeza'."),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const toma = await createAdministracion({
          medicamento_id: args.medicamento_id,
          fecha: args.fecha ?? new Date().toISOString(),
          cantidad: args.cantidad,
          descontar_stock: args.descontar_stock,
          notas: args.notas ?? "",
        });

        const { nombre, cantidad: stockRestante, unidad } = toma.medicamento;
        const avisos: string[] = [];
        if (args.descontar_stock && toma.stock_descontado < toma.cantidad) {
          avisos.push(
            `El stock no alcanzaba: solo se descontaron ${toma.stock_descontado} ${unidad}. ` +
              "Si el stock estaba mal, corrígelo con actualizar_medicamento.",
          );
        }
        if (stockRestante === 0) {
          avisos.push(`Ya no queda stock de ${nombre}.`);
        }

        return ok({
          toma: tomaResumen(toma),
          medicamento: nombre,
          stock_restante: stockRestante,
          unidad,
          ...(avisos.length > 0 && { avisos }),
        });
      } catch (error) {
        return handleToolError(error, "registrar la toma", NOT_FOUND);
      }
    },
  );
}
