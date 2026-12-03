import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import type { CodigoLeido } from "@/lib/cima/codigos";
import type { FichaCima } from "@/lib/cima/ficha";
import { trocear } from "@/lib/cima/texto";
import {
  buscarEnCima,
  CimaError,
  consultarCodigo,
  consultarNregistro,
  leerSeccion,
  listEnBotiquin,
  resolverNregistro,
  seccionesDocumento,
} from "@/lib/services/cima";
import { getMedicamentoById } from "@/lib/services/medicamentos";
import {
  booleano,
  entero,
  idMedicamento,
  numeroRegistroCima,
  parametros,
  texto,
} from "../schemas";
import { handleToolError, ok, parecidoResumen, toolError } from "../results";

// Herramientas de consulta a CIMA, la base de datos oficial de
// medicamentos de la AEMPS. Solo leen: para guardar algo en el botiquín
// el modelo usa después crear_medicamento o actualizar_medicamento.

const NOT_FOUND =
  "no existe ningún medicamento del botiquín con ese id. Búscalo con buscar_medicamentos.";

/** Tamaño máximo de texto del prospecto por respuesta (modelos pequeños). */
const MAX_TEXTO = 6000;

function errorCima(error: unknown, contexto: string) {
  if (error instanceof CimaError) return toolError(error.message);
  return handleToolError(error, contexto, NOT_FOUND);
}

/** Avisos importantes de la ficha, en frases cortas. */
function avisos(f: FichaCima): string[] {
  const lista: string[] = [];
  if (f.estado !== "autorizado") {
    lista.push(`Medicamento ${f.estado} por la AEMPS: no debería usarse.`);
  }
  if (!f.comercializado) lista.push("No se comercializa actualmente.");
  if (f.problemas_suministro) lista.push("Tiene problemas de suministro.");
  if (f.receta) lista.push("Necesita receta médica.");
  if (f.afecta_conduccion) {
    lista.push("Puede afectar a la capacidad de conducir.");
  }
  if (f.seguimiento_adicional) {
    lista.push("Sujeto a seguimiento adicional (triángulo negro).");
  }
  return lista;
}

/** Ficha compacta para el modelo + datos listos para crear_medicamento. */
async function respuestaFicha(ficha: FichaCima, codigo?: CodigoLeido) {
  const s = ficha.sugerencia;
  const datosParaCrear = Object.fromEntries(
    Object.entries({
      nombre: s.nombre,
      principio_activo: s.principio_activo,
      categoria: s.categoria,
      unidad: s.unidad,
      stock: s.cantidad,
      fecha_caducidad: codigo?.caducidad ?? null,
      cn: s.cn,
      nregistro: s.nregistro,
    }).filter(([, v]) => v !== null),
  );

  const enBotiquin = await listEnBotiquin(ficha);
  const lista = avisos(ficha);
  const pasos = [
    enBotiquin.length > 0
      ? "Ya hay en el botiquín medicamentos iguales o parecidos (en_botiquin). Pregunta al usuario si es otra caja " +
        "(entonces crear_medicamento) o si quiere sumar el stock al existente (actualizar_medicamento con el stock total)."
      : "Para añadirlo al botiquín, confírmalo con el usuario y llama a crear_medicamento con datos_para_crear.",
    codigo?.caducidad
      ? "La fecha de caducidad viene del DataMatrix."
      : "Pregunta la fecha de caducidad (está impresa en la caja) y añádela como fecha_caducidad.",
    "Para la posología, contraindicaciones o efectos adversos, usa leer_prospecto con el nregistro.",
  ];

  return ok({
    ...(codigo && {
      codigo_leido: {
        cn: codigo.cn,
        ...(codigo.caducidad && { caducidad: codigo.caducidad }),
        ...(codigo.lote && { lote: codigo.lote }),
      },
    }),
    nregistro: ficha.nregistro,
    nombre: ficha.nombre,
    ...(ficha.presentacion && { envase: ficha.presentacion.nombre }),
    principio_activo: s.principio_activo,
    dosis: ficha.dosis,
    forma: ficha.forma_farmaceutica,
    laboratorio: ficha.laboratorio,
    receta: ficha.receta,
    ...(lista.length > 0 && { avisos: lista }),
    prospecto_pdf: ficha.prospecto?.pdf ?? null,
    url_cima: ficha.url_cima,
    datos_para_crear: datosParaCrear,
    ...(enBotiquin.length > 0 && {
      en_botiquin: enBotiquin.map(parecidoResumen),
    }),
    mensaje: pasos.join(" "),
  });
}

