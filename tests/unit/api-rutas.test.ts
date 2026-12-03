import { beforeEach, describe, expect, it, vi } from "vitest";
import * as medicamentos from "@/lib/services/medicamentos";
import * as administraciones from "@/lib/services/administraciones";
import * as rutaMedicamentos from "@/app/api/medicamentos/route";
import * as rutaMedicamento from "@/app/api/medicamentos/[id]/route";
import * as rutaToggle from "@/app/api/medicamentos/[id]/toggle/route";
import * as rutaAdministraciones from "@/app/api/administraciones/route";
import * as rutaAdministracion from "@/app/api/administraciones/[id]/route";
import { API_KEY, params, peticion, respuesta } from "../helpers/api";
import { errorPrisma, medicamento, toma, UUID, UUID2 } from "../helpers/datos";

// Rutas REST con los servicios simulados: autenticación, validación,
// códigos de estado y traducción de errores. El acceso real a la base de
// datos se prueba en tests/db.

vi.mock("@/lib/services/medicamentos");
vi.mock("@/lib/services/administraciones");

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

beforeEach(() => {
  vi.stubEnv("API_KEY", API_KEY);
});

describe("todas las rutas exigen la API key", () => {
  const casos: [string, () => Promise<Response>][] = [
    [
      "GET /api/medicamentos",
      () => rutaMedicamentos.GET(peticion("/", { apiKey: null })),
    ],
    [
      "POST /api/medicamentos",
      () =>
        rutaMedicamentos.POST(
          peticion("/", { method: "POST", body: {}, apiKey: "mala" }),
        ),
    ],
    [
      "GET /api/medicamentos/[id]",
      () => rutaMedicamento.GET(peticion("/", { apiKey: null }), params(UUID)),
    ],
    [
      "PUT /api/medicamentos/[id]",
      () =>
        rutaMedicamento.PUT(
          peticion("/", { method: "PUT", apiKey: null }),
          params(UUID),
        ),
    ],
    [
      "PATCH /api/medicamentos/[id]",
      () =>
        rutaMedicamento.PATCH(
          peticion("/", { method: "PATCH", apiKey: null }),
          params(UUID),
        ),
    ],
    [
      "DELETE /api/medicamentos/[id]",
      () =>
        rutaMedicamento.DELETE(
          peticion("/", { method: "DELETE", apiKey: null }),
          params(UUID),
        ),
    ],
    [
      "PATCH /api/medicamentos/[id]/toggle",
      () =>
        rutaToggle.PATCH(
          peticion("/", { method: "PATCH", apiKey: null }),
          params(UUID),
        ),
    ],
    [
      "GET /api/administraciones",
      () => rutaAdministraciones.GET(peticion("/", { apiKey: null })),
    ],
    [
      "POST /api/administraciones",
      () =>
        rutaAdministraciones.POST(
          peticion("/", { method: "POST", apiKey: null }),
        ),
    ],
    [
      "DELETE /api/administraciones/[id]",
      () =>
        rutaAdministracion.DELETE(
          peticion("/", { method: "DELETE", apiKey: null }),
          params(UUID),
        ),
    ],
  ];

  it.each(casos)("%s", async (_, llamar) => {
    expect((await llamar()).status).toBe(401);
    expect(vi.mocked(medicamentos.listMedicamentos)).not.toHaveBeenCalled();
  });
});

describe("GET /api/medicamentos", () => {
  it("lista con los filtros de la query", async () => {
    vi.mocked(medicamentos.listMedicamentos).mockResolvedValue([medicamento()]);
    const res = await rutaMedicamentos.GET(
      peticion(
        "/api/medicamentos?search=ibu&categoria=analgesico&mostrarCaducados=true&mostrarOcultos=1",
      ),
    );
    expect(await respuesta(res)).toEqual({
      status: 200,
      json: [json(medicamento())],
    });
    expect(medicamentos.listMedicamentos).toHaveBeenCalledWith({
      search: "ibu",
      categoria: "analgesico",
      mostrarCaducados: true,
      mostrarOcultos: false, // solo "true" activa el filtro
    });
  });

  it("usa filtros vacíos por defecto", async () => {
    vi.mocked(medicamentos.listMedicamentos).mockResolvedValue([]);
    await rutaMedicamentos.GET(peticion("/api/medicamentos"));
    expect(medicamentos.listMedicamentos).toHaveBeenCalledWith({
      search: "",
      categoria: "",
      mostrarCaducados: false,
      mostrarOcultos: false,
    });
  });

  it("responde 500 si falla el servicio", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(medicamentos.listMedicamentos).mockRejectedValue(new Error("x"));
    expect(
      await respuesta(
        await rutaMedicamentos.GET(peticion("/api/medicamentos")),
      ),
    ).toEqual({
      status: 500,
      json: { error: "Error al obtener medicamentos" },
    });
  });
});

