"use server";

import * as service from "@/lib/services/administraciones";
import { administracionSchema, type AdministracionInput } from "@/lib/types";

export async function getAdministraciones(medicamentoId: string) {
  return service.listAdministraciones(medicamentoId);
}

export async function createAdministracion(data: AdministracionInput) {
  return service.createAdministracion(administracionSchema.parse(data));
}

export async function deleteAdministracion(id: string) {
  await service.deleteAdministracion(id);
}