const documento = () =>
  z
    .enum(["prospecto", "ficha_tecnica"], {
      error: "Valores permitidos: prospecto, ficha_tecnica",
    })
    .default("prospecto")
    .describe(
      "prospecto (por defecto, para pacientes) o ficha_tecnica (para profesionales, más detallada).",
    );

export function registerCimaTools(server: McpServer) {
  server.registerTool(
    "consultar_cima",
    {
      title: "Consultar CIMA (AEMPS)",
      description:
        "Consulta la ficha oficial de un medicamento en CIMA, la base de datos de la Agencia Española de " +
        "Medicamentos: nombre, principio activo, si necesita receta, avisos y enlace al prospecto. " +
        "Úsala cuando el usuario te dé el código de una caja (Código Nacional, código de barras o DataMatrix) " +
        "o para añadir un medicamento con datos fiables: devuelve 'datos_para_crear' para crear_medicamento " +
        "y te dice si ya está en el botiquín. Indica 'codigo' o 'nregistro', no ambos.",
      inputSchema: parametros({
        codigo: texto(500)
          .min(1, { error: "El código está vacío" })
          .optional()
          .describe(
            "Código de la caja tal cual: Código Nacional ('712729' o '712729.1', junto a 'C.N.'), " +
              "código de barras ('8470007127291') o el texto del DataMatrix. Siempre entre comillas.",
          ),
        nregistro: numeroRegistroCima()
          .optional()
          .describe(
            "Nº de registro de CIMA, p. ej. '51347' (lo da buscar_en_cima).",
          ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ codigo, nregistro }) => {
      if (!codigo === !nregistro) {
        return toolError(
          "indica 'codigo' (el de la caja) o 'nregistro' (el de buscar_en_cima), uno de los dos.",
        );
      }
      try {
        if (codigo) {
          const consulta = await consultarCodigo(codigo);
          return await respuestaFicha(consulta.ficha, consulta.codigo);
        }
        return await respuestaFicha(await consultarNregistro(nregistro!));
      } catch (error) {
        return errorCima(error, "consultar CIMA");
      }
    },
  );

  server.registerTool(
    "buscar_en_cima",
    {
      title: "Buscar en CIMA (AEMPS)",
      description:
        "Busca medicamentos por nombre o principio activo en CIMA, la base de datos oficial de la Agencia " +
        "Española de Medicamentos (no en el botiquín: para eso está buscar_medicamentos). " +
        "Úsala cuando el usuario no tenga el código de la caja. Devuelve una lista con el nregistro de cada uno; " +
        "después usa consultar_cima con el nregistro del que elija el usuario.",
      inputSchema: parametros({
        texto: texto(100)
          .min(2, { error: "Escribe al menos 2 letras" })
          .describe(
            "Nombre o principio activo, p. ej. 'dalsy', 'ibuprofeno 600' o 'paracetamol cinfa'.",
          ),
        solo_comercializados: booleano()
          .default(true)
          .describe(
            "true (por defecto): solo los que se venden ahora. false: también los retirados del mercado.",
          ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => {
      try {
        const busqueda = await buscarEnCima(args.texto, {
          soloComercializados: args.solo_comercializados,
          limite: 10,
        });
        if (busqueda.total === 0) {
          return ok({
            total: 0,
            resultados: [],
            mensaje:
              "CIMA no tiene medicamentos con ese nombre. Prueba con menos palabras, solo la marca o el principio activo" +
              (args.solo_comercializados
                ? ", o con solo_comercializados = false."
                : "."),
          });
        }
        return ok({
          total: busqueda.total,
          resultados: busqueda.resultados.map((r) => ({
            nregistro: r.nregistro,
            nombre: r.nombre,
            principio_activo: r.principio_activo,
            laboratorio: r.laboratorio,
            receta: r.receta,
            ...(!r.comercializado && { comercializado: false }),
            ...(r.problemas_suministro && { problemas_suministro: true }),
          })),
          mensaje:
            (busqueda.total > busqueda.resultados.length
              ? `Se muestran ${busqueda.resultados.length} de ${busqueda.total}; añade palabras (dosis, laboratorio) para afinar. `
              : "") +
            "Para ver la ficha de uno o añadirlo al botiquín, llama a consultar_cima con su nregistro.",
        });
      } catch (error) {
        return errorCima(error, "buscar en CIMA");
      }
    },
  );

  server.registerTool(
    "leer_prospecto",
    {
      title: "Leer prospecto",
      description:
        "Lee el prospecto oficial (o la ficha técnica) de un medicamento, por secciones, desde CIMA (AEMPS). " +
        "Úsala para responder sobre posología, cada cuántas horas tomarlo, contraindicaciones, efectos adversos " +
        "o conservación, en lugar de responder de memoria. Primero llama sin 'seccion' para ver la lista de " +
        "secciones; después con la 'seccion' que necesites. Indica el medicamento con 'id' (del botiquín), " +
        "'nregistro' o 'codigo' (de la caja), solo uno.",
      inputSchema: parametros({
        id: idMedicamento()
          .optional()
          .describe(
            "Id (UUID) de un medicamento del botiquín (de buscar_medicamentos). Necesita tener cn o nregistro.",
          ),
        nregistro: numeroRegistroCima().optional(),
        codigo: texto(500)
          .min(1, { error: "El código está vacío" })
          .optional()
          .describe(
            "Código de la caja (Código Nacional, código de barras o DataMatrix), entre comillas.",
          ),
        seccion: texto(10)
          .regex(/^\d+(\.\d+)*$/, {
            error:
              "Debe ser el número de una sección, p. ej. '3' o '4.2'; consulta antes la lista llamando sin 'seccion'",
          })
          .optional()
          .describe(
            "Número de sección, p. ej. '3' (en el prospecto: 'Cómo tomar'). Omítelo para ver la lista de secciones.",
          ),
        documento: documento(),
        parte: entero(1, 50)
          .default(1)
          .describe(
            "Si la sección es larga se divide en partes: pide la siguiente con parte = 2, 3…",
          ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => {
      const indicados = [args.id, args.nregistro, args.codigo].filter(
        Boolean,
      ).length;
      if (indicados !== 1) {
        return toolError(
          "indica el medicamento con uno (y solo uno) de: id (del botiquín), nregistro o codigo.",
        );
      }
      try {
        let medicamento = null;
        if (args.id) {
          medicamento = await getMedicamentoById(args.id);
          if (!medicamento) return toolError(NOT_FOUND);
        }
        const nregistro = await resolverNregistro({
          nregistro: args.nregistro,
          codigo: args.codigo,
          medicamento,
        });

        if (!args.seccion) {
          const secciones = await seccionesDocumento(nregistro, args.documento);
          return ok({
            nregistro,
            documento: args.documento,
            secciones: secciones.map((s) => `${s.seccion}. ${s.titulo}`),
            mensaje:
              "Vuelve a llamar con 'seccion' (el número) para leer la que necesites.",
          });
        }

        const contenido = await leerSeccion(
          nregistro,
          args.seccion,
          args.documento,
        );
        const partes = trocear(contenido.texto, MAX_TEXTO);
        if (partes.length === 0) {
          return ok({
            nregistro,
            seccion: contenido.seccion,
            titulo: contenido.titulo,
            texto: "",
            mensaje: "Esta sección no tiene texto.",
          });
        }
        if (args.parte > partes.length) {
          return toolError(
            `la sección ${args.seccion} solo tiene ${partes.length} parte(s).`,
          );
        }
        return ok({
          nregistro,
          seccion: contenido.seccion,
          titulo: contenido.titulo,
          ...(partes.length > 1 && {
            parte: args.parte,
            total_partes: partes.length,
          }),
          texto: partes[args.parte - 1],
          mensaje:
            (args.parte < partes.length
              ? `Hay más texto: pide parte = ${args.parte + 1}. `
              : "") +
            "Texto oficial de CIMA (AEMPS). Al resumirlo, no inventes nada y recomienda consultar al médico o farmacéutico ante dudas.",
        });
      } catch (error) {
        return errorCima(error, "leer el prospecto");
      }
    },
  );
}
