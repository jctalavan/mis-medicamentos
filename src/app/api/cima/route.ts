import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError, jsonError } from "@/lib/api-utils";
import {
  buscarEnCima,
  consultarCodigo,
  consultarNregistro,
} from "@/lib/services/cima";
import { respuestaFicha } from "./respuesta";

/**
 * Consulta CIMA (AEMPS). Uno de estos parámetros:
 * - codigo: código de la caja en cualquier formato (C.N., código de
 *   barras, DataMatrix…). También en GET /api/cima/{codigo}.
 * - nregistro: nº de registro de CIMA.
 * - nombre: búsqueda por nombre o principio activo
 *   (&comercializados=true para excluir los que no se venden).
 */
export async function GET(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  const params = new URL(request.url).searchParams;
  const codigo = params.get("codigo")?.trim();
  const nregistro = params.get("nregistro")?.trim();
  const nombre = params.get("nombre")?.trim();

  const indicados = [codigo, nregistro, nombre].filter(Boolean).length;
  if (indicados !== 1) {
    return jsonError(
      "Indica uno (y solo uno) de estos parámetros: codigo, nregistro o nombre",
      400,
    );
  }

  try {
    if (codigo) {
      const consulta = await consultarCodigo(codigo);
      return NextResponse.json(
        await respuestaFicha(consulta.ficha, consulta.codigo),
      );
    }
    if (nregistro) {
      return NextResponse.json(
        await respuestaFicha(await consultarNregistro(nregistro)),
      );
    }
    return NextResponse.json(
      await buscarEnCima(nombre!, {
        soloComercializados: params.get("comercializados") === "true",
        limite: 50,
      }),
    );
  } catch (error) {
    return handleApiError(error, "consultar CIMA");
  }
}
