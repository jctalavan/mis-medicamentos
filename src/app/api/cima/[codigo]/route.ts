import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError } from "@/lib/api-utils";
import { consultarCodigo } from "@/lib/services/cima";
import { respuestaFicha } from "../respuesta";

type Params = { params: Promise<{ codigo: string }> };

/** Atajo de GET /api/cima?codigo=…: GET /api/cima/712729 */
export async function GET(request: Request, { params }: Params) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  try {
    const { codigo } = await params;
    const consulta = await consultarCodigo(decodeURIComponent(codigo));
    return NextResponse.json(
      await respuestaFicha(consulta.ficha, consulta.codigo),
    );
  } catch (error) {
    return handleApiError(error, "consultar CIMA");
  }
}
