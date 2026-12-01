"use server";

import * as service from "@/lib/services/administraciones";

export async function getAdministraciones(medicamentoId: string) {
  return service.listAdministraciones(medicamentoId);
}

export async function createAdministracion(data: {
  medicamento_id: string;
  fecha: string;
  notas?: string;
}) {
  return service.createAdministracion({ ...data, notas: data.notas ?? "" });
}

export async function deleteAdministracion(id: string) {
  await service.deleteAdministracion(id);
}
