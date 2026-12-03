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

Next.js 15 (App Router) · React 19 · Prisma 7 con `@prisma/adapter-pg` ·
PostgreSQL 16 (docker-compose) · zod 4 · react-hook-form +
`@hookform/resolvers` 5 · TanStack Query/Table · Tailwind 4 · componentes
estilo shadcn en `src/components/ui` · SDK v2 de MCP
(`@modelcontextprotocol/server`) · date-fns.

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
  middleware.ts      Basic Auth de la web (excluye /api)
prisma/              schema y migraciones
```

- Lógica nueva de datos → `src/lib/services/`; las rutas, acciones y
  herramientas solo validan, llaman al servicio y formatean.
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

## Comprobaciones

No hay tests automáticos todavía (ver Pendiente). Antes de cada commit:

```bash
npx tsc --noEmit
npx eslint src            # "npm run lint" usa next lint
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

## Pendiente

- **Tests con Vitest** (siguiente tarea acordada). Prioridad:
  1. `lib/similitud.ts`. Casos ya verificados a mano que deben quedar como
     tests: probable → "Ibuprofeno 600" / "Ibuprofeno 600 mg 20
     comprimidos", "ibuprofeno cinfa 600mg EFG", "Ibuprufeno 600",
     "Paracetamol 1g" / "Paracetamol 1000 mg", "Vitamina D3 1000 UI" /
     "vitamina d3", "Omeprazol 20" / "Omeprazol Normon 20 mg 28 cápsulas",
     "Paracet" / "Paracetamol"; posible → "Ibuprofeno 400" / "Ibuprofeno
     600 mg", "Espidifen" (pa ibuprofeno) / "Dalsy" (pa ibuprofeno),
     "Nolotil" (pa metamizol) / "Metamizol 575 x20"; nada → "Vitamina D" /
     "Vitamina C", "Vitamina B12" / "Vitamina B1", "Frenadol Complex" /
     "Frenadol Junior", "Espidifen 400" (pa ibuprofeno) / "Ibuprofeno 600
     mg", "Paracetamol" / "Ibuprofeno".
  2. `lib/cima/` (lógica pura). Casos verificados a mano: `712729`,
     `712729.1`, `C.N. 712729-1`, `8470007127291`, `08470007127291`,
     `(01)08470007127291(17)271231(10)L123(21)ABC`, DataMatrix en bruto
     con `]d2` y GS o `<GS>`, `0105012345678900712712729<GS>17270100`
     (C.N. en el AI 712, día 00 = fin de mes), Digital Link → C.N.
     712729; errores: `712729.6` (control), `8470007127292`,
     `1234567890128` (no es 847000), `51347`. `nombreComercial`:
     "IBUPROFENO CINFA 600 mg COMPRIMIDOS RECUBIERTOS CON PELICULA EFG" →
     "Ibuprofeno Cinfa 600 mg"; "DALSY 20 mg/ml SUSPENSION ORAL" →
     "Dalsy 20 mg/ml". `envaseDePresentacion`: ", 40 comprimidos" → 40
     comprimidos; ", 1 frasco de 150 ml" → 150 ml; ", 1 pluma precargada
     de 1,5 ml" → 1 unidades.
  3. Esquemas MCP (`lib/mcp/schemas.ts`) y de la app (`lib/types.ts`).
  4. Servicios contra una base de datos de prueba.
- La rejilla de la ficha de medicamento (`lg:grid-cols-[1fr,400px]` en
  `app/medicamentos/[id]/page.tsx`) no se aplica en Tailwind 4 (pide
  `[1fr_400px]`): la ficha, el historial y la tarjeta de CIMA salen en
  una columna. Preexistente; corregir si el usuario lo quiere.
- `npm audit` marca vulnerabilidades en dependencias de Next y Prisma
  (no introducidas por el trabajo del MCP); revisar al actualizar.
- Ramas remotas antiguas con nombre autogenerado (`ccr-…`,
  `copilot/…`): ya integradas o abandonadas; borrarlas si el usuario lo
  confirma.
