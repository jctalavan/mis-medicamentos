import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import {
  handleApiError,
  jsonError,
  readJson,
  validationError,
} from "@/lib/api-utils";
import { medicamentoSchema } from "@/lib/types";
import {
  deleteMedicamento,
  getMedicamentoById,
  updateMedicamento,
} from "@/lib/services/medicamentos";

type Params = { params: Promise<{ id: string }> };

const NOT_FOUND = "Medicamento no encontrado";

export async function GET(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const medicamento = await getMedicamentoById(id);
    if (!medicamento) return jsonError(NOT_FOUND, 404);
    return NextResponse.json(medicamento);
  } catch (error) {
    return handleApiError(error, "obtener medicamento", NOT_FOUND);
  }
}

export async function PUT(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const parsed = medicamentoSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);

    const medicamento = await updateMedicamento(id, parsed.data);
    return NextResponse.json(medicamento);
  } catch (error) {
    return handleApiError(error, "actualizar medicamento", NOT_FOUND);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    await deleteMedicamento(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error, "eliminar medicamento", NOT_FOUND);
  }
}
