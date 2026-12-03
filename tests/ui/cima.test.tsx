import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MedicamentoForm } from "@/components/medicamentos/medicamento-form";
import { CimaFicha } from "@/components/medicamentos/cima-ficha";
import { CimaInfo } from "@/components/medicamentos/cima-info";
import {
  buscarCima,
  consultarNregistroCima,
  fichaCimaGuardado,
} from "@/actions/cima";
import { fichaDesdeCima, resultadoBusqueda } from "@/lib/cima/ficha";
import { medicamento } from "../helpers/datos";
import {
  CN_IBUPROFENO,
  dalsy,
  dalsy200,
  ibuprofeno,
  NREG_DALSY,
  NREG_IBUPROFENO,
} from "../helpers/cima";
import { renderConQuery } from "../helpers/ui";

// CIMA en la web: buscador del formulario, ficha y tarjeta de la página del
// medicamento, con las Server Actions simuladas.

vi.mock("@/actions/cima", () => ({
  buscarCima: vi.fn(),
  consultarNregistroCima: vi.fn(),
  fichaCimaGuardado: vi.fn(),
}));

const FICHA = fichaDesdeCima(ibuprofeno(), CN_IBUPROFENO);
const DATAMATRIX = "(01)08470007127291(17)280500(10)L123";

beforeEach(() => {
  vi.mocked(buscarCima).mockResolvedValue({
    ok: true,
    datos: {
      tipo: "ficha",
      consulta: {
        codigo: {
          cn: CN_IBUPROFENO,
          origen: "datamatrix",
          caducidad: "2028-05-31",
          lote: "L123",
        },
        ficha: FICHA,
      },
    },
  });
});

function formulario(
  props: Partial<Parameters<typeof MedicamentoForm>[0]> = {},
) {
  const onSubmit = vi.fn();
  render(<MedicamentoForm onSubmit={onSubmit} {...props} />);
  return { onSubmit, user: userEvent.setup() };
}

const campo = (nombre: RegExp) => screen.getByLabelText(nombre);
const buscador = () => screen.getByLabelText(/Rellenar con datos oficiales/);

