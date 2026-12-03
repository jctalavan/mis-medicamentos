import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  booleano,
  categoria,
  codigoCaja,
  entero,
  fechaDia,
  fechaHora,
  idMedicamento,
  numeroRegistroCima,
  parametros,
  stock,
  texto,
  textoBorrable,
  unidad,
} from "@/lib/mcp/schemas";
import { CATEGORIAS, UNIDADES } from "@/lib/types";

const UUID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

/** Primer mensaje de error al validar `valor` con `schema`. */
function mensaje(schema: z.ZodType, valor: unknown) {
  const result = schema.safeParse(valor);
  expect(result.success).toBe(false);
  return result.error!.issues[0].message;
}

describe("parametros", () => {
  const schema = parametros({ id: z.string(), limite: z.number().optional() });

  it("acepta los parámetros declarados", () => {
    expect(schema.parse({ id: "a" })).toEqual({ id: "a" });
  });

  it("dice qué parámetros sobran y cuáles se admiten", () => {
    expect(mensaje(schema, { id: "a", nombre: "x", limit: 3 })).toBe(
      "Parámetros no admitidos: nombre, limit. Admitidos: id, limite",
    );
  });

  it("mantiene los mensajes de cada campo", () => {
    expect(mensaje(schema, { id: 1 })).toBe(
      "Entrada inválida: se esperaba texto, recibido número",
    );
  });
});

describe("booleano", () => {
  it("acepta true y false", () => {
    expect(booleano().parse(true)).toBe(true);
    expect(booleano().parse(false)).toBe(false);
  });

  it.each(["true", 1, null])("rechaza %o sin convertirlo", (valor) => {
    expect(mensaje(booleano(), valor)).toBe(
      "Debe ser un booleano JSON: true o false, sin comillas",
    );
  });
});

describe("idMedicamento", () => {
  it("acepta un UUID", () => {
    expect(idMedicamento().parse(UUID)).toBe(UUID);
  });

  it("explica de dónde sacar el id cuando falta", () => {
    expect(mensaje(parametros({ id: idMedicamento() }), {})).toBe(
      "Falta el id del medicamento; obtenlo con buscar_medicamentos",
    );
  });

  it.each(["ibuprofeno", "123", 42])("rechaza %o", (valor) => {
    expect(mensaje(idMedicamento(), valor)).toBe(
      "Debe ser el id (UUID) de un medicamento; obtenlo con buscar_medicamentos",
    );
  });

  it("lleva una descripción para el modelo", () => {
    expect(idMedicamento().description).toMatch(/buscar_medicamentos/);
  });
});

describe("categoria y unidad", () => {
  it("aceptan solo los valores de la app", () => {
    for (const c of CATEGORIAS)
      expect(categoria().parse(c.value)).toBe(c.value);
    for (const u of UNIDADES) expect(unidad().parse(u.value)).toBe(u.value);
  });

  it("listan los valores permitidos al fallar", () => {
    expect(mensaje(categoria(), "Analgésico")).toBe(
      `Categoría no válida. Valores permitidos: ${CATEGORIAS.map((c) => c.value).join(", ")}`,
    );
    expect(mensaje(unidad(), "pastillas")).toBe(
      `Unidad no válida. Valores permitidos: ${UNIDADES.map((u) => u.value).join(", ")}`,
    );
  });

  it("describen los valores para el modelo", () => {
    expect(categoria().description).toContain("analgesico");
    expect(unidad().description).toContain("comprimidos");
  });
});

describe("fechaDia", () => {
  it("acepta AAAA-MM-DD", () => {
    expect(fechaDia().parse("2028-02-29")).toBe("2028-02-29");
  });

  it.each(["2026-02-30", "2026-13-01", "01/12/2026", "2026-12-01T09:00", ""])(
    "rechaza %o",
    (valor) => {
      expect(mensaje(fechaDia(), valor)).toBe(
        "Fecha no válida. Formato esperado: AAAA-MM-DD",
      );
    },
  );

  it("anuncia un patrón simple en el JSON Schema", () => {
    expect(z.toJSONSchema(fechaDia())).toMatchObject({
      type: "string",
      pattern: "^\\d{4}-\\d{2}-\\d{2}$",
    });
  });
});

