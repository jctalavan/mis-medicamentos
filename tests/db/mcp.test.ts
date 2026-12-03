import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { prisma } from "@/lib/prisma";
import {
  crearMedicamento,
  crearToma,
  dia,
  leerMedicamento,
} from "../helpers/db";
import { error, herramienta, ok, peticionMcp, rpc } from "../helpers/mcp";

// Servidor MCP de extremo a extremo: ruta /api/mcp → herramientas →
// servicios → PostgreSQL.

const ID_INEXISTENTE = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const NO_EXISTE =
  "Error: no existe ningún medicamento con ese id. Búscalo con buscar_medicamentos para obtener el id correcto.";

describe("ruta /api/mcp", () => {
  it("exige la API key", async () => {
    const res = await POST(peticionMcp("tools/list", {}, null));
    expect(res.status).toBe(401);
  });

  it("se presenta con las instrucciones del servidor", async () => {
    const { result } = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "tests", version: "1" },
    });
    expect(result.serverInfo).toEqual({
      name: "mis-medicamentos",
      version: "0.1.0",
    });
    expect(result.instructions).toContain("buscar_medicamentos");
    expect(result.instructions).toContain("confirmar = true");
  });

  it("ofrece las herramientas acordadas y ninguna de borrado", async () => {
    const { result } = await rpc("tools/list");
    const nombres = result.tools.map((t: { name: string }) => t.name).sort();
    expect(nombres).toEqual([
      "actualizar_medicamento",
      "buscar_en_cima",
      "buscar_medicamentos",
      "consultar_cima",
      "crear_medicamento",
      "historial_tomas",
      "leer_prospecto",
      "proximos_a_caducar",
      "registrar_toma",
      "retirar_caducados",
      "ver_medicamento",
    ]);
  });

  it("todas las herramientas tienen esquemas estrictos con descripciones", async () => {
    const { result } = await rpc("tools/list");
    for (const tool of result.tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.inputSchema.additionalProperties, tool.name).toBe(false);
      for (const [campo, prop] of Object.entries(tool.inputSchema.properties)) {
        expect(
          (prop as { description?: string }).description,
          `${tool.name}.${campo}`,
        ).toBeTruthy();
      }
    }
  });

  it("anuncia el patrón simple para las fechas", async () => {
    const { result } = await rpc("tools/list");
    const crear = result.tools.find(
      (t: { name: string }) => t.name === "crear_medicamento",
    );
    expect(crear.inputSchema.properties.fecha_caducidad.pattern).toBe(
      "^\\d{4}-\\d{2}-\\d{2}$",
    );
  });

  it("responde con un error que explica qué parámetros sobran", async () => {
    expect(await error("buscar_medicamentos", { nombre: "ibu" })).toContain(
      "Parámetros no admitidos: nombre. Admitidos: texto, categoria, incluir_caducados, incluir_ocultos",
    );
  });

  it("no convierte tipos: rechaza booleanos y números entre comillas", async () => {
    expect(
      await error("buscar_medicamentos", { incluir_caducados: "true" }),
    ).toContain("Debe ser un booleano JSON: true o false, sin comillas");
    expect(await error("proximos_a_caducar", { dias: "30" })).toContain(
      "Debe ser un número entero (sin comillas)",
    );
  });
});

