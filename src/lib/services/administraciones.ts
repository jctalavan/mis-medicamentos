import { prisma } from "@/lib/prisma";
import type { AdministracionFormData } from "@/lib/types";

// Lógica de acceso a datos de administraciones (tomas), compartida por las
// Server Actions (interfaz web) y las rutas de la API REST.

export function listAdministraciones(medicamentoId: string) {
  return prisma.administracion.findMany({
    where: { medicamento_id: medicamentoId },
    orderBy: { fecha: "desc" },
  });
}

export interface HistorialTomasFilters {
  /** Solo las tomas de este medicamento; si falta, de todos. */
  medicamentoId?: string;
  /** Tomas con fecha >= desde. */
  desde?: Date;
  /** Tomas con fecha < hasta. */
  hasta?: Date;
  /** Número máximo de tomas a devolver. */
  limite: number;
}

/**
 * Historial de tomas, más reciente primero, con el nombre y la unidad del
 * medicamento para que se entienda sin consultar nada más.
 */
export function listHistorialTomas(filters: HistorialTomasFilters) {
  const fecha =
    filters.desde || filters.hasta
      ? { gte: filters.desde, lt: filters.hasta }
      : undefined;

  return prisma.administracion.findMany({
    where: { medicamento_id: filters.medicamentoId, fecha },
    orderBy: { fecha: "desc" },
    take: filters.limite,
    include: { medicamento: { select: { nombre: true, unidad: true } } },
  });
}

/**
 * Registra una toma y, si `descontar_stock` es true, resta `cantidad` del
 * stock del medicamento (sin bajar de 0). Lo realmente descontado se guarda
 * en `stock_descontado` para poder devolverlo si se borra la toma.
 *
 * Devuelve la toma junto con el stock resultante del medicamento.
 */
export function createAdministracion(data: AdministracionFormData) {
  return prisma.$transaction(async (tx) => {
    let stockDescontado = 0;

    if (data.descontar_stock) {
      // Bloquea la fila para que dos tomas simultáneas no lean el mismo stock
      const [med] = await tx.$queryRaw<{ cantidad: number }[]>`
        SELECT cantidad FROM medicamentos
        WHERE id = ${data.medicamento_id}::uuid
        FOR UPDATE`;

      // Si no existe, el create de abajo fallará por clave foránea (P2003)
      if (med) {
        stockDescontado = Math.min(data.cantidad, med.cantidad);
        if (stockDescontado > 0) {
          await tx.medicamento.update({
            where: { id: data.medicamento_id },
            data: { cantidad: { decrement: stockDescontado } },
          });
        }
      }
    }

    return tx.administracion.create({
      data: {
        medicamento_id: data.medicamento_id,
        fecha: new Date(data.fecha),
        cantidad: data.cantidad,
        stock_descontado: stockDescontado,
        notas: data.notas || null,
      },
      include: {
        medicamento: { select: { nombre: true, cantidad: true, unidad: true } },
      },
    });
  });
}

/** Borra una toma y devuelve al stock lo que se descontó al registrarla. */
export function deleteAdministracion(id: string) {
  return prisma.$transaction(async (tx) => {
    const administracion = await tx.administracion.delete({ where: { id } });

    if (administracion.stock_descontado > 0) {
      await tx.medicamento.update({
        where: { id: administracion.medicamento_id },
        data: { cantidad: { increment: administracion.stock_descontado } },
      });
    }

    return administracion;
  });
}
