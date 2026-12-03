import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Zona horaria fija para que las fechas de las tomas (instantes) y su
// formato con desfase sean deterministas en cualquier máquina. Se fija aquí,
// antes de arrancar los procesos de los tests, que la heredan.
process.env.TZ = "Europe/Madrid";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    projects: [
      {
        // Lógica pura y rutas con los servicios simulados: sin base de datos.
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
        },
      },
      {
        // Componentes, páginas y hooks de la interfaz web.
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["tests/ui/**/*.test.tsx"],
          setupFiles: ["tests/setup/ui.ts"],
        },
      },
      {
        // Servicios, API REST y servidor MCP contra PostgreSQL real.
        extends: true,
        test: {
          name: "db",
          environment: "node",
          include: ["tests/db/**/*.test.ts"],
          globalSetup: ["tests/setup/db-global.ts"],
          setupFiles: ["tests/setup/db.ts"],
          // Comparten base de datos: un fichero cada vez.
          fileParallelism: false,
          hookTimeout: 30_000,
        },
      },
    ],
  },
});
