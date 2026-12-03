import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Historial } from "@/components/administraciones/historial";
import {
  createAdministracion,
  deleteAdministracion,
  getAdministraciones,
} from "@/actions/administraciones";
import { toma, UUID } from "../helpers/datos";
import { renderConQuery } from "../helpers/ui";

vi.mock("@/actions/administraciones", () => ({
  getAdministraciones: vi.fn(),
  createAdministracion: vi.fn(),
  deleteAdministracion: vi.fn(),
}));

const TOMAS = [
  toma({
    id: "t2",
    fecha: new Date("2026-12-02T20:30:00Z"),
    cantidad: 2,
    stock_descontado: 2,
    notas: "fiebre",
  }),
  toma({ id: "t1", cantidad: 1, stock_descontado: 1 }),
  toma({ id: "t0", cantidad: 1, stock_descontado: 0 }),
];

beforeEach(() => {
  vi.mocked(getAdministraciones).mockResolvedValue(TOMAS);
  vi.mocked(createAdministracion).mockResolvedValue({
    ...toma(),
    medicamento: { nombre: "Ibu", cantidad: 1, unidad: "comprimidos" },
  });
  vi.mocked(deleteAdministracion).mockResolvedValue(undefined);
});

async function abrirDialogo(user: ReturnType<typeof renderConQuery>["user"]) {
  await user.click(screen.getByRole("button", { name: /Registrar toma/ }));
  return screen.findByRole("dialog");
}

describe("Historial de tomas", () => {
  it("lista las tomas con fecha en español, cantidad, stock descontado y notas", async () => {
    renderConQuery(<Historial medicamentoId={UUID} unidad="comprimidos" />);
    expect(
      await screen.findByText("02 de diciembre de 2026, 21:30"),
    ).toBeInTheDocument();
    expect(getAdministraciones).toHaveBeenCalledWith(UUID);
    expect(
      screen.getByText("2 comprimidos · 2 descontados del stock"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 comprimidos · 1 descontado del stock"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 comprimidos · sin descontar del stock"),
    ).toBeInTheDocument();
    expect(screen.getByText("fiebre")).toBeInTheDocument();
  });

  it("usa 'unidades' si no se indica la unidad", async () => {
    vi.mocked(getAdministraciones).mockResolvedValue([toma()]);
    renderConQuery(<Historial medicamentoId={UUID} />);
    expect(
      await screen.findByText("1 unidades · 1 descontado del stock"),
    ).toBeInTheDocument();
  });

  it("indica cuando no hay tomas", async () => {
    vi.mocked(getAdministraciones).mockResolvedValue([]);
    renderConQuery(<Historial medicamentoId={UUID} />);
    expect(
      await screen.findByText("No hay registros de administración."),
    ).toBeInTheDocument();
  });

  it("registra una toma con fecha, hora, cantidad, notas y sin descontar stock", async () => {
    const { user } = renderConQuery(
      <Historial medicamentoId={UUID} unidad="sobres" />,
    );
    const dialogo = await abrirDialogo(user);
    const guardar = within(dialogo).getByRole("button", { name: "Guardar" });
    expect(guardar).toBeDisabled(); // falta la fecha

    fireEvent.change(within(dialogo).getByLabelText("Fecha *"), {
      target: { value: "2026-12-01" },
    });
    fireEvent.change(within(dialogo).getByLabelText("Hora"), {
      target: { value: "21:30" },
    });
    const cantidad = within(dialogo).getByLabelText("Cantidad (sobres)");
    await user.clear(cantidad);
    await user.type(cantidad, "2");
    await user.click(within(dialogo).getByRole("switch"));
    await user.type(within(dialogo).getByLabelText("Notas"), "resfriado");
    expect(guardar).toBeEnabled();
    await user.click(guardar);

    await waitFor(() =>
      expect(createAdministracion).toHaveBeenCalledWith({
        medicamento_id: UUID,
        fecha: "2026-12-01T21:30:00",
        notas: "resfriado",
        cantidad: 2,
        descontar_stock: false,
      }),
    );
    // Se cierra el diálogo y se recarga el historial
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(getAdministraciones).toHaveBeenCalledTimes(2));
  });

  it("sin hora usa la hora actual y descuenta stock por defecto", async () => {
    const { user } = renderConQuery(<Historial medicamentoId={UUID} />);
    const dialogo = await abrirDialogo(user);
    fireEvent.change(within(dialogo).getByLabelText("Fecha *"), {
      target: { value: "2026-12-01" },
    });
    await user.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(createAdministracion).toHaveBeenCalled());
    expect(vi.mocked(createAdministracion).mock.calls[0][0]).toEqual({
      medicamento_id: UUID,
      fecha: expect.stringMatching(/^2026-12-01T\d{2}:\d{2}:00$/),
      notas: "",
      cantidad: 1,
      descontar_stock: true,
    });
  });

  it.each(["0", "1.5", ""])(
    "no deja guardar con cantidad %o",
    async (valor) => {
      const { user } = renderConQuery(<Historial medicamentoId={UUID} />);
      const dialogo = await abrirDialogo(user);
      fireEvent.change(within(dialogo).getByLabelText("Fecha *"), {
        target: { value: "2026-12-01" },
      });
      fireEvent.change(within(dialogo).getByLabelText(/^Cantidad/), {
        target: { value: valor },
      });
      expect(
        within(dialogo).getByRole("button", { name: "Guardar" }),
      ).toBeDisabled();
    },
  );

  it("cancelar cierra el diálogo sin guardar", async () => {
    const { user } = renderConQuery(<Historial medicamentoId={UUID} />);
    const dialogo = await abrirDialogo(user);
    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(createAdministracion).not.toHaveBeenCalled();
  });

  it("borra una toma tras confirmarlo", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { user } = renderConQuery(<Historial medicamentoId={UUID} />);
    await screen.findByText("fiebre");
    const fila = screen.getByText("fiebre").closest("div.rounded-lg")!;
    await user.click(within(fila as HTMLElement).getByRole("button"));
    expect(confirmar).toHaveBeenCalledWith(
      "¿Eliminar este registro? Si se descontó stock, se devolverá al medicamento.",
    );
    await waitFor(() =>
      expect(deleteAdministracion).toHaveBeenCalledWith("t2"),
    );
    await waitFor(() => expect(getAdministraciones).toHaveBeenCalledTimes(2));
  });

  it("no borra si no se confirma", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { user } = renderConQuery(<Historial medicamentoId={UUID} />);
    await screen.findByText("fiebre");
    const fila = screen.getByText("fiebre").closest("div.rounded-lg")!;
    await user.click(within(fila as HTMLElement).getByRole("button"));
    expect(deleteAdministracion).not.toHaveBeenCalled();
  });
});
