import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import * as acciones from "@/actions/medicamentos";
import * as accionesTomas from "@/actions/administraciones";
import {
  useCreateMedicamento,
  useDeleteMedicamento,
  useMedicamento,
  useMedicamentos,
  useToggleMedicamento,
  useUpdateMedicamento,
} from "@/hooks/use-medicamentos";
import {
  useAdministraciones,
  useCreateAdministracion,
  useDeleteAdministracion,
} from "@/hooks/use-administraciones";
import { medicamento, toma, UUID, UUID2 } from "../helpers/datos";

vi.mock("@/actions/medicamentos", () => ({
  getMedicamentos: vi.fn(),
  getMedicamento: vi.fn(),
  createMedicamento: vi.fn(),
  updateMedicamento: vi.fn(),
  toggleMedicamento: vi.fn(),
  deleteMedicamento: vi.fn(),
}));
vi.mock("@/actions/administraciones", () => ({
  getAdministraciones: vi.fn(),
  createAdministracion: vi.fn(),
  deleteAdministracion: vi.fn(),
}));

const FILTROS = {
  search: "ibu",
  categoria: "",
  mostrarCaducados: false,
  mostrarOcultos: false,
};
const DATOS = {
  nombre: "Ibu",
  principio_activo: "",
  categoria: "",
  fecha_caducidad: "",
  cantidad: 1,
  unidad: "comprimidos",
  dosis: "",
  indicaciones: "",
  notas: "",
  cn: "",
  nregistro: "",
};

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

/** Claves de consulta invalidadas durante la prueba. */
function invalidadas() {
  const espia = vi.spyOn(queryClient, "invalidateQueries");
  return () => espia.mock.calls.map(([filtro]) => filtro?.queryKey);
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  vi.mocked(acciones.getMedicamentos).mockResolvedValue([medicamento()]);
  vi.mocked(acciones.getMedicamento).mockResolvedValue(medicamento());
  vi.mocked(acciones.createMedicamento).mockResolvedValue(medicamento());
  vi.mocked(acciones.updateMedicamento).mockResolvedValue(medicamento());
  vi.mocked(acciones.toggleMedicamento).mockResolvedValue(undefined);
  vi.mocked(acciones.deleteMedicamento).mockResolvedValue(undefined);
  vi.mocked(accionesTomas.getAdministraciones).mockResolvedValue([toma()]);
  vi.mocked(accionesTomas.deleteAdministracion).mockResolvedValue(undefined);
});

describe("hooks de medicamentos", () => {
  it("useMedicamentos consulta con los filtros", async () => {
    const { result } = renderHook(() => useMedicamentos(FILTROS), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([medicamento()]);
    expect(acciones.getMedicamentos).toHaveBeenCalledWith(FILTROS);
  });

  it("useMedicamento consulta por id y no lo hace sin id", async () => {
    const { result } = renderHook(() => useMedicamento(UUID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(acciones.getMedicamento).toHaveBeenCalledWith(UUID);

    vi.mocked(acciones.getMedicamento).mockClear();
    const sinId = renderHook(() => useMedicamento(""), { wrapper });
    expect(sinId.result.current.fetchStatus).toBe("idle");
    expect(acciones.getMedicamento).not.toHaveBeenCalled();
  });

  it("crear invalida los listados", async () => {
    const claves = invalidadas();
    const { result } = renderHook(() => useCreateMedicamento(), { wrapper });
    await act(() => result.current.mutateAsync(DATOS));
    expect(acciones.createMedicamento).toHaveBeenCalledWith(DATOS);
    expect(claves()).toEqual([["medicamentos"]]);
  });

  it("actualizar invalida los listados y la ficha", async () => {
    const claves = invalidadas();
    const { result } = renderHook(() => useUpdateMedicamento(), { wrapper });
    await act(() => result.current.mutateAsync({ id: UUID, data: DATOS }));
    expect(acciones.updateMedicamento).toHaveBeenCalledWith(UUID, DATOS);
    expect(claves()).toEqual([["medicamentos"], ["medicamento", UUID]]);
  });

  it("ocultar y borrar invalidan los listados", async () => {
    const claves = invalidadas();
    const toggle = renderHook(() => useToggleMedicamento(), { wrapper });
    await act(() =>
      toggle.result.current.mutateAsync({ id: UUID, activo: false }),
    );
    expect(acciones.toggleMedicamento).toHaveBeenCalledWith(UUID, false);

    const borrar = renderHook(() => useDeleteMedicamento(), { wrapper });
    await act(() => borrar.result.current.mutateAsync(UUID));
    expect(acciones.deleteMedicamento).toHaveBeenCalledWith(UUID);
    expect(claves()).toEqual([["medicamentos"], ["medicamentos"]]);
  });
});

describe("hooks de tomas", () => {
  it("useAdministraciones consulta por medicamento y no lo hace sin id", async () => {
    const { result } = renderHook(() => useAdministraciones(UUID), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(accionesTomas.getAdministraciones).toHaveBeenCalledWith(UUID);

    vi.mocked(accionesTomas.getAdministraciones).mockClear();
    renderHook(() => useAdministraciones(""), { wrapper });
    expect(accionesTomas.getAdministraciones).not.toHaveBeenCalled();
  });

  it("registrar una toma invalida el historial, la ficha y los listados (cambia el stock)", async () => {
    const claves = invalidadas();
    const { result } = renderHook(() => useCreateAdministracion(), {
      wrapper,
    });
    const datos = { medicamento_id: UUID, fecha: "2026-12-01T09:00" };
    await act(() => result.current.mutateAsync(datos));
    expect(accionesTomas.createAdministracion).toHaveBeenCalledWith(datos);
    expect(claves()).toEqual([
      ["administraciones", UUID],
      ["medicamento", UUID],
      ["medicamentos"],
    ]);
  });

  it("borrar una toma invalida lo mismo", async () => {
    const claves = invalidadas();
    const { result } = renderHook(() => useDeleteAdministracion(), {
      wrapper,
    });
    await act(() =>
      result.current.mutateAsync({ id: UUID2, medicamentoId: UUID }),
    );
    expect(accionesTomas.deleteAdministracion).toHaveBeenCalledWith(UUID2);
    expect(claves()).toEqual([
      ["administraciones", UUID],
      ["medicamento", UUID],
      ["medicamentos"],
    ]);
  });
});
