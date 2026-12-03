import { execFileSync } from "node:child_process";
import { setTimeout as esperar } from "node:timers/promises";
import { Client } from "pg";
import type { TestProject } from "vitest/node";

// Prepara la base de datos de los tests de integración (proyecto "db").
//
// - Si existe TEST_DATABASE_URL, se usa esa base de datos (¡se vacía en cada
//   test!).
// - Si no, se arranca un PostgreSQL desechable en Docker y se para al
//   terminar. Nunca se usa DATABASE_URL, para no tocar los datos reales.
//
// En ambos casos se aplican las migraciones con `prisma migrate deploy`.

const CONTENEDOR = "mis-medicamentos-test-db";
const PUERTO = 55433;

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: "pipe" });
}

async function esperarConexion(url: string) {
  const limite = Date.now() + 60_000;
  for (;;) {
    const client = new Client({ connectionString: url });
    try {
      await client.connect();
      await client.query("SELECT 1");
      return;
    } catch (error) {
      if (Date.now() > limite) throw error;
      await esperar(500);
    } finally {
      await client.end().catch(() => {});
    }
  }
}

export default async function setup(project: TestProject) {
  let url = process.env.TEST_DATABASE_URL;
  let arrancado = false;

  if (!url) {
    url = `postgresql://postgres:postgres@localhost:${PUERTO}/mismedicamentos_test`;
    // Por si quedó uno de una ejecución interrumpida
    try {
      docker("rm", "-f", CONTENEDOR);
    } catch {
      // no existía
    }
    try {
      docker(
        "run",
        "--rm",
        "-d",
        "--name",
        CONTENEDOR,
        "-p",
        `${PUERTO}:5432`,
        "-e",
        "POSTGRES_PASSWORD=postgres",
        "-e",
        "POSTGRES_DB=mismedicamentos_test",
        "postgres:16-alpine",
      );
    } catch (error) {
      throw new Error(
        "No se pudo arrancar PostgreSQL en Docker para los tests de integración. " +
          "Arranca Docker o define TEST_DATABASE_URL con una base de datos desechable.",
        { cause: error },
      );
    }
    arrancado = true;
  }

  await esperarConexion(url);
  // El CLI de Prisma con node directamente (npx necesitaría una shell en
  // Windows).
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" },
  );

  project.provide("databaseUrl", url);

  return () => {
    if (arrancado) docker("stop", CONTENEDOR);
  };
}
