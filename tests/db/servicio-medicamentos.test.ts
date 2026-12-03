import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  createMedicamento,
  deleteMedicamento,
  getMedicamentoById,
  hoyISO,
  listCaducadosConStock,
  listMedicamentos,
  listParecidos,
  listProximosACaducar,
  patchMedicamento,
  retirarCaducados,
  setMedicamentoActivo,
  updateMedicamento,
} from "@/lib/services/medicamentos";
import {
  crearMedicamento,
  crearToma,
  dia,
  leerMedicamento,
  nombres,
} from "../helpers/db";

const FORM = {
  nombre: "Ibuprofeno 600 mg",
  principio_activo: "ibuprofeno",
  categoria: "antiinflamatorio",
  fecha_caducidad: "2027-06-30",
  cantidad: 20,
  unidad: "comprimidos",
  dosis: "1 cada 8 horas",
  indicaciones: "dolor",
  notas: "en el cajón",
  cn: "712729",
  nregistro: "62386",
};

describe("hoyISO", () => {
  it("devuelve la fecha local en formato AAAA-MM-DD", () => {
    expect(hoyISO()).toBe(dia(0));
  });
});

describe("createMedicamento / getMedicamentoById", () => {
  it("guarda todos los campos y lo crea activo", async () => {
    const creado = await createMedicamento(FORM);
    expect(creado).toMatchObject({
      ...FORM,
      fecha_caducidad: new Date("2027-06-30"),
      activo: true,
    });
    expect(await getMedicamentoById(creado.id)).toEqual(creado);
  });

  it("convierte los textos vacíos en null", async () => {
    const creado = await createMedicamento({
      ...FORM,
      principio_activo: "",
      categoria: "",
      fecha_caducidad: "",
      dosis: "",
      indicaciones: "",
      notas: "",
      cn: "",
      nregistro: "",
    });
    expect(creado).toMatchObject({
      principio_activo: null,
      categoria: null,
      fecha_caducidad: null,
      dosis: null,
      indicaciones: null,
      notas: null,
      cn: null,
      nregistro: null,
    });
  });

  it("getMedicamentoById devuelve null si no existe", async () => {
    expect(
      await getMedicamentoById("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"),
    ).toBeNull();
  });
});

describe("updateMedicamento (PUT)", () => {
  it("reemplaza todos los campos y vacía los opcionales que no se envían", async () => {
    const { id } = await createMedicamento(FORM);
    const actualizado = await updateMedicamento(id, {
      ...FORM,
      nombre: "Ibuprofeno 400",
      principio_activo: "",
      fecha_caducidad: "",
      notas: "",
      cn: "",
      nregistro: "",
      cantidad: 5,
    });
    expect(actualizado).toMatchObject({
      nombre: "Ibuprofeno 400",
      principio_activo: null,
      fecha_caducidad: null,
      notas: null,
      cn: null,
      nregistro: null,
      cantidad: 5,
      dosis: "1 cada 8 horas",
    });
  });

  it("falla con P2025 si no existe", async () => {
    await expect(
      updateMedicamento("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", FORM),
    ).rejects.toMatchObject({ code: "P2025" });
  });
});

describe("patchMedicamento (PATCH)", () => {
  it("modifica solo los campos enviados", async () => {
    const { id } = await createMedicamento(FORM);
    const actualizado = await patchMedicamento(id, { cantidad: 3 });
    expect(actualizado).toMatchObject({
      ...FORM,
      fecha_caducidad: new Date("2027-06-30"),
      cantidad: 3,
    });
  });

  it("cambia o quita la fecha de caducidad", async () => {
    const { id } = await createMedicamento(FORM);
    expect(
      (await patchMedicamento(id, { fecha_caducidad: "2028-01-15" }))
        .fecha_caducidad,
    ).toEqual(new Date("2028-01-15"));
    expect(
      (await patchMedicamento(id, { fecha_caducidad: null })).fecha_caducidad,
    ).toBeNull();
  });

  it("borra textos con null y oculta con activo = false", async () => {
    const { id } = await createMedicamento(FORM);
    expect(
      await patchMedicamento(id, { notas: null, activo: false }),
    ).toMatchObject({ notas: null, activo: false, nombre: FORM.nombre });
  });

  it("falla con P2025 si no existe", async () => {
    await expect(
      patchMedicamento("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e", { cantidad: 1 }),
    ).rejects.toMatchObject({ code: "P2025" });
  });
});

