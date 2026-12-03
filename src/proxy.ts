import { NextResponse, type NextRequest } from "next/server";

/**
 * Proxy de Next (antes "middleware"): protege la interfaz web (páginas y
 * Server Actions) con HTTP Basic Auth.
 *
 * Las Server Actions se invocan con un POST a la ruta de la página, así que
 * pasan por aquí igual que las páginas. /api/* queda excluido en `config`
 * porque usa su propia API key (src/lib/api-auth.ts).
 *
 * Variables: APP_USER y APP_PASSWORD. Si faltan:
 *   - en desarrollo se deja pasar (con aviso en consola);
 *   - en producción se bloquea todo, para no exponer la app por descuido.
 */

const REALM = 'Basic realm="Mis medicamentos", charset="UTF-8"';

// Comparación en tiempo constante con APIs web estándar (TextEncoder), sin
// depender del runtime en el que corra el proxy.
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  }
  return diff === 0;
}

function parseBasicAuth(header: string | null): [string, string] | null {
  if (!header?.startsWith("Basic ")) return null;
  try {
    const bytes = Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const sep = decoded.indexOf(":");
    if (sep === -1) return null;
    return [decoded.slice(0, sep), decoded.slice(sep + 1)];
  } catch {
    return null;
  }
}

let warned = false;

export function proxy(request: NextRequest) {
  const user = process.env.APP_USER;
  const password = process.env.APP_PASSWORD;

  if (!user || !password) {
    if (process.env.NODE_ENV !== "production") {
      if (!warned) {
        console.warn(
          "[auth] APP_USER/APP_PASSWORD no definidos: la interfaz web está sin proteger (solo se permite en desarrollo).",
        );
        warned = true;
      }
      return NextResponse.next();
    }
    return new NextResponse(
      "Autenticación no configurada: define APP_USER y APP_PASSWORD.",
      { status: 500 },
    );
  }

  const credentials = parseBasicAuth(request.headers.get("authorization"));
  // Evaluar ambas comparaciones siempre (sin cortocircuito)
  const userOk = credentials ? safeEqual(credentials[0], user) : false;
  const passOk = credentials ? safeEqual(credentials[1], password) : false;

  if (userOk && passOk) return NextResponse.next();

  return new NextResponse("Autenticación requerida", {
    status: 401,
    headers: { "WWW-Authenticate": REALM },
  });
}

export const config = {
  // Todo salvo la API (tiene su propia auth) y los estáticos de Next
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico).*)"],
};
