import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  MedicamentoFilters,
  MedicamentoFormData,
  MedicamentoPatchData,
} from "@/lib/types";

// Lógica de acceso a datos de medicamentos, compartida por las Server
// Actions (interfaz web) y las rutas de la API REST.

function buildWhere(
  filters: Partial<MedicamentoFilters>,
): Prisma.MedicamentoWhereInput {
  const where: Prisma.MedicamentoWhereInput = {};

  const search = filters.search?.trim();
  if (search) {
    where.nombre = { contains: search, mode: "insensitive" };
  }

  if (filters.categoria) {
    where.categoria = filters.categoria;
  }

  // Por defecto no se muestran los ocultos
  if (!filters.mostrarOcultos) {
    where.activo = true;
  }

  // Por defecto no se muestran los caducados
  if (!filters.mostrarCaducados) {
    where.OR = [
      { fecha_caducidad: { gte: new Date() } },
      { fecha_caducidad: null },
    ];
  }

  return where;
}

function toPrismaData(data: MedicamentoFormData) {
  return {
    nombre: data.nombre,
    principio_activo: data.principio_activo || null,
    categoria: data.categoria || null,
    fecha_caducidad: data.fecha_caducidad
      ? new Date(data.fecha_caducidad)
      : null,
    cantidad: data.cantidad,
    unidad: data.unidad,
    dosis: data.dosis || null,
    indicaciones: data.indicaciones || null,
    notas: data.notas || null,
  };
}

export function listMedicamentos(filters: Partial<MedicamentoFilters> = {}) {
  return prisma.medicamento.findMany({
    where: buildWhere(filters),
    orderBy: { nombre: "asc" },
  });
}

export function getMedicamentoById(id: string) {
  return prisma.medicamento.findUnique({ where: { id } });
}

export function createMedicamento(data: MedicamentoFormData) {
  return prisma.medicamento.create({
    data: { ...toPrismaData(data), activo: true },
  });
}

export function updateMedicamento(id: string, data: MedicamentoFormData) {
  return prisma.medicamento.update({
    where: { id },
    data: toPrismaData(data),
  });
}

/** Actualiza solo los campos presentes en `data`. */
export function patchMedicamento(id: string, data: MedicamentoPatchData) {
  const { fecha_caducidad, ...resto } = data;
  return prisma.medicamento.update({
    where: { id },
    data: {
      ...resto,
      ...(fecha_caducidad !== undefined && {
        fecha_caducidad: fecha_caducidad ? new Date(fecha_caducidad) : null,
      }),
    },
  });
}

export function setMedicamentoActivo(id: string, activo: boolean) {
  return prisma.medicamento.update({
    where: { id },
    data: { activo },
  });
}

export function deleteMedicamento(id: string) {
  return prisma.medicamento.delete({ where: { id } });
}
