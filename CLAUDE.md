# CLAUDE.md

Contexto y convenciones para trabajar en este proyecto desde cualquier chat
(PC, web o móvil). **Léelo entero antes de empezar** y mantenlo al día: si
una tarea cambia una convención, añade una decisión o deja algo pendiente,
actualiza este fichero en el mismo trabajo. El README es la documentación
para usar la app (puesta en marcha, API REST, MCP); este fichero es para
desarrollarla.

## Qué es

"Mis medicamentos": gestor personal del botiquín doméstico (medicamentos,
caducidades, stock e historial de tomas). Proyecto personal en fase
temprana. Tres formas de acceso a los mismos datos:

- Interfaz web (Server Actions), protegida con HTTP Basic Auth.
- API REST en `/api/*`, protegida con API key.
- Servidor MCP en `/api/mcp`, con la misma API key, pensado también para
  **modelos locales pequeños**.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · Prisma 7 con `@prisma/adapter-pg` ·
PostgreSQL 16 (docker-compose) · zod 4 · react-hook-form +
`@hookform/resolvers` 5 · TanStack Query/Table · Tailwind 4 · componentes
estilo shadcn en `src/components/ui` · SDK v2 de MCP
(`@modelcontextprotocol/server`) · date-fns.

Next 16 cambia cosas que el conocimiento previo de Next puede dar por
supuestas; su documentación viene en `node_modules/next/dist/docs/`:

- `src/proxy.ts` (antes `middleware.ts`, función `proxy`) corre siempre en
  el runtime de Node.
- No existe `next lint`: ESLint con configuración plana nativa de
  `eslint-config-next` (`eslint.config.mjs`), `npm run lint` = `eslint src tests`.
- Turbopack es el empaquetador por defecto en `next dev` y `next build`.
- `next.config.mjs` desactiva el `AGENTS.md` que genera `next dev`
  (`agentRules: false`, `experimental.agentUpgrade: false`): las
  convenciones están aquí.
- Las reglas de React de `eslint-config-next` 16 avisan de librerías que
  React Compiler no puede memoizar: usa `useWatch` en lugar de `watch()` de
  react-hook-form; `useReactTable` lleva un `eslint-disable` justificado
  (no usamos React Compiler).

## Idioma

Todo en **español**: interfaz, mensajes de error, descripciones de
herramientas MCP, comentarios, commits, README y este fichero. Los
identificadores siguen el estilo existente (español: `medicamento`,
`toma`, `listParecidos`…).

## Arquitectura

```
src/
  app/               páginas y rutas API (app/api/**/route.ts)
  app/api/mcp/       servidor MCP (createMcpHandler)
  actions/           Server Actions de la web (llaman a services)
  lib/services/      ÚNICA capa que usa Prisma; la comparten web, REST y MCP
                     (cima.ts: cliente HTTP de CIMA, no usa Prisma)
  lib/cima/          lógica pura de CIMA: codigos.ts (C.N./EAN/DataMatrix),
                     ficha.ts (respuesta → ficha + sugerencia), texto.ts
  lib/mcp/           server.ts (instrucciones), tools/, schemas.ts, results.ts
  lib/similitud.ts   detección de medicamentos parecidos (lógica pura)
  lib/types.ts       esquemas zod de la app + z.config(z.locales.es())
  lib/api-auth.ts    validateApiKey (X-API-Key o Authorization: Bearer)
  lib/api-utils.ts   jsonError, validationError, handleApiError (Prisma→HTTP)
  proxy.ts           Basic Auth de la web (excluye /api)
prisma/              schema y migraciones
tests/               Vitest (ver "Tests")
```

- Lógica nueva de datos → `src/lib/services/`; las rutas, acciones y
  herramientas solo validan, llaman al servicio y formatean.
- Tailwind 4: en los valores arbitrarios los espacios se escriben con `_`,
  no con comas (`lg:grid-cols-[minmax(0,1fr)_400px]`); una clase mal
  escrita no da error, simplemente no se genera.
- API REST: errores `{ error, details? }` con 400/401/404/500. PATCH es
  parcial y estricto; PUT reemplaza.
- `fecha_caducidad` es una columna DATE: Prisma la maneja como medianoche
  UTC; compárala con `new Date("AAAA-MM-DD")` (ver `hoyISO()` en
  services). Las tomas son instantes; sin zona horaria se interpretan en la
  del servidor (variable `TZ`).

## CIMA (AEMPS)

API REST pública de la AEMPS, sin clave (`https://cima.aemps.es/cima/rest`;
doc: `https://sede.aemps.gob.es/docs/CIMA-REST-API_1_19.pdf`). Decisiones
acordadas con el usuario:

- Integrada en las tres vías: web (buscador en el formulario + tarjeta en
  la ficha), REST (`/api/cima`, `/api/cima/prospecto`) y MCP
  (`consultar_cima`, `buscar_en_cima`, `leer_prospecto`).
- Cada medicamento guarda `cn` (siempre 6 dígitos) y `nregistro`,
  opcionales. Mismo C.N. o nº de registro = parecido `probable`.
