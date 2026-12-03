import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createColumns } from "@/components/medicamentos/columns";
import { DataTable } from "@/components/medicamentos/data-table";
import type { Medicamento } from "@/lib/types";
import { medicamento, UUID } from "../helpers/datos";
import { fechaDb, fijarAhora } from "../helpers/ui";

function tabla(datos: Medicamento[]) {
  const onToggle = vi.fn();
  const onDelete = vi.fn();
  render(
    <DataTable columns={createColumns({ onToggle, onDelete })} data={datos} />,
  );
  return { onToggle, onDelete };
}

/** Fila de la tabla que contiene el texto. */
function fila(texto: string) {
  return screen.getByText(texto).closest("tr")!;
}

describe("tabla de medicamentos", () => {
  beforeEach(() => fijarAhora("2026-06-01T00:00:00Z"));
  afterEach(() => vi.useRealTimers());

  it("muestra las cabeceras", () => {
    tabla([]);
    expect(
      screen.getAllByRole("columnheader").map((th) => th.textContent),
    ).toEqual(["Nombre", "Categoría", "Caducidad", "Stock", ""]);
  });

  it("indica cuando no hay medicamentos", () => {
    tabla([]);
    expect(
      screen.getByText("No se encontraron medicamentos."),
    ).toBeInTheDocument();
  });

  it("enlaza el nombre a la ficha y muestra el principio activo", () => {
    tabla([medicamento()]);
    const enlaces = within(fila("Ibuprofeno 600 mg")).getAllByRole("link");
    expect(enlaces[0]).toHaveTextContent("Ibuprofeno 600 mg");
    expect(enlaces[0]).toHaveAttribute("href", `/medicamentos/${UUID}`);
    expect(enlaces[1]).toHaveAttribute("href", `/medicamentos/${UUID}`); // editar
    expect(screen.getByText("ibuprofeno")).toBeInTheDocument();
  });

  it("muestra la etiqueta de la categoría y el stock con su unidad", () => {
    tabla([
      medicamento({
        id: "1",
        nombre: "A",
        categoria: "vitamina",
        cantidad: 3,
        unidad: "sobres",
      }),
      medicamento({ id: "2", nombre: "B", categoria: "desconocida" }),
      medicamento({ id: "3", nombre: "C", categoria: null }),
    ]);
    expect(fila("A")).toHaveTextContent("Vitamina/Suplemento");
    expect(fila("A")).toHaveTextContent("3 sobres");
    expect(fila("B")).toHaveTextContent("desconocida");
    expect(fila("C")).toHaveTextContent("—");
  });

  it.each([
    [null, "Sin fecha"],
    ["2026-05-31", "Caducado"],
    ["2026-06-01", "0 días"],
    ["2026-06-11", "10 días"],
    ["2026-08-30", "90 días"],
    ["2026-08-31", "31/08/2026"],
  ])("caducidad %s → %s", (dia, texto) => {
    tabla([medicamento({ fecha_caducidad: dia ? fechaDb(dia) : null })]);
    expect(
      within(fila("Ibuprofeno 600 mg")).getByText(texto),
    ).toBeInTheDocument();
  });

  it("ocultar y borrar llaman a las acciones con el id", async () => {
    const user = userEvent.setup();
    const { onToggle, onDelete } = tabla([medicamento()]);
    await user.click(screen.getByTitle("Ocultar"));
    expect(onToggle).toHaveBeenCalledWith(UUID, false);

    const botones = within(fila("Ibuprofeno 600 mg")).getAllByRole("button");
    await user.click(botones.at(-1)!);
    expect(onDelete).toHaveBeenCalledWith(UUID);
  });

  it("un medicamento oculto se puede volver a mostrar", async () => {
    const user = userEvent.setup();
    const { onToggle } = tabla([medicamento({ activo: false })]);
    await user.click(screen.getByTitle("Mostrar"));
    expect(onToggle).toHaveBeenCalledWith(UUID, true);
  });
});
