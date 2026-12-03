import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import * as acciones from "@/actions/medicamentos";
import { getAdministraciones } from "@/actions/administraciones";
import HomePage from "@/app/page";
import MedicamentosPage from "@/app/medicamentos/page";
import NuevoMedicamentoPage from "@/app/medicamentos/nuevo/page";
import EditMedicamentoPage from "@/app/medicamentos/[id]/page";
import { Sidebar } from "@/components/layout/sidebar";
import { QueryProvider } from "@/providers/query-provider";
import { medicamento, UUID } from "../helpers/datos";
import { fechaDb, fijarAhora, renderConQuery } from "../helpers/ui";

const navegacion = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navegacion.push }),
  usePathname: () => navegacion.pathname,
}));
vi.mock("@/actions/medicamentos", () => ({
  getMedicamentos: vi.fn(),
  getMedicamento: vi.fn(),
  createMedicamento: vi.fn(),
  updateMedicamento: vi.fn(),
  toggleMedicamento: vi.fn(),
  deleteMedicamento: vi.fn(),
}));
vi.mock("@/actions/administraciones", () => ({
  getAdministraciones: vi.fn(),
  createAdministracion: vi.fn(),
  deleteAdministracion: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(acciones.getMedicamentos).mockResolvedValue([]);
  vi.mocked(acciones.createMedicamento).mockResolvedValue(medicamento());
  vi.mocked(acciones.updateMedicamento).mockResolvedValue(medicamento());
  vi.mocked(acciones.toggleMedicamento).mockResolvedValue(undefined);
  vi.mocked(acciones.deleteMedicamento).mockResolvedValue(undefined);
  vi.mocked(getAdministraciones).mockResolvedValue([]);
});

/** Valor de una tarjeta de estadísticas del panel. */
function estadistica(etiqueta: string) {
  return screen.getByText(etiqueta).previousElementSibling?.textContent;
}

describe("Panel de control (/)", () => {
  beforeEach(() => fijarAhora("2026-06-01T00:00:00Z"));
  afterEach(() => vi.useRealTimers());

  it("pide los medicamentos activos, caducados incluidos", async () => {
    renderConQuery(<HomePage />);
    await waitFor(() =>
      expect(acciones.getMedicamentos).toHaveBeenCalledWith({
        search: "",
        categoria: "",
        mostrarCaducados: true,
        mostrarOcultos: false,
      }),
    );
  });

  it("cuenta activos, por caducar (90 días), caducados y total", async () => {
    vi.mocked(acciones.getMedicamentos).mockResolvedValue([
      medicamento({ id: "1", nombre: "Sin fecha", fecha_caducidad: null }),
      medicamento({
        id: "2",
        nombre: "En 10",
        fecha_caducidad: fechaDb("2026-06-11"),
      }),
      medicamento({
        id: "3",
        nombre: "En 60",
        fecha_caducidad: fechaDb("2026-07-31"),
        cantidad: 4,
        unidad: "sobres",
      }),
      medicamento({
        id: "4",
        nombre: "En 200",
        fecha_caducidad: fechaDb("2026-12-18"),
      }),
      medicamento({
        id: "5",
        nombre: "Caducado",
        fecha_caducidad: fechaDb("2026-05-01"),
      }),
      medicamento({
        id: "6",
        nombre: "Oculto",
        activo: false,
        fecha_caducidad: fechaDb("2026-06-05"),
      }),
    ]);
    renderConQuery(<HomePage />);
    await screen.findByText("Activos");
    expect(estadistica("Activos")).toBe("5");
    expect(estadistica("Por caducar")).toBe("2");
    expect(estadistica("Caducados")).toBe("1");
    expect(estadistica("Total")).toBe("6");

    const lista = screen.getByText("Próximos a caducar").parentElement!;
    const enlaces = within(lista).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual([
      "/medicamentos/2",
      "/medicamentos/3",
    ]);
    expect(enlaces[0]).toHaveTextContent("En 10");
    expect(enlaces[0]).toHaveTextContent("10 días");
    expect(enlaces[1]).toHaveTextContent("4 sobres");
    expect(enlaces[1]).toHaveTextContent("60 días");
  });

  it("no muestra la lista de próximos a caducar si no hay ninguno", async () => {
    renderConQuery(<HomePage />);
    await screen.findByText("Activos");
    expect(estadistica("Total")).toBe("0");
    expect(screen.queryByText("Próximos a caducar")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Añadir medicamento" }),
    ).toHaveAttribute("href", "/medicamentos/nuevo");
  });
});

describe("Listado (/medicamentos)", () => {
  const LISTA = [
    medicamento({
      id: "a",
      nombre: "Almax",
      categoria: "antiacido",
      principio_activo: "almagato",
    }),
    medicamento({ id: "b", nombre: "Ibuprofeno", activo: false }),
  ];

  it("muestra el número de medicamentos, la tabla y las tarjetas móviles", async () => {
    vi.mocked(acciones.getMedicamentos).mockResolvedValue(LISTA);
    renderConQuery(<MedicamentosPage />);
    expect(
      await screen.findByText("2 medicamentos encontrados"),
    ).toBeInTheDocument();
    // Tabla (escritorio) y tarjetas (móvil) se renderizan las dos
    expect(screen.getAllByText("Almax")).toHaveLength(2);
    expect(screen.getByText("Oculto")).toBeInTheDocument();
    expect(
      screen.getByText("Antiácido", { selector: "span.rounded-md" }),
    ).toBeInTheDocument();
  });

  it("busca por nombre según se escribe", async () => {
    const { user } = renderConQuery(<MedicamentosPage />);
    await user.type(screen.getByPlaceholderText("Buscar por nombre..."), "ibu");
    await waitFor(() =>
      expect(acciones.getMedicamentos).toHaveBeenLastCalledWith({
        search: "ibu",
        categoria: "",
        mostrarCaducados: false,
        mostrarOcultos: false,
      }),
    );
  });

  it("los filtros permiten ver caducados y ocultos y elegir categoría", async () => {
    const { user } = renderConQuery(<MedicamentosPage />);
    expect(screen.queryByText("Mostrar caducados")).not.toBeInTheDocument();
    // El botón de filtros es el único sin texto junto al buscador
    const buscador = screen.getByPlaceholderText("Buscar por nombre...");
    await user.click(
      within(buscador.parentElement!.parentElement!).getByRole("button"),
    );

    await user.click(screen.getByRole("switch", { name: "Mostrar caducados" }));
    await user.click(screen.getByRole("switch", { name: "Mostrar ocultos" }));
    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Laxante" }));
    await waitFor(() =>
      expect(acciones.getMedicamentos).toHaveBeenLastCalledWith({
        search: "",
        categoria: "laxante",
        mostrarCaducados: true,
        mostrarOcultos: true,
      }),
    );

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: "Todas" }));
    await waitFor(() =>
      expect(acciones.getMedicamentos).toHaveBeenLastCalledWith(
        expect.objectContaining({ categoria: "" }),
      ),
    );
  });

  it("oculta y borra (tras confirmar) desde la tabla", async () => {
    vi.mocked(acciones.getMedicamentos).mockResolvedValue(LISTA);
    const confirmar = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const { user } = renderConQuery(<MedicamentosPage />);
    await screen.findByText("2 medicamentos encontrados");

    await user.click(screen.getByTitle("Ocultar"));
    await waitFor(() =>
      expect(acciones.toggleMedicamento).toHaveBeenCalledWith("a", false),
    );

    const fila = screen.getAllByText("Almax")[0].closest("tr")!;
    const borrar = within(fila).getAllByRole("button").at(-1)!;
    await user.click(borrar); // cancelado
    expect(acciones.deleteMedicamento).not.toHaveBeenCalled();
    await user.click(borrar); // confirmado
    await waitFor(() =>
      expect(acciones.deleteMedicamento).toHaveBeenCalledWith("a"),
    );
    expect(confirmar).toHaveBeenCalledWith(
      "¿Estás seguro de que quieres eliminar este medicamento?",
    );
  });

  it("indica cuando no hay resultados", async () => {
    renderConQuery(<MedicamentosPage />);
    expect(
      await screen.findAllByText("No se encontraron medicamentos."),
    ).toHaveLength(2);
    expect(screen.getByText("0 medicamentos encontrados")).toBeInTheDocument();
  });
});

