import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

/** Renderiza con un QueryClient propio (sin reintentos ni caché compartida). */
export function renderConQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return {
    user: userEvent.setup(),
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
    ),
  };
}

/**
 * Fija "ahora" sin tocar los temporizadores (React y Testing Library los
 * necesitan reales). A medianoche UTC los días de diferencia son exactos.
 */
export function fijarAhora(iso = "2026-06-01T00:00:00Z") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
}

/** Fecha DATE como la devuelve Prisma (medianoche UTC). */
export const fechaDb = (dia: string) => new Date(dia);
