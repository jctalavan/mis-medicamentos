"use server";

import * as service from "@/lib/services/medicamentos";
import type { MedicamentoFilters, MedicamentoFormData } from "@/lib/types";

export async function getMedicamentos(filters: MedicamentoFilters) {
  return service.listMedicamentos(filters);
}

export async function getMedicamento(id: string) {
  return service.getMedicamentoById(id);
}

export async function createMedicamento(data: MedicamentoFormData) {
  return service.createMedicamento(data);
}

export async function updateMedicamento(id: string, data: MedicamentoFormData) {
  return service.updateMedicamento(id, data);
}

export async function toggleMedicamento(id: string, activo: boolean) {
  await service.setMedicamentoActivo(id, activo);
}

export async function deleteMedicamento(id: string) {
  await service.deleteMedicamento(id);
}