describe("buscar_medicamentos", () => {
  async function botiquin() {
    return {
      ibu: await crearMedicamento({
        nombre: "Ibuprofeno 600 mg",
        principio_activo: "ibuprofeno",
        categoria: "antiinflamatorio",
        caducidad: dia(100),
        cantidad: 20,
      }),
      para: await crearMedicamento({
        nombre: "Paracetamol 1g",
        categoria: "analgesico",
      }),
      dalsy: await crearMedicamento({
        nombre: "Dalsy",
        principio_activo: "ibuprofeno",
        categoria: "analgesico",
        unidad: "ml",
      }),
      caducado: await crearMedicamento({
        nombre: "Ibuprofeno 400",
        caducidad: dia(-5),
      }),
      oculto: await crearMedicamento({
        nombre: "Ibuprofeno Kern",
        activo: false,
      }),
    };
  }

  it("sin argumentos lista los disponibles con el resumen para el modelo", async () => {
    const { ibu } = await botiquin();
    const r = await ok("buscar_medicamentos");
    expect(r.total).toBe(3);
    expect(r.medicamentos.map((m: { nombre: string }) => m.nombre)).toEqual([
      "Dalsy",
      "Ibuprofeno 600 mg",
      "Paracetamol 1g",
    ]);
    expect(r.medicamentos[1]).toEqual({
      id: ibu.id,
      nombre: "Ibuprofeno 600 mg",
      principio_activo: "ibuprofeno",
      categoria: "antiinflamatorio",
      fecha_caducidad: dia(100),
      stock: 20,
      unidad: "comprimidos",
      activo: true,
    });
    expect(r).not.toHaveProperty("sugerencias");
    expect(r).not.toHaveProperty("mensaje");
  });

  it("con texto devuelve los que lo contienen y, aparte, sugerencias parecidas", async () => {
    await botiquin();
    const r = await ok("buscar_medicamentos", { texto: "ibuprofeno" });
    expect(r.medicamentos.map((m: { nombre: string }) => m.nombre)).toEqual([
      "Ibuprofeno 600 mg",
    ]);
    // Dalsy no contiene el texto pero su principio activo es ibuprofeno
    expect(r.sugerencias).toEqual([
      expect.objectContaining({
        nombre: "Dalsy",
        parecido: "posible",
        motivo: "mismo principio activo",
      }),
    ]);
    expect(r.mensaje).toBe(
      "Las 'sugerencias' no contienen el texto exacto pero podrían ser lo mismo.",
    );
  });

  it("encuentra con erratas lo que la búsqueda literal no encuentra", async () => {
    await botiquin();
    const r = await ok("buscar_medicamentos", { texto: "Ibuprufeno 600" });
    expect(r.total).toBe(0);
    expect(r.medicamentos).toEqual([]);
    expect(
      r.sugerencias.map((s: { nombre: string; parecido: string }) => [
        s.nombre,
        s.parecido,
      ]),
    ).toEqual([
      ["Ibuprofeno 600 mg", "probable"],
      ["Dalsy", "posible"],
    ]);
    expect(r.mensaje).toMatch(/^Ninguno contiene ese texto/);
  });

  it("aplica a las sugerencias los filtros de categoría, caducados y ocultos", async () => {
    await botiquin();
    const conCategoria = await ok("buscar_medicamentos", {
      texto: "Ibuprufeno",
      categoria: "analgesico",
    });
    expect(
      conCategoria.sugerencias.map((s: { nombre: string }) => s.nombre),
    ).toEqual(["Dalsy"]);

    const todos = await ok("buscar_medicamentos", {
      texto: "Ibuprufeno",
      incluir_caducados: true,
      incluir_ocultos: true,
    });
    expect(
      todos.sugerencias.map((s: { nombre: string }) => s.nombre).sort(),
    ).toEqual([
      "Dalsy",
      "Ibuprofeno 400",
      "Ibuprofeno 600 mg",
      "Ibuprofeno Kern",
    ]);
  });

  it("incluye caducados y ocultos solo si se piden", async () => {
    await botiquin();
    const r = await ok("buscar_medicamentos", {
      texto: "ibuprofeno",
      incluir_caducados: true,
      incluir_ocultos: true,
    });
    expect(r.medicamentos.map((m: { nombre: string }) => m.nombre)).toEqual([
      "Ibuprofeno 400",
      "Ibuprofeno 600 mg",
      "Ibuprofeno Kern",
    ]);
    expect(r.medicamentos[2].activo).toBe(false);
  });

  it("filtra por categoría", async () => {
    await botiquin();
    const r = await ok("buscar_medicamentos", { categoria: "analgesico" });
    expect(r.medicamentos.map((m: { nombre: string }) => m.nombre)).toEqual([
      "Dalsy",
      "Paracetamol 1g",
    ]);
  });

  it("explica qué hacer si no encuentra nada", async () => {
    await botiquin();
    const r = await ok("buscar_medicamentos", { texto: "Omeprazol" });
    expect(r).toEqual({
      total: 0,
      medicamentos: [],
      mensaje: expect.stringMatching(/^No hay medicamentos que coincidan/),
    });
  });

  it("rechaza categorías que no existen", async () => {
    expect(
      await error("buscar_medicamentos", { categoria: "Analgésico" }),
    ).toContain("Categoría no válida. Valores permitidos: analgesico");
  });
});

