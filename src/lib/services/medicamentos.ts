import { Prisma } from "@prisma/client";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { analizar, comparar, type Parecido } from "@/lib/similitud";
import type {
  Medicamento,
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

/** Fecha de hoy (zona horaria del servidor) en formato AAAA-MM-DD. */
export function hoyISO() {
  return format(new Date(), "yyyy-MM-dd");
}

/**
 * `fecha_caducidad` es una columna DATE que Prisma maneja como medianoche
 * UTC, así que se compara contra fechas construidas igual.
 */
function fechaDb(dia: string) {
  return new Date(dia);
}

export interface ProximosACaducarFilters {
  /** Fecha de hoy en formato AAAA-MM-DD (la del servidor si se omite). */
  hoy?: string;
  /** Ventana en días a partir de hoy (incluida la fecha límite). */
  dias: number;
  /** Incluir los medicamentos ocultos (activo = false). */
  incluirOcultos: boolean;
}

/**
 * Medicamentos que aún no han caducado pero lo harán en los próximos `dias`
 * días, de la caducidad más cercana a la más lejana. Los ya caducados y los
 * que no tienen fecha de caducidad no aparecen.
 */
export function listProximosACaducar(filters: ProximosACaducarFilters) {
  const hoy = fechaDb(filters.hoy ?? hoyISO());
  const limite = new Date(hoy);
  limite.setUTCDate(limite.getUTCDate() + filters.dias);

  return prisma.medicamento.findMany({
    where: {
      fecha_caducidad: { gte: hoy, lte: limite },
      ...(filters.incluirOcultos ? {} : { activo: true }),
    },
    orderBy: [{ fecha_caducidad: "asc" }, { nombre: "asc" }],
  });
}

/** Caducados (fecha anterior a hoy) a los que aún les queda stock. */
function whereCaducadosConStock(hoy: string): Prisma.MedicamentoWhereInput {
  return { fecha_caducidad: { lt: fechaDb(hoy) }, cantidad: { gt: 0 } };
}

/**
 * Medicamentos caducados que todavía tienen stock (estén ocultos o no),
 * del que caducó antes al más reciente.
 */
export function listCaducadosConStock(hoy: string = hoyISO()) {
  return prisma.medicamento.findMany({
    where: whereCaducadosConStock(hoy),
    orderBy: [{ fecha_caducidad: "asc" }, { nombre: "asc" }],
  });
}

/**
 * Retira medicamentos caducados con stock: pone el stock a 0 y los oculta.
 * No borra nada, así que el historial de tomas se conserva.
 *
 * Si se pasan `ids`, solo se retiran esos (y solo si siguen cumpliendo la
 * condición); sin `ids`, todos los caducados con stock. Devuelve los
 * medicamentos retirados tal y como estaban antes (con el stock que tenían).
 */
export function retirarCaducados(ids?: string[], hoy: string = hoyISO()) {
  const where: Prisma.MedicamentoWhereInput = {
    ...whereCaducadosConStock(hoy),
    ...(ids && { id: { in: ids } }),
  };

  return prisma.$transaction(async (tx) => {
    const retirados = await tx.medicamento.findMany({
      where,
      orderBy: [{ fecha_caducidad: "asc" }, { nombre: "asc" }],
    });
    if (retirados.length > 0) {
      await tx.medicamento.updateMany({
        where: { id: { in: retirados.map((m) => m.id) } },
        data: { cantidad: 0, activo: false },
      });
    }
    return retirados;
  });
}

export interface MedicamentoParecido extends Parecido {
  medicamento: Medicamento;
}

/**
 * Medicamentos que podrían ser el mismo que `ref` aunque estén escritos
 * distinto (erratas, dosis o envase en el nombre, marca frente a principio
 * activo…; ver src/lib/similitud.ts). Primero los "probable", y dentro de
 * cada nivel de la caducidad más cercana a la más lejana (sin fecha, al
 * final).
 *
 * Carga todos los medicamentos y los compara en memoria: en un botiquín
 * doméstico son pocos.
 */
export async function listParecidos(
  ref: { nombre: string; principio_activo?: string | null },
  opciones: { excluirId?: string; soloActivos?: boolean } = {},
): Promise<MedicamentoParecido[]> {
  const todos = await prisma.medicamento.findMany({
    where: {
      ...(opciones.excluirId && { id: { not: opciones.excluirId } }),
      ...(opciones.soloActivos && { activo: true }),
    },
  });

  const base = analizar(ref.nombre, ref.principio_activo);
  const parecidos: MedicamentoParecido[] = [];
  for (const medicamento of todos) {
    const p = comparar(
      base,
      analizar(medicamento.nombre, medicamento.principio_activo),
    );
    if (p) parecidos.push({ medicamento, ...p });
  }

  const caducidad = (m: Medicamento) =>
    m.fecha_caducidad?.getTime() ?? Infinity;
  return parecidos.sort(
    (a, b) =>
      Number(a.nivel === "posible") - Number(b.nivel === "posible") ||
      caducidad(a.medicamento) - caducidad(b.medicamento),
  );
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
