import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  administracionSchema,
  CATEGORIAS,
  medicamentoPatchSchema,
  codigoNacional,
  medicamentoSchema,
  numeroRegistro,
  UNIDADES,
} from "@/lib/types";

const UUID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

/** Mensajes de error por campo ("_" para los del objeto). */
function errores(result: { success: boolean; error?: z.ZodError }) {
  expect(result.success).toBe(false);
  const { formErrors, fieldErrors } = z.flattenError(result.error!);
  return { ...fieldErrors, _: formErrors } as Record<string, string[]>;
}

describe("constantes", () => {
  it.each([
    ["CATEGORIAS", CATEGORIAS],
    ["UNIDADES", UNIDADES],
  ])("%s tiene valores únicos y etiqueta", (_, lista) => {
    const valores = lista.map((c) => c.value);
    expect(new Set(valores).size).toBe(valores.length);
    for (const c of lista) expect(c.label).toBeTruthy();
  });

  it("incluye las categorías y unidades por defecto", () => {
    expect(CATEGORIAS.map((c) => c.value)).toContain("otro");
    expect(UNIDADES.map((u) => u.value)).toContain("comprimidos");
  });
});

describe("mensajes de zod en español", () => {
  it("usa el idioma español en los mensajes por defecto", () => {
    expect(z.string().safeParse(3).error?.issues[0].message).toBe(
      "Entrada inválida: se esperaba texto, recibido número",
    );
  });
});

describe("medicamentoSchema (formulario, POST y PUT)", () => {
  it("rellena los valores por defecto", () => {
    expect(medicamentoSchema.parse({ nombre: "Ibuprofeno" })).toEqual({
      nombre: "Ibuprofeno",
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
    });
  });

  it("convierte la cantidad de texto a número (campo del formulario)", () => {
    expect(
      medicamentoSchema.parse({ nombre: "X", cantidad: "12" }).cantidad,
    ).toBe(12);
  });

  it("exige el nombre", () => {
    expect(errores(medicamentoSchema.safeParse({ nombre: "" })).nombre).toEqual(
      ["El nombre es obligatorio"],
    );
    expect(errores(medicamentoSchema.safeParse({})).nombre).toHaveLength(1);
  });

  it("rechaza cantidades negativas o no numéricas", () => {
    expect(
      errores(medicamentoSchema.safeParse({ nombre: "X", cantidad: -1 }))
        .cantidad,
    ).toEqual(["La cantidad no puede ser negativa"]);
    expect(
      errores(medicamentoSchema.safeParse({ nombre: "X", cantidad: "abc" }))
        .cantidad,
    ).toHaveLength(1);
  });

  it("ignora campos desconocidos", () => {
    expect(
      medicamentoSchema.parse({ nombre: "X", activo: false, otro: 1 }),
    ).not.toHaveProperty("activo");
  });

  it("rechaza un cuerpo que no es un objeto", () => {
    expect(medicamentoSchema.safeParse(null).success).toBe(false);
  });
});

describe("medicamentoPatchSchema (PATCH)", () => {
  it("devuelve solo los campos enviados", () => {
    expect(medicamentoPatchSchema.parse({ cantidad: 3 })).toEqual({
      cantidad: 3,
    });
  });

  it("exige al menos un campo", () => {
    expect(errores(medicamentoPatchSchema.safeParse({}))._).toEqual([
      "Debes enviar al menos un campo a modificar",
    ]);
  });

  it("rechaza campos desconocidos", () => {
    const result = medicamentoPatchSchema.safeParse({ nombre: "X", foo: 1 });
    expect(result.success).toBe(false);
    expect(result.error!.issues[0].code).toBe("unrecognized_keys");
  });

  it("convierte '' en null para borrar textos opcionales y recorta espacios", () => {
    expect(
      medicamentoPatchSchema.parse({
        principio_activo: "",
        categoria: null,
        dosis: "  1 cada 8 h  ",
        notas: "   ",
      }),
    ).toEqual({
      principio_activo: null,
      categoria: null,
      dosis: "1 cada 8 h",
      notas: null,
    });
  });

  it("valida el nombre", () => {
    expect(
      errores(medicamentoPatchSchema.safeParse({ nombre: "   " })).nombre,
    ).toEqual(["El nombre no puede estar vacío"]);
  });

  it("valida la fecha de caducidad y permite quitarla con null", () => {
    expect(
      medicamentoPatchSchema.parse({ fecha_caducidad: "2027-01-31" }),
    ).toEqual({ fecha_caducidad: "2027-01-31" });
    expect(medicamentoPatchSchema.parse({ fecha_caducidad: null })).toEqual({
      fecha_caducidad: null,
    });
    for (const fecha of ["31/01/2027", "2027-02-30", ""]) {
      expect(
        errores(medicamentoPatchSchema.safeParse({ fecha_caducidad: fecha }))
          .fecha_caducidad,
      ).toEqual(["Formato de fecha esperado: AAAA-MM-DD"]);
    }
  });

  it("exige una cantidad entera no negativa, sin convertir texto", () => {
    expect(
      errores(medicamentoPatchSchema.safeParse({ cantidad: -1 })).cantidad,
    ).toEqual(["La cantidad no puede ser negativa"]);
    expect(medicamentoPatchSchema.safeParse({ cantidad: 1.5 }).success).toBe(
      false,
    );
    expect(medicamentoPatchSchema.safeParse({ cantidad: "3" }).success).toBe(
      false,
    );
  });

  it("exige que activo sea booleano", () => {
    expect(medicamentoPatchSchema.parse({ activo: false })).toEqual({
      activo: false,
    });
    expect(medicamentoPatchSchema.safeParse({ activo: "false" }).success).toBe(
      false,
    );
  });

  it("no admite una unidad vacía", () => {
    expect(medicamentoPatchSchema.safeParse({ unidad: " " }).success).toBe(
      false,
    );
  });
});

