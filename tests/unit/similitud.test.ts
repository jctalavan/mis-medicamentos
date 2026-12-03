import { describe, expect, it } from "vitest";
import {
  analizar,
  comparar,
  normalizar,
  palabrasParecidas,
} from "@/lib/similitud";

type Med = string | { nombre: string; pa?: string };

function analisis(m: Med) {
  return typeof m === "string" ? analizar(m) : analizar(m.nombre, m.pa);
}

/** Compara en los dos sentidos y comprueba que el resultado es simétrico. */
function nivel(a: Med, b: Med) {
  const ab = comparar(analisis(a), analisis(b));
  const ba = comparar(analisis(b), analisis(a));
  expect(ba?.nivel ?? null).toBe(ab?.nivel ?? null);
  return ab?.nivel ?? null;
}

describe("normalizar", () => {
  it("pasa a minúsculas y quita tildes", () => {
    expect(normalizar("Cápsulas ÁCIDO Fólico")).toBe("capsulas acido folico");
  });

  it("separa el número de la unidad pegada", () => {
    expect(normalizar("Ibuprofeno 600mg")).toBe("ibuprofeno 600 mg");
  });

  it("convierte la coma decimal en punto", () => {
    expect(normalizar("Dexketoprofeno 12,5 mg")).toBe("dexketoprofeno 12.5 mg");
  });

  it("convierte µg y μg en ug", () => {
    expect(normalizar("Levotiroxina 50µg")).toBe("levotiroxina 50 ug");
    expect(normalizar("Levotiroxina 50μg")).toBe("levotiroxina 50 ug");
  });

  it("sustituye signos por espacios y recorta", () => {
    expect(normalizar("  Frenadol (Complex) - sobres/10 ")).toBe(
      "frenadol complex sobres 10",
    );
  });

  it("conserva el porcentaje", () => {
    expect(normalizar("Povidona yodada 10%")).toBe("povidona yodada 10 %");
  });
});

describe("analizar", () => {
  it("separa el nombre de la dosis y descarta envase y laboratorio", () => {
    const a = analizar("Ibuprofeno Cinfa 600 mg 20 comprimidos EFG");
    expect(a.nombre).toEqual(["ibuprofeno"]);
    expect([...a.dosis]).toEqual(["600mg"]);
    expect(a.principio).toEqual([]);
  });

  it("normaliza las dosis a mg", () => {
    expect([...analizar("Paracetamol 1g").dosis]).toEqual(["1000mg"]);
    expect([...analizar("Paracetamol 1 gr").dosis]).toEqual(["1000mg"]);
    expect([...analizar("Levotiroxina 50 mcg").dosis]).toEqual(["0.05mg"]);
    expect([...analizar("Levotiroxina 50µg").dosis]).toEqual(["0.05mg"]);
  });

  it("asume mg cuando el número no lleva unidad", () => {
    expect([...analizar("Omeprazol 20").dosis]).toEqual(["20mg"]);
  });

  it("mantiene ml, UI y % como unidades propias", () => {
    expect([...analizar("Jarabe 5 ml").dosis]).toEqual(["5ml"]);
    expect([...analizar("Vitamina D3 1000 UI").dosis]).toEqual(["1000ui"]);
    expect([...analizar("Povidona 10%").dosis]).toEqual(["10%"]);
  });

  it("no toma el tamaño del envase como dosis", () => {
    expect([...analizar("Metamizol 575 x20").dosis]).toEqual(["575mg"]);
    expect([...analizar("Omeprazol 28 cápsulas").dosis]).toEqual([]);
  });

  it("mantiene las letras sueltas y las palabras con números", () => {
    expect(analizar("Vitamina D").nombre).toEqual(["vitamina", "d"]);
    expect(analizar("Vitamina B12").nombre).toEqual(["vitamina", "b12"]);
  });

  it("descarta palabras vacías, formas y unidades sueltas", () => {
    expect(analizar("Crema de la abuela con caja").nombre).toEqual([
      "crema",
      "abuela",
    ]);
    expect(analizar("Ibuprofeno mg").nombre).toEqual(["ibuprofeno"]);
  });

  it("analiza el principio activo sin dosis", () => {
    const a = analizar("Espidifen 400", "Ibuprofeno (arginina) 400 mg");
    expect(a.nombre).toEqual(["espidifen"]);
    expect(a.principio).toEqual(["ibuprofeno", "arginina"]);
    expect([...a.dosis]).toEqual(["400mg"]);
  });

  it("acepta un principio activo vacío o nulo", () => {
    expect(analizar("Dalsy", null).principio).toEqual([]);
    expect(analizar("Dalsy", "").principio).toEqual([]);
  });
});