describe("ver_medicamento", () => {
  it("devuelve la ficha completa con todo el historial", async () => {
    const med = await crearMedicamento({
      nombre: "Ibuprofeno 600",
      dosis: "1 cada 8 h",
      indicaciones: "dolor",
      notas: "cajón",
      caducidad: "2027-03-31",
      cantidad: 7,
    });
    await crearToma({
      medicamento_id: med.id,
      fecha: "2026-12-01T09:00",
      cantidad: 1,
      stock_descontado: 1,
    });
    await crearToma({
      medicamento_id: med.id,
      fecha: "2026-12-02T21:30",
      cantidad: 2,
      stock_descontado: 0,
      notas: "fiebre",
    });

    const r = await ok("ver_medicamento", { id: med.id });
    expect(r).toMatchObject({
      id: med.id,
      nombre: "Ibuprofeno 600",
      fecha_caducidad: "2027-03-31",
      stock: 7,
      dosis: "1 cada 8 h",
      indicaciones: "dolor",
      notas: "cajón",
      total_tomas: 2,
    });
    expect(r.actualizado).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/,
    );
    expect(r.tomas).toEqual([
      {
        id: expect.any(String),
        fecha: "2026-12-02T21:30:00+01:00",
        cantidad: 2,
        stock_descontado: 0,
        notas: "fiebre",
      },
      {
        id: expect.any(String),
        fecha: "2026-12-01T09:00:00+01:00",
        cantidad: 1,
        stock_descontado: 1,
        notas: null,
      },
    ]);
    expect(r).not.toHaveProperty("otros_parecidos");
  });

  it("avisa de otros medicamentos parecidos, ocultos incluidos", async () => {
    const med = await crearMedicamento({ nombre: "Omeprazol 20" });
    await crearMedicamento({
      nombre: "Omeprazol Normon 20 mg 28 cápsulas",
      activo: false,
    });
    const r = await ok("ver_medicamento", { id: med.id });
    expect(r.otros_parecidos).toEqual([
      expect.objectContaining({
        nombre: "Omeprazol Normon 20 mg 28 cápsulas",
        parecido: "probable",
        activo: false,
      }),
    ]);
    expect(r.aviso).toMatch(/^Hay 1 medicamento\(s\) más/);
  });

  it("indica cómo conseguir el id si no existe", async () => {
    expect(await error("ver_medicamento", { id: ID_INEXISTENTE })).toBe(
      NO_EXISTE,
    );
  });

  it("rechaza ids que no son UUID", async () => {
    expect(await error("ver_medicamento", { id: "ibuprofeno" })).toContain(
      "Debe ser el id (UUID) de un medicamento; obtenlo con buscar_medicamentos",
    );
    expect(await error("ver_medicamento", {})).toContain(
      "Falta el id del medicamento; obtenlo con buscar_medicamentos",
    );
  });
});

