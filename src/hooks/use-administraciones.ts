"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getAdministraciones,
  createAdministracion,
  deleteAdministracion,
} from "@/actions/administraciones";
import type { AdministracionInput } from "@/lib/types";

export function useAdministraciones(medicamentoId: string) {
  return useQuery({
    queryKey: ["administraciones", medicamentoId],
    queryFn: () => getAdministraciones(medicamentoId),
    enabled: !!medicamentoId,
  });
}

/**
 * Registrar o borrar una toma puede cambiar el stock, así que además del
 * historial se invalidan el medicamento y los listados.
 */
function invalidateAfterToma(
  queryClient: ReturnType<typeof useQueryClient>,
  medicamentoId: string,
) {
  queryClient.invalidateQueries({ queryKey: ["administraciones", medicamentoId] });
  queryClient.invalidateQueries({ queryKey: ["medicamento", medicamentoId] });
  queryClient.invalidateQueries({ queryKey: ["medicamentos"] });
}

export function useCreateAdministracion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: AdministracionInput) => createAdministracion(data),
    onSuccess: (_, variables) => {
      invalidateAfterToma(queryClient, variables.medicamento_id);
    },
  });
}

export function useDeleteAdministracion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, medicamentoId }: { id: string; medicamentoId: string }) =>
      deleteAdministracion(id).then(() => medicamentoId),
    onSuccess: (medicamentoId) => {
      invalidateAfterToma(queryClient, medicamentoId);
    },
  });
}
