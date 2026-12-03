import { describe, expect, it } from "vitest";
import * as rutaMedicamentos from "@/app/api/medicamentos/route";
import * as rutaMedicamento from "@/app/api/medicamentos/[id]/route";
import * as rutaToggle from "@/app/api/medicamentos/[id]/toggle/route";
import * as rutaAdministraciones from "@/app/api/administraciones/route";
import * as rutaAdministracion from "@/app/api/administraciones/[id]/route";
import { params, peticion, respuesta } from "../helpers/api";
import { crearMedicamento, dia, leerMedicamento } from "../helpers/db";

// API REST de extremo a extremo: comprueba que los errores reales de Prisma
// y PostgreSQL se traducen a los códigos HTTP documentados.

const ID_INEXISTENTE = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("API REST contra la base de datos", () => {
  it("ciclo completo: crear, leer, modificar, tomar, devolver y borrar", async () => {
    const creado = await respuesta(
      await rutaMedicamentos.POST(
        peticion("/api/medicamentos", {
          method: "POST",
          body: {
            nombre: "Ibuprofeno 600",
            cantidad: 10,
            fecha_caducidad: dia(60),
          },
        }),
      ),
    );
    expect(creado.status).toBe(201);
    const id = creado.json.id;
    expect(creado.json).toMatchObject({
      nombre: "Ibuprofeno 600",
      cantidad: 10,
      fecha_caducidad: `${dia(60)}T00:00:00.000Z`,
      activo: true,
    });

    const lista = await respuesta(
      await rutaMedicamentos.GET(peticion("/api/medicamentos?search=ibu")),
    );
    expect(lista.json.map((m: { id: string }) => m.id)).toEqual([id]);

    const parcheado = await respuesta(
      await rutaMedicamento.PATCH(
        peticion("/", { method: "PATCH", body: { notas: "cajón" } }),
        params(id),
      ),
    );
    expect(parcheado.json).toMatchObject({ notas: "cajón", cantidad: 10 });

    const toma = await respuesta(
      await rutaAdministraciones.POST(
        peticion("/api/administraciones", {
          method: "POST",
          body: { medicamento_id: id, fecha: "2026-12-01T09:00", cantidad: 3 },
        }),
      ),
    );
    expect(toma.status).toBe(201);
    expect(toma.json.medicamento.cantidad).toBe(7);

    const tomas = await respuesta(
      await rutaAdministraciones.GET(
        peticion(`/api/administraciones?medicamento_id=${id}`),
      ),
    );
    expect(tomas.json).toHaveLength(1);

    await rutaAdministracion.DELETE(
      peticion("/", { method: "DELETE" }),
      params(toma.json.id),
    );
    expect((await leerMedicamento(id)).cantidad).toBe(10);

    const oculto = await respuesta(
      await rutaToggle.PATCH(
        peticion("/", { method: "PATCH", body: { activo: false } }),
        params(id),
      ),
    );
    expect(oculto.json.activo).toBe(false);

    expect(
      (
        await rutaMedicamento.DELETE(
          peticion("/", { method: "DELETE" }),
          params(id),
        )
      ).status,
    ).toBe(200);
    expect((await rutaMedicamento.GET(peticion("/"), params(id))).status).toBe(
      404,
    );
  });

  it("PUT reemplaza y vacía los opcionales que no se envían", async () => {
    const med = await crearMedicamento({ nombre: "A", notas: "x", dosis: "y" });
    const res = await respuesta(
      await rutaMedicamento.PUT(
        peticion("/", { method: "PUT", body: { nombre: "B" } }),
        params(med.id),
      ),
    );
    expect(res.json).toMatchObject({
      nombre: "B",
      notas: null,
      dosis: null,
      cantidad: 1,
    });
  });

  it("guarda el C.N. de cualquier código de la caja y el nº de registro", async () => {
    const creado = await respuesta(
      await rutaMedicamentos.POST(
        peticion("/", {
          method: "POST",
          body: {
            nombre: "Ibuprofeno",
            cn: "8470007127291",
            nregistro: "62386",
          },
        }),
      ),
    );
    expect(creado.status).toBe(201);
    expect(creado.json).toMatchObject({ cn: "712729", nregistro: "62386" });

    const encontrado = await respuesta(
      await rutaMedicamentos.GET(peticion("/?search=712729.1")),
    );
    expect(encontrado.json.map((m: { id: string }) => m.id)).toEqual([
      creado.json.id,
    ]);

    const borrado = await respuesta(
      await rutaMedicamento.PATCH(
        peticion("/", { method: "PATCH", body: { cn: null, nregistro: "" } }),
        params(creado.json.id),
      ),
    );
    expect(borrado.json).toMatchObject({ cn: null, nregistro: null });
  });

  it("un C.N. mal escrito responde 400 con la explicación", async () => {
    const res = await respuesta(
      await rutaMedicamentos.POST(
        peticion("/", {
          method: "POST",
          body: { nombre: "Ibuprofeno", cn: "712729.2" },
        }),
      ),
    );
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.json.details)).toContain("712729.1");
  });

  it("GET con un id que no es UUID responde 400", async () => {
    expect(
      await respuesta(await rutaMedicamento.GET(peticion("/"), params("abc"))),
    ).toEqual({
      status: 400,
      json: { error: "Identificador con formato inválido (se espera un UUID)" },
    });
  });

  it("responde 404 al modificar o borrar un medicamento que no existe", async () => {
    const llamadas = [
      rutaMedicamento.PUT(
        peticion("/", { method: "PUT", body: { nombre: "X" } }),
        params(ID_INEXISTENTE),
      ),
      rutaMedicamento.PATCH(
        peticion("/", { method: "PATCH", body: { cantidad: 1 } }),
        params(ID_INEXISTENTE),
      ),
      rutaMedicamento.DELETE(
        peticion("/", { method: "DELETE" }),
        params(ID_INEXISTENTE),
      ),
      rutaToggle.PATCH(
        peticion("/", { method: "PATCH", body: { activo: true } }),
        params(ID_INEXISTENTE),
      ),
    ];
    for (const res of await Promise.all(llamadas)) {
      expect(await respuesta(res)).toEqual({
        status: 404,
        json: { error: "Medicamento no encontrado" },
      });
    }
  });

  it("responde 404 al registrar una toma de un medicamento que no existe", async () => {
    const res = await rutaAdministraciones.POST(
      peticion("/api/administraciones", {
        method: "POST",
        body: { medicamento_id: ID_INEXISTENTE, fecha: "2026-12-01T09:00" },
      }),
    );
    expect(await respuesta(res)).toEqual({
      status: 404,
      json: { error: "Medicamento no encontrado" },
    });
  });

  it("responde 404 al borrar una toma que no existe", async () => {
    const res = await rutaAdministracion.DELETE(
      peticion("/", { method: "DELETE" }),
      params(ID_INEXISTENTE),
    );
    expect(await respuesta(res)).toEqual({
      status: 404,
      json: { error: "Administración no encontrada" },
    });
  });
});