describe("proximos_a_caducar", () => {
  it("lista los que caducan en la ventana con los días restantes", async () => {
    await crearMedicamento({ nombre: "Ayer", caducidad: dia(-1) });
    await crearMedicamento({ nombre: "Hoy", caducidad: dia(0) });
    await crearMedicamento({ nombre: "En 10", caducidad: dia(10) });
    await crearMedicamento({ nombre: "En 30", caducidad: dia(30) });
    await crearMedicamento({ nombre: "En 31", caducidad: dia(31) });
    await crearMedicamento({
      nombre: "Oculto en 5",
      caducidad: dia(5),
      activo: false,
    });

    const r = await ok("proximos_a_caducar");
    expect(r.hoy).toBe(dia(0));
    expect(
      r.medicamentos.map((m: { nombre: string; dias_restantes: number }) => [
        m.nombre,
        m.dias_restantes,
      ]),
    ).toEqual([
      ["Hoy", 0],
      ["En 10", 10],
      ["En 30", 30],
    ]);
    expect(r.total).toBe(3);

    const conOcultos = await ok("proximos_a_caducar", {
      dias: 7,
      incluir_ocultos: true,
    });
    expect(
      conOcultos.medicamentos.map((m: { nombre: string }) => m.nombre),
    ).toEqual(["Hoy", "Oculto en 5"]);
  });

  it("lo dice si no hay ninguno", async () => {
    await crearMedicamento({ nombre: "Lejano", caducidad: dia(200) });
    expect(await ok("proximos_a_caducar", { dias: 0 })).toEqual({
      hoy: dia(0),
      total: 0,
      medicamentos: [],
      mensaje: "Ningún medicamento caduca en los próximos 0 días.",
    });
  });

  it("limita la ventana a 365 días", async () => {
    expect(await error("proximos_a_caducar", { dias: 366 })).toContain(
      "Máximo 365",
    );
  });
});

describe("retirar_caducados", () => {
  async function botiquin() {
    return {
      viejo: await crearMedicamento({
        nombre: "Viejo",
        caducidad: dia(-40),
        cantidad: 4,
      }),
      ayer: await crearMedicamento({
        nombre: "Ayer",
        caducidad: dia(-1),
        cantidad: 2,
        unidad: "sobres",
      }),
      sinStock: await crearMedicamento({
        nombre: "Sin stock",
        caducidad: dia(-3),
        cantidad: 0,
      }),
      bueno: await crearMedicamento({
        nombre: "Bueno",
        caducidad: dia(30),
        cantidad: 9,
      }),
    };
  }

  it("sin confirmar solo lista y no cambia nada", async () => {
    const m = await botiquin();
    const r = await ok("retirar_caducados");
    expect(r.hoy).toBe(dia(0));
    expect(
      r.caducados_con_stock.map(
        (c: { nombre: string; dias_caducado: number; stock: number }) => [
          c.nombre,
          c.dias_caducado,
          c.stock,
        ],
      ),
    ).toEqual([
      ["Viejo", 40, 4],
      ["Ayer", 1, 2],
    ]);
    expect(r.mensaje).toMatch(/^No se ha modificado nada/);
    expect((await leerMedicamento(m.viejo.id)).cantidad).toBe(4);
  });

  it("sin confirmar y con ids lista solo esos", async () => {
    const m = await botiquin();
    const r = await ok("retirar_caducados", { ids: [m.ayer.id] });
    expect(r.total).toBe(1);
    expect(r.caducados_con_stock[0].id).toBe(m.ayer.id);
  });

  it("con confirmar pone el stock a 0 y los oculta", async () => {
    const m = await botiquin();
    const r = await ok("retirar_caducados", { confirmar: true });
    expect(r).toEqual({
      total_retirados: 2,
      retirados: [
        {
          id: m.viejo.id,
          nombre: "Viejo",
          fecha_caducidad: dia(-40),
          stock_retirado: 4,
          unidad: "comprimidos",
        },
        {
          id: m.ayer.id,
          nombre: "Ayer",
          fecha_caducidad: dia(-1),
          stock_retirado: 2,
          unidad: "sobres",
        },
      ],
      mensaje: expect.stringContaining("punto SIGRE"),
    });
    expect(await leerMedicamento(m.ayer.id)).toMatchObject({
      cantidad: 0,
      activo: false,
    });
    expect(await leerMedicamento(m.bueno.id)).toMatchObject({
      cantidad: 9,
      activo: true,
    });
  });

  it("con confirmar e ids retira solo esos y avisa de los que no se pudieron retirar", async () => {
    const m = await botiquin();
    const r = await ok("retirar_caducados", {
      confirmar: true,
      ids: [m.ayer.id, m.bueno.id, ID_INEXISTENTE],
    });
    expect(r.total_retirados).toBe(1);
    expect(r.retirados[0].id).toBe(m.ayer.id);
    expect(r.no_retirados).toEqual([m.bueno.id, ID_INEXISTENTE]);
    expect(r.aviso).toMatch(
      /no existen, no están caducados o ya no tienen stock/,
    );
    expect((await leerMedicamento(m.viejo.id)).cantidad).toBe(4);
  });

  it("lo dice si no hay nada que retirar", async () => {
    await crearMedicamento({ nombre: "Bueno", caducidad: dia(30) });
    expect((await ok("retirar_caducados")).mensaje).toBe(
      "No hay medicamentos caducados con stock. No hay nada que retirar.",
    );
    const r = await ok("retirar_caducados", { confirmar: true });
    expect(r).toEqual({
      total_retirados: 0,
      retirados: [],
      mensaje:
        "No había nada que retirar: no se ha modificado ningún medicamento.",
    });
  });

  it("no admite una lista de ids vacía", async () => {
    expect(await error("retirar_caducados", { ids: [] })).toContain(
      "Si envías 'ids', incluye al menos uno",
    );
  });
});