describe("palabrasParecidas", () => {
  it("acepta palabras iguales", () => {
    expect(palabrasParecidas("d3", "d3")).toBe(true);
    expect(palabrasParecidas("c", "c")).toBe(true);
  });

  it("admite una errata en palabras de menos de 8 letras", () => {
    expect(palabrasParecidas("dalsi", "dalsy")).toBe(true);
    expect(palabrasParecidas("dalsi", "dolsu")).toBe(false);
  });

  it("admite dos erratas en palabras de 8 letras o más", () => {
    expect(palabrasParecidas("ibuprufeno", "ibuprofeno")).toBe(true);
    expect(palabrasParecidas("ibuprufino", "ibuprofeno")).toBe(true);
    expect(palabrasParecidas("ibaprufino", "ibuprofeno")).toBe(false);
  });

  it("acepta abreviaturas de 5 letras o más", () => {
    expect(palabrasParecidas("paracet", "paracetamol")).toBe(true);
    expect(palabrasParecidas("parac", "paracetamol")).toBe(true);
    expect(palabrasParecidas("para", "paracetamol")).toBe(false);
  });

  it("exige igualdad exacta con números o en palabras cortas", () => {
    expect(palabrasParecidas("b12", "b1")).toBe(false);
    expect(palabrasParecidas("d3", "d2")).toBe(false);
    expect(palabrasParecidas("gel", "sel")).toBe(false);
    expect(palabrasParecidas("d", "c")).toBe(false);
  });
});

describe("comparar", () => {
  describe("probable: el nombre coincide y la dosis no se contradice", () => {
    it.each<[Med, Med]>([
      ["Ibuprofeno 600", "Ibuprofeno 600 mg 20 comprimidos"],
      ["Ibuprofeno 600", "ibuprofeno cinfa 600mg EFG"],
      ["Ibuprofeno 600", "Ibuprufeno 600"],
      ["Paracetamol 1g", "Paracetamol 1000 mg"],
      ["Vitamina D3 1000 UI", "vitamina d3"],
      ["Omeprazol 20", "Omeprazol Normon 20 mg 28 cápsulas"],
      ["Paracet", "Paracetamol"],
      ["Ibuprofeno", "Ibuprofeno Kern 400"],
    ])("%s / %s", (a, b) => {
      expect(nivel(a, b)).toBe("probable");
    });

    it("explica el motivo", () => {
      expect(
        comparar(analizar("Ibuprofeno 600"), analizar("Ibuprofeno 600 mg")),
      ).toEqual({ nivel: "probable", motivo: "nombre parecido" });
    });
  });

  describe("posible: mismo nombre con otra dosis o solo el mismo principio activo", () => {
    it.each<[Med, Med]>([
      ["Ibuprofeno 400", "Ibuprofeno 600 mg"],
      [
        { nombre: "Espidifen", pa: "ibuprofeno" },
        { nombre: "Dalsy", pa: "ibuprofeno" },
      ],
      [{ nombre: "Nolotil", pa: "metamizol" }, "Metamizol 575 x20"],
      [{ nombre: "Espidifen 400", pa: "ibuprofeno" }, "Ibuprofeno"],
    ])("%o / %o", (a, b) => {
      expect(nivel(a, b)).toBe("posible");
    });

    it("indica las dosis distintas en el motivo", () => {
      expect(
        comparar(analizar("Ibuprofeno 400"), analizar("Ibuprofeno 600 mg")),
      ).toEqual({
        nivel: "posible",
        motivo:
          "nombre parecido pero con distinta dosis (400 mg frente a 600 mg)",
      });
    });

    it("indica que coincide el principio activo", () => {
      expect(
        comparar(
          analizar("Espidifen", "ibuprofeno"),
          analizar("Dalsy", "ibuprofeno"),
        ),
      ).toEqual({ nivel: "posible", motivo: "mismo principio activo" });
    });
  });

  describe("nada: no se parecen", () => {
    it.each<[Med, Med]>([
      ["Vitamina D", "Vitamina C"],
      ["Vitamina B12", "Vitamina B1"],
      ["Frenadol Complex", "Frenadol Junior"],
      [{ nombre: "Espidifen 400", pa: "ibuprofeno" }, "Ibuprofeno 600 mg"],
      ["Paracetamol", "Ibuprofeno"],
      [
        { nombre: "Espidifen", pa: "ibuprofeno" },
        { nombre: "Gelocatil", pa: "paracetamol" },
      ],
    ])("%o / %o", (a, b) => {
      expect(nivel(a, b)).toBeNull();
    });

    it("no compara nombres que se quedan vacíos", () => {
      expect(nivel("600 mg", "20 comprimidos")).toBeNull();
    });
  });
});
