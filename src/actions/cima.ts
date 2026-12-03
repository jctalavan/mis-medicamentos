"use server";

import { leerCodigo } from "@/lib/cima/codigos";
import * as cima from "@/lib/services/cima";

// Server Actions de CIMA para la interfaz web. Devuelven { ok, error } en
// lugar de lanzar, para mostrar el mensaje de CIMA tal cual en la página.

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

async function capturar<T>(fn: () => Promise<T>): Promise<Resultado<T>> {
  try {
    return { ok: true, datos: await fn() };
  } catch (error) {
    if (error instanceof cima.CimaError) {
      return { ok: false, error: error.message };
    }
    console.error("[cima] Error en la web:", error);
    return { ok: false, error: "No se ha podido consultar CIMA." };
  }
}

export type BusquedaWeb =
  | { tipo: "ficha"; consulta: cima.ConsultaCodigo }
  | { tipo: "lista"; busqueda: cima.BusquedaCima };

/**
 * Lo que escriba el usuario: si es un código de la caja, su ficha; si no,
 * búsqueda por nombre.
 */
export async function buscarCima(
  texto: string,
): Promise<Resultado<BusquedaWeb>> {
  return capturar(async (): Promise<BusquedaWeb> => {
    const limpio = texto.trim();
    // Solo cifras y signos: se trata como código aunque no sea válido,
    // para mostrar el error de formato en vez de una búsqueda vacía.
    if (leerCodigo(limpio).ok || !/\p{L}{2}/u.test(limpio)) {
      return { tipo: "ficha", consulta: await cima.consultarCodigo(limpio) };
    }
    return {
      tipo: "lista",
      busqueda: await cima.buscarEnCima(limpio, {
        soloComercializados: true,
        limite: 15,
      }),
    };
  });
}

export async function consultarNregistroCima(nregistro: string) {
  return capturar(() => cima.consultarNregistro(nregistro));
}

/** Ficha de un medicamento del botiquín (por su C.N. o nº de registro). */
export async function fichaCimaGuardado(ref: {
  cn: string | null;
  nregistro: string | null;
}) {
  return capturar(() => cima.consultarGuardado(ref));
}