describe("crear_medicamento", () => {
  it("crea con los valores por defecto", async () => {
    const r = await ok("crear_medicamento", { nombre: "  Almax  " });
    expect(r.creado).toMatchObject({
      nombre: "Almax",
      principio_activo: null,
      categoria: null,
      fecha_caducidad: null,
      stock: 1,
      unidad: "comprimidos",
      activo: true,
      dosis: null,
    });
    expect(await leerMedicamento(r.creado.id)).toMatchObject({
      nombre: "Almax",
      cantidad: 1,
    });
    expect(r).not.toHaveProperty("ya_existian_parecidos");
  });

  it("guarda todos los campos (stock en la columna cantidad)", async () => {
    const r = await ok("crear_medicamento", {
      nombre: "Dalsy",
      principio_activo: "ibuprofeno",
      categoria: "analgesico",
      fecha_caducidad: "2027-05-31",
      stock: 200,
      unidad: "ml",
      dosis: "5 ml cada 8 h",
      indicaciones: "fiebre",
      notas: "niños",
    });
    expect(await leerMedicamento(r.creado.id)).toMatchObject({
      nombre: "Dalsy",
      principio_activo: "ibuprofeno",
      categoria: "analgesico",
      fecha_caducidad: new Date("2027-05-31"),
      cantidad: 200,
      unidad: "ml",
      dosis: "5 ml cada 8 h",
      indicaciones: "fiebre",
      notas: "niños",
    });
  });

  it("crea igualmente pero avisa si ya había parecidos", async () => {
    await crearMedicamento({ nombre: "Ibuprofeno 600 mg 20 comprimidos" });
    const r = await ok("crear_medicamento", { nombre: "Ibuprofeno 600" });
    expect(r.ya_existian_parecidos).toEqual([
      expect.objectContaining({
        nombre: "Ibuprofeno 600 mg 20 comprimidos",
        parecido: "probable",
      }),
    ]);
    expect(r.aviso).toMatch(/^Ya existían 1 medicamento\(s\) parecido\(s\)/);
    expect(await prisma.medicamento.count()).toBe(2);
  });

  it("valida los datos con mensajes que dicen cómo corregirlos", async () => {
    expect(await error("crear_medicamento", {})).toContain("Campo obligatorio");
    expect(await error("crear_medicamento", { nombre: " " })).toContain(
      "El nombre es obligatorio",
    );
    expect(
      await error("crear_medicamento", { nombre: "X", unidad: "pastillas" }),
    ).toContain("Unidad no válida. Valores permitidos:");
    expect(
      await error("crear_medicamento", {
        nombre: "X",
        fecha_caducidad: "31/12/2027",
      }),
    ).toContain("Fecha no válida. Formato esperado: AAAA-MM-DD");
    expect(
      await error("crear_medicamento", { nombre: "X", cantidad: 3 }),
    ).toContain("Parámetros no admitidos: cantidad");
    expect(await prisma.medicamento.count()).toBe(0);
  });
});