- El prospecto se **enlaza**, no se descarga. Se cachea 1 h (fetch de Next).
- Códigos "lo más versátiles posible": C.N. con o sin dígito de control
  y prefijo, EAN-13 (847000 + C.N. + control), GTIN-14, DataMatrix GS1
  (paréntesis, bruto con o sin GS, prefijo `]d2`, C.N. en el AI 712) y
  GS1 Digital Link. Todo en `leerCodigo()`; los esquemas usan
  `codigoNacional()` de `lib/types.ts`. El dígito de control del C.N. es
  el del EAN-13 completo; si no cuadra se rechaza (no se consulta otro
  medicamento por una errata).
- Comportamiento de la API de CIMA que hay que conocer: responde 204 si no
  existe; `docSegmentado` responde 200 con `{ error }` si no hay
  secciones; la búsqueda `nombre=` es una subcadena literal (por eso
  `buscarEnCima` pide la palabra más larga y filtra el resto aquí, con
  números enteros); la búsqueda no trae presentaciones.
- Las herramientas MCP de CIMA solo leen (`openWorldHint: true`); para
  guardar, el modelo usa `crear_medicamento` con `datos_para_crear`.

## Servidor MCP: criterios de diseño

Estos criterios se acordaron con el usuario; respétalos en herramientas
nuevas.

- **Validación estricta para modelos pequeños**: `parametros()` (objeto
  estricto que dice qué parámetros sobran y cuáles valen), enums cerrados
  para `categoria`/`unidad`, sin coerción de tipos, piezas como fábricas
  (`idMedicamento()`, `fechaDia()`…). Cada campo lleva `.describe()` en
  español y los mensajes de error dicen cómo corregir la llamada.
- **Salidas** en JSON compacto (`ok()`, `toolError()` de `results.ts`), sin
  campos internos, fechas con desfase horario. Si no hay resultados, un
  `mensaje` que lo diga.
- En MCP el stock se llama `stock` (en REST y BD, `cantidad`) para no
  confundirlo con la `cantidad` de una toma.
- **Sin herramientas de borrado.** Retirar = ocultar (`activo: false`).
- **Acciones delicadas en dos pasos** con `confirmar: true` tras preguntar
  al usuario: `retirar_caducados` (lista; con confirmar pone stock 0 y
  oculta) y `registrar_toma` cuando hay medicamentos parecidos.
- **Medicamentos parecidos** (`similitud.ts` + `listParecidos`): nivel
  `probable` (el nombre coincide y la dosis no se contradice) o `posible`
  (nombre con distinta dosis, o solo el mismo principio activo). Marca
  distinta y dosis distinta no cuenta. Ambos niveles bloquean
  `registrar_toma`; `crear_medicamento` y `ver_medicamento` avisan;
  `buscar_medicamentos` los da como `sugerencias` (solo en MCP; la
  búsqueda de web/REST no cambia).
- Otras decisiones: `proximos_a_caducar` no incluye caducados;
  `ver_medicamento` devuelve el historial completo; las instrucciones del
  servidor (`lib/mcp/server.ts`) resumen estas reglas para el modelo y
  deben actualizarse si cambian.

## zod 4

- Mensajes por defecto en español, globales (`z.config(z.locales.es())` en
  `lib/types.ts`).
- Usa `error` (no `message`, `errorMap` ni `invalid_type_error`),
  `z.strictObject`, `z.iso.date()`, `z.uuid()`, `z.flattenError()`.
- Formularios: `useForm<z.input<…>, unknown, z.output<…>>` (en zod 4 el
  input de `z.coerce` es `unknown`).

## Forma de trabajar

