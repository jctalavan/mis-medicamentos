import { afterAll, beforeEach, inject } from "vitest";

// Antes de que ningún test importe src/lib/prisma.ts (que lee DATABASE_URL
// al cargarse): apunta a la base de datos de pruebas preparada en
// db-global.ts. Por eso prisma se importa de forma dinámica.
process.env.DATABASE_URL = inject("databaseUrl");
process.env.API_KEY = "clave-de-test";

const { prisma } = await import("@/lib/prisma");

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    "TRUNCATE administraciones, medicamentos CASCADE",
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});
