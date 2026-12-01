import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import type { ZodError } from "zod";

/** Respuesta JSON de error homogénea para la API. */
export function jsonError(message: string, status: number, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function validationError(error: ZodError) {
  const { formErrors, fieldErrors } = error.flatten();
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

/**
 * Traduce errores conocidos de Prisma a respuestas HTTP y registra el resto
 * como 500.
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
