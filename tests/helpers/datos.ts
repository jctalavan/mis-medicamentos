import { Prisma } from "@prisma/client";
import type { Administracion, Medicamento } from "@/lib/types";

// Datos de ejemplo para los tests que no usan base de datos.

export const UUID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
export const UUID2 = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

export function medicamento(datos: Partial<Medicamento> = {}): Medicamento {
  return {
    id: UUID,
    nombre: "Ibuprofeno 600 mg",
    principio_activo: "ibuprofeno",
    categoria: "antiinflamatorio",
    fecha_caducidad: new Date("2027-06-30"),
    cantidad: 20,
    unidad: "comprimidos",
    dosis: "1 cada 8 horas",
    indicaciones: "dolor",
    notas: null,
    cn: null,
    nregistro: null,
    activo: true,
    created_at: new Date("2026-01-01T10:00:00Z"),
    updated_at: new Date("2026-12-01T08:00:00Z"),
    ...datos,
  };
}

export function toma(datos: Partial<Administracion> = {}): Administracion {
  return {
    id: UUID2,
    medicamento_id: UUID,
    fecha: new Date("2026-12-01T08:00:00Z"),
    cantidad: 1,
    stock_descontado: 1,
    notas: null,
    created_at: new Date("2026-12-01T08:00:00Z"),
    ...datos,
  };
}

/** Error de Prisma con el código indicado (P2025, P2003, P2007…). */
export function errorPrisma(code: string) {
  return new Prisma.PrismaClientKnownRequestError(`Error ${code}`, {
    code,
    clientVersion: "test",
  });
}
