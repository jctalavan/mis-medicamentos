import type { CodigoLeido } from "@/lib/cima/codigos";
import type { FichaCima } from "@/lib/cima/ficha";
import { listEnBotiquin } from "@/lib/services/cima";

/**
 * Respuesta de GET /api/cima (por código o nº de registro): la ficha de
 * CIMA, lo leído del código, los medicamentos del botiquín que son o
 * podrían ser este y una `sugerencia` lista para enviar tal cual a
 * POST /api/medicamentos (sin campos nulos, con la caducidad del DataMatrix
 * si la había).
 */
export async function respuestaFicha(ficha: FichaCima, codigo?: CodigoLeido) {
  const s = ficha.sugerencia;
  const sugerencia = Object.fromEntries(
    Object.entries({
      nombre: s.nombre,
      principio_activo: s.principio_activo,
      categoria: s.categoria,
      unidad: s.unidad,
      cantidad: s.cantidad,
      fecha_caducidad: codigo?.caducidad ?? null,
      cn: s.cn,
      nregistro: s.nregistro,
    }).filter(([, v]) => v !== null),
  );

  const enBotiquin = await listEnBotiquin(ficha);
  return {
    ...(codigo && { codigo_leido: codigo }),
    ...ficha,
    sugerencia,
    en_botiquin: enBotiquin.map((p) => ({
      ...p.medicamento,
      parecido: p.nivel,
      motivo: p.motivo,
    })),
  };
}
