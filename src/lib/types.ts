import { z } from "zod";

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
});

export type MedicamentoFormData = z.infer<typeof medicamentoSchema>;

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
  .object({
    nombre: z.string().trim().min(1, "El nombre no puede estar vacío"),
    principio_activo: textoOpcional,
    categoria: textoOpcional,
    fecha_caducidad: z
      .string()
      .date("Formato de fecha esperado: AAAA-MM-DD")
      .nullable(),
    cantidad: z.number().int().min(0, "La cantidad no puede ser negativa"),
    unidad: z.string().trim().min(1),
    dosis: textoOpcional,
    indicaciones: textoOpcional,
    notas: textoOpcional,
    activo: z.boolean(),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Debes enviar al menos un campo a modificar",
  });

export type MedicamentoPatchData = z.infer<typeof medicamentoPatchSchema>;

export const administracionSchema = z.object({
  medicamento_id: z.string().uuid("medicamento_id debe ser un UUID"),
  fecha: z
    .string()
    .min(1, "La fecha es obligatoria")
    .refine((v) => !Number.isNaN(new Date(v).getTime()), {
      message: "Fecha inválida. Usa formato ISO 8601, p. ej. 2026-12-01T09:00",
    }),
  notas: z.string().optional().default(""),
  cantidad: z.coerce
    .number()
    .int("La cantidad debe ser un número entero")
    .min(1, "La cantidad mínima es 1")
    .default(1),
  descontar_stock: z.boolean().default(true),
});

export type AdministracionFormData = z.infer<typeof administracionSchema>;
export type AdministracionInput = z.input<typeof administracionSchema>;

// ─── Filtros ───────────────────────────────────────────────────

export interface MedicamentoFilters {
  search: string;
  categoria: string;
  mostrarCaducados: boolean;
  mostrarOcultos: boolean;
}