describe("POST /api/medicamentos", () => {
  it("crea con los valores por defecto y responde 201", async () => {
    vi.mocked(medicamentos.createMedicamento).mockResolvedValue(medicamento());
    const res = await rutaMedicamentos.POST(
      peticion("/api/medicamentos", {
        method: "POST",
        body: { nombre: "Ibu" },
      }),
    );
    expect(await respuesta(res)).toEqual({
      status: 201,
      json: json(medicamento()),
    });
    expect(medicamentos.createMedicamento).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: "Ibu",
        cantidad: 1,
        unidad: "comprimidos",
      }),
    );
  });

  it("responde 400 con los detalles si los datos no son válidos", async () => {
    const res = await rutaMedicamentos.POST(
      peticion("/api/medicamentos", {
        method: "POST",
        body: { nombre: "", cantidad: -2 },
      }),
    );
    expect(await respuesta(res)).toEqual({
      status: 400,
      json: {
        error: "Datos inválidos",
        details: {
          nombre: ["El nombre es obligatorio"],
          cantidad: ["La cantidad no puede ser negativa"],
        },
      },
    });
    expect(medicamentos.createMedicamento).not.toHaveBeenCalled();
  });

  it("responde 400 si el cuerpo no es JSON", async () => {
    const res = await rutaMedicamentos.POST(
      peticion("/api/medicamentos", { method: "POST", body: "{roto" }),
    );
    const { status, json: cuerpo } = await respuesta(res);
    expect(status).toBe(400);
    expect(cuerpo.error).toBe("Datos inválidos");
    expect(cuerpo.details._).toHaveLength(1);
  });
});

describe("GET /api/medicamentos/[id]", () => {
  it("devuelve el medicamento", async () => {
    vi.mocked(medicamentos.getMedicamentoById).mockResolvedValue(medicamento());
    const res = await rutaMedicamento.GET(peticion("/"), params(UUID));
    expect(await respuesta(res)).toEqual({
      status: 200,
      json: json(medicamento()),
    });
    expect(medicamentos.getMedicamentoById).toHaveBeenCalledWith(UUID);
  });

  it("responde 404 si no existe", async () => {
    vi.mocked(medicamentos.getMedicamentoById).mockResolvedValue(null);
    expect(
      await respuesta(await rutaMedicamento.GET(peticion("/"), params(UUID))),
    ).toEqual({ status: 404, json: { error: "Medicamento no encontrado" } });
  });

  it("responde 400 si el id no es un UUID (P2007)", async () => {
    vi.mocked(medicamentos.getMedicamentoById).mockRejectedValue(
      errorPrisma("P2007"),
    );
    expect(
      (await rutaMedicamento.GET(peticion("/"), params("abc"))).status,
    ).toBe(400);
  });
});

