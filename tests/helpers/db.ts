import { addDays, format } from "date-fns";
import { prisma } from "@/lib/prisma";
import type { Medicamento } from "@/lib/types";

// Ayudas para los tests contra la base de datos (proyecto "db").

/** Día relativo a hoy (zona horaria del proceso) en formato AAAA-MM-DD. */
export function dia(desplazamiento = 0) {
  return format(addDays(new Date(), desplazamiento), "yyyy-MM-dd");
}

/** Inserta un medicamento directamente con Prisma. */
export function crearMedicamento(
  datos: Partial<Omit<Medicamento, "fecha_caducidad">> & {
    nombre: string;
    /** AAAA-MM-DD */
    caducidad?: string | null;
  },
) {
  const { caducidad, ...resto } = datos;
  return prisma.medicamento.create({
    data: {
      ...resto,
      fecha_caducidad: caducidad ? new Date(caducidad) : null,
    },
  });
}

export function leerMedicamento(id: string) {
  return prisma.medicamento.findUniqueOrThrow({ where: { id } });
}

export function crearToma(datos: {
  medicamento_id: string;
  fecha: string | Date;
  cantidad?: number;
  stock_descontado?: number;
  notas?: string;
}) {
  return prisma.administracion.create({
    data: { ...datos, fecha: new Date(datos.fecha) },
  });
}

export const nombres = (lista: { nombre: string }[]) =>
  lista.map((m) => m.nombre);
