import { describe, expect, it } from "vitest";
import {
  avisosFicha,
  categoriaSugerida,
  envaseDePresentacion,
  fichaDesdeCima,
  nombreComercial,
  resultadoBusqueda,
  urlCima,
  type FichaCima,
} from "@/lib/cima/ficha";
import {
  CN_IBUPROFENO,
  dalsy,
  ibuprofeno,
  NREG_IBUPROFENO,
} from "../helpers/cima";

// Conversión de la respuesta de CIMA en la ficha de la app y la sugerencia
// para el botiquín (lib/cima/ficha.ts).

describe("nombreComercial", () => {
  it.each([
    [
      "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG",
      "COMPRIMIDO RECUBIERTO CON PELÍCULA",
      "Ibuprofeno Cinfa 600 mg",
    ],
    ["DALSY 20 mg/ml SUSPENSION ORAL", "SUSPENSIÓN ORAL", "Dalsy 20 mg/ml"],
    [
      "PARACETAMOL KERN PHARMA 1 g COMPRIMIDOS EFG",
      "COMPRIMIDO",
      "Paracetamol Kern Pharma 1 g",
    ],
    [
      "FRENADOL COMPLEX GRANULADO PARA SOLUCION ORAL",
      "GRANULADO PARA SOLUCIÓN ORAL",
      "Frenadol Complex",
    ],
    [
      "ACIDO ACETILSALICILICO/ACIDO ASCORBICO CINFA 400 mg/240 mg COMPRIMIDOS EFERVESCENTES",
      null,
      "Acido Acetilsalicilico/Acido Ascorbico Cinfa 400 mg/240 mg",
    ],
  ])("%s → %s", (nombre, forma, esperado) => {
    expect(nombreComercial(nombre, forma)).toBe(esperado);
  });

  it("no toca lo que no está en mayúsculas ni las siglas cortas", () => {
    expect(nombreComercial("Vitamina D3 Kern 25.000 UI")).toBe(
      "Vitamina D3 Kern 25.000 UI",
    );
  });

  it("deja en minúscula las preposiciones salvo al principio", () => {
    expect(nombreComercial("SUERO DE ROTTAPHARM")).toBe("Suero de Rottapharm");
  });
});

describe("categoriaSugerida", () => {
  it.each([
    ["N02BE01", "analgesico"],
    ["M01AE01", "antiinflamatorio"],
    ["J01CA04", "antibiotico"],
    ["R06AX27", "antihistaminico"],
    ["A02BC01", "antiacido"],
    ["R05DA09", "antitusivo"],
    ["A06AD11", "laxante"],
    ["A11CC05", "vitamina"],
    ["B03AA07", "vitamina"],
  ])("ATC %s → %s", (codigo, categoria) => {
    expect(categoriaSugerida({ atcs: [{ codigo, nombre: "" }] })).toBe(
      categoria,
    );
  });

  it("sin una categoría que encaje, null", () => {
    expect(
      categoriaSugerida({ atcs: [{ codigo: "C09AA05", nombre: "" }] }),
    ).toBeNull();
    expect(categoriaSugerida({})).toBeNull();
  });

  it("las cremas y pomadas son crema aunque el ATC diga otra cosa", () => {
    expect(
      categoriaSugerida({
        atcs: [{ codigo: "M02AA13", nombre: "" }],
        formaFarmaceutica: { nombre: "GEL" },
      }),
    ).toBe("crema");
    expect(categoriaSugerida({ formaFarmaceutica: { nombre: "POMADA" } })).toBe(
      "crema",
    );
  });
});

describe("envaseDePresentacion", () => {
  it.each([
    [
      "IBUPROFENO CINFA 600 mg COMPRIMIDOS EFG, 40 comprimidos",
      "comprimidos",
      40,
    ],
    ["OMEPRAZOL 20 mg CAPSULAS DURAS, 28 cápsulas", "capsulas", 28],
    ["FRENADOL COMPLEX, 10 sobres", "sobres", 10],
    ["DALSY 20 mg/ml SUSPENSION ORAL, 1 frasco de 200 ml", "ml", 200],
    ["SUERO, 2 frascos de 150 ml", "ml", 300],
    ["VENTOLIN 100 mcg, 1 inhalador de 200 dosis", "inhalaciones", 200],
    ["OZEMPIC 1 mg, 1 pluma precargada de 1,5 ml", "unidades", 1],
  ])("%s → %s %s", (nombre, unidad, cantidad) => {
    expect(envaseDePresentacion(nombre)).toEqual({ unidad, cantidad });
  });

  it("sin envase en el nombre, null", () => {
    expect(envaseDePresentacion("IBUPROFENO CINFA 600 mg")).toBeNull();
  });
});

