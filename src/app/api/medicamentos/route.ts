import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError, readJson, validationError } from "@/lib/api-utils";
import { medicamentoSchema } from "@/lib/types";
import {
  createMedicamento,
  listMedicamentos,
} from "@/lib/services/medicamentos";

export async function GET(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const medicamentos = await listMedicamentos({
      search: searchParams.get("search") ?? "",
      categoria: searchParams.get("categoria") ?? "",
      mostrarCaducados: searchParams.get("mostrarCaducados") === "true",
      mostrarOcultos: searchParams.get("mostrarOcultos") === "true",
    });
    return NextResponse.json(medicamentos);
  } catch (error) {
    return handleApiError(error, "obtener medicamentos");
  }
}

export async function POST(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const parsed = medicamentoSchema.safeParse(await readJson(request));
    if (!parsed.success) return validationError(parsed.error);

    const medicamento = await createMedicamento(parsed.data);
    return NextResponse.json(medicamento, { status: 201 });
  } catch (error) {
    return handleApiError(error, "crear medicamento");
  }
}
