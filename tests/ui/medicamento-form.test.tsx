import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MedicamentoForm } from "@/components/medicamentos/medicamento-form";
import { medicamento } from "../helpers/datos";

function formulario(
  props: Partial<Parameters<typeof MedicamentoForm>[0]> = {},
) {
  const onSubmit = vi.fn();
  const utils = render(<MedicamentoForm onSubmit={onSubmit} {...props} />);
  return { onSubmit, user: userEvent.setup(), ...utils };
}

const campo = (nombre: RegExp) => screen.getByLabelText(nombre);

describe("MedicamentoForm", () => {
  it("en alta empieza vacío con los valores por defecto", () => {
    formulario();
    expect(campo(/^Nombre/)).toHaveValue("");
    expect(campo(/^Cantidad/)).toHaveValue(1);
    expect(screen.getAllByRole("combobox")[1]).toHaveTextContent("Comprimidos");
    expect(
      screen.getByRole("button", { name: "Crear medicamento" }),
    ).toBeInTheDocument();
  });

  it("exige el nombre y no envía nada", async () => {
    const { user, onSubmit } = formulario();
    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    expect(
      await screen.findByText("El nombre es obligatorio"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("no admite cantidades negativas", async () => {
    const { user, onSubmit, container } = formulario();
    await user.type(campo(/^Nombre/), "Ibuprofeno");
    await user.clear(campo(/^Cantidad/));
    await user.type(campo(/^Cantidad/), "-1");

    // El navegador lo impide antes (min="0")…
    expect(campo(/^Cantidad/)).toBeInvalid();
    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    expect(onSubmit).not.toHaveBeenCalled();

    // …y, si se salta, también el esquema
    fireEvent.submit(container.querySelector("form")!);
    expect(
      await screen.findByText("La cantidad no puede ser negativa"),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("envía los datos validados, con la cantidad como número", async () => {
    const { user, onSubmit } = formulario();
    await user.type(campo(/^Nombre/), "Ibuprofeno 600");
    await user.type(campo(/^Principio activo/), "ibuprofeno");
    await user.type(campo(/^Fecha de caducidad/), "2027-06-30");
    await user.clear(campo(/^Cantidad/));
    await user.type(campo(/^Cantidad/), "20");
    await user.type(campo(/^Dosis/), "1 cada 8 horas");
    await user.type(campo(/^Indicaciones/), "dolor");
    await user.type(campo(/^Notas/), "cajón");

    // Selects de Radix
    const [categoria, unidad] = screen.getAllByRole("combobox");
    await user.click(categoria);
    await user.click(await screen.findByRole("option", { name: "Analgésico" }));
    await user.click(unidad);
    await user.click(await screen.findByRole("option", { name: "Sobres" }));

    await user.click(screen.getByRole("button", { name: "Crear medicamento" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      nombre: "Ibuprofeno 600",
      principio_activo: "ibuprofeno",
      categoria: "analgesico",
      fecha_caducidad: "2027-06-30",
      cantidad: 20,
      unidad: "sobres",
      dosis: "1 cada 8 horas",
      indicaciones: "dolor",
      notas: "cajón",
      cn: "",
      nregistro: "",
    });
  });

  it("en edición rellena los campos con el medicamento", () => {
    formulario({ defaultValues: medicamento() });
    expect(campo(/^Nombre/)).toHaveValue("Ibuprofeno 600 mg");
    expect(campo(/^Principio activo/)).toHaveValue("ibuprofeno");
    expect(campo(/^Fecha de caducidad/)).toHaveValue("2027-06-30");
    expect(campo(/^Cantidad/)).toHaveValue(20);
    expect(campo(/^Dosis/)).toHaveValue("1 cada 8 horas");
    expect(campo(/^Notas/)).toHaveValue("");
    expect(screen.getAllByRole("combobox")[0]).toHaveTextContent(
      "Antiinflamatorio",
    );
    expect(
      screen.getByRole("button", { name: "Guardar cambios" }),
    ).toBeInTheDocument();
  });

  it("actualiza el stock si cambia fuera del formulario (tomas)", () => {
    const { rerender, onSubmit } = formulario({
      defaultValues: medicamento({ cantidad: 20 }),
    });
    rerender(
      <MedicamentoForm
        defaultValues={medicamento({ cantidad: 18 })}
        onSubmit={onSubmit}
      />,
    );
    expect(campo(/^Cantidad/)).toHaveValue(18);
  });

  it("desactiva el botón mientras se guarda", () => {
    formulario({ isSubmitting: true });
    expect(
      screen.getByRole("button", { name: "Crear medicamento" }),
    ).toBeDisabled();
  });
});