describe("fichaDesdeCima", () => {
  it("consultado por C.N.: ficha con la presentación de ese envase", () => {
    const ficha = fichaDesdeCima(ibuprofeno(), CN_IBUPROFENO);
    expect(ficha).toMatchObject({
      nregistro: NREG_IBUPROFENO,
      laboratorio: "Laboratorios Cinfa, S.A.",
      principios_activos: [
        { nombre: "IBUPROFENO", cantidad: "600", unidad: "mg" },
      ],
      forma_farmaceutica: "COMPRIMIDO RECUBIERTO CON PELÍCULA",
      vias_administracion: ["VÍA ORAL"],
      dosis: "600 mg",
      // El ATC más específico
      atc: { codigo: "M01AE01", nombre: "Ibuprofeno" },
      estado: "autorizado",
      comercializado: true,
      receta: true,
      generico: true,
      problemas_suministro: false,
      presentacion: {
        cn: CN_IBUPROFENO,
        comercializada: true,
        problemas_suministro: false,
      },
      prospecto: {
        pdf: expect.stringContaining(`P_${NREG_IBUPROFENO}.pdf`),
        html: expect.stringContaining(`P_${NREG_IBUPROFENO}.html`),
        por_secciones: true,
      },
      ficha_tecnica: { por_secciones: true },
      fotos: { caja: expect.stringContaining("materialas"), forma: null },
      url_cima: urlCima(NREG_IBUPROFENO),
      sugerencia: {
        nombre: "Ibuprofeno Cinfa 600 mg",
        principio_activo: "ibuprofeno",
        categoria: "antiinflamatorio",
        unidad: "comprimidos",
        cantidad: 40,
        cn: CN_IBUPROFENO,
        nregistro: NREG_IBUPROFENO,
      },
    });
    expect(ficha.presentaciones).toHaveLength(2);
  });

  it("el estado del envase manda sobre el del medicamento", () => {
    const ficha = fichaDesdeCima(ibuprofeno(), "712730");
    expect(ficha).toMatchObject({
      comercializado: false,
      problemas_suministro: true,
      sugerencia: { cantidad: 20, cn: "712730" },
    });
  });

  it("sin C.N. y con varios envases: unidad común, sin cantidad ni C.N.", () => {
    const ficha = fichaDesdeCima(ibuprofeno());
    expect(ficha.presentacion).toBeNull();
    expect(ficha.sugerencia).toMatchObject({
      unidad: "comprimidos",
      cantidad: null,
      cn: null,
    });
  });

  it("con un solo envase, lo toma aunque no se consulte por C.N.", () => {
    const ficha = fichaDesdeCima(dalsy());
    expect(ficha.presentacion?.cn).toBe("654321");
    expect(ficha.sugerencia).toMatchObject({
      nombre: "Dalsy 20 mg/ml",
      unidad: "ml",
      cantidad: 200,
      cn: "654321",
    });
    expect(ficha.prospecto).toEqual({
      pdf: expect.any(String),
      html: null,
      por_secciones: false,
    });
    expect(ficha.ficha_tecnica).toBeNull();
  });

  it("sin presentaciones, la unidad sale de la forma farmacéutica", () => {
    const ficha = fichaDesdeCima(ibuprofeno({ presentaciones: [] }));
    expect(ficha.sugerencia).toMatchObject({
      unidad: "comprimidos",
      cantidad: null,
    });
  });

  it("varios principios activos sin VTM: se unen con +", () => {
    const ficha = fichaDesdeCima(
      ibuprofeno({
        vtm: { nombre: "Multicomponente" },
        pactivos: "PARACETAMOL, CAFEINA",
      }),
    );
    expect(ficha.sugerencia.principio_activo).toBe("paracetamol + cafeina");
  });

  it("estado: suspendido o anulado (revocado)", () => {
    expect(fichaDesdeCima(ibuprofeno({ estado: { susp: 1 } })).estado).toBe(
      "suspendido",
    );
    expect(
      fichaDesdeCima(ibuprofeno({ estado: { susp: 1, rev: 2 } })).estado,
    ).toBe("anulado");
  });
});

describe("resultadoBusqueda", () => {
  it("resume un resultado de la búsqueda", () => {
    expect(resultadoBusqueda(dalsy({ psum: true }))).toEqual({
      nregistro: "62480",
      nombre: "DALSY 20 mg/ml SUSPENSION ORAL",
      laboratorio: "Viatris Healthcare Limited",
      principio_activo: "ibuprofeno",
      comercializado: true,
      receta: false,
      generico: false,
      problemas_suministro: true,
    });
  });
});

describe("avisosFicha", () => {
  const ficha = (datos: Partial<FichaCima>): FichaCima => ({
    ...fichaDesdeCima(dalsy()),
    ...datos,
  });

  it("sin nada que destacar, ningún aviso", () => {
    expect(avisosFicha(ficha({}))).toEqual([]);
  });

  it("anulado y problemas de suministro son graves; el resto, no", () => {
    expect(
      avisosFicha(
        ficha({
          estado: "anulado",
          problemas_suministro: true,
          comercializado: false,
          receta: true,
          afecta_conduccion: true,
          seguimiento_adicional: true,
        }),
      ),
    ).toEqual([
      {
        texto: "Medicamento anulado por la AEMPS: no debería usarse.",
        grave: true,
      },
      { texto: "Tiene problemas de suministro.", grave: true },
      { texto: "No se comercializa actualmente.", grave: false },
      { texto: "Necesita receta médica.", grave: false },
      { texto: "Puede afectar a la capacidad de conducir.", grave: false },
      {
        texto: "Sujeto a seguimiento adicional (triángulo negro).",
        grave: false,
      },
    ]);
  });
});
