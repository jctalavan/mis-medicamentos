import { z } from "zod";
import { CATEGORIAS, codigoNacional, UNIDADES } from "@/lib/types";

// Piezas Zod reutilizadas por las herramientas MCP.
//
// Son deliberadamente más estrictas que las de la API REST (enums cerrados,
// objetos estrictos, sin coerción de tipos) y cada campo lleva
// `.describe()`, que acaba en el JSON Schema que ve el modelo. Así un modelo
// pequeño recibe un error claro en vez de guardar datos inventados.
//
// Las piezas que admiten parámetros son funciones para que cada uso sea una
// instancia propia con su propia descripción.

/** Mensaje distinto cuando falta el campo y cuando tiene un valor erróneo. */
const siFalta =
  (falta: string, invalido: string) =>
  (issue: { input?: unknown }): string =>
    issue.input === undefined ? falta : invalido;

/**
 * Objeto que rechaza parámetros desconocidos indicando cuáles sobran y
 * cuáles se admiten.
 */
export function parametros<T extends z.ZodRawShape>(shape: T) {
  const permitidos = Object.keys(shape).join(", ");
  return z.strictObject(shape, {
    error: (issue) =>
      issue.code === "unrecognized_keys"
        ? `Parámetros no admitidos: ${issue.keys.join(", ")}. Admitidos: ${permitidos}`
        : undefined,
  });
}

export const booleano = () =>
  z.boolean({
    error: "Debe ser un booleano JSON: true o false, sin comillas",
  });

const CATEGORIA_VALUES = CATEGORIAS.map((c) => c.value);
const UNIDAD_VALUES = UNIDADES.map((u) => u.value);

export const idMedicamento = () =>
  z
    .uuid({
      error: siFalta(
        "Falta el id del medicamento; obtenlo con buscar_medicamentos",
        "Debe ser el id (UUID) de un medicamento; obtenlo con buscar_medicamentos",
      ),
    })
    .describe(
      "Id del medicamento (UUID, p. ej. 3f2b8c1e-...). Obtenlo antes con buscar_medicamentos; no lo inventes.",
    );

export const categoria = () =>
  z
    .enum(CATEGORIA_VALUES, {
      error: `Categoría no válida. Valores permitidos: ${CATEGORIA_VALUES.join(", ")}`,
    })
    .describe(`Categoría. Uno de: ${CATEGORIA_VALUES.join(", ")}`);

export const unidad = () =>
  z
    .enum(UNIDAD_VALUES, {
      error: `Unidad no válida. Valores permitidos: ${UNIDAD_VALUES.join(", ")}`,
    })
    .describe(
      `Unidad en la que se cuenta el stock. Uno de: ${UNIDAD_VALUES.join(", ")}`,
    );

/**
 * Fecha de calendario AAAA-MM-DD (valida también que exista, p. ej. no
 * 2026-02-30). En el JSON Schema se anuncia un patrón simple en lugar del
 * que genera zod (con la lógica de bisiestos), que es ilegible para un
 * modelo y caro de convertir en gramática (llama.cpp).
 */
export const fechaDia = () =>
  z.iso
    .date({ error: "Fecha no válida. Formato esperado: AAAA-MM-DD" })
    .meta({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" });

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
export const fechaHora = () =>
  z
    .string({ error: "Debe ser un texto con la fecha y hora" })
    .regex(FECHA_HORA_RE, {
      error:
        "Fecha y hora no válidas. Formato esperado: AAAA-MM-DDTHH:MM, p. ej. 2026-12-01T09:00",
    })
    .refine(esFechaHoraReal, { error: "Esa fecha u hora no existe" });

export const texto = (max: number) =>
  z
    .string({ error: siFalta("Campo obligatorio", "Debe ser un texto") })
    .trim()
    .max(max, { error: `Máximo ${max} caracteres` });

/**
 * Texto opcional en una actualización: `null` o `""` lo borran, omitirlo lo
 * deja como está (misma semántica que el PATCH de la API REST).
 */
export const textoBorrable = (max: number) =>
  texto(max)
    .nullable()
    .optional()
    .transform((v) => (v === "" ? null : v));

/** Número entero en un rango, con mensajes que un modelo pequeño entienda. */
export const entero = (min: number, max: number) =>
  z
    .number({ error: "Debe ser un número entero (sin comillas)" })
    .int({ error: "Debe ser un número entero" })
    .min(min, { error: `Mínimo ${min}` })
    .max(max, { error: `Máximo ${max}` });

export const stock = () => entero(0, 100000);

/**
 * Código de la caja en cualquier formato (C.N. con o sin dígito de control,
 * código de barras, DataMatrix…), convertido al C.N. de 6 dígitos. Si no
 * se reconoce, el error explica los formatos admitidos.
 */
export const codigoCaja = () =>
  z
    .string({
      error: siFalta(
        "Falta el código de la caja",
        'Debe ser un texto entre comillas, p. ej. "712729"',
      ),
    })
    .pipe(codigoNacional())
    .refine((cn) => cn !== "", { error: "El código está vacío" });

export const numeroRegistroCima = () =>
  z
    .string({
      error: siFalta(
        "Falta el nº de registro",
        'Debe ser un texto entre comillas con el nº de registro de CIMA, p. ej. "51347"',
      ),
    })
    .trim()
    .regex(/^\d{1,12}$/, {
      error:
        "El nº de registro de CIMA son solo cifras (p. ej. 51347); obtenlo con consultar_cima o buscar_en_cima",
    });