describe("actualizar_medicamento", () => {
  it("modifica solo los campos enviados y llama stock a la cantidad", async () => {
    const med = await crearMedicamento({
      nombre: "Ibuprofeno",
      notas: "cajón",
      categoria: "analgesico",
      caducidad: "2027-01-01",
      cantidad: 3,
    });
    const r = await ok("actualizar_medicamento", { id: med.id, stock: 30 });
    expect(r.campos_modificados).toEqual(["stock"]);
    expect(r.medicamento).toMatchObject({
      stock: 30,
      notas: "cajón",
      categoria: "analgesico",
    });
    expect((await leerMedicamento(med.id)).cantidad).toBe(30);
  });

  it("borra con null y oculta con activo = false", async () => {
    const med = await crearMedicamento({
      nombre: "Ibuprofeno",
      notas: "cajón",
      categoria: "analgesico",
      caducidad: "2027-01-01",
    });
    const r = await ok("actualizar_medicamento", {
      id: med.id,
      notas: null,
      categoria: null,
      fecha_caducidad: null,
      dosis: "",
      activo: false,
    });
    expect(r.campos_modificados.sort()).toEqual(
      ["activo", "categoria", "dosis", "fecha_caducidad", "notas"].sort(),
    );
    expect(await leerMedicamento(med.id)).toMatchObject({
      notas: null,
      categoria: null,
      fecha_caducidad: null,
      dosis: null,
      activo: false,
    });
  });

  it("cambia nombre, fecha y unidad", async () => {
    const med = await crearMedicamento({ nombre: "Ibu" });
    await ok("actualizar_medicamento", {
      id: med.id,
      nombre: "Ibuprofeno 600",
      fecha_caducidad: "2028-02-29",
      unidad: "sobres",
    });
    expect(await leerMedicamento(med.id)).toMatchObject({
      nombre: "Ibuprofeno 600",
      fecha_caducidad: new Date("2028-02-29"),
      unidad: "sobres",
    });
  });

  it("exige al menos un campo además del id", async () => {
    const med = await crearMedicamento({ nombre: "Ibu" });
    expect(await error("actualizar_medicamento", { id: med.id })).toMatch(
      /^Error: indica al menos un campo a modificar/,
    );
  });

  it("indica cómo conseguir el id si no existe", async () => {
    expect(
      await error("actualizar_medicamento", { id: ID_INEXISTENTE, stock: 1 }),
    ).toBe(NO_EXISTE);
  });

  it("rechaza stock negativo o en texto", async () => {
    const med = await crearMedicamento({ nombre: "Ibu" });
    expect(
      await error("actualizar_medicamento", { id: med.id, stock: -1 }),
    ).toContain("Mínimo 0");
    expect(
      await error("actualizar_medicamento", { id: med.id, stock: "5" }),
    ).toContain("sin comillas");
  });
});

