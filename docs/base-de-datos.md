# Base de datos — EcoPoli

La app funciona **sin Supabase** (modo local). Este documento explica el esquema y cómo activar Supabase cuando quieras.

## Diagrama

```mermaid
erDiagram
    bins {
        uuid id PK
        geography location "Point 4326"
        float lat "generada"
        float lon "generada"
        text color "azul|verde|negro|rojo|naranja"
        text category "reciclables|organicos|no_reciclables|peligrosos|especiales"
        int capacity_l
        text condition "bueno|danado|sin_tapa"
        text fill_level "vacio|medio|lleno|desbordado"
        text litter_around "ninguna|poca|mucha"
        text photo_url
        text notes
        text recorded_by "solo admin"
        timestamptz recorded_at
        text campus_zone
        bool simulated
    }
    litter_reports {
        uuid id PK
        geography location
        text waste_type "categoría de config/tachos"
        text quantity "poca|media|mucha"
        text photo_url
        text source "recorrido|app"
        timestamptz created_at
        bool simulated
    }
    candidate_sites {
        uuid id PK
        geography location
        text description
        bool feasible
        bool simulated
    }
    classifications {
        uuid id PK
        text predicted_class
        real confidence "0..1"
        text corrected_class "null"
        text photo_url "solo si se corrige"
        geography location "null"
        timestamptz created_at
    }
    evaluations {
        uuid id PK
        timestamptz run_at
        jsonb params
        int n_recommended
        jsonb result "GeoJSON FeatureCollection"
        text notes
        bool simulated
    }
    candidate_sites ||..o{ evaluations : "entrada del modelo"
    litter_reports ||..o{ evaluations : "entrada del modelo"
    bins ||..o{ evaluations : "se compara con"
```

Las tablas no tienen claves foráneas entre sí: `evaluations` es una foto de cada corrida del modelo (DBSCAN + set covering) y guarda su resultado completo en `result`.

### Detalles

- **Ubicaciones:** `geography(Point, 4326)` con índice GIST. Las columnas `lat`/`lon` se generan solas para leerlas fácilmente desde la app. Para insertar se envía EWKT: `SRID=4326;POINT(lon lat)`.
- **Valores fijos** (`condition`, `fill_level`, …) son `text` con `CHECK`. Se guardan sin tildes ni espacios (`danado`, `sin_tapa`, `vacio`); las etiquetas en español están en `lib/data/types.ts`.
- **`simulated`:** `true` en todo dato inventado para la demo. Desde la app (rol `anon`) no se puede insertar nada con `simulated = true`.
- **`recorded_by`:** el rol `anon` no puede leer esta columna (permisos por columna). Solo se ve con `service_role` (panel de administración).
- **Correcciones del clasificador:** `anon` no tiene `UPDATE`; se usa la función `correct_classification(id, clase, foto)`, que solo permite corregir una vez y en las primeras 24 h.
- **Fotos:** bucket público `fotos` (máx. 5 MB, JPEG/PNG/WebP). La app borra el EXIF (incluido el GPS) antes de subir.

### Permisos (RLS)

| Tabla | Leer | Insertar |
|---|---|---|
| bins | todos | todos ⚠️ (MVP) |
| litter_reports | todos | todos (anónimo) |
| candidate_sites | todos | todos ⚠️ (MVP) |
| classifications | todos | todos (anónimo) |
| evaluations | todos | solo `service_role` |

⚠️ Insertar tachos y sitios candidatos debería quedar solo para administradores. Ver `DECISIONES.md`.

## Modo local (por defecto)

Si `NEXT_PUBLIC_SUPABASE_URL` o `NEXT_PUBLIC_SUPABASE_ANON_KEY` están vacías, `lib/data` usa `LocalStore`:

- Lee la semilla `lib/data/seed/campus-simulado.json` (20 tachos, 240 reportes y 80 sitios candidatos **simulados**, el mismo escenario que analiza `ml/bins`).
- Lo que agrega el usuario se guarda en el `localStorage` del navegador (claves `ecopoli:v1:*`). Solo lo ve ese dispositivo.
- Las fotos se guardan como data URL (máx. 1 MB).

Para regenerar la semilla: `.venv/bin/python ml/bins/generate_seed.py` (es determinista; también regenera `supabase/seed.sql`).

## Activar Supabase (pasos)

### Opción A · Supabase en la nube

1. Crea un proyecto en <https://supabase.com/dashboard>.
2. Abre **SQL Editor → New query**, pega el contenido de `supabase/migrations/20261202000100_base.sql` y ejecútalo. (Habilita PostGIS, crea tablas, índices, RLS, la función de corrección y el bucket `fotos`.)
3. Opcional, para la demo: en otra consulta pega y ejecuta `supabase/seed.sql` (datos **simulados**).
4. En **Project Settings → API** copia la *Project URL* y la clave *anon public*.
5. En la raíz del proyecto: `cp .env.example .env.local` y completa:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   ```
   La `SUPABASE_SERVICE_ROLE_KEY` solo se usa en el servidor y en los scripts de `ml/`; nunca le pongas prefijo `NEXT_PUBLIC_`.
6. **Vuelve a construir** (`npm run build`): las variables `NEXT_PUBLIC_*` se incrustan al compilar.

### Opción B · Supabase CLI (local o enlazado)

```bash
npx supabase init            # solo si no existe supabase/config.toml
npx supabase link --project-ref <ref>
npx supabase db push         # aplica supabase/migrations/
psql "<cadena de conexión>" -f supabase/seed.sql   # opcional, datos simulados
```

(`npx supabase start` levanta Supabase local pero necesita Docker; esta noche no se usa.)

### Comprobar

- En **Table Editor** deben aparecer las 5 tablas con el candado de RLS activado.
- En **Storage** debe existir el bucket `fotos`.
- Con la app en marcha, el mapa debe mostrar los mismos puntos que en modo local (si cargaste `seed.sql`).

## Estado de la verificación

La migración **no se ejecutó contra un Postgres real** esta noche (sin Supabase ni Docker). Se revisó a mano; si algún paso falla al aplicarla, el mensaje de error de Postgres indicará la línea. Los adaptadores se probaron con tests (`npm test`) solo para el modo local y para la selección de adaptador.
