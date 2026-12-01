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
| `API_KEY` | Clave para la API REST (`/api/*`). Sin ella la API responde 500. |
| `APP_USER`, `APP_PASSWORD` | HTTP Basic Auth de la interfaz web. Obligatorias en producción (sin ellas la web responde 500); en desarrollo, si faltan, la web queda abierta. |

## Estructura

- `src/app/` páginas (App Router) y rutas de la API en `src/app/api/`.
- `src/actions/` Server Actions que usa la interfaz web.
- `src/lib/services/` lógica de datos compartida por las Server Actions y la API.
- `src/lib/types.ts` esquemas Zod de validación.
- `src/middleware.ts` autenticación de la interfaz web.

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