describe("setMedicamentoActivo y deleteMedicamento", () => {
  it("oculta y vuelve a mostrar", async () => {
    const { id } = await createMedicamento(FORM);
    expect((await setMedicamentoActivo(id, false)).activo).toBe(false);
    expect((await setMedicamentoActivo(id, true)).activo).toBe(true);
  });

  it("borra el medicamento y, en cascada, sus tomas", async () => {
    const { id } = await createMedicamento(FORM);
    await crearToma({ medicamento_id: id, fecha: "2026-12-01T09:00" });
    await deleteMedicamento(id);
    expect(await getMedicamentoById(id)).toBeNull();
    expect(await prisma.administracion.count()).toBe(0);
  });

  it("deleteMedicamento falla con P2025 si no existe", async () => {
    await expect(
      deleteMedicamento("3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"),
    ).rejects.toMatchObject({ code: "P2025" });
  });
});

describe("listMedicamentos (web y REST)", () => {
  async function botiquin() {
    await crearMedicamento({
      nombre: "Paracetamol 1g",
      categoria: "analgesico",
      caducidad: dia(100),
    });
    await crearMedicamento({
      nombre: "Ibuprofeno 600",
      categoria: "antiinflamatorio",
      caducidad: dia(10),
    });
    await crearMedicamento({ nombre: "Almax", categoria: "antiacido" });
    await crearMedicamento({
      nombre: "Ibuprofeno caducado",
      categoria: "antiinflamatorio",
      caducidad: dia(-1),
    });
    await crearMedicamento({
      nombre: "Ibuprofeno oculto",
      categoria: "antiinflamatorio",
      activo: false,
    });
  }

  it("por defecto lista los activos no caducados, por nombre", async () => {
    await botiquin();
    expect(nombres(await listMedicamentos())).toEqual([
      "Almax",
      "Ibuprofeno 600",
      "Paracetamol 1g",
    ]);
  });

  it("busca en el nombre sin distinguir mayúsculas e ignora los espacios", async () => {
    await botiquin();
    expect(nombres(await listMedicamentos({ search: "  IBU " }))).toEqual([
      "Ibuprofeno 600",
    ]);
  });

  it("si se busca un código de la caja, encuentra el medicamento con ese C.N.", async () => {
    await botiquin();
    await crearMedicamento({ nombre: "Caja escaneada", cn: "712729" });
    for (const codigo of ["712729", "712729.1", "8470007127291"]) {
      expect(nombres(await listMedicamentos({ search: codigo }))).toEqual([
        "Caja escaneada",
      ]);
    }
  });

  it("filtra por categoría", async () => {
    await botiquin();
    expect(
      nombres(await listMedicamentos({ categoria: "analgesico" })),
    ).toEqual(["Paracetamol 1g"]);
  });

  it("incluye caducados y ocultos si se piden", async () => {
    await botiquin();
    expect(
      nombres(
        await listMedicamentos({
          search: "ibuprofeno",
          mostrarCaducados: true,
          mostrarOcultos: true,
        }),
      ),
    ).toEqual(["Ibuprofeno 600", "Ibuprofeno caducado", "Ibuprofeno oculto"]);
  });

  it("un medicamento oculto y caducado solo aparece con ambos filtros", async () => {
    await crearMedicamento({
      nombre: "Viejo",
      activo: false,
      caducidad: dia(-30),
    });
    expect(await listMedicamentos({ mostrarOcultos: true })).toHaveLength(0);
    expect(await listMedicamentos({ mostrarCaducados: true })).toHaveLength(0);
    expect(
      await listMedicamentos({ mostrarCaducados: true, mostrarOcultos: true }),
    ).toHaveLength(1);
  });
});