describe("buscador de CIMA en el formulario", () => {
  it("con un código e Intro muestra la ficha sin enviar el formulario", async () => {
    const { user, onSubmit } = formulario();
    await user.type(buscador(), `${DATAMATRIX}{Enter}`);

    expect(buscarCima).toHaveBeenCalledWith(DATAMATRIX);
    expect(
      await screen.findByText(
        "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Caducidad leída del DataMatrix: 2028-05-31 · Lote L123",
      ),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("en alta, 'Usar estos datos' rellena todo el formulario", async () => {
    const { user, onSubmit } = formulario();
    await user.type(buscador(), DATAMATRIX);
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    await user.click(
      await screen.findByRole("button", { name: "Usar estos datos" }),
    );

    expect(
      screen.getByText(/Aplicado: revisa el formulario/),
    ).toBeInTheDocument();
    expect(campo(/^Nombre/)).toHaveValue("Ibuprofeno Cinfa 600 mg");
    expect(campo(/^Principio activo/)).toHaveValue("ibuprofeno");
    expect(campo(/^Fecha de caducidad/)).toHaveValue("2028-05-31");
    expect(campo(/^Cantidad/)).toHaveValue(40);
    expect(campo(/^Código Nacional/)).toHaveValue(CN_IBUPROFENO);
    expect(campo(/^Nº de registro/)).toHaveValue(NREG_IBUPROFENO);
    expect(screen.getAllByRole("combobox")[0]).toHaveTextContent(
      "Antiinflamatorio",
    );

    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      nombre: "Ibuprofeno Cinfa 600 mg",
      categoria: "antiinflamatorio",
      unidad: "comprimidos",
      cantidad: 40,
      fecha_caducidad: "2028-05-31",
      cn: CN_IBUPROFENO,
      nregistro: NREG_IBUPROFENO,
    });
  });

  it("en edición solo completa los campos vacíos y no toca el stock", async () => {
    const { user } = formulario({
      defaultValues: medicamento({
        principio_activo: null,
        fecha_caducidad: null,
        cantidad: 7,
      }),
    });
    await user.type(buscador(), `${CN_IBUPROFENO}{Enter}`);
    await user.click(
      await screen.findByRole("button", {
        name: "Vincular y completar campos vacíos",
      }),
    );

    expect(campo(/^Nombre/)).toHaveValue("Ibuprofeno 600 mg");
    expect(campo(/^Principio activo/)).toHaveValue("ibuprofeno");
    expect(campo(/^Fecha de caducidad/)).toHaveValue("2028-05-31");
    expect(campo(/^Cantidad/)).toHaveValue(7);
    expect(campo(/^Código Nacional/)).toHaveValue(CN_IBUPROFENO);
    expect(campo(/^Nº de registro/)).toHaveValue(NREG_IBUPROFENO);
  });

  it("por nombre: lista de resultados y, al elegir, su ficha", async () => {
    vi.mocked(buscarCima).mockResolvedValue({
      ok: true,
      datos: {
        tipo: "lista",
        busqueda: {
          total: 2,
          resultados: [dalsy(), dalsy200()].map(resultadoBusqueda),
        },
      },
    });
    vi.mocked(consultarNregistroCima).mockResolvedValue({
      ok: true,
      datos: fichaDesdeCima(dalsy()),
    });
    const { user } = formulario();
    await user.type(buscador(), "dalsy{Enter}");

    expect(
      await screen.findByText("Elige el medicamento:"),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /DALSY 20 mg\/ml SUSPENSION ORAL/ }),
    );
    expect(consultarNregistroCima).toHaveBeenCalledWith(NREG_DALSY);
    expect(
      await screen.findByRole("button", { name: "Usar estos datos" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Elige el medicamento:")).not.toBeInTheDocument();
  });

  it("si hay más resultados que los mostrados, pide afinar", async () => {
    vi.mocked(buscarCima).mockResolvedValue({
      ok: true,
      datos: {
        tipo: "lista",
        busqueda: { total: 40, resultados: [resultadoBusqueda(dalsy())] },
      },
    });
    const { user } = formulario();
    await user.type(buscador(), "ibuprofeno{Enter}");
    expect(
      await screen.findByText(/40 resultados; se muestran 1/),
    ).toBeInTheDocument();
  });

  it("sin resultados o con error, lo explica", async () => {
    vi.mocked(buscarCima).mockResolvedValueOnce({
      ok: true,
      datos: { tipo: "lista", busqueda: { total: 0, resultados: [] } },
    });
    const { user } = formulario();
    await user.type(buscador(), "nada{Enter}");
    expect(
      await screen.findByText(/CIMA no tiene medicamentos con ese nombre/),
    ).toBeInTheDocument();

    vi.mocked(buscarCima).mockResolvedValueOnce({
      ok: false,
      error: "El dígito de control no cuadra",
    });
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    expect(
      await screen.findByText("El dígito de control no cuadra"),
    ).toBeInTheDocument();
  });

  it("no busca con el texto vacío", async () => {
    const { user } = formulario();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeDisabled();
    await user.type(buscador(), "   {Enter}");
    expect(buscarCima).not.toHaveBeenCalled();
  });
});

describe("CimaFicha", () => {
  it("muestra los datos, los avisos y los enlaces al prospecto", () => {
    render(
      <CimaFicha
        ficha={fichaDesdeCima(
          ibuprofeno({ psum: true, conduc: true }),
          "712730",
        )}
      />,
    );
    expect(screen.getByText("Laboratorios Cinfa, S.A.")).toBeInTheDocument();
    expect(screen.getByText(/Envase: 20 comprimidos/)).toBeInTheDocument();
    for (const aviso of [
      "Tiene problemas de suministro.",
      "No se comercializa actualmente.",
      "Necesita receta médica.",
      "Puede afectar a la capacidad de conducir.",
    ]) {
      expect(screen.getByText(aviso)).toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: "Prospecto (PDF)" }),
    ).toHaveAttribute("href", FICHA.prospecto!.pdf);
    expect(screen.getByRole("link", { name: "Ficha técnica" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(screen.getByRole("link", { name: "Ver en CIMA" })).toHaveAttribute(
      "href",
      FICHA.url_cima,
    );
    expect(screen.getByAltText("Caja del medicamento")).toBeInTheDocument();
  });
});

describe("CimaInfo (página del medicamento)", () => {
  it("no se muestra si el medicamento no tiene códigos de CIMA", () => {
    const { container } = renderConQuery(
      <CimaInfo cn={null} nregistro={null} />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(fichaCimaGuardado).not.toHaveBeenCalled();
  });

  it("consulta CIMA y muestra la ficha", async () => {
    vi.mocked(fichaCimaGuardado).mockResolvedValue({ ok: true, datos: FICHA });
    renderConQuery(<CimaInfo cn={CN_IBUPROFENO} nregistro={null} />);
    expect(screen.getByText("Información oficial (CIMA)")).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Ver en CIMA" }),
    ).toBeInTheDocument();
    expect(fichaCimaGuardado).toHaveBeenCalledWith({
      cn: CN_IBUPROFENO,
      nregistro: null,
    });
  });

  it("muestra el error de CIMA", async () => {
    vi.mocked(fichaCimaGuardado).mockResolvedValue({
      ok: false,
      error: "No se ha podido conectar con CIMA (AEMPS).",
    });
    renderConQuery(<CimaInfo cn={null} nregistro={NREG_IBUPROFENO} />);
    expect(
      await screen.findByText("No se ha podido conectar con CIMA (AEMPS)."),
    ).toBeInTheDocument();
  });
});
