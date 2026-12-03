import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import {
  handleApiError,
  jsonError,
  readJson,
  validationError,
} from "@/lib/api-utils";
import { administracionSchema } from "@/lib/types";
import {
  createAdministracion,
  listAdministraciones,
} from "@/lib/services/administraciones";

export async function GET(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const medicamentoId = new URL(request.url).searchParams.get(
      "medicamento_id",
    );
    if (!medicamentoId) {
      return jsonError("El parámetro 'medicamento_id' es obligatorio", 400);
    }

    const administraciones = await listAdministraciones(medicamentoId);
    return NextResponse.json(administraciones);
  } catch (error) {
    return handleApiError(error, "obtener administraciones");
  }
}

export async function POST(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const parsed = administracionSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);

    const administracion = await createAdministracion(parsed.data);
    return NextResponse.json(administracion, { status: 201 });
  } catch (error) {
    return handleApiError(
      error,
      "crear administración",
      "Medicamento no encontrado",
    );
  }
}