describe("listProximosACaducar", () => {
  const HOY = "2026-06-01";

  async function botiquin() {
    await crearMedicamento({ nombre: "Ayer", caducidad: "2026-05-31" });
    await crearMedicamento({ nombre: "Hoy", caducidad: "2026-06-01" });
    await crearMedicamento({
      nombre: "B dentro de 30",
      caducidad: "2026-07-01",
    });
    await crearMedicamento({
      nombre: "A dentro de 30",
      caducidad: "2026-07-01",
    });
    await crearMedicamento({ nombre: "Dentro de 31", caducidad: "2026-07-02" });
    await crearMedicamento({ nombre: "Sin fecha" });
    await crearMedicamento({
      nombre: "Oculto",
      caducidad: "2026-06-10",
      activo: false,
    });
  }

  it("lista los que caducan entre hoy y hoy + días (incluidos), del más cercano al más lejano", async () => {
    await botiquin();
    expect(
      nombres(
        await listProximosACaducar({
          hoy: HOY,
          dias: 30,
          incluirOcultos: false,
        }),
      ),
    ).toEqual(["Hoy", "A dentro de 30", "B dentro de 30"]);
  });

  it("con 0 días solo da los que caducan hoy", async () => {
    await botiquin();
    expect(
      nombres(
        await listProximosACaducar({
          hoy: HOY,
          dias: 0,
          incluirOcultos: false,
        }),
      ),
    ).toEqual(["Hoy"]);
  });

  it("incluye los ocultos si se pide", async () => {
    await botiquin();
    expect(
      nombres(
        await listProximosACaducar({
          hoy: HOY,
          dias: 30,
          incluirOcultos: true,
        }),
      ),
    ).toEqual(["Hoy", "Oculto", "A dentro de 30", "B dentro de 30"]);
  });

  it("usa la fecha de hoy del servidor si no se indica", async () => {
    await crearMedicamento({ nombre: "Mañana", caducidad: dia(1) });
    await crearMedicamento({ nombre: "Ayer", caducidad: dia(-1) });
    expect(
      nombres(await listProximosACaducar({ dias: 5, incluirOcultos: false })),
    ).toEqual(["Mañana"]);
  });
});

describe("listCaducadosConStock y retirarCaducados", () => {
  const HOY = "2026-06-01";

  async function botiquin() {
    return {
      viejo: await crearMedicamento({
        nombre: "Viejo",
        caducidad: "2025-01-01",
        cantidad: 5,
      }),
      ayer: await crearMedicamento({
        nombre: "Ayer",
        caducidad: "2026-05-31",
        cantidad: 2,
      }),
      oculto: await crearMedicamento({
        nombre: "Oculto",
        caducidad: "2026-01-01",
        cantidad: 1,
        activo: false,
      }),
      sinStock: await crearMedicamento({
        nombre: "Sin stock",
        caducidad: "2026-01-01",
        cantidad: 0,
      }),
      hoy: await crearMedicamento({
        nombre: "Hoy",
        caducidad: HOY,
        cantidad: 3,
      }),
      sinFecha: await crearMedicamento({ nombre: "Sin fecha", cantidad: 3 }),
    };
  }

  it("lista los caducados con stock, ocultos incluidos, del más antiguo al más reciente", async () => {
    await botiquin();
    expect(nombres(await listCaducadosConStock(HOY))).toEqual([
      "Viejo",
      "Oculto",
      "Ayer",
    ]);
  });

  it("usa la fecha de hoy del servidor si no se indica", async () => {
    await crearMedicamento({ nombre: "Ayer", caducidad: dia(-1), cantidad: 1 });
    await crearMedicamento({
      nombre: "Mañana",
      caducidad: dia(1),
      cantidad: 1,
    });
    expect(nombres(await listCaducadosConStock())).toEqual(["Ayer"]);
  });

  it("retira todos: stock a 0 y ocultos; devuelve cómo estaban", async () => {
    const m = await botiquin();
    const retirados = await retirarCaducados(undefined, HOY);
    expect(retirados.map((r) => [r.nombre, r.cantidad, r.activo])).toEqual([
      ["Viejo", 5, true],
      ["Oculto", 1, false],
      ["Ayer", 2, true],
    ]);
    for (const { id } of [m.viejo, m.oculto, m.ayer]) {
      expect(await leerMedicamento(id)).toMatchObject({
        cantidad: 0,
        activo: false,
      });
    }
    // Los demás no cambian
    expect(await leerMedicamento(m.hoy.id)).toMatchObject({
      cantidad: 3,
      activo: true,
    });
    expect(await leerMedicamento(m.sinFecha.id)).toMatchObject({
      cantidad: 3,
      activo: true,
    });
    expect(await listCaducadosConStock(HOY)).toEqual([]);
  });

  it("con ids retira solo esos y solo si siguen caducados con stock", async () => {
    const m = await botiquin();
    const retirados = await retirarCaducados(
      [m.ayer.id, m.hoy.id, m.sinStock.id],
      HOY,
    );
    expect(nombres(retirados)).toEqual(["Ayer"]);
    expect(await leerMedicamento(m.viejo.id)).toMatchObject({
      cantidad: 5,
      activo: true,
    });
    expect(await leerMedicamento(m.hoy.id)).toMatchObject({
      cantidad: 3,
      activo: true,
    });
  });

  it("conserva el historial de tomas", async () => {
    const m = await botiquin();
    await crearToma({ medicamento_id: m.viejo.id, fecha: "2024-12-01T09:00" });
    await retirarCaducados(undefined, HOY);
    expect(await prisma.administracion.count()).toBe(1);
  });

  it("devuelve una lista vacía si no hay nada que retirar", async () => {
    await crearMedicamento({ nombre: "Bueno", caducidad: "2030-01-01" });
    expect(await retirarCaducados(undefined, HOY)).toEqual([]);
  });
});