describe("administracionSchema (tomas)", () => {
  const base = { medicamento_id: UUID, fecha: "2026-12-01T09:00" };

  it("rellena los valores por defecto", () => {
    expect(administracionSchema.parse(base)).toEqual({
      ...base,
      notas: "",
      cantidad: 1,
      descontar_stock: true,
    });
  });

  it("convierte la cantidad de texto a número", () => {
    expect(
      administracionSchema.parse({ ...base, cantidad: "2" }).cantidad,
    ).toBe(2);
  });

  it("exige un UUID como medicamento_id", () => {
    expect(
      errores(administracionSchema.safeParse({ ...base, medicamento_id: "1" }))
        .medicamento_id,
    ).toEqual(["medicamento_id debe ser un UUID"]);
  });

  it("exige una fecha válida", () => {
    expect(
      errores(administracionSchema.safeParse({ ...base, fecha: "" })).fecha,
    ).toContain("La fecha es obligatoria");
    expect(
      errores(administracionSchema.safeParse({ ...base, fecha: "ayer" })).fecha,
    ).toEqual([
      "Fecha inválida. Usa formato ISO 8601, p. ej. 2026-12-01T09:00",
    ]);
  });

  it("admite fechas con zona horaria", () => {
    expect(
      administracionSchema.safeParse({
        ...base,
        fecha: "2026-12-01T09:00:00.000Z",
      }).success,
    ).toBe(true);
  });

  it("exige una cantidad entera de al menos 1", () => {
    expect(
      errores(administracionSchema.safeParse({ ...base, cantidad: 0 }))
        .cantidad,
    ).toEqual(["La cantidad mínima es 1"]);
    expect(
      errores(administracionSchema.safeParse({ ...base, cantidad: 1.5 }))
        .cantidad,
    ).toEqual(["La cantidad debe ser un número entero"]);
  });

  it("exige que descontar_stock sea booleano", () => {
    expect(
      administracionSchema.parse({ ...base, descontar_stock: false })
        .descontar_stock,
    ).toBe(false);
    expect(
      administracionSchema.safeParse({ ...base, descontar_stock: "no" })
        .success,
    ).toBe(false);
  });
});

describe("códigos de CIMA (cn y nregistro)", () => {
  it("cn acepta cualquier código de la caja y guarda el C.N. de 6 dígitos", () => {
    for (const codigo of [
      "712729",
      "712729.1",
      "8470007127291",
      "(01)08470007127291(17)280500",
    ]) {
      expect(codigoNacional().parse(codigo)).toBe("712729");
    }
    expect(codigoNacional().parse("  ")).toBe("");
  });

  it("cn rechaza un código mal escrito con la explicación", () => {
    const r = codigoNacional().safeParse("712729.2");
    expect(r.success).toBe(false);
    expect(r.error!.issues[0].message).toContain("712729.1");
  });

  it("nregistro: solo cifras", () => {
    expect(numeroRegistro().parse(" 62386 ")).toBe("62386");
    expect(numeroRegistro().parse("")).toBe("");
    expect(numeroRegistro().safeParse("62386A").success).toBe(false);
  });

  it("en el formulario y el POST se normalizan", () => {
    expect(
      medicamentoSchema.parse({
        nombre: "Ibuprofeno",
        cn: "C.N. 712729.1",
        nregistro: "62386",
      }),
    ).toMatchObject({ cn: "712729", nregistro: "62386" });
  });

  it("en el PATCH, null o vacío los borran", () => {
    expect(medicamentoPatchSchema.parse({ cn: "", nregistro: null })).toEqual({
      cn: null,
      nregistro: null,
    });
    expect(medicamentoPatchSchema.parse({ cn: "8470007127291" })).toEqual({
      cn: "712729",
    });
  });
});
