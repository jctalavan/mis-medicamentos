import { Prisma } from "@prisma/client";
import { formatISO } from "date-fns";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { Administracion, Medicamento } from "@/lib/types";
import type { MedicamentoParecido } from "@/lib/services/medicamentos";

// Resultados de las herramientas MCP: JSON compacto y sin campos internos,
// para no gastar contexto de modelos pequeños.

export function ok(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

export function toolError(message: string): CallToolResult {
  return {
    content: [{ type: "text", text: `Error: ${message}` }],
    isError: true,
  };
}

/**
 * Traduce errores conocidos de Prisma a mensajes que el modelo pueda
 * corregir. El resto se registra y se devuelve como error genérico.
 */
export function handleToolError(
  error: unknown,
  context: string,
  notFoundMessage: string,
): CallToolResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025" || error.code === "P2003") {
      return toolError(notFoundMessage);
    }
  }
  console.error(`[mcp] Error al ${context}:`, error);
  return toolError(`no se pudo ${context}. Inténtalo de nuevo más tarde.`);
}

/** Fecha DATE de Prisma (medianoche UTC) → "AAAA-MM-DD". */
export function isoDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export function medicamentoResumen(m: Medicamento) {
  return {
    id: m.id,
    nombre: m.nombre,
    principio_activo: m.principio_activo,
    categoria: m.categoria,
    fecha_caducidad: isoDate(m.fecha_caducidad),
    stock: m.cantidad,
    unidad: m.unidad,
    activo: m.activo,
  };
}

/** Un medicamento que podría ser el mismo que otro, con el porqué. */
export function parecidoResumen(p: MedicamentoParecido) {
  return {
    ...medicamentoResumen(p.medicamento),
    parecido: p.nivel,
    motivo: p.motivo,
  };
}

export function medicamentoDetalle(m: Medicamento) {
  return {
    ...medicamentoResumen(m),
    dosis: m.dosis,
    indicaciones: m.indicaciones,
    notas: m.notas,
    cn: m.cn,
    nregistro: m.nregistro,
    actualizado: isoDateTime(m.updated_at),
  };
}

/**
 * Instante → ISO 8601 en la zona horaria del servidor, con su desfase
 * (p. ej. 2026-12-01T09:00:00+01:00), para que el modelo no tenga que
 * convertir desde UTC.
 */
export function isoDateTime(date: Date): string {
  return formatISO(date);
}

export function tomaResumen(t: Administracion) {
  return {
    id: t.id,
    fecha: isoDateTime(t.fecha),
    cantidad: t.cantidad,
    stock_descontado: t.stock_descontado,
    notas: t.notas,
  };
}