describe("PUT /api/medicamentos/[id]", () => {
  it("reemplaza el medicamento completo", async () => {
    vi.mocked(medicamentos.updateMedicamento).mockResolvedValue(medicamento());
    const res = await rutaMedicamento.PUT(
      peticion("/", { method: "PUT", body: { nombre: "Nuevo", cantidad: 3 } }),
      params(UUID),
    );
    expect(res.status).toBe(200);
    expect(medicamentos.updateMedicamento).toHaveBeenCalledWith(UUID, {
      nombre: "Nuevo",
      principio_activo: "",
      categoria: "",
      fecha_caducidad: "",
      cantidad: 3,
      unidad: "comprimidos",
      dosis: "",
      indicaciones: "",
      notas: "",
      cn: "",
      nregistro: "",
    });
  });

  it("responde 400 si faltan datos obligatorios", async () => {
    const res = await rutaMedicamento.PUT(
      peticion("/", { method: "PUT", body: { cantidad: 3 } }),
      params(UUID),
    );
    expect(res.status).toBe(400);
    expect(medicamentos.updateMedicamento).not.toHaveBeenCalled();
  });

  it("responde 404 si no existe (P2025)", async () => {
    vi.mocked(medicamentos.updateMedicamento).mockRejectedValue(
      errorPrisma("P2025"),
    );
    expect(
      await respuesta(
        await rutaMedicamento.PUT(
          peticion("/", { method: "PUT", body: { nombre: "X" } }),
          params(UUID),
        ),
      ),
    ).toEqual({ status: 404, json: { error: "Medicamento no encontrado" } });
  });
});

describe("PATCH /api/medicamentos/[id]", () => {
  it("modifica solo los campos enviados", async () => {
    vi.mocked(medicamentos.patchMedicamento).mockResolvedValue(medicamento());
    const res = await rutaMedicamento.PATCH(
      peticion("/", {
        method: "PATCH",
        body: { cantidad: 5, notas: "", fecha_caducidad: null },
      }),
      params(UUID),
    );
    expect(res.status).toBe(200);
    expect(medicamentos.patchMedicamento).toHaveBeenCalledWith(UUID, {
      cantidad: 5,
      notas: null,
      fecha_caducidad: null,
    });
  });

  it("responde 400 si no hay campos o si sobran", async () => {
    for (const body of [{}, { foo: 1 }, { cantidad: "5" }]) {
      const res = await rutaMedicamento.PATCH(
        peticion("/", { method: "PATCH", body }),
        params(UUID),
      );
      expect(res.status).toBe(400);
    }
    expect(medicamentos.patchMedicamento).not.toHaveBeenCalled();
  });

  it("responde 404 si no existe (P2025)", async () => {
    vi.mocked(medicamentos.patchMedicamento).mockRejectedValue(
      errorPrisma("P2025"),
    );
    expect(
      (
        await rutaMedicamento.PATCH(
          peticion("/", { method: "PATCH", body: { activo: false } }),
          params(UUID),
        )
      ).status,
    ).toBe(404);
  });
});

describe("DELETE /api/medicamentos/[id]", () => {
  it("borra y responde success", async () => {
    vi.mocked(medicamentos.deleteMedicamento).mockResolvedValue(medicamento());
    expect(
      await respuesta(
        await rutaMedicamento.DELETE(
          peticion("/", { method: "DELETE" }),
          params(UUID),
        ),
      ),
    ).toEqual({ status: 200, json: { success: true } });
    expect(medicamentos.deleteMedicamento).toHaveBeenCalledWith(UUID);
  });

  it("responde 404 si no existe", async () => {
    vi.mocked(medicamentos.deleteMedicamento).mockRejectedValue(
      errorPrisma("P2025"),
    );
    expect(
      (
        await rutaMedicamento.DELETE(
          peticion("/", { method: "DELETE" }),
          params(UUID),
        )
      ).status,
    ).toBe(404);
  });
});

describe("PATCH /api/medicamentos/[id]/toggle", () => {
  it("cambia el estado activo", async () => {
    vi.mocked(medicamentos.setMedicamentoActivo).mockResolvedValue(
      medicamento({ activo: false }),
    );
    const res = await rutaToggle.PATCH(
      peticion("/", { method: "PATCH", body: { activo: false } }),
      params(UUID),
    );
    expect(await respuesta(res)).toEqual({
      status: 200,
      json: json(medicamento({ activo: false })),
    });
    expect(medicamentos.setMedicamentoActivo).toHaveBeenCalledWith(UUID, false);
  });

  it.each([{}, { activo: "false" }, null])(
    "responde 400 si activo no es booleano (%o)",
    async (body) => {
      const res = await rutaToggle.PATCH(
        peticion("/", { method: "PATCH", body: body ?? "x" }),
        params(UUID),
      );
      expect(await respuesta(res)).toEqual({
        status: 400,
        json: { error: "El campo 'activo' (boolean) es obligatorio" },
      });
    },
  );

  it("responde 404 si no existe", async () => {
    vi.mocked(medicamentos.setMedicamentoActivo).mockRejectedValue(
      errorPrisma("P2025"),
    );
    expect(
      await respuesta(
        await rutaToggle.PATCH(
          peticion("/", { method: "PATCH", body: { activo: true } }),
          params(UUID),
        ),
      ),
    ).toEqual({ status: 404, json: { error: "Medicamento no encontrado" } });
  });
});

