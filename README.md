# Mis medicamentos

Gestor del botiquín doméstico: medicamentos, caducidades, stock e historial
de tomas. Next.js 15 + Prisma 7 + PostgreSQL.

## Puesta en marcha (desarrollo)

```bash
cp .env.example .env          # y rellena API_KEY (openssl rand -hex 32)
docker compose up -d          # PostgreSQL en localhost:5432
npm install
npx prisma migrate deploy     # crea/actualiza las tablas
npm run dev                   # http://localhost:3000
```

## Variables de entorno

| Variable | Uso |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `API_KEY` | Clave para la API REST y el servidor MCP (`/api/*`). Sin ella responden 500. |
| `TZ` | Opcional. Zona horaria del servidor (p. ej. `Europe/Madrid`); afecta a cómo el servidor MCP interpreta y muestra las horas de las tomas. |
| `APP_USER`, `APP_PASSWORD` | HTTP Basic Auth de la interfaz web. Obligatorias en producción (sin ellas la web responde 500); en desarrollo, si faltan, la web queda abierta. |

## Estructura

- `src/app/` páginas (App Router) y rutas de la API en `src/app/api/`.
- `src/actions/` Server Actions que usa la interfaz web.
- `src/lib/services/` lógica de datos compartida por las Server Actions, la API y el servidor MCP.
- `src/lib/mcp/` servidor MCP: herramientas (`tools/`) y esquemas Zod propios.
- `src/lib/types.ts` esquemas Zod de validación.
- `src/middleware.ts` autenticación de la interfaz web.
- `tests/` tests automáticos (Vitest).

## Tests

```bash
npm test               # todos (necesita Docker para los de base de datos)
npm run test:unit      # sin base de datos: lógica, API con servicios simulados e interfaz
npm run test:db        # servicios, API REST y servidor MCP contra PostgreSQL
npm run test:watch     # modo observador
```

Los tests de base de datos arrancan un PostgreSQL desechable en Docker
(contenedor `mis-medicamentos-test-db`, puerto 55433), aplican las
migraciones y lo paran al terminar; nunca usan `DATABASE_URL`. Para usar
otra base de datos de pruebas, define `TEST_DATABASE_URL` (se vacía en cada
test).

GitHub Actions (`.github/workflows/ci.yml`) ejecuta en cada push a `main` y
en cada PR la comprobación de tipos, ESLint, todos los tests y el build.

## API REST

Todas las rutas requieren la API key en una de estas cabeceras:

```
X-API-Key: <API_KEY>
Authorization: Bearer <API_KEY>
```

Las respuestas son JSON. Los errores tienen la forma
`{ "error": "mensaje", "details"?: {...} }` con estos códigos: 400 (datos
inválidos o id que no es UUID), 401 (API key), 404 (no existe), 500.

### Medicamentos

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/medicamentos` | Lista. Query: `search`, `categoria`, `mostrarCaducados=true`, `mostrarOcultos=true` (por defecto se excluyen caducados y ocultos). |
| POST | `/api/medicamentos` | Crea. Body: ver campos abajo; `nombre` es obligatorio. |
| GET | `/api/medicamentos/{id}` | Detalle. |
| PATCH | `/api/medicamentos/{id}` | **Actualización parcial**: solo cambia los campos enviados. `""` o `null` borran un texto opcional; `null` borra la caducidad. Rechaza campos desconocidos. |
| PUT | `/api/medicamentos/{id}` | Reemplazo completo: los campos opcionales no enviados quedan vacíos. |
| PATCH | `/api/medicamentos/{id}/toggle` | Body `{ "activo": boolean }`. Mostrar/ocultar. |
| DELETE | `/api/medicamentos/{id}` | Borra el medicamento y su historial. |

Campos: `nombre`, `principio_activo`, `categoria`, `fecha_caducidad`
(`AAAA-MM-DD`), `cantidad` (entero ≥ 0, stock), `unidad`, `dosis`,
`indicaciones`, `notas` y, solo en PATCH, `activo`.

Categorías y unidades sugeridas: ver `CATEGORIAS` y `UNIDADES` en
`src/lib/types.ts`.

### Administraciones (tomas)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/administraciones?medicamento_id={id}` | Historial de un medicamento, más reciente primero. |
| POST | `/api/administraciones` | Registra una toma (ver abajo). |
| DELETE | `/api/administraciones/{id}` | Borra la toma y devuelve al stock lo que se descontó. |

