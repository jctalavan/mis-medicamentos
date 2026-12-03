import { describe, expect, it, vi } from "vitest";
import {
  handleToolError,
  isoDate,
  isoDateTime,
  medicamentoDetalle,
  medicamentoResumen,
  ok,
  parecidoResumen,
  toolError,
  tomaResumen,
} from "@/lib/mcp/results";
import { errorPrisma, medicamento, toma, UUID, UUID2 } from "../helpers/datos";

describe("ok y toolError", () => {
  it("ok devuelve el dato como JSON compacto", () => {
    expect(ok({ total: 1, lista: [1, 2] })).toEqual({
      content: [{ type: "text", text: '{"total":1,"lista":[1,2]}' }],
    });
  });

  it("toolError marca el resultado como error", () => {
    expect(toolError("algo falla")).toEqual({
      content: [{ type: "text", text: "Error: algo falla" }],
      isError: true,
    });
  });
});

describe("handleToolError", () => {
  it.each(["P2025", "P2003"])(
    "traduce %s al mensaje de no encontrado",
    (code) => {
      expect(handleToolError(errorPrisma(code), "ver", "no existe")).toEqual(
        toolError("no existe"),
      );
    },
  );

  it("registra el resto de errores y devuelve un mensaje genérico", () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("conexión perdida");
    expect(handleToolError(error, "registrar la toma", "no existe")).toEqual(
      toolError("no se pudo registrar la toma. Inténtalo de nuevo más tarde."),
    );
    expect(consola).toHaveBeenCalledWith(
      "[mcp] Error al registrar la toma:",
      error,
    );
  });

  it("no trata como no encontrado otros errores de Prisma", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      handleToolError(errorPrisma("P2007"), "ver", "no existe").content[0],
    ).toEqual({
      type: "text",
      text: "Error: no se pudo ver. Inténtalo de nuevo más tarde.",
    });
  });
});

describe("fechas", () => {
  it("isoDate da el día de una columna DATE (medianoche UTC)", () => {
    expect(isoDate(new Date("2027-01-31"))).toBe("2027-01-31");
    expect(isoDate(null)).toBeNull();
  });

  it("isoDateTime da la hora local con desfase horario", () => {
    // TZ=Europe/Madrid (vitest.config.mts)
    expect(isoDateTime(new Date("2026-12-01T08:00:00Z"))).toBe(
      "2026-12-01T09:00:00+01:00",
    );
    expect(isoDateTime(new Date("2026-07-01T08:00:00Z"))).toBe(
      "2026-07-01T10:00:00+02:00",
    );
  });
});

describe("resúmenes", () => {
  it("medicamentoResumen llama stock a la cantidad y omite campos internos", () => {
    expect(medicamentoResumen(medicamento())).toEqual({
      id: UUID,
      nombre: "Ibuprofeno 600 mg",
      principio_activo: "ibuprofeno",
      categoria: "antiinflamatorio",
      fecha_caducidad: "2027-06-30",
      stock: 20,
      unidad: "comprimidos",
      activo: true,
    });
  });

  it("medicamentoDetalle añade dosis, indicaciones, notas, códigos de CIMA y la última actualización", () => {
    expect(medicamentoDetalle(medicamento())).toEqual({
      ...medicamentoResumen(medicamento()),
      dosis: "1 cada 8 horas",
      indicaciones: "dolor",
      notas: null,
      cn: null,
      nregistro: null,
      actualizado: "2026-12-01T09:00:00+01:00",
    });
  });

  it("parecidoResumen añade el nivel y el motivo", () => {
    expect(
      parecidoResumen({
        medicamento: medicamento({ fecha_caducidad: null }),
        nivel: "posible",
        motivo: "mismo principio activo",
      }),
    ).toEqual({
      ...medicamentoResumen(medicamento({ fecha_caducidad: null })),
      fecha_caducidad: null,
      parecido: "posible",
      motivo: "mismo principio activo",
    });
  });

  it("tomaResumen da la fecha local y omite el medicamento y la creación", () => {
    expect(tomaResumen(toma({ cantidad: 2, notas: "fiebre" }))).toEqual({
      id: UUID2,
      fecha: "2026-12-01T09:00:00+01:00",
      cantidad: 2,
      stock_descontado: 1,
      notas: "fiebre",
    });
  });
});
