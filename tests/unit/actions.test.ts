import { beforeEach, describe, expect, it, vi } from "vitest";
import * as medicamentos from "@/lib/services/medicamentos";
import * as administraciones from "@/lib/services/administraciones";
import * as accionesMedicamentos from "@/actions/medicamentos";
import * as accionesAdministraciones from "@/actions/administraciones";
import { medicamento, toma, UUID, UUID2 } from "../helpers/datos";

// Las Server Actions solo delegan en los servicios: se comprueba que llaman
// al servicio correcto y que validan lo que deben.

vi.mock("@/lib/services/medicamentos");
vi.mock("@/lib/services/administraciones");

const datosForm = {
  nombre: "Ibuprofeno",
  principio_activo: "",
  categoria: "",
  fecha_caducidad: "",
  cantidad: 10,
  unidad: "comprimidos",
  dosis: "",
  indicaciones: "",
  notas: "",
  cn: "",
  nregistro: "",
};

describe("acciones de medicamentos", () => {
  beforeEach(() => {
    vi.mocked(medicamentos.listMedicamentos).mockResolvedValue([medicamento()]);
    vi.mocked(medicamentos.getMedicamentoById).mockResolvedValue(medicamento());
    vi.mocked(medicamentos.createMedicamento).mockResolvedValue(medicamento());
    vi.mocked(medicamentos.updateMedicamento).mockResolvedValue(medicamento());
    vi.mocked(medicamentos.setMedicamentoActivo).mockResolvedValue(
      medicamento(),
    );
    vi.mocked(medicamentos.deleteMedicamento).mockResolvedValue(medicamento());
  });

  it("getMedicamentos pasa los filtros", async () => {
    const filtros = {
      search: "ibu",
      categoria: "analgesico",
      mostrarCaducados: true,
      mostrarOcultos: false,
    };
    expect(await accionesMedicamentos.getMedicamentos(filtros)).toEqual([
      medicamento(),
    ]);
    expect(medicamentos.listMedicamentos).toHaveBeenCalledWith(filtros);
  });

  it("getMedicamento busca por id", async () => {
    expect(await accionesMedicamentos.getMedicamento(UUID)).toEqual(
      medicamento(),
    );
    expect(medicamentos.getMedicamentoById).toHaveBeenCalledWith(UUID);
  });

  it("createMedicamento y updateMedicamento pasan los datos", async () => {
    await accionesMedicamentos.createMedicamento(datosForm);
    expect(medicamentos.createMedicamento).toHaveBeenCalledWith(datosForm);
    await accionesMedicamentos.updateMedicamento(UUID, datosForm);
    expect(medicamentos.updateMedicamento).toHaveBeenCalledWith(
      UUID,
      datosForm,
    );
  });

  it("toggleMedicamento y deleteMedicamento no devuelven nada", async () => {
    expect(
      await accionesMedicamentos.toggleMedicamento(UUID, false),
    ).toBeUndefined();
    expect(medicamentos.setMedicamentoActivo).toHaveBeenCalledWith(UUID, false);
    expect(await accionesMedicamentos.deleteMedicamento(UUID)).toBeUndefined();
    expect(medicamentos.deleteMedicamento).toHaveBeenCalledWith(UUID);
  });
});

describe("acciones de administraciones", () => {
  beforeEach(() => {
    vi.mocked(administraciones.listAdministraciones).mockResolvedValue([
      toma(),
    ]);
    vi.mocked(administraciones.deleteAdministracion).mockResolvedValue(toma());
  });

  it("getAdministraciones lista las tomas del medicamento", async () => {
    expect(await accionesAdministraciones.getAdministraciones(UUID)).toEqual([
      toma(),
    ]);
    expect(administraciones.listAdministraciones).toHaveBeenCalledWith(UUID);
  });

  it("createAdministracion valida y completa los datos antes de guardar", async () => {
    await accionesAdministraciones.createAdministracion({
      medicamento_id: UUID,
      fecha: "2026-12-01T09:00:00",
      cantidad: "2",
    });
    expect(administraciones.createAdministracion).toHaveBeenCalledWith({
      medicamento_id: UUID,
      fecha: "2026-12-01T09:00:00",
      cantidad: 2,
      notas: "",
      descontar_stock: true,
    });
  });

  it("createAdministracion rechaza datos inválidos sin llamar al servicio", async () => {
    await expect(
      accionesAdministraciones.createAdministracion({
        medicamento_id: "no-es-uuid",
        fecha: "2026-12-01T09:00",
      }),
    ).rejects.toThrow("medicamento_id debe ser un UUID");
    expect(administraciones.createAdministracion).not.toHaveBeenCalled();
  });

  it("deleteAdministracion borra la toma", async () => {
    expect(
      await accionesAdministraciones.deleteAdministracion(UUID2),
    ).toBeUndefined();
    expect(administraciones.deleteAdministracion).toHaveBeenCalledWith(UUID2);
  });
});
