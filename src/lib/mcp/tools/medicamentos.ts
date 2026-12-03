import type { McpServer } from "@modelcontextprotocol/server";
import type { Medicamento } from "@/lib/types";
import {
  createMedicamento,
  getMedicamentoById,
  hoyISO,
  listCaducadosConStock,
  listMedicamentos,
  listParecidos,
  type MedicamentoParecido,
  listProximosACaducar,
  patchMedicamento,
  retirarCaducados,
} from "@/lib/services/medicamentos";
import { listAdministraciones } from "@/lib/services/administraciones";
import {
  booleano,
  categoria,
  codigoCaja,
  entero,
  fechaDia,
  idMedicamento,
  numeroRegistroCima,
  parametros,
  stock,
  texto,
  textoBorrable,
  unidad,
} from "../schemas";
import {
  handleToolError,
  isoDate,
  medicamentoDetalle,
  medicamentoResumen,
  parecidoResumen,
  ok,
  toolError,
  tomaResumen,
} from "../results";

const NOT_FOUND =
  "no existe ningún medicamento con ese id. Búscalo con buscar_medicamentos para obtener el id correcto.";

const DIA_MS = 24 * 60 * 60 * 1000;

/** Días desde `hoy` (AAAA-MM-DD) hasta una fecha DATE; negativo si ya pasó. */
function diasHasta(fecha: Date, hoy: string): number {
  return Math.round((fecha.getTime() - new Date(hoy).getTime()) / DIA_MS);
}