describe("listParecidos", () => {
  it("encuentra los parecidos: primero los probables y, dentro, por caducidad (sin fecha al final)", async () => {
    await crearMedicamento({ nombre: "Ibuprofeno 600 sin fecha" });
    await crearMedicamento({
      nombre: "Ibuprofeno Cinfa 600 mg",
      caducidad: "2028-01-01",
    });
    await crearMedicamento({
      nombre: "Ibuprufeno 600",
      caducidad: "2027-01-01",
    });
    await crearMedicamento({
      nombre: "Ibuprofeno 400",
      caducidad: "2026-01-01",
    });
    await crearMedicamento({
      nombre: "Dalsy",
      principio_activo: "ibuprofeno",
      caducidad: "2025-01-01",
    });
    await crearMedicamento({ nombre: "Paracetamol 1g" });

    const parecidos = await listParecidos({ nombre: "Ibuprofeno 600 mg" });
    expect(
      parecidos.map((p) => [p.medicamento.nombre, p.nivel, p.motivo]),
    ).toEqual([
      ["Ibuprufeno 600", "probable", "nombre parecido"],
      ["Ibuprofeno Cinfa 600 mg", "probable", "nombre parecido"],
      ["Ibuprofeno 600 sin fecha", "probable", "nombre parecido"],
      ["Dalsy", "posible", "mismo principio activo"],
      [
        "Ibuprofeno 400",
        "posible",
        "nombre parecido pero con distinta dosis (600 mg frente a 400 mg)",
      ],
    ]);
  });

  it("usa el principio activo de la referencia", async () => {
    await crearMedicamento({ nombre: "Ibuprofeno Kern" });
    const parecidos = await listParecidos({
      nombre: "Espidifen",
      principio_activo: "ibuprofeno",
    });
    expect(parecidos.map((p) => p.nivel)).toEqual(["posible"]);
  });

  it("puede excluir un id y los ocultos", async () => {
    const a = await crearMedicamento({ nombre: "Omeprazol 20" });
    await crearMedicamento({ nombre: "Omeprazol Normon 20 mg", activo: false });

    expect(
      nombres(
        (await listParecidos(a, { excluirId: a.id })).map((p) => p.medicamento),
      ),
    ).toEqual(["Omeprazol Normon 20 mg"]);
    expect(
      await listParecidos(a, { excluirId: a.id, soloActivos: true }),
    ).toEqual([]);
  });

  it("mismo C.N. o mismo nº de registro: probable aunque el nombre no se parezca", async () => {
    await crearMedicamento({ nombre: "Pastillas de la cabeza", cn: "712729" });
    await crearMedicamento({ nombre: "Caja del botiquín", nregistro: "62386" });
    await crearMedicamento({ nombre: "Otra cosa", cn: "654321" });

    const parecidos = await listParecidos({
      nombre: "Ibuprofeno Cinfa 600 mg",
      cn: "712729",
      nregistro: "62386",
    });
    expect(
      parecidos.map((p) => [p.medicamento.nombre, p.nivel, p.motivo]),
    ).toEqual([
      ["Pastillas de la cabeza", "probable", "mismo código nacional (C.N.)"],
      [
        "Caja del botiquín",
        "probable",
        "mismo medicamento según CIMA (mismo nº de registro)",
      ],
    ]);
  });

  it("devuelve una lista vacía si no hay parecidos", async () => {
    await crearMedicamento({ nombre: "Paracetamol" });
    expect(await listParecidos({ nombre: "Ibuprofeno" })).toEqual([]);
  });
});
