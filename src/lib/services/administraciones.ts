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

export function createAdministracion(data: AdministracionFormData) {
  return prisma.administracion.create({
    data: {
      medicamento_id: data.medicamento_id,
      fecha: new Date(data.fecha),
      notas: data.notas || null,
    },
  });
}

export function deleteAdministracion(id: string) {
  return prisma.administracion.delete({ where: { id } });
}
