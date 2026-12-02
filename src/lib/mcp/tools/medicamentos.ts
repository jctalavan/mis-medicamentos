import { z } from "zod";
import { format } from "date-fns";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  createMedicamento,
  getMedicamentoById,
  listMedicamentos,
  listProximosACaducar,
  patchMedicamento,
} from "@/lib/services/medicamentos";
import { listHistorialTomas } from "@/lib/services/administraciones";
import {
  booleano,
  categoria,
  fechaDia,
  idMedicamento,
  parametros,
  stock,
  texto,
  textoBorrable,
  unidad,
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

  server.registerTool(
    "crear_medicamento",
    {
      title: "Crear medicamento",
      description:
        "Añade un medicamento nuevo al botiquín. Solo 'nombre' es obligatorio. " +
        "Antes de crear, comprueba con buscar_medicamentos que no exista ya: si existe, usa actualizar_medicamento. " +
        "Devuelve la ficha creada con su id.",
      inputSchema: parametros({
        nombre: texto(200)
          .min(1, "El nombre es obligatorio")
          .describe("Nombre comercial, p. ej. 'Ibuprofeno 600 mg'."),
        principio_activo: texto(200)
          .optional()
          .describe("Principio activo, p. ej. 'ibuprofeno'."),
        categoria: categoria.optional(),
        fecha_caducidad: fechaDia()
          .optional()
          .describe("Fecha de caducidad en formato AAAA-MM-DD."),
        stock: stock
          .default(1)
          .describe(
            "Unidades que hay ahora mismo (entero >= 0, en la unidad indicada). Por defecto 1.",
          ),
        unidad: unidad
          .default("comprimidos")
          .describe(
            `Unidad del stock. Por defecto 'comprimidos'. Uno de: ${unidad.options.join(", ")}`,
          ),
        dosis: texto(1000)
          .optional()
          .describe("Dosis habitual, p. ej. '1 comprimido cada 8 horas'."),
        indicaciones: texto(1000)
          .optional()
          .describe("Para qué sirve, p. ej. 'dolor de cabeza, fiebre'."),
        notas: texto(1000).optional().describe("Notas libres."),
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
        // Aviso (no bloqueo) si ya hay uno con el mismo nombre: un modelo
        // que reintenta una llamada podría crear duplicados.
        const mismoNombre = (
          await listMedicamentos({
            search: args.nombre,
            mostrarCaducados: true,
            mostrarOcultos: true,
          })
        ).filter((m) => m.nombre.toLowerCase() === args.nombre.toLowerCase());

        const medicamento = await createMedicamento({
          nombre: args.nombre,
          principio_activo: args.principio_activo ?? "",
          categoria: args.categoria ?? "",
          fecha_caducidad: args.fecha_caducidad ?? "",
          cantidad: args.stock,
          unidad: args.unidad,
          dosis: args.dosis ?? "",
          indicaciones: args.indicaciones ?? "",
          notas: args.notas ?? "",
        });

        return ok({
          creado: medicamentoDetalle(medicamento),
          ...(mismoNombre.length > 0 && {
            aviso:
              `Ya existía otro medicamento con el mismo nombre (id ${mismoNombre[0].id}). ` +
              "Si era el mismo, el nuevo sobra: ocúltalo con actualizar_medicamento (activo = false).",
          }),
        });
      } catch (error) {
        return handleToolError(error, "crear el medicamento", NOT_FOUND);
      }
    },
  );

  server.registerTool(
    "actualizar_medicamento",
    {
      title: "Actualizar medicamento",
      description:
        "Modifica un medicamento existente. Envía solo los campos que quieras cambiar; los demás no se tocan. " +
        "Para borrar un texto opcional, la categoría o la caducidad, envíalo como null. " +
        "Para retirar un medicamento sin borrarlo, envía activo = false. " +
        "No la uses para registrar que alguien se ha tomado algo: para eso está registrar_toma, que ya descuenta el stock.",
      inputSchema: parametros({
        id: idMedicamento,
        nombre: texto(200)
          .min(1, "El nombre no puede estar vacío")
          .optional()
          .describe("Nuevo nombre comercial."),
        principio_activo: textoBorrable(200).describe(
          "Nuevo principio activo, o null para borrarlo.",
        ),
        categoria: categoria
          .nullable()
          .optional()
          .describe(
            `Nueva categoría, o null para quitarla. Uno de: ${categoria.options.join(", ")}`,
          ),
        fecha_caducidad: fechaDia()
          .nullable()
          .optional()
          .describe(
            "Nueva fecha de caducidad (AAAA-MM-DD), o null para quitarla.",
          ),
        stock: stock
          .optional()
          .describe(
            "Nuevo stock TOTAL (entero >= 0). Sustituye al actual, no se suma. " +
              "Úsalo al reponer o al hacer recuento.",
          ),
        unidad: unidad.optional(),
        dosis: textoBorrable(1000).describe(
          "Nueva dosis habitual, o null para borrarla.",
        ),
        indicaciones: textoBorrable(1000).describe(
          "Nuevas indicaciones, o null para borrarlas.",
        ),
        notas: textoBorrable(1000).describe(
          "Nuevas notas (sustituyen a las actuales), o null para borrarlas.",
        ),
        activo: booleano()
          .optional()
          .describe(
            "false para ocultar el medicamento, true para volver a mostrarlo.",
          ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id, stock: nuevoStock, ...resto }) => {
      const cambios = {
        ...resto,
        ...(nuevoStock !== undefined && { cantidad: nuevoStock }),
      };
      const campos = Object.keys(cambios);
      if (campos.length === 0) {
        return toolError(
          "indica al menos un campo a modificar además del id (p. ej. stock, fecha_caducidad, notas o activo).",
        );
      }

      try {
        const medicamento = await patchMedicamento(id, cambios);
        return ok({
          campos_modificados: campos.map((c) =>
            c === "cantidad" ? "stock" : c,
          ),
          medicamento: medicamentoDetalle(medicamento),
        });
      } catch (error) {
        return handleToolError(error, "actualizar el medicamento", NOT_FOUND);
      }
    },
  );
}