describe("fechaHora", () => {
  it.each([
    "2026-12-01T09:00",
    "2026-12-01T09:00:30",
    "2026-12-01T09:00:30.123",
    "2026-12-01T09:00Z",
    "2026-12-01T09:00:00+01:00",
    "2028-02-29T23:59",
  ])("acepta %s", (valor) => {
    expect(fechaHora().parse(valor)).toBe(valor);
  });

  it.each(["2026-12-01", "2026-12-01 09:00", "09:00", "mañana"])(
    "rechaza el formato %o",
    (valor) => {
      expect(mensaje(fechaHora(), valor)).toBe(
        "Fecha y hora no válidas. Formato esperado: AAAA-MM-DDTHH:MM, p. ej. 2026-12-01T09:00",
      );
    },
  );

  it.each(["2026-02-30T10:00", "2026-04-31T10:00", "2026-12-01T25:00"])(
    "rechaza %o porque no existe",
    (valor) => {
      expect(mensaje(fechaHora(), valor)).toBe("Esa fecha u hora no existe");
    },
  );

  it("rechaza lo que no es texto", () => {
    expect(mensaje(fechaHora(), 1764576000000)).toBe(
      "Debe ser un texto con la fecha y hora",
    );
  });
});

describe("texto", () => {
  it("recorta los espacios", () => {
    expect(texto(10).parse("  hola  ")).toBe("hola");
  });

  it("limita la longitud", () => {
    expect(texto(3).safeParse("abc").success).toBe(true);
    expect(mensaje(texto(3), "abcd")).toBe("Máximo 3 caracteres");
  });

  it("distingue entre campo ausente y valor no textual", () => {
    expect(mensaje(parametros({ t: texto(5) }), {})).toBe("Campo obligatorio");
    expect(mensaje(texto(5), 5)).toBe("Debe ser un texto");
  });
});

describe("textoBorrable", () => {
  const schema = parametros({ notas: textoBorrable(10) });

  it("borra con null o con texto vacío", () => {
    expect(schema.parse({ notas: null })).toEqual({ notas: null });
    expect(schema.parse({ notas: "" })).toEqual({ notas: null });
    expect(schema.parse({ notas: "   " })).toEqual({ notas: null });
  });

  it("deja el campo sin tocar si se omite", () => {
    expect(schema.parse({})).toEqual({});
  });

  it("mantiene el límite de longitud", () => {
    expect(schema.safeParse({ notas: "x".repeat(11) }).success).toBe(false);
  });
});

describe("entero y stock", () => {
  it("acepta enteros dentro del rango", () => {
    expect(entero(1, 5).parse(1)).toBe(1);
    expect(entero(1, 5).parse(5)).toBe(5);
  });

  it("rechaza números en texto, decimales y valores fuera de rango", () => {
    expect(mensaje(entero(1, 5), "3")).toBe(
      "Debe ser un número entero (sin comillas)",
    );
    expect(mensaje(entero(1, 5), 2.5)).toBe("Debe ser un número entero");
    expect(mensaje(entero(1, 5), 0)).toBe("Mínimo 1");
    expect(mensaje(entero(1, 5), 6)).toBe("Máximo 5");
  });

  it("stock admite de 0 a 100000", () => {
    expect(stock().parse(0)).toBe(0);
    expect(stock().parse(100000)).toBe(100000);
    expect(stock().safeParse(-1).success).toBe(false);
    expect(stock().safeParse(100001).success).toBe(false);
  });
});

describe("codigoCaja y numeroRegistroCima", () => {
  it("codigoCaja devuelve el C.N. de cualquier formato", () => {
    expect(codigoCaja().parse("8470007127291")).toBe("712729");
    expect(codigoCaja().parse("712729.1")).toBe("712729");
  });

  it("codigoCaja: errores que dicen cómo corregir", () => {
    expect(mensaje(codigoCaja(), 712729)).toContain("entre comillas");
    expect(mensaje(codigoCaja(), "712729.2")).toContain("712729.1");
  });

  it("numeroRegistroCima: cifras en un texto", () => {
    expect(numeroRegistroCima().parse(" 62386 ")).toBe("62386");
    expect(mensaje(numeroRegistroCima(), 62386)).toContain("entre comillas");
    expect(mensaje(numeroRegistroCima(), "abc")).toContain("solo cifras");
    expect(mensaje(numeroRegistroCima(), "")).toContain("solo cifras");
  });
});