export function registerMedicamentoTools(server: McpServer) {
  server.registerTool(
    "buscar_medicamentos",
    {
      title: "Buscar medicamentos",
      description:
        "Lista los medicamentos del botiquín, ordenados por nombre. Úsala para saber qué hay, " +
        "consultar el stock o conseguir el id de un medicamento antes de usar otras herramientas. " +
        "Por defecto excluye los caducados y los ocultos. Sin argumentos devuelve todos los disponibles. " +
        "Con 'texto', además de los que lo contienen, devuelve en 'sugerencias' los que podrían ser lo que se " +
        "busca aunque estén escritos distinto (erratas, otra dosis o marca, mismo principio activo).",
      inputSchema: parametros({
        texto: texto(100)
          .optional()
          .describe(
            "Nombre o parte del nombre a buscar, sin distinguir mayúsculas (p. ej. 'ibu' o 'ibuprofeno 600'). " +
              "También sirve el principio activo o el código de la caja (C.N. o código de barras). Omítelo para listar todos.",
          ),
        categoria: categoria().optional(),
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

        // Búsqueda aproximada para lo que el texto literal no encuentra,
        // con los mismos filtros de categoría, caducados y ocultos.
        let sugerencias: MedicamentoParecido[] = [];
        if (args.texto) {
          const hoy = hoyISO();
          const yaEncontrados = new Set(medicamentos.map((m) => m.id));
          sugerencias = (
            await listParecidos(
              { nombre: args.texto },
              { soloActivos: !args.incluir_ocultos },
            )
          ).filter(
            ({ medicamento: m }) =>
              !yaEncontrados.has(m.id) &&
              (!args.categoria || m.categoria === args.categoria) &&
              (args.incluir_caducados ||
                !m.fecha_caducidad ||
                isoDate(m.fecha_caducidad)! >= hoy),
          );
        }

        if (medicamentos.length === 0 && sugerencias.length === 0) {
          return ok({
            total: 0,
            medicamentos: [],
            mensaje:
              "No hay medicamentos que coincidan ni que se parezcan. Prueba con otro nombre, con el principio activo " +
              "o con incluir_caducados/incluir_ocultos = true.",
          });
        }
        return ok({
          total: medicamentos.length,
          medicamentos: medicamentos.map(medicamentoResumen),
          ...(sugerencias.length > 0 && {
            sugerencias: sugerencias.map(parecidoResumen),
            mensaje:
              medicamentos.length === 0
                ? "Ninguno contiene ese texto, pero estos podrían ser lo que buscas. Confírmalo con el usuario antes de usarlos."
                : "Las 'sugerencias' no contienen el texto exacto pero podrían ser lo mismo.",
          }),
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
        "Devuelve la ficha completa de un medicamento (dosis, indicaciones, notas, stock, caducidad), " +
        "todo su historial de tomas (de la más reciente a la más antigua) y, si los hay, " +
        "otros medicamentos que podrían ser el mismo (otra caja, el mismo con la dosis o la marca en el nombre, " +
        "un genérico con el mismo principio activo…). Necesita el id, que se obtiene con buscar_medicamentos.",
      inputSchema: parametros({ id: idMedicamento() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      try {
        const medicamento = await getMedicamentoById(id);
        if (!medicamento) return toolError(NOT_FOUND);
        const [tomas, parecidos] = await Promise.all([
          listAdministraciones(id),
          listParecidos(medicamento, { excluirId: id }),
        ]);
        return ok({
          ...medicamentoDetalle(medicamento),
          total_tomas: tomas.length,
          tomas: tomas.map(tomaResumen),
          ...(parecidos.length > 0 && {
            otros_parecidos: parecidos.map(parecidoResumen),
            aviso:
              `Hay ${parecidos.length} medicamento(s) más que podrían ser el mismo ('probable') o uno muy similar ('posible'). ` +
              "Al registrar tomas o cambiar el stock, asegúrate de usar el id correcto.",
          }),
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
        "Lista los medicamentos que aún no han caducado pero caducan en los próximos N días, " +
        "de la caducidad más cercana a la más lejana, con los dias_restantes de cada uno. " +
        "No incluye los ya caducados (para esos está retirar_caducados) ni los que no tienen fecha de caducidad.",
      inputSchema: parametros({
        dias: entero(0, 365)
          .default(30)
          .describe(
            "Ventana en días a partir de hoy (0 = solo los que caducan hoy). Por defecto 30.",
          ),
        incluir_ocultos: booleano()
          .default(false)
          .describe("Incluir los ocultos (activo = false). Por defecto false."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      try {
        const hoy = hoyISO();
        const medicamentos = await listProximosACaducar({
          hoy,
          dias: args.dias,
          incluirOcultos: args.incluir_ocultos,
        });
        return ok({
          hoy,
          total: medicamentos.length,
          medicamentos: medicamentos.map((m) => ({
            ...medicamentoResumen(m),
            dias_restantes: diasHasta(m.fecha_caducidad!, hoy),
          })),
          ...(medicamentos.length === 0 && {
            mensaje: `Ningún medicamento caduca en los próximos ${args.dias} días.`,
          }),
        });
      } catch (error) {
        return handleToolError(error, "consultar las caducidades", NOT_FOUND);
      }
    },
  );

  server.registerTool(
    "retirar_caducados",
    {
      title: "Retirar caducados",
      description:
        "Gestiona los medicamentos ya caducados a los que todavía les queda stock. Funciona en dos pasos: " +
        "1) Sin confirmar (o confirmar = false) solo los lista, sin cambiar nada; enséñaselos al usuario. " +
        "2) Si el usuario está de acuerdo, llama otra vez con confirmar = true para retirarlos: " +
        "su stock pasa a 0 y se ocultan (activo = false). No se borra nada y el historial de tomas se conserva. " +
        "Con 'ids' se retiran solo esos; sin 'ids', todos los de la lista.",
      inputSchema: parametros({
        confirmar: booleano()
          .default(false)
          .describe(
            "false (por defecto): solo listar. true: retirarlos de verdad. Pon true solo si el usuario lo ha confirmado.",
          ),
        ids: idMedicamento()
          .array()
          .min(1, { error: "Si envías 'ids', incluye al menos uno" })
          .max(100)
          .optional()
          .describe(
            "Ids de los medicamentos a retirar, sacados de la lista del primer paso. Omítelo para retirar todos los de la lista.",
          ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ confirmar, ids }) => {
      try {
        const hoy = hoyISO();
        const resumen = (m: Medicamento) => ({
          ...medicamentoResumen(m),
          dias_caducado: -diasHasta(m.fecha_caducidad!, hoy),
        });

        if (!confirmar) {
          const caducados = (await listCaducadosConStock(hoy)).filter(
            (m) => !ids || ids.includes(m.id),
          );
          return ok({
            hoy,
            total: caducados.length,
            caducados_con_stock: caducados.map(resumen),
            mensaje:
              caducados.length === 0
                ? "No hay medicamentos caducados con stock. No hay nada que retirar."
                : "No se ha modificado nada. Para retirarlos (stock a 0 y ocultos), confírmalo con el usuario y " +
                  "vuelve a llamar con confirmar = true (y los 'ids' si solo quiere algunos).",
          });
        }

        const retirados = await retirarCaducados(ids, hoy);
        const noRetirados = (ids ?? []).filter(
          (id) => !retirados.some((m) => m.id === id),
        );
        return ok({
          total_retirados: retirados.length,
          retirados: retirados.map((m) => ({
            id: m.id,
            nombre: m.nombre,
            fecha_caducidad: isoDate(m.fecha_caducidad),
            stock_retirado: m.cantidad,
            unidad: m.unidad,
          })),
          ...(noRetirados.length > 0 && {
            no_retirados: noRetirados,
            aviso:
              "Estos ids no se han retirado porque no existen, no están caducados o ya no tienen stock.",
          }),
          mensaje:
            retirados.length > 0
              ? "Stock puesto a 0 y medicamentos ocultos. Recuerda llevarlos a un punto SIGRE de la farmacia."
              : "No había nada que retirar: no se ha modificado ningún medicamento.",
        });
      } catch (error) {
        return handleToolError(error, "retirar los caducados", NOT_FOUND);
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
        "Si tienes el código de la caja, llama antes a consultar_cima y usa sus datos_para_crear. " +
        "Devuelve la ficha creada con su id y, si ya había medicamentos parecidos (aunque estén escritos distinto), un aviso con todos ellos.",
      inputSchema: parametros({
        nombre: texto(200)
          .min(1, "El nombre es obligatorio")
          .describe("Nombre comercial, p. ej. 'Ibuprofeno 600 mg'."),
        principio_activo: texto(200)
          .optional()
          .describe("Principio activo, p. ej. 'ibuprofeno'."),
        categoria: categoria().optional(),
        fecha_caducidad: fechaDia()
          .optional()
          .describe("Fecha de caducidad en formato AAAA-MM-DD."),
        stock: stock()
          .default(1)
          .describe(
            "Unidades que hay ahora mismo (entero >= 0, en la unidad indicada). Por defecto 1.",
          ),
        unidad: unidad()
          .default("comprimidos")
          .describe(
            `Unidad del stock. Por defecto 'comprimidos'. Uno de: ${unidad().options.join(", ")}`,
          ),
        dosis: texto(1000)
          .optional()
          .describe("Dosis habitual, p. ej. '1 comprimido cada 8 horas'."),
        indicaciones: texto(1000)
          .optional()
          .describe("Para qué sirve, p. ej. 'dolor de cabeza, fiebre'."),
        notas: texto(1000).optional().describe("Notas libres."),
        cn: codigoCaja()
          .optional()
          .describe(
            "Código Nacional de la caja (el 'cn' de consultar_cima). Vale cualquier formato: 712729, 712729.1, " +
              "el código de barras o el DataMatrix; se guarda como C.N. de 6 dígitos.",
          ),
        nregistro: numeroRegistroCima()
          .optional()
          .describe(
            "Nº de registro del medicamento en CIMA (el 'nregistro' de consultar_cima). Permite leer su prospecto.",
          ),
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
        // Aviso (no bloqueo) si ya hay alguno parecido: puede ser otra caja
        // legítima, el mismo escrito de otra forma o un reintento del modelo.
        const parecidos = await listParecidos(args);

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
          cn: args.cn ?? "",
          nregistro: args.nregistro ?? "",
        });

        return ok({
          creado: medicamentoDetalle(medicamento),
          ...(parecidos.length > 0 && {
            ya_existian_parecidos: parecidos.map(parecidoResumen),
            aviso:
              `Ya existían ${parecidos.length} medicamento(s) parecido(s) (listados arriba). Coméntaselo al usuario: ` +
              "si es otra caja distinta, está bien; si era el mismo, el nuevo sobra y se puede ocultar con " +
              "actualizar_medicamento (activo = false), o sumar su stock al existente.",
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
        id: idMedicamento(),
        nombre: texto(200)
          .min(1, "El nombre no puede estar vacío")
          .optional()
          .describe("Nuevo nombre comercial."),
        principio_activo: textoBorrable(200).describe(
          "Nuevo principio activo, o null para borrarlo.",
        ),
        categoria: categoria()
          .nullable()
          .optional()
          .describe(
            `Nueva categoría, o null para quitarla. Uno de: ${categoria().options.join(", ")}`,
          ),
        fecha_caducidad: fechaDia()
          .nullable()
          .optional()
          .describe(
            "Nueva fecha de caducidad (AAAA-MM-DD), o null para quitarla.",
          ),
        stock: stock()
          .optional()
          .describe(
            "Nuevo stock TOTAL (entero >= 0). Sustituye al actual, no se suma. " +
              "Úsalo al reponer o al hacer recuento.",
          ),
        unidad: unidad().optional(),
        dosis: textoBorrable(1000).describe(
          "Nueva dosis habitual, o null para borrarla.",
        ),
        indicaciones: textoBorrable(1000).describe(
          "Nuevas indicaciones, o null para borrarlas.",
        ),
        notas: textoBorrable(1000).describe(
          "Nuevas notas (sustituyen a las actuales), o null para borrarlas.",
        ),
        cn: codigoCaja()
          .nullable()
          .optional()
          .describe(
            "Código Nacional de la caja en cualquier formato (712729, 712729.1, código de barras…), o null para quitarlo.",
          ),
        nregistro: numeroRegistroCima()
          .nullable()
          .optional()
          .describe("Nº de registro de CIMA, o null para quitarlo."),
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
