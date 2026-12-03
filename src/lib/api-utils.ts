import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { CimaError, type TipoErrorCima } from "@/lib/services/cima";

/** Respuesta JSON de error homogénea para la API. */
export function jsonError(message: string, status: number, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function validationError(error: z.ZodError) {
  const { formErrors, fieldErrors } = z.flattenError(error);
  return jsonError("Datos inválidos", 400, {
    details: formErrors.length ? { ...fieldErrors, _: formErrors } : fieldErrors,
  });
}

/** Lee el cuerpo JSON; devuelve null si no es JSON válido. */
export async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** Errores de CIMA → código HTTP. 502: CIMA no responde o falla. */
const ESTADO_CIMA: Record<TipoErrorCima, number> = {
  codigo_invalido: 400,
  no_encontrado: 404,
  sin_documento: 404,
  no_disponible: 502,
};

/**
 * Traduce errores conocidos de Prisma y de CIMA a respuestas HTTP y
 * registra el resto como 500.
 *
 * - P2025: el registro a modificar/borrar no existe -> 404.
 * - P2003: falla una clave foránea (p. ej. una toma de un medicamento que
 *   no existe) -> 404 con el mismo mensaje.
 * - P2007: valor con formato inválido para la columna (p. ej. un id que no
 *   es un UUID) -> 400.
 */
export function handleApiError(
  error: unknown,
  context: string,
  notFoundMessage = "Recurso no encontrado",
) {
  if (error instanceof CimaError) {
    return jsonError(error.message, ESTADO_CIMA[error.tipo]);
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2025":
      case "P2003":
        return jsonError(notFoundMessage, 404);
      case "P2007":
        return jsonError("Identificador con formato inválido (se espera un UUID)", 400);
    }
  }
  console.error(`Error al ${context}:`, error);
  return jsonError(`Error al ${context}`, 500);
}