describe("registrar_toma", () => {
  it("registra la toma, descuenta el stock y devuelve lo que queda", async () => {
    const med = await crearMedicamento({
      nombre: "Ibuprofeno 600",
      cantidad: 10,
    });
    const r = await ok("registrar_toma", {
      medicamento_id: med.id,
      cantidad: 2,
      fecha: "2026-12-01T09:00",
      notas: "dolor de cabeza",
    });
    expect(r).toEqual({
      toma: {
        id: expect.any(String),
        fecha: "2026-12-01T09:00:00+01:00",
        cantidad: 2,
        stock_descontado: 2,
        notas: "dolor de cabeza",
      },
      medicamento: "Ibuprofeno 600",
      stock_restante: 8,
      unidad: "comprimidos",
    });
    expect((await leerMedicamento(med.id)).cantidad).toBe(8);
  });

  it("sin fecha usa la fecha y hora actuales", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno" });
    const antes = Date.now();
    const r = await ok("registrar_toma", { medicamento_id: med.id });
    const fecha = new Date(r.toma.fecha).getTime();
    expect(fecha).toBeGreaterThanOrEqual(Math.floor(antes / 1000) * 1000);
    expect(fecha).toBeLessThanOrEqual(Date.now());
  });

  it("con descontar_stock = false no toca el stock", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 4 });
    const r = await ok("registrar_toma", {
      medicamento_id: med.id,
      descontar_stock: false,
    });
    expect(r.toma.stock_descontado).toBe(0);
    expect(r.stock_restante).toBe(4);
    expect(r).not.toHaveProperty("avisos");
  });

  it("avisa si el stock no alcanzaba y si se ha acabado", async () => {
    const med = await crearMedicamento({ nombre: "Ibuprofeno", cantidad: 1 });
    const r = await ok("registrar_toma", {
      medicamento_id: med.id,
      cantidad: 3,
    });
    expect(r.stock_restante).toBe(0);
    expect(r.avisos).toEqual([
      "El stock no alcanzaba: solo se descontaron 1 comprimidos. Si el stock estaba mal, corrígelo con actualizar_medicamento.",
      "Ya no queda stock de Ibuprofeno.",
    ]);
  });

  it("no registra nada si hay medicamentos parecidos y devuelve los candidatos", async () => {
    const elegido = await crearMedicamento({
      nombre: "Ibuprofeno 600",
      cantidad: 5,
    });
    const otraCaja = await crearMedicamento({
      nombre: "Ibuprofeno Cinfa 600 mg",
      cantidad: 20,
    });
    await crearMedicamento({ nombre: "Dalsy", principio_activo: "ibuprofeno" });

    const texto = await error("registrar_toma", { medicamento_id: elegido.id });
    expect(texto).toMatch(/^Error: NO se ha registrado la toma\./);
    expect(texto).toContain("hay 2 medicamento(s)");
    const { candidatos } = JSON.parse(texto.slice(texto.indexOf("\n") + 1));
    expect(
      candidatos.map(
        (c: { id: string; elegido?: boolean; parecido?: string }) => [
          c.id,
          c.elegido ?? c.parecido,
        ],
      ),
    ).toEqual([
      [elegido.id, true],
      [otraCaja.id, "probable"],
      [expect.any(String), "posible"],
    ]);
    expect(await prisma.administracion.count()).toBe(0);
    expect((await leerMedicamento(elegido.id)).cantidad).toBe(5);
  });

  it("con confirmar = true registra aunque haya parecidos", async () => {
    const elegido = await crearMedicamento({
      nombre: "Ibuprofeno 600",
      cantidad: 5,
    });
    await crearMedicamento({ nombre: "Ibuprofeno Cinfa 600 mg" });
    const r = await ok("registrar_toma", {
      medicamento_id: elegido.id,
      confirmar: true,
    });
    expect(r.stock_restante).toBe(4);
  });

  it("los medicamentos ocultos no bloquean la toma", async () => {
    const elegido = await crearMedicamento({
      nombre: "Ibuprofeno 600",
      cantidad: 5,
    });
    await crearMedicamento({ nombre: "Ibuprofeno 600 viejo", activo: false });
    expect(
      (await ok("registrar_toma", { medicamento_id: elegido.id }))
        .stock_restante,
    ).toBe(4);
  });

  it("indica cómo conseguir el id si no existe", async () => {
    expect(
      await error("registrar_toma", { medicamento_id: ID_INEXISTENTE }),
    ).toBe(NO_EXISTE);
  });

  it("valida cantidad y fecha", async () => {
    const med = await crearMedicamento({ nombre: "Ibu" });
    expect(
      await error("registrar_toma", { medicamento_id: med.id, cantidad: 0 }),
    ).toContain("Mínimo 1");
    expect(
      await error("registrar_toma", {
        medicamento_id: med.id,
        fecha: "2026-12-01",
      }),
    ).toContain("Formato esperado: AAAA-MM-DDTHH:MM");
    expect(
      await error("registrar_toma", {
        medicamento_id: med.id,
        fecha: "2026-02-30T10:00",
      }),
    ).toContain("Esa fecha u hora no existe");
    expect(await prisma.administracion.count()).toBe(0);
  });
});

