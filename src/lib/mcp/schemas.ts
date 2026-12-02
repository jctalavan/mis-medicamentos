import { z } from "zod";
import { CATEGORIAS, UNIDADES } from "@/lib/types";

// Piezas Zod reutilizadas por las herramientas MCP.
//
// Son deliberadamente más estrictas que las de la API REST (enums cerrados,
// objetos `.strict()`, sin coerción de tipos) y cada campo lleva
// `.describe()`, que acaba en el JSON Schema que ve el modelo. Así un modelo
// pequeño recibe un error claro en vez de guardar datos inventados.
//
// Las piezas que pueden repetirse dentro de un mismo esquema son funciones:
// si se reutiliza la misma instancia, el JSON Schema generado usa `$ref`, y
// algunos runtimes locales (gramáticas de llama.cpp, Ollama...) no lo
// resuelven bien.

/**
 * Objeto que rechaza parámetros desconocidos indicando cuáles sobran y
 * cuáles se admiten.
 */
export function parametros<T extends z.ZodRawShape>(shape: T) {
  const permitidos = Object.keys(shape).join(", ");
  return z
    .object(shape, {
      errorMap: (issue, ctx) =>
        issue.code === "unrecognized_keys"
          ? {
              message: `Parámetros no admitidos: ${issue.keys.join(", ")}. Admitidos: ${permitidos}`,
            }
          : { message: ctx.defaultError },
    })
    .strict();
}

export const booleano = () =>
  z.boolean({
    invalid_type_error: "Debe ser un booleano JSON: true o false, sin comillas",
  });

const CATEGORIA_VALUES = CATEGORIAS.map((c) => c.value) as [
  string,
  ...string[],
];
const UNIDAD_VALUES = UNIDADES.map((u) => u.value) as [string, ...string[]];

export const idMedicamento = z
  .string()
  .uuid(
    "Debe ser el id (UUID) de un medicamento; obtenlo con buscar_medicamentos",
  )
  .describe(
    "Id del medicamento (UUID, p. ej. 3f2b8c1e-...). Obtenlo antes con buscar_medicamentos; no lo inventes.",
  );

export const categoria = z
  .enum(CATEGORIA_VALUES, {
    errorMap: () => ({
      message: `Categoría no válida. Valores permitidos: ${CATEGORIA_VALUES.join(", ")}`,
    }),
  })
  .describe(`Categoría. Uno de: ${CATEGORIA_VALUES.join(", ")}`);

export const unidad = z
  .enum(UNIDAD_VALUES, {
    errorMap: () => ({
      message: `Unidad no válida. Valores permitidos: ${UNIDAD_VALUES.join(", ")}`,
    }),
  })
  .describe(
    `Unidad en la que se cuenta el stock. Uno de: ${UNIDAD_VALUES.join(", ")}`,
  );

/** Fecha de calendario AAAA-MM-DD (valida también que exista, p. ej. no 2026-02-30). */
export const fechaDia = () =>
  z.string().date("Fecha no válida. Formato esperado: AAAA-MM-DD");

const FECHA_HORA_RE =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;

/** Comprueba que el día existe (Date convierte 30 de febrero en 2 de marzo). */
function esFechaHoraReal(v: string): boolean {
  const m = FECHA_HORA_RE.exec(v);
  if (!m) return true; // ya lo informa el regex
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia &&
    !Number.isNaN(new Date(v).getTime())
  );
}

/** Fecha y hora ISO 8601 con al menos horas y minutos. */
export const fechaHora = z
  .string()
  .regex(
    FECHA_HORA_RE,
    "Fecha y hora no válidas. Formato esperado: AAAA-MM-DDTHH:MM, p. ej. 2026-12-01T09:00",
  )
  .refine(esFechaHoraReal, { message: "Esa fecha u hora no existe" });

export const texto = (max: number) =>
  z.string().trim().max(max, `Máximo ${max} caracteres`);

/**
 * Texto opcional en una actualización: `null` o `""` lo borran, omitirlo lo
 * deja como está (misma semántica que el PATCH de la API REST).
 */
export const textoBorrable = (max: number) =>
  texto(max)
    .nullable()
    .optional()
    .transform((v) => (v === "" ? null : v));

export const stock = z
  .number({ invalid_type_error: "Debe ser un número entero, no un texto" })
  .int("Debe ser un número entero")
  .min(0, "No puede ser negativo")
  .max(100000, "Valor demasiado alto");
