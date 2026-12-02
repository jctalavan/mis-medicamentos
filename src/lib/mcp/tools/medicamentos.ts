import { z } from "zod";
import { format } from "date-fns";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  getMedicamentoById,
  listMedicamentos,
  listProximosACaducar,
} from "@/lib/services/medicamentos";
import { listHistorialTomas } from "@/lib/services/administraciones";
import {
  booleano,
  categoria,
  idMedicamento,
  parametros,
  texto,
} from "../schemas";
import {
  handleToolError,
  medicamentoDetalle,
  medicamentoResumen,
  ok,
  toolError,
  tomaResumen,
} from "../results";

const NOT_FOUND =
  "no existe ningún medicamento con ese id. Búscalo con buscar_medicamentos para obtener el id correcto.";

const DIA_MS = 24 * 60 * 60 * 1000;

export function registerMedicamentoTools(server: McpServer) {
  server.registerTool(
    "buscar_medicamentos",
    {
      title: "Buscar medicamentos",
      description:
        "Lista los medicamentos del botiquín, ordenados por nombre. Úsala para saber qué hay, " +
        "consultar el stock o conseguir el id de un medicamento antes de usar otras herramientas. " +
        "Por defecto excluye los caducados y los ocultos. Sin argumentos devuelve todos los disponibles.",
      inputSchema: parametros({
        texto: texto(100)
          .optional()
          .describe(
            "Parte del nombre comercial a buscar, sin distinguir mayúsculas (p. ej. 'ibu'). Omítelo para listar todos.",
          ),
        categoria: categoria.optional(),
        incluir_caducados: booleano()
          .default(false)
          .describe("true para incluir también los medicamentos ya caducados."),
        incluir_ocultos: booleano()
          .default(false)
          .describe("true para incluir los ocultos (activo = false)."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        const medicamentos = await listMedicamentos({
          search: args.texto ?? "",
          categoria: args.categoria ?? "",
          mostrarCaducados: args.incluir_caducados,
          mostrarOcultos: args.incluir_ocultos,
        });
        if (medicamentos.length === 0) {
          return ok({
            total: 0,
            medicamentos: [],
            mensaje:
              "No hay medicamentos que coincidan. Prueba con un texto más corto o con incluir_caducados/incluir_ocultos = true.",
          });
        }
        return ok({
          total: medicamentos.length,
          medicamentos: medicamentos.map(medicamentoResumen),
        });
      } catch (error) {
        return handleToolError(error, "buscar medicamentos", NOT_FOUND);
      }
    },
  );

  server.registerTool(
    "ver_medicamento",
    {
      title: "Ver medicamento",
      description:
        "Devuelve la ficha completa de un medicamento (dosis, indicaciones, notas, stock, caducidad) " +
        "y sus 5 tomas más recientes. Necesita el id, que se obtiene con buscar_medicamentos.",
      inputSchema: parametros({ id: idMedicamento }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      try {
        const medicamento = await getMedicamentoById(id);
        if (!medicamento) return toolError(NOT_FOUND);
        const tomas = await listHistorialTomas({
          medicamentoId: id,
          limite: 5,
        });
        return ok({
          ...medicamentoDetalle(medicamento),
          ultimas_tomas: tomas.map(tomaResumen),
        });
      } catch (error) {
        return handleToolError(error, "obtener el medicamento", NOT_FOUND);
      }
    },
  );

  server.registerTool(
    "proximos_a_caducar",
    {
      title: "Próximos a caducar",
      description:
        "Lista los medicamentos que caducan en los próximos N días y, por defecto, también los ya caducados, " +
        "ordenados de la caducidad más cercana a la más lejana. Cada uno indica dias_restantes " +
        "(negativo si ya caducó) y estado ('caducado' o 'caduca_pronto'). " +
        "Los medicamentos sin fecha de caducidad no aparecen.",
      inputSchema: parametros({
        dias: z
          .number({ invalid_type_error: "Debe ser un número entero de días" })
          .int("Debe ser un número entero de días")
          .min(0, "No puede ser negativo")
          .max(365, "Máximo 365 días")
          .default(30)
          .describe(
            "Ventana en días a partir de hoy (0 = solo hoy). Por defecto 30.",
          ),
        incluir_caducados: booleano()
          .default(true)
          .describe("Incluir los que ya han caducado. Por defecto true."),
        incluir_ocultos: booleano()
          .default(false)
          .describe("Incluir los ocultos (activo = false). Por defecto false."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        const hoy = format(new Date(), "yyyy-MM-dd");
        const hoyMs = new Date(hoy).getTime();
        const medicamentos = await listProximosACaducar({
          hoy,
          dias: args.dias,
          incluirCaducados: args.incluir_caducados,
          incluirOcultos: args.incluir_ocultos,
        });
        return ok({
          hoy,
          total: medicamentos.length,
          medicamentos: medicamentos.map((m) => {
            const dias = Math.round(
              (m.fecha_caducidad!.getTime() - hoyMs) / DIA_MS,
            );
            return {
              ...medicamentoResumen(m),
              dias_restantes: dias,
              estado: dias < 0 ? "caducado" : "caduca_pronto",
            };
          }),
        });
      } catch (error) {
        return handleToolError(error, "consultar las caducidades", NOT_FOUND);
      }
    },
  );
}
