import { z } from "zod";
import { leerCodigo } from "@/lib/cima/codigos";

// Mensajes de error por defecto de Zod en español (los que no tienen uno
// propio). Es global: afecta al formulario, a la API REST y al servidor MCP.
z.config(z.locales.es());

// Re-export Prisma generated types
export type { Medicamento, Administracion } from "@prisma/client";

// ─── Constantes ────────────────────────────────────────────────

export const CATEGORIAS = [
  { value: "analgesico", label: "Analgésico" },
  { value: "antibiotico", label: "Antibiótico" },
  { value: "antiinflamatorio", label: "Antiinflamatorio" },
  { value: "antihistaminico", label: "Antihistamínico" },
  { value: "antiacido", label: "Antiácido" },
  { value: "antitusivo", label: "Antitusivo" },
  { value: "laxante", label: "Laxante" },
  { value: "vitamina", label: "Vitamina/Suplemento" },
  { value: "crema", label: "Crema/Pomada" },
  { value: "otro", label: "Otro" },
] as const;

export const UNIDADES = [
  { value: "comprimidos", label: "Comprimidos" },
  { value: "capsulas", label: "Cápsulas" },
  { value: "sobres", label: "Sobres" },
  { value: "ml", label: "Mililitros (ml)" },
  { value: "ampollas", label: "Ampollas" },
  { value: "parches", label: "Parches" },
  { value: "supositorios", label: "Supositorios" },
  { value: "gotas", label: "Gotas" },
  { value: "inhalaciones", label: "Inhalaciones" },
  { value: "unidades", label: "Unidades" },
] as const;

export type CategoriaValue = (typeof CATEGORIAS)[number]["value"];
export type UnidadValue = (typeof UNIDADES)[number]["value"];

// ─── Schemas Zod ───────────────────────────────────────────────

/**
 * Código Nacional en cualquier formato de la caja (C.N. con o sin dígito de
 * control, código de barras, DataMatrix…) → C.N. de 6 dígitos. "" se queda
 * en "" (sin C.N.).
 */
export const codigoNacional = () =>
  z
    .string({ error: "Debe ser un texto con el Código Nacional" })
    .trim()
    .transform((valor, ctx) => {
      if (!valor) return "";
      const leido = leerCodigo(valor);
      if (leido.ok) return leido.codigo.cn;
      ctx.addIssue({ code: "custom", message: leido.error, input: valor });
      return z.NEVER;
    });

/** Nº de registro de CIMA (AEMPS): cifras, como 51347 o 117251002. */
export const numeroRegistro = () =>
  z
    .string({ error: "Debe ser un texto con el nº de registro" })
    .trim()
    .regex(/^(\d{1,12})?$/, {
      error: "El nº de registro de CIMA son solo cifras, p. ej. 51347",
    });

export const medicamentoSchema = z.object({
  nombre: z.string().min(1, "El nombre es obligatorio"),
  principio_activo: z.string().optional().default(""),
  categoria: z.string().optional().default(""),
  fecha_caducidad: z.string().optional().default(""),
  cantidad: z.coerce.number().min(0, "La cantidad no puede ser negativa").default(1),
  unidad: z.string().default("comprimidos"),
  dosis: z.string().optional().default(""),
  indicaciones: z.string().optional().default(""),
  notas: z.string().optional().default(""),
  cn: codigoNacional().optional().default(""),
  nregistro: numeroRegistro().optional().default(""),
});

/** Valores ya validados (salida del esquema). */
export type MedicamentoFormData = z.output<typeof medicamentoSchema>;
/** Lo que recibe el esquema (p. ej. el formulario, con `cantidad` sin convertir). */
export type MedicamentoFormInput = z.input<typeof medicamentoSchema>;

/** Texto opcional en un PATCH: "" o null borran el valor. */
const textoOpcional = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v === "" ? null : v));

/**
 * Actualización parcial (PATCH /api/medicamentos/[id]): solo se modifican
 * los campos enviados. A diferencia de `medicamentoSchema` (usado en el
 * formulario y en PUT) no hay valores por defecto, así que un campo ausente
 * nunca se sobrescribe.
 */
export const medicamentoPatchSchema = z
  .strictObject({
    nombre: z.string().trim().min(1, "El nombre no puede estar vacío"),
    principio_activo: textoOpcional,
    categoria: textoOpcional,
    fecha_caducidad: z.iso
      .date({ error: "Formato de fecha esperado: AAAA-MM-DD" })
      .nullable(),
    cantidad: z.number().int().min(0, "La cantidad no puede ser negativa"),
    unidad: z.string().trim().min(1),
    dosis: textoOpcional,
    indicaciones: textoOpcional,
    notas: textoOpcional,
    cn: codigoNacional()
      .nullable()
      .transform((v) => v || null),
    nregistro: numeroRegistro()
      .nullable()
      .transform((v) => v || null),
    activo: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    error: "Debes enviar al menos un campo a modificar",
  });

export type MedicamentoPatchData = z.output<typeof medicamentoPatchSchema>;

export const administracionSchema = z.object({
  medicamento_id: z.uuid({ error: "medicamento_id debe ser un UUID" }),
  fecha: z
    .string()
    .min(1, "La fecha es obligatoria")
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      error: "Fecha inválida. Usa formato ISO 8601, p. ej. 2026-12-01T09:00",
    }),
  notas: z.string().optional().default(""),
  cantidad: z.coerce
    .number()
    .int("La cantidad debe ser un número entero")
    .min(1, "La cantidad mínima es 1")
    .default(1),
  descontar_stock: z.boolean().default(true),
});

export type AdministracionFormData = z.output<typeof administracionSchema>;
export type AdministracionInput = z.input<typeof administracionSchema>;

// ─── Filtros ───────────────────────────────────────────────────

export interface MedicamentoFilters {
  search: string;
  categoria: string;
  mostrarCaducados: boolean;
  mostrarOcultos: boolean;
}
