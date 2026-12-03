import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError } from "@/lib/api-utils";
import { deleteAdministracion } from "@/lib/services/administraciones";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    await deleteAdministracion(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(
      error,
      "eliminar administración",
      "Administración no encontrada",
    );
  }
}