describe("historial_tomas", () => {
  async function historial() {
    const ibu = await crearMedicamento({
      nombre: "Ibuprofeno",
      unidad: "comprimidos",
    });
    const dalsy = await crearMedicamento({ nombre: "Dalsy", unidad: "ml" });
    await crearToma({
      medicamento_id: ibu.id,
      fecha: "2026-11-30T23:59",
      notas: "i1",
    });
    await crearToma({
      medicamento_id: dalsy.id,
      fecha: "2026-12-01T00:00",
      cantidad: 5,
      notas: "d1",
    });
    await crearToma({
      medicamento_id: ibu.id,
      fecha: "2026-12-02T23:59",
      notas: "i2",
    });
    await crearToma({
      medicamento_id: dalsy.id,
      fecha: "2026-12-03T00:00",
      notas: "d2",
    });
    return { ibu, dalsy };
  }
  const notas = (r: { tomas: { notas: string }[] }) =>
    r.tomas.map((t) => t.notas);

  it("lista las tomas de todos, de la más reciente a la más antigua, con el medicamento", async () => {
    const { dalsy } = await historial();
    const r = await ok("historial_tomas");
    expect(r.total).toBe(4);
    expect(notas(r)).toEqual(["d2", "i2", "d1", "i1"]);
    expect(r.tomas[2]).toEqual({
      id: expect.any(String),
      fecha: "2026-12-01T00:00:00+01:00",
      cantidad: 5,
      stock_descontado: 0,
      notas: "d1",
      medicamento_id: dalsy.id,
      medicamento: "Dalsy",
      unidad: "ml",
    });
  });

  it("filtra por medicamento", async () => {
    const { ibu } = await historial();
    expect(
      notas(await ok("historial_tomas", { medicamento_id: ibu.id })),
    ).toEqual(["i2", "i1"]);
  });

  it("filtra por días locales, con 'desde' y 'hasta' incluidos", async () => {
    await historial();
    expect(
      notas(
        await ok("historial_tomas", {
          desde: "2026-12-01",
          hasta: "2026-12-02",
        }),
      ),
    ).toEqual(["i2", "d1"]);
    expect(notas(await ok("historial_tomas", { desde: "2026-12-02" }))).toEqual(
      ["d2", "i2"],
    );
    expect(notas(await ok("historial_tomas", { hasta: "2026-11-30" }))).toEqual(
      ["i1"],
    );
  });

  it("respeta el límite", async () => {
    await historial();
    expect(notas(await ok("historial_tomas", { limite: 1 }))).toEqual(["d2"]);
    expect(await error("historial_tomas", { limite: 101 })).toContain(
      "Máximo 100",
    );
  });

  it("avisa si 'desde' es posterior a 'hasta'", async () => {
    expect(
      await ok("historial_tomas", { desde: "2026-12-05", hasta: "2026-12-01" }),
    ).toEqual({
      total: 0,
      tomas: [],
      mensaje: "'desde' es posterior a 'hasta'.",
    });
  });

  it("lo dice si no hay tomas", async () => {
    expect(await ok("historial_tomas")).toEqual({
      total: 0,
      tomas: [],
      mensaje: "No hay tomas registradas con esos filtros.",
    });
  });

  it("devuelve una lista vacía para un medicamento que no existe", async () => {
    const r = await herramienta("historial_tomas", {
      medicamento_id: ID_INEXISTENTE,
    });
    expect(r.isError).toBe(false);
    expect(r.datos.total).toBe(0);
  });
});
