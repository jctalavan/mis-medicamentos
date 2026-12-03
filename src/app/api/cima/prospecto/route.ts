import { NextResponse } from "next/server";
import { validateApiKey } from "@/lib/api-auth";
import { handleApiError, jsonError } from "@/lib/api-utils";
import {
  leerSeccion,
  resolverNregistro,
  seccionesDocumento,
  type TipoDocumento,
} from "@/lib/services/cima";
import { getMedicamentoById } from "@/lib/services/medicamentos";
import { urlCima } from "@/lib/cima/ficha";

/**
 * Prospecto (o ficha técnica) por secciones, en texto plano.
 *
 * Medicamento, uno de: nregistro, codigo (de la caja) o medicamento_id
 * (del botiquín, con C.N. o nº de registro guardado).
 * - Sin `seccion`: lista de secciones.
 * - Con `seccion` (p. ej. 3, o 4.2 en la ficha técnica): su texto.
 * - documento=ficha_tecnica para la ficha técnica (por defecto, prospecto).
 */
export async function GET(request: Request) {
  const authError = validateApiKey(request);
  if (authError) return authError;

  const params = new URL(request.url).searchParams;
  const nregistro = params.get("nregistro")?.trim();
  const codigo = params.get("codigo")?.trim();
  const medicamentoId = params.get("medicamento_id")?.trim();
  const seccion = params.get("seccion")?.trim();
  const documento = (params.get("documento") ?? "prospecto") as TipoDocumento;

  if ([nregistro, codigo, medicamentoId].filter(Boolean).length !== 1) {
    return jsonError(
      "Indica uno (y solo uno) de estos parámetros: nregistro, codigo o medicamento_id",
      400,
    );
  }
  if (documento !== "prospecto" && documento !== "ficha_tecnica") {
    return jsonError("documento debe ser prospecto o ficha_tecnica", 400);
  }
  if (seccion !== undefined && !/^\d+(\.\d+)*$/.test(seccion)) {
    return jsonError(
      "seccion debe ser un número de sección, p. ej. 3 o 4.2",
      400,
    );
  }

  try {
    let medicamento = null;
    if (medicamentoId) {
      medicamento = await getMedicamentoById(medicamentoId);
      if (!medicamento) return jsonError("Medicamento no encontrado", 404);
    }
    const nreg = await resolverNregistro({ nregistro, codigo, medicamento });

    if (seccion) {
      return NextResponse.json({
        nregistro: nreg,
        documento,
        ...(await leerSeccion(nreg, seccion, documento)),
      });
    }
    return NextResponse.json({
      nregistro: nreg,
      documento,
      secciones: await seccionesDocumento(nreg, documento),
      url_cima: urlCima(nreg),
    });
  } catch (error) {
    return handleApiError(
      error,
      "leer el prospecto",
      "Medicamento no encontrado",
    );
  }
}
