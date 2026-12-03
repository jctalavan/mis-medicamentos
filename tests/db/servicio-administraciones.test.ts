import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createAdministracion,
  deleteAdministracion,
  listAdministraciones,
  listHistorialTomas,
} from "@/lib/services/administraciones";
import { crearMedicamento, crearToma, leerMedicamento } from "../helpers/db";

const TOMA = {
  fecha: "2026-12-01T09:00",
  cantidad: 1,
  notas: "",
  descontar_stock: true,
};

describe("createAdministracion", () => {
  it("registra la toma y descuenta el stock", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 10 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      cantidad: 2,
      notas: "dolor de cabeza",
    });
    expect(toma).toMatchObject({
      medicamento_id: med.id,
      fecha: new Date("2026-12-01T09:00"),
      cantidad: 2,
      stock_descontado: 2,
      notas: "dolor de cabeza",
      medicamento: { nombre: "Ibuprofeno", cantidad: 8, unidad: "comprimidos" },
    });
    expect((await leerMedicamento(med.id)).cantidad).toBe(8);
  });

  it("interpreta la fecha sin zona en la hora local del servidor", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno" });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
    });
    // TZ=Europe/Madrid: 09:00 en diciembre son las 08:00 UTC
    expect(toma.fecha.toISOString()).toBe("2026-12-01T08:00:00.000Z");
  });

  it("no deja el stock por debajo de 0 y guarda lo realmente descontado", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 1 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      cantidad: 3,
    });
    expect(toma.stock_descontado).toBe(1);
    expect(toma.medicamento.cantidad).toBe(0);
  });

  it("con stock 0 registra la toma sin descontar nada", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 0 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
    });
    expect(toma.stock_descontado).toBe(0);
    expect(toma.medicamento.cantidad).toBe(0);
  });

  it("no toca el stock si descontar_stock es false", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 5 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      descontar_stock: false,
    });
    expect(toma.stock_descontado).toBe(0);
    expect(toma.notas).toBeNull();
    expect((await leerMedicamento(med.id)).cantidad).toBe(5);
  });

  it.each([true, false])(
    "falla con P2003 si el medicamento no existe (descontar_stock = %s)",
    async (descontar_stock) => {
      await expect(
        createAdministracion({
          ...TOMA,
          descontar_stock,
          medicamento_id: "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e",
        }),
      ).rejects.toMatchObject({ code: "P2003" });
    },
  );

  it("descuenta bien con tomas simultáneas (bloqueo de fila)", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 3 });
    const tomas = await Promise.all(
      Array.from({ length: 5 }, () =>
        createAdministracion({ ...TOMA, medicamento_id: med.id }),
      ),
    );
    expect(tomas.reduce((s, t) => s + t.stock_descontado, 0)).toBe(3);
    expect((await leerMedicamento(med.id)).cantidad).toBe(0);
  });
});

describe("deleteAdministracion", () => {
  it("borra la toma y devuelve al stock lo descontado", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 10 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      cantidad: 4,
    });
    const borrada = await deleteAdministracion(toma.id);
    expect(borrada.id).toBe(toma.id);
    expect((await leerMedicamento(med.id)).cantidad).toBe(10);
    expect(await prisma.administracion.count()).toBe(0);
  });

  it("devuelve solo lo que se descontó, no la cantidad tomada", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 1 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      cantidad: 3,
    });
    await deleteAdministracion(toma.id);
    expect((await leerMedicamento(med.id)).cantidad).toBe(1);
  });

  it("no cambia el stock si la toma no descontó nada", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 5 });
    const toma = await createAdministracion({
      ...TOMA,
      medicamento_id: med.id,
      descontar_stock: false,
    });
    await deleteAdministracion(toma.id);
    expect((await leerMedicamento(med.id)).cantidad).toBe(5);
  });

  it("falla con P2025 si no existe", async () => {
    await expect(
      deleteAdministracion("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"),
    ).rejects.toMatchObject({ code: "P2025" });
  });
});

describe("listAdministraciones", () => {
  it("lista las tomas del medicamento, de la más reciente a la más antigua", async () => {
    const a = await crearMedicamento({ nombre: "A" });
    const b = await crearMedicamento({ nombre: "B" });
    await crearToma({
      medicamento_id: a.id,
      fecha: "2026-12-01T09:00",
      notas: "1",
    });
    await crearToma({
      medicamento_id: a.id,
      fecha: "2026-12-03T09:00",
      notas: "3",
    });
    await crearToma({
      medicamento_id: a.id,
      fecha: "2026-12-02T09:00",
      notas: "2",
    });
    await crearToma({
      medicamento_id: b.id,
      fecha: "2026-12-04T09:00",
      notas: "b",
    });

    expect((await listAdministraciones(a.id)).map((t) => t.notas)).toEqual([
      "3",
      "2",
      "1",
    ]);
  });
});

describe("listHistorialTomas", () => {
  async function historial() {
    const a = await crearMedicamento({
      nombre: "Ibuprofeno",
      unidad: "comprimidos",
    });
    const b = await crearMedicamento({ nombre: "Dalsy", unidad: "ml" });
    await crearToma({
      medicamento_id: a.id,
      fecha: "2026-11-30T23:00",
      notas: "a1",
    });
    await crearToma({
      medicamento_id: b.id,
      fecha: "2026-12-01T09:00",
      notas: "b1",
    });
    await crearToma({
      medicamento_id: a.id,
      fecha: "2026-12-02T09:00",
      notas: "a2",
    });
    await crearToma({
      medicamento_id: b.id,
      fecha: "2026-12-03T00:00",
      notas: "b2",
    });
    return { a, b };
  }
  const notas = (tomas: { notas: string | null }[]) =>
    tomas.map((t) => t.notas);

  it("lista las de todos los medicamentos con su nombre y unidad", async () => {
    await historial();
    const tomas = await listHistorialTomas({ limite: 10 });
    expect(notas(tomas)).toEqual(["b2", "a2", "b1", "a1"]);
    expect(tomas[0].medicamento).toEqual({ nombre: "Dalsy", unidad: "ml" });
  });

  it("filtra por medicamento", async () => {
    const { a } = await historial();
    expect(
      notas(await listHistorialTomas({ medicamentoId: a.id, limite: 10 })),
    ).toEqual(["a2", "a1"]);
  });

  it("filtra por fechas: desde incluido, hasta excluido", async () => {
    await historial();
    expect(
      notas(
        await listHistorialTomas({
          desde: new Date("2026-12-01T09:00"),
          hasta: new Date("2026-12-03T00:00"),
          limite: 10,
        }),
      ),
    ).toEqual(["a2", "b1"]);
    expect(
      notas(
        await listHistorialTomas({
          desde: new Date("2026-12-02T00:00"),
          limite: 10,
        }),
      ),
    ).toEqual(["b2", "a2"]);
    expect(
      notas(
        await listHistorialTomas({
          hasta: new Date("2026-12-01T00:00"),
          limite: 10,
        }),
      ),
    ).toEqual(["a1"]);
  });

  it("respeta el límite", async () => {
    await historial();
    expect(notas(await listHistorialTomas({ limite: 2 }))).toEqual([
      "b2",
      "a2",
    ]);
  });
});