Body de `POST /api/administraciones`:

```json
{
  "medicamento_id": "uuid",
  "fecha": "2026-12-01T09:00",
  "cantidad": 1,
  "descontar_stock": true,
  "notas": "opcional"
}
```

`cantidad` (por defecto 1) son las unidades tomadas. Si `descontar_stock`
(por defecto `true`), se restan del stock sin bajar de 0; lo realmente
descontado queda en `stock_descontado`. La respuesta incluye
`medicamento.cantidad` con el stock resultante.

### Ejemplo

```bash
curl -H "X-API-Key: $API_KEY" "http://localhost:3000/api/medicamentos?search=ibu"

curl -X POST -H "X-API-Key: $API_KEY" -H "Content-Type: application/json" \
  -d '{"medicamento_id":"…","fecha":"2026-12-01T09:00"}' \
  http://localhost:3000/api/administraciones
```

## Servidor MCP

La app expone un servidor [MCP](https://modelcontextprotocol.io) en
`/api/mcp` para que un asistente (Claude, un modelo local…) consulte y
actualice el botiquín.

- **Implementación:** SDK v2 de MCP (`@modelcontextprotocol/server`) con
  `createMcpHandler`, en `src/app/api/mcp/route.ts`.
- **Transporte:** Streamable HTTP sin estado; cada petición crea su propio
  servidor. Admite clientes con la revisión 2026-07-28 del protocolo y
  también con las de 2025 (modo sin sesiones: `GET` y `DELETE` devuelven
  405).
- **Autenticación:** la misma `API_KEY` que la API REST, en `X-API-Key` o
  `Authorization: Bearer`. No hay OAuth.

### Herramientas

| Herramienta | Qué hace |
|---|---|
| `buscar_medicamentos` | Lista medicamentos por parte del nombre y/o categoría. Por defecto sin caducados ni ocultos. Con `texto`, añade `sugerencias` aproximadas (ver abajo). Sirve para obtener el `id` que piden las demás. |
| `ver_medicamento` | Ficha completa de un medicamento, todo su historial de tomas y los demás medicamentos parecidos. |
| `crear_medicamento` | Crea un medicamento (`nombre` obligatorio). Si ya hay otros parecidos, los lista todos en un aviso. |
| `actualizar_medicamento` | Actualización parcial, como el `PATCH`: solo cambia lo enviado, `null` borra, `activo: false` oculta. |
| `registrar_toma` | Apunta una toma (fecha por defecto: ahora) y descuenta stock. Devuelve el stock restante. Pide confirmación si hay otros parecidos (ver abajo). |
| `historial_tomas` | Tomas de un medicamento o de todos, con `desde`/`hasta` (AAAA-MM-DD) y `limite`. |
| `proximos_a_caducar` | Los que caducan en los próximos `dias` (30 por defecto), con `dias_restantes`. No incluye los ya caducados. |
| `retirar_caducados` | Caducados que aún tienen stock: los lista y, con `confirmar: true`, pone su stock a 0 y los oculta (ver abajo). |

No hay herramientas de borrado: para retirar un medicamento se oculta
(`activo: false`); borrar sigue siendo posible desde la web o la API REST.

**Medicamentos parecidos.** Es normal tener dos cajas del mismo
medicamento, o el mismo apuntado de formas distintas ("Ibuprofeno 600",
"ibuprufeno cinfa 600 mg 20 comprimidos", "Espidifen" con principio activo
ibuprofeno). `src/lib/similitud.ts` compara los nombres:

- **Qué ignora:** mayúsculas, tildes, el tamaño del envase ("20
  comprimidos", "x20"), la forma de presentación y los laboratorios de
  genéricos (Cinfa, Normon, EFG…).
- **Erratas:** las tolera palabra a palabra.
- **Dosis:** la entiende ("1 g" = "1000 mg").
- **Principio activo:** también lo compara.

Resultado:

- **probable:** el nombre coincide y la dosis no se contradice.
- **posible:** el nombre coincide pero con distinta dosis ("Ibuprofeno 400"
  frente a "Ibuprofeno 600"), o solo coincide el principio activo (marca
  frente a genérico).
- Marca distinta y dosis distinta no cuenta como parecido. Tampoco
  variantes como "Vitamina C"/"Vitamina D" o "Frenadol Complex"/"Frenadol
  Junior".

Para no descontar del medicamento equivocado, `registrar_toma` no registra
nada si hay otros medicamentos *activos* parecidos. Devuelve el elegido y
los candidatos, con su nivel y el motivo. El modelo debe preguntar al
usuario y repetir la llamada con el `medicamento_id` elegido y
`confirmar: true`. `crear_medicamento` y `ver_medicamento` avisan de los
parecidos.

`buscar_medicamentos` usa la misma comparación para las `sugerencias`. Ahí
aparecen los que no contienen el texto literal pero podrían ser lo
buscado: "ibuprufeno", "paracetamol 1000" para "Paracetamol 1g",
"ibuprofeno" para "Espidifen". La búsqueda de la web y de la API REST no
cambia.

**Retirar caducados.** `retirar_caducados` funciona en dos pasos. Sin
`confirmar` solo lista los caducados con stock (ocultos o no) y no cambia
nada. Con `confirmar: true` pone su stock a 0 y los oculta: todos los de
la lista o solo los `ids` indicados. No borra nada, así que el historial
de tomas se conserva, y devuelve cuánto stock se ha retirado de cada uno.

Diferencias con la API REST, pensadas para modelos pequeños:

- El stock del medicamento se llama `stock` (en REST, `cantidad`), para no
  confundirlo con la `cantidad` de una toma. En `actualizar_medicamento`,
  `stock` es el total nuevo, no un incremento.
- Validación estricta: se rechazan parámetros desconocidos, `categoria` y
  `unidad` solo admiten los valores de `CATEGORIAS`/`UNIDADES`, no se
  convierten tipos (`"5"` no vale por `5`, ni `"true"` por `true`) y las
  fechas tienen que existir en el calendario. Los errores, en español,
  dicen qué campo falla y qué valores se admiten, para que el modelo
  corrija la llamada.
- Las respuestas son JSON compacto, sin campos internos. Las fechas y horas
  van en la zona horaria del servidor con su desfase
  (`2026-12-01T09:00:00+01:00`).

Las horas sin zona (`2026-12-01T09:00`) se interpretan en la zona horaria
del servidor. Si corre en un contenedor (normalmente UTC), define la
variable `TZ`, p. ej. `TZ=Europe/Madrid`.

### Conectar un cliente

URL: `http://localhost:3000/api/mcp` en desarrollo o
`https://<tu-dominio>/api/mcp` en producción. Fuera de tu red, úsalo solo
detrás de HTTPS, porque la API key viaja en una cabecera.

Claude Code:

```bash
claude mcp add --transport http mis-medicamentos http://localhost:3000/api/mcp \
  --header "X-API-Key: $API_KEY"
```

Clientes que se configuran con JSON (`mcp.json` de LM Studio, Cursor, etc.):

```json
{
  "mcpServers": {
    "mis-medicamentos": {
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer <API_KEY>" }
    }
  }
}
```

Clientes que solo admiten servidores por stdio, a través de `mcp-remote`:

```json
{
  "mcpServers": {
    "mis-medicamentos": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "http://localhost:3000/api/mcp",
        "--header", "Authorization: Bearer <API_KEY>"
      ]
    }
  }
}
```

Prueba rápida con `curl`:

```bash
curl -X POST http://localhost:3000/api/mcp \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"proximos_a_caducar","arguments":{}}}'
```

(Sin cabeceras del protocolo 2026 se atiende como cliente 2025 y la
respuesta llega como un evento SSE: `event: message` + `data: {...}`.)

Con modelos locales pequeños ayuda dar en el prompt de sistema el flujo
básico: buscar primero con `buscar_medicamentos` para obtener el `id`,
preguntar al usuario si hay varios candidatos y no usar `confirmar: true`
sin su respuesta. El servidor ya envía estas pautas en sus
`instructions`, pero no todos los clientes las pasan al modelo.
