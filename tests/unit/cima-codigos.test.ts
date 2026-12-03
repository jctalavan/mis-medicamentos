import { describe, expect, it } from "vitest";
import {
  digitoControlCn,
  digitoControlGs1,
  fechaGs1,
  leerCodigo,
  type CodigoLeido,
} from "@/lib/cima/codigos";

// Lectura de los códigos de la caja (lib/cima/codigos.ts). El C.N. de
// ejemplo, 712729.1, corresponde al código de barras 8470007127291.

const GS = "\x1d";

function leido(entrada: string): CodigoLeido {
  const r = leerCodigo(entrada);
  if (!r.ok) throw new Error(`Se esperaba un código válido: ${r.error}`);
  return r.codigo;
}

function errorDe(entrada: string): string {
  const r = leerCodigo(entrada);
  if (r.ok) throw new Error(`Se esperaba un error: ${JSON.stringify(r)}`);
  return r.error;
}

describe("dígitos de control", () => {
  it("calcula el dígito GS1 de un EAN-13", () => {
    expect(digitoControlGs1("847000712729")).toBe(1);
    expect(digitoControlGs1("400638133393")).toBe(1);
  });

  it("el del C.N. es el del código de barras completo", () => {
    expect(digitoControlCn("712729")).toBe(1);
  });
});

describe("fechaGs1", () => {
  it("convierte AAMMDD en AAAA-MM-DD", () => {
    expect(fechaGs1("271231")).toBe("2027-12-31");
  });

  it("el día 00 es el último del mes", () => {
    expect(fechaGs1("280500")).toBe("2028-05-31");
    expect(fechaGs1("280200")).toBe("2028-02-29");
    expect(fechaGs1("270200")).toBe("2027-02-28");
  });

  it("rechaza fechas imposibles", () => {
    expect(fechaGs1("281301")).toBeUndefined();
    expect(fechaGs1("270231")).toBeUndefined();
    expect(fechaGs1("2712")).toBeUndefined();
  });
});

describe("leerCodigo: C.N.", () => {
  it.each([
    ["712729", "cn"],
    [" 712729 ", "cn"],
    ["712 729", "cn"],
    ["7127291", "cn_con_control"],
    ["712729.1", "cn_con_control"],
    ["712729-1", "cn_con_control"],
    ["C.N. 712729.1", "cn_con_control"],
    ["CN: 712729", "cn"],
    ["Código Nacional 712729.1", "cn_con_control"],
    ["cod. nac. 712729", "cn"],
  ])("%j → 712729 (%s)", (entrada, origen) => {
    expect(leido(entrada)).toEqual({ cn: "712729", origen });
  });

  it("rechaza un dígito de control que no cuadra y dice el correcto", () => {
    const error = errorDe("712729.2");
    expect(error).toContain("712729.2 no cuadra");
    expect(error).toContain("712729.1");
  });
});

describe("leerCodigo: código de barras", () => {
  it("EAN-13 (847000 + C.N. + control)", () => {
    expect(leido("8470007127291")).toEqual({ cn: "712729", origen: "ean13" });
  });

  it("GTIN-14 (el EAN con un 0 delante)", () => {
    expect(leido("08470007127291")).toEqual({
      cn: "712729",
      origen: "gtin14",
    });
  });

  it("rechaza un EAN con el dígito de control mal", () => {
    expect(errorDe("8470007127292")).toContain("dígito de control");
  });

  it("rechaza un código de barras que no es de un medicamento español", () => {
    expect(errorDe("4006381333931")).toContain("847000");
  });
});

describe("leerCodigo: DataMatrix", () => {
  const esperado = {
    cn: "712729",
    origen: "datamatrix",
    caducidad: "2028-05-31",
    lote: "L123",
    serie: "ABC9",
  };

  it("con los identificadores entre paréntesis", () => {
    expect(leido("(01)08470007127291(17)280500(10)L123(21)ABC9")).toEqual(
      esperado,
    );
  });

  it("en bruto, con el separador GS", () => {
    expect(leido(`01084700071272911728050010L123${GS}21ABC9`)).toEqual(
      esperado,
    );
  });

  it.each(["<GS>", "{GS}", "[GS]", "␝", "\\x1d"])(
    "con el separador escrito como %s",
    (sep) => {
      expect(leido(`01084700071272911728050010L123${sep}21ABC9`)).toEqual(
        esperado,
      );
    },
  );

  it("con el prefijo de simbología ]d2 y un GS inicial", () => {
    expect(leido(`]d2${GS}01084700071272911728050010L123${GS}21ABC9`)).toEqual(
      esperado,
    );
  });

  it("solo con dígitos y sin separadores (el lote se queda con el resto)", () => {
    expect(leido("010847000712729117280500101234")).toEqual({
      cn: "712729",
      origen: "datamatrix",
      caducidad: "2028-05-31",
      lote: "1234",
    });
  });

  it("con un GTIN extranjero y el C.N. en el identificador 712", () => {
    expect(leido("(01)04012345678901(712)7127291(17)280500")).toEqual({
      cn: "712729",
      origen: "datamatrix",
      caducidad: "2028-05-31",
    });
  });

  it("GS1 Digital Link", () => {
    expect(
      leido("https://id.gs1.org/01/08470007127291/10/L123/21/ABC9?17=280531"),
    ).toEqual(esperado);
  });

  it("sin C.N. español, pide el impreso en la caja", () => {
    expect(errorDe("(01)04012345678901(17)280500")).toContain(
      "no contiene un Código Nacional",
    );
  });

  it("ignora una caducidad imposible", () => {
    expect(leido("(01)08470007127291(17)281399").caducidad).toBeUndefined();
  });
});

describe("leerCodigo: errores", () => {
  it("vacío", () => {
    expect(errorDe("   ")).toContain("Falta el código");
  });

  it("número de longitud desconocida: lista los formatos admitidos", () => {
    const error = errorDe("12345");
    expect(error).toContain("5 dígitos");
    expect(error).toContain("Formatos admitidos");
  });

  it("texto que no es un código", () => {
    expect(errorDe("ibuprofeno")).toContain("No se reconoce");
  });

  it("enlace que no es un GS1 Digital Link", () => {
    expect(errorDe("https://example.com/hola")).toContain("Digital Link");
  });
});
