import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError, jsonError, readJson } from "@/lib/api-utils";
import { setMedicamentoActivo } from "@/lib/services/medicamentos";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const body = (await readJson(request)) as { activo?: unknown } | null;

    if (typeof body?.activo !== "boolean") {
      return jsonError("El campo 'activo' (boolean) es obligatorio", 400);
    }

    const medicamento = await setMedicamentoActivo(id, body.activo);
    return NextResponse.json(medicamento);
  } catch (error) {
    return handleApiError(
      error,
      "cambiar estado del medicamento",
      "Medicamento no encontrado",
    );
  }
}