describe("GET /api/administraciones", () => {
  it("exige medicamento_id", async () => {
    expect(
      await respuesta(
        await rutaAdministraciones.GET(peticion("/api/administraciones")),
      ),
    ).toEqual({
      status: 400,
      json: { error: "El parámetro 'medicamento_id' es obligatorio" },
    });
  });

  it("lista las tomas del medicamento", async () => {
    vi.mocked(administraciones.listAdministraciones).mockResolvedValue([
      toma(),
    ]);
    const res = await rutaAdministraciones.GET(
      peticion(`/api/administraciones?medicamento_id=${UUID}`),
    );
    expect(await respuesta(res)).toEqual({ status: 200, json: [json(toma())] });
    expect(administraciones.listAdministraciones).toHaveBeenCalledWith(UUID);
  });
});

describe("POST /api/administraciones", () => {
  it("registra la toma y responde 201", async () => {
    const creada = {
      ...toma(),
      medicamento: { nombre: "Ibu", cantidad: 9, unidad: "comprimidos" },
    };
    vi.mocked(administraciones.createAdministracion).mockResolvedValue(creada);
    const res = await rutaAdministraciones.POST(
      peticion("/api/administraciones", {
        method: "POST",
        body: { medicamento_id: UUID, fecha: "2026-12-01T09:00", cantidad: 2 },
      }),
    );
    expect(await respuesta(res)).toEqual({ status: 201, json: json(creada) });
    expect(administraciones.createAdministracion).toHaveBeenCalledWith({
      medicamento_id: UUID,
      fecha: "2026-12-01T09:00",
      cantidad: 2,
      notas: "",
      descontar_stock: true,
    });
  });

  it("responde 400 si los datos no son válidos", async () => {
    const res = await rutaAdministraciones.POST(
      peticion("/api/administraciones", {
        method: "POST",
        body: { medicamento_id: "x", fecha: "ayer", cantidad: 0 },
      }),
    );
    const { status, json: cuerpo } = await respuesta(res);
    expect(status).toBe(400);
    expect(Object.keys(cuerpo.details).sort()).toEqual([
      "cantidad",
      "fecha",
      "medicamento_id",
    ]);
  });

  it("responde 404 si el medicamento no existe (P2003)", async () => {
    vi.mocked(administraciones.createAdministracion).mockRejectedValue(
      errorPrisma("P2003"),
    );
    expect(
      await respuesta(
        await rutaAdministraciones.POST(
          peticion("/api/administraciones", {
            method: "POST",
            body: { medicamento_id: UUID, fecha: "2026-12-01T09:00" },
          }),
        ),
      ),
    ).toEqual({ status: 404, json: { error: "Medicamento no encontrado" } });
  });
});

describe("DELETE /api/administraciones/[id]", () => {
  it("borra la toma", async () => {
    vi.mocked(administraciones.deleteAdministracion).mockResolvedValue(toma());
    expect(
      await respuesta(
        await rutaAdministracion.DELETE(
          peticion("/", { method: "DELETE" }),
          params(UUID2),
        ),
      ),
    ).toEqual({ status: 200, json: { success: true } });
    expect(administraciones.deleteAdministracion).toHaveBeenCalledWith(UUID2);
  });

  it("responde 404 si no existe", async () => {
    vi.mocked(administraciones.deleteAdministracion).mockRejectedValue(
      errorPrisma("P2025"),
    );
    expect(
      await respuesta(
        await rutaAdministracion.DELETE(
          peticion("/", { method: "DELETE" }),
          params(UUID2),
        ),
      ),
    ).toEqual({ status: 404, json: { error: "Administración no encontrada" } });
  });
});