describe("Alta (/medicamentos/nuevo)", () => {
  it("crea el medicamento y vuelve al listado", async () => {
    const { user } = renderConQuery(<NuevoMedicamentoPage />);
    await user.type(screen.getByLabelText(/^Nombre/), "Almax");
    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    await waitFor(() =>
      expect(acciones.createMedicamento).toHaveBeenCalledWith(
        expect.objectContaining({ nombre: "Almax", cantidad: 1 }),
      ),
    );
    await waitFor(() =>
      expect(navegacion.push).toHaveBeenCalledWith("/medicamentos"),
    );
  });

  it("no navega si falla el alta", async () => {
    vi.mocked(acciones.createMedicamento).mockRejectedValue(new Error("x"));
    const { user } = renderConQuery(<NuevoMedicamentoPage />);
    await user.type(screen.getByLabelText(/^Nombre/), "Almax");
    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    await waitFor(() => expect(acciones.createMedicamento).toHaveBeenCalled());
    expect(navegacion.push).not.toHaveBeenCalled();
  });
});

describe("Ficha (/medicamentos/[id])", () => {
  function pagina(id = UUID) {
    // Promesa ya resuelta y marcada como tal, para que `use(params)` la lea
    // sin suspender.
    const params = Object.assign(Promise.resolve({ id }), {
      status: "fulfilled",
      value: { id },
    });
    return renderConQuery(
      <Suspense fallback="cargando">
        <EditMedicamentoPage params={params} />
      </Suspense>,
    );
  }

  it("avisa si el medicamento no existe", async () => {
    vi.mocked(acciones.getMedicamento).mockResolvedValue(null);
    pagina();
    expect(
      await screen.findByText("Medicamento no encontrado."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Volver al listado" }),
    ).toHaveAttribute("href", "/medicamentos");
  });

  it("muestra el formulario relleno y el historial con la unidad", async () => {
    vi.mocked(acciones.getMedicamento).mockResolvedValue(
      medicamento({ activo: false, unidad: "sobres" }),
    );
    pagina();
    expect(
      await screen.findByRole("heading", { name: "Ibuprofeno 600 mg" }),
    ).toBeInTheDocument();
    expect(acciones.getMedicamento).toHaveBeenCalledWith(UUID);
    expect(
      screen.getByText("Este medicamento está oculto"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue("Ibuprofeno 600 mg");
    expect(getAdministraciones).toHaveBeenCalledWith(UUID);
    expect(screen.getByText("Historial de tomas")).toBeInTheDocument();
  });

  it("guarda los cambios y vuelve al listado", async () => {
    vi.mocked(acciones.getMedicamento).mockResolvedValue(medicamento());
    const { user } = pagina();
    const nombre = await screen.findByLabelText(/^Nombre/);
    await user.clear(nombre);
    await user.type(nombre, "Ibuprofeno 400");
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() =>
      expect(acciones.updateMedicamento).toHaveBeenCalledWith(
        UUID,
        expect.objectContaining({ nombre: "Ibuprofeno 400", cantidad: 20 }),
      ),
    );
    await waitFor(() =>
      expect(navegacion.push).toHaveBeenCalledWith("/medicamentos"),
    );
  });
});

describe("Sidebar", () => {
  it.each([
    ["/", "Inicio"],
    ["/medicamentos", "Medicamentos"],
    ["/medicamentos/123", "Medicamentos"],
  ])("en %s marca '%s' como activo", (ruta, activo) => {
    navegacion.pathname = ruta;
    render(<Sidebar />);
    for (const enlace of screen.getAllByRole("link", { name: activo })) {
      expect(enlace).toHaveClass("text-primary");
    }
    const otro = activo === "Inicio" ? "Medicamentos" : "Inicio";
    for (const enlace of screen.getAllByRole("link", { name: otro })) {
      expect(enlace).not.toHaveClass("text-primary");
    }
  });

  it("enlaza al inicio y al listado (escritorio y móvil)", () => {
    navegacion.pathname = "/";
    render(<Sidebar />);
    expect(
      screen
        .getAllByRole("link", { name: "Inicio" })
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/", "/"]);
    expect(
      screen
        .getAllByRole("link", { name: "Medicamentos" })
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/medicamentos", "/medicamentos"]);
  });
});

describe("QueryProvider", () => {
  it("da un QueryClient sin recargas al volver a la ventana", () => {
    let opciones: unknown;
    function Sonda() {
      opciones = useQueryClient().getDefaultOptions().queries;
      return <p>hijo</p>;
    }
    render(
      <QueryProvider>
        <Sonda />
      </QueryProvider>,
    );
    expect(screen.getByText("hijo")).toBeInTheDocument();
    expect(opciones).toEqual({
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    });
  });
});