- **Ramas con nombre descriptivo según su propósito**, nunca nombres
  autogenerados: `tipo/descripcion-corta-en-kebab`, p. ej.
  `feat/tests-vitest`, `fix/stock-negativo`, `docs/claude-md`.
  Tipos: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`.
- **Commits separados por propósito**, estilo Conventional Commits en
  español (`feat(mcp): …`, `fix(api): …`, `docs: …`), con un cuerpo que
  explique el porqué. Cada commit debe compilar.
- Integración en `main` solo cuando el usuario lo pida. Si `gh` está
  autenticado, mediante PR; si no, `git merge --no-ff` de la rama en
  `main` y push.
- Si una decisión es del usuario o la petición es ambigua (sobre todo con
  datos o acciones destructivas), pregunta antes. Él prefiere que se le
  pregunte a que se asuma.
- Documenta en el mismo trabajo: README (uso) y este fichero (desarrollo).
- En el PC Windows del usuario git no tiene identidad configurada; los
  commits se han hecho con
  `git -c user.name=Claude -c user.email=noreply@anthropic.com commit …`
  (igual que los de la sesión móvil). No cambies su configuración global.

## Tests

Vitest 5 (`vitest.config.mts`, alias `@` → `src`, `TZ=Europe/Madrid` fijo
para que las horas sean deterministas). Tres proyectos:

| Proyecto | Ficheros | Qué cubre |
|---|---|---|
| `unit` (node) | `tests/unit/*.test.ts` | `similitud`, esquemas de `types.ts` y `mcp/schemas.ts`, `mcp/results.ts`, `api-auth`, `api-utils`, `proxy`, Server Actions y rutas REST con los servicios simulados (`vi.mock`); `lib/cima/*` (códigos, ficha, texto) y el cliente, las rutas y las acciones de CIMA con CIMA simulada. |
| `ui` (jsdom) | `tests/ui/*.test.tsx` | Componentes, páginas, hooks y proveedor, con las Server Actions y `next/navigation` simulados. |
| `db` (node) | `tests/db/*.test.ts` | Servicios, API REST de extremo a extremo y servidor MCP (llamadas JSON-RPC a la ruta `/api/mcp`) contra PostgreSQL. |

- `npm test` (todo), `npm run test:unit` (unit + ui, sin Docker),
  `npm run test:db`, `npm run test:watch`.
- Proyecto `db`: `tests/setup/db-global.ts` arranca `postgres:16-alpine` en
  Docker (puerto 55433) y aplica las migraciones, salvo que exista
  `TEST_DATABASE_URL`; **nunca usa `DATABASE_URL`**. `tests/setup/db.ts`
  vacía las tablas antes de cada test; los ficheros se ejecutan de uno en
  uno.
- Ayudas en `tests/helpers/`: `datos.ts` (objetos de ejemplo, errores de
  Prisma), `api.ts` (peticiones a los handlers), `db.ts` (insertar datos,
  `dia(n)` relativo a hoy), `mcp.ts` (`ok()`/`error()` para llamar a una
  herramienta), `ui.tsx` (`renderConQuery`, `fijarAhora`), `cima.ts`
  (CIMA simulada: `simularCima()` sustituye `fetch` con datos de ejemplo
  y se comporta como la API real: 204, `{ error }` sin secciones, búsqueda
  por subcadena sin presentaciones; `urlsPedidas()` para comprobar las
  consultas).
- Los tests **nunca llaman a la CIMA real**: usa `simularCima()` (y
  `vi.unstubAllGlobals()` en `afterEach`). Si CIMA cambia de
  comportamiento, actualiza la simulación y la sección "CIMA (AEMPS)".
- Fechas: en `db` usa días relativos (`dia(n)`) o pasa `hoy` a los
  servicios que lo admiten; en `ui`, `fijarAhora()` (solo falsea `Date`).
  En jsdom, los `<input type="date">` se rellenan con `fireEvent.change`.
- CI: `.github/workflows/ci.yml` (push a `main` y PR) ejecuta `tsc`,
  `eslint src tests`, `npm test` y `next build` en Node 24. Si añades una
  comprobación aquí, añádela también allí.
- Funcionalidad nueva → tests en el proyecto que corresponda. Los casos de
  `similitud` verificados con el usuario están en
  `tests/unit/similitud.test.ts`: añade ahí los nuevos.

## Comprobaciones

Antes de cada commit:

```bash
npm test                  # o test:unit si no hay Docker
npx tsc --noEmit
npx eslint src tests      # = npm run lint
npx prettier@3 --write <ficheros nuevos o tocados>   # no hay config; no reformatees ficheros ajenos al cambio
npx next build            # antes de integrar en main
```

Prueba de extremo a extremo con una base de datos desechable (no toca el
volumen de docker-compose):

```bash
docker run --rm -d --name mcp-test-db -p 55432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=mismedicamentos postgres:16-alpine
export DATABASE_URL=postgresql://postgres:postgres@localhost:55432/mismedicamentos
npx prisma migrate deploy
API_KEY=testkey npx next dev -p 3107

# llamada MCP (protocolo 2025; la respuesta llega como evento SSE)
curl -s -X POST localhost:3107/api/mcp -H "X-API-Key: testkey" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"buscar_medicamentos","arguments":{}}}'

docker stop mcp-test-db   # al terminar
```

Para el protocolo 2026-07-28 usa el cliente oficial
`@modelcontextprotocol/client` con
`versionNegotiation: { mode: { pin: "2026-07-28" } }`.

## Dependencias

- `npm audit` debe dar 0 vulnerabilidades. Revísalo al tocar
  dependencias; prefiere `npm audit fix` sin `--force` (no cambia de
  versión mayor).
- `prisma`, `@prisma/client` y `@prisma/adapter-pg` van **siempre en la
  misma versión** (`npm audit fix` puede subir solo el CLI); después,
  `npx prisma generate`.
- `overrides` en `package.json`: `effect` dentro de `@prisma/config`, que
  fija la 3.20.0 (vulnerable); se fuerza una versión corregida de la misma
  serie. Al actualizar Prisma, comprueba con `npm ls effect` si sigue
  haciendo falta y quítalo si no. (El de `postcss` en Next 15 se quitó al
  pasar a Next 16, que ya trae una versión corregida.)

## Pendiente

- Nada por ahora.
