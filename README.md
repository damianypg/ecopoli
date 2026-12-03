# EcoPoli

App ciudadana ambiental (PWA) para Riobamba y el campus de la ESPOCH. Proyecto de la materia **Sostenibilidad Ambiental** (ESPOCH). ODS 3, 11, 12 y 13.

**Versión publicada:** <https://damianypg.github.io/ecopoli/> — en el celular se abre como una app (se puede añadir a la pantalla de inicio); en la computadora se muestra dentro de la silueta de un teléfono, con un código QR para abrirla en el celular.

| Pantalla | Qué hace |
|---|---|
| **Inicio** | Alerta con la peor condición del momento (aire o UV), tarjetas de aire y UV, accesos a Clasificar y Reportar. |
| **Aire** | Índice de calidad del aire (AQI de EE. UU.), PM2.5, PM10, O₃, NO₂, recomendación y próximas 24 h. |
| **UV** | Índice UV actual, pico del día, curva de 7 a 17 h, comparación regional (Guayaquil, Riobamba, Quito, Puyo) y consejos. |
| **Clasificar** | Foto de un residuo → modelo de visión en el navegador → a qué tacho va (colores NTE INEN 2841). |
| **Mapa** | Reportes de basura y tachos del campus, tachos sugeridos por el modelo de ubicación, botón "Reportar basura aquí". |
| **/admin/informe** | Informe de cuántos tachos necesita el campus y dónde. En la versión publicada es una vista de demostración de solo lectura; en la versión con servidor pide contraseña. |

> ⚠️ Los tachos y reportes del campus son **datos simulados** hasta que se haga el recorrido del campus. La app lo indica en cada pantalla donde aparecen.

Informe para la materia: [`docs/informe-tecnico.md`](docs/informe-tecnico.md) · Guion de la demo: [`docs/guion-demo.md`](docs/guion-demo.md).

---

## 0. Versión publicada (GitHub Pages)

Este repositorio es la **versión estática** de EcoPoli. Se compila con `GITHUB_PAGES=true`, que en `next.config.ts` activa `output: "export"`, `basePath: "/ecopoli"` y `trailingSlash`; el sitio queda en `out/`. Sin esa variable, `npm run build && npm run start` funciona como siempre en un servidor.

Qué cambia en la versión estática:

- **Sin servidor**: no hay rutas de API ni middleware. Open-Meteo se consulta directo desde el navegador, el modelo TF.js se descarga de `public/models/residuos/`, y los tachos y reportes usan el modo local (semilla JSON + `localStorage`), siempre marcados como simulados. Aunque existan claves de Supabase en el entorno, la versión estática no las usa.
- **`/admin/informe`** es pública y de solo lectura, con el aviso "Vista de demostración". No hay contraseña en el código del cliente.
- **PWA bajo `/ecopoli/`**: `app/manifest.ts` genera el manifest con `start_url` y `scope` correctos, y `public/sw.js` arma sus rutas a partir del scope.
- **Celular (≤ 768 px)**: pantalla completa, zonas seguras (`--safe-top`, `--safe-bottom` en `app/globals.css`), sin zoom accidental ni rebote, transiciones suaves y un aviso de "Añadir a la pantalla de inicio" que aparece una sola vez (`components/shell/InstallPrompt.tsx`).
- **Computadora (> 768 px)**: `components/shell/DesktopPresentation.tsx` muestra el texto, el código QR (`public/qr.svg`, generado por `scripts/gen-qr.mjs` sin servicios externos) y la app real dentro de un `<iframe>` con forma de teléfono de 390 × 844 px. Un script en `<head>` decide el modo antes de pintar (`components/shell/display-mode.ts`).

### Cómo actualizar la versión publicada

La publica la GitHub Action [`.github/workflows/pages.yml`](.github/workflows/pages.yml) en cada `push` a `main` de este repositorio (también se puede lanzar a mano en **Actions → Publicar en GitHub Pages → Run workflow**).

```bash
# 1. Haz los cambios y pruébalos como los verá GitHub Pages
npm run build:pages              # genera out/ (exportación estática con basePath /ecopoli)
npx serve out -l 3102            # o cualquier servidor estático; abre http://localhost:3102/ecopoli/
#    (para servirlo bajo /ecopoli: mkdir -p /tmp/p && ln -sfn "$PWD/out" /tmp/p/ecopoli && npx serve /tmp/p)

# 2. Comprueba que todo pasa
npm run lint && npm test && npm run build:pages

# 3. Sube los cambios: la Action compila y publica en 1–2 minutos
git add -A && git commit -m "describe el cambio"
git push origin main
```

- Si cambias la URL pública (otro usuario u otro nombre de repo), actualiza `config/site.ts`, el valor por defecto de `scripts/gen-qr.mjs` y el `basePath` de `next.config.ts`, y vuelve a generar el QR con `npm run qr`.
- Si cambias mucho la app, sube `VERSION` en `public/sw.js` para que los teléfonos que ya la instalaron descarguen la versión nueva.
- Para reentrenar el clasificador, reemplaza solo `public/models/residuos/` (el modelo y `labels.json`). Los datasets de imágenes **no** se suben a este repositorio.

---

## 1. Correr la app

Requisitos: Node 18 o más (probado con Node 26) y npm.

```bash
npm install
cp .env.example .env.local     # opcional: solo para Supabase
npm run dev                    # desarrollo: http://localhost:3101
```

Para la demo, mejor la versión de producción (más rápida y con el service worker, que permite instalarla y abrirla sin red):

```bash
npm run build
npm run start                  # http://localhost:3101
```

Para detenerla: `Ctrl+C` en esa terminal.

- **Puerto 3101**: se cambia en `package.json`. La app escucha en `0.0.0.0`, así que se abre desde el celular por la IP de la máquina en la red local.
- **Cámara**: el navegador solo la permite con HTTPS o en `localhost`. Por HTTP en la red local funciona "Subir foto", pero no la cámara en vivo. La versión publicada en GitHub Pages ya usa HTTPS.
- **Sin Supabase** la app funciona completa: usa los datos simulados de `lib/data/seed/` y guarda lo que agrega el usuario (reportes, correcciones) en el `localStorage` del navegador (solo lo ve ese dispositivo).
- Única dependencia externa obligatoria: **Open-Meteo** (aire y UV, sin clave). El fondo del mapa viene de OpenStreetMap; si no carga, los puntos se ven igual.

### Pruebas

```bash
npm run lint
npm test                              # vitest
npm run build
.venv/bin/python -m pytest ml         # pytest
bash scripts/smoke.sh                 # con la app en marcha: todas las rutas responden
```

---

## 2. Configurar Supabase (opcional)

Con Supabase los reportes y correcciones se comparten entre todos los teléfonos y las fotos van a Storage. Detalle del esquema en [`docs/base-de-datos.md`](docs/base-de-datos.md).

1. Crea una cuenta y un proyecto en <https://supabase.com/dashboard> (el plan gratuito alcanza). Región sugerida: la más cercana (p. ej. `us-east-1`).
2. Ve a **SQL Editor → New query**, pega todo el contenido de `supabase/migrations/20261202000100_base.sql` y presiona **Run**. Esto habilita PostGIS, crea las tablas (`bins`, `litter_reports`, `candidate_sites`, `classifications`, `evaluations`), los índices, los permisos (RLS), la función `correct_classification` y el bucket de fotos `fotos`.
3. (Opcional, para la demo) En otra consulta pega y ejecuta `supabase/seed.sql`: carga los 20 tachos, 240 reportes y 80 sitios **simulados** (marcados `simulated = true`).
4. En **Project Settings → API** copia la *Project URL*, la clave *anon public* y la *service_role* (esta última es secreta).
5. Completa `.env.local`:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
   SUPABASE_SERVICE_ROLE_KEY=eyJ...      # solo servidor y scripts de ml/; nunca con prefijo NEXT_PUBLIC_
   ADMIN_PASSWORD=una-clave-propia     # solo en la versión con servidor (rama de servidor)
   ```
6. Vuelve a compilar y arrancar: `npm run build && npm run start` (las variables `NEXT_PUBLIC_*` se fijan al compilar).
7. Comprueba: en **Table Editor** aparecen las 5 tablas con el candado de RLS; en **Storage** existe `fotos`; haz un reporte desde `/reportar` y debe aparecer en la tabla `litter_reports`.

Con la CLI (alternativa): `npx supabase link --project-ref <ref>` y `npx supabase db push`.

> La migración se revisó a mano pero aún **no se ejecutó contra un Postgres real**. Si falla, el error de Postgres indica la línea. Antes de un uso real, restringir la inserción en `bins` y `candidate_sites` a administradores (ver `DECISIONES.md`).

---

## 3. Las partes de `ml/`

Todo Python va en el entorno `.venv` (Python 3.14). El clasificador usa un entorno aparte, `.venv-tf` (Python 3.12), porque TensorFlow no tiene versión para 3.14.

```bash
python3 -m venv .venv
.venv/bin/pip install -r ml/requirements.txt
```

### 3.1 Aire y UV — `ml/air_uv/` ([README](ml/air_uv/README.md))

Dataset histórico horario de Riobamba (Open-Meteo / CAMS, desde agosto de 2022) y un modelo de pronóstico a 24 h comparado con baselines.

```bash
.venv/bin/python ml/air_uv/download.py    # descarga el histórico → ml/air_uv/data/ (no va a git)
.venv/bin/python ml/air_uv/train.py       # limpieza, gráficos (figures/) y métricas (metrics.json)
```

### 3.2 Clasificador de residuos — `ml/classifier/` ([README](ml/classifier/README.md))

MobileNetV2 con transfer learning, exportado a TensorFlow.js en `public/models/residuos/`.

```bash
bash scripts/setup-tf.sh                            # crea .venv-tf (una sola vez)
.venv-tf/bin/python ml/classifier/download.py       # TrashNet + pilas/orgánicos → ml/classifier/data/
.venv-tf/bin/python ml/classifier/train.py          # ~32 min en CPU de 4 núcleos
.venv-tf/bin/python ml/classifier/export_tfjs.py    # → public/models/residuos/
node scripts/check-tfjs-model.mjs                   # comprueba que TF.js da lo mismo que Keras
```

Con GPU gratis: abrir `ml/classifier/colab.ipynb` en Google Colab (instrucciones dentro).

### 3.3 Ubicación de tachos — `ml/bins/` ([README](ml/bins/README.md))

DBSCAN (zonas de acumulación) + set covering (mínimo de tachos) + maximal covering (curva de cobertura).

```bash
.venv/bin/python ml/bins/report.py                        # escenario SIMULADO
.venv/bin/python ml/bins/report.py --csv recorrido.csv    # con los datos del recorrido
.venv/bin/python ml/bins/report.py --supabase             # con las tablas de Supabase
```

Salidas en `ml/bins/output/` (`informe.md`, `mapa.html`, `resultado.json`, gráficos) y copia a `public/data/tachos-resultado.json`, que leen el Mapa y `/admin/informe`. El formato del CSV del recorrido está en el README del módulo.

Para regenerar la semilla de la app con el mismo escenario: `.venv/bin/python ml/bins/generate_seed.py`.

---

## 4. Desplegar gratis en Vercel (si quieres)

La app es Next.js estándar, así que Vercel la despliega sin configuración. El plan Hobby es gratuito para proyectos no comerciales y da HTTPS (la cámara funciona en el celular).

1. Sube el repositorio a GitHub (privado o público). `.env.local` está en `.gitignore`: no se sube.
2. En <https://vercel.com/new> importa el repositorio. Framework: Next.js (lo detecta solo). No cambies los comandos de build.
3. En **Settings → Environment Variables** agrega `ADMIN_PASSWORD` y, si usas Supabase, `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. **No** hace falta `SUPABASE_SERVICE_ROLE_KEY` en Vercel (solo la usan los scripts de `ml/`).
4. **Deploy**. Cada `git push` a `main` vuelve a desplegar.

Notas:
- **Sin Supabase**, en Vercel cada visitante ve los datos simulados y sus propios reportes en su navegador; nada se comparte. Para una demo pública conviene activar Supabase.
- El modelo (4,6 MB) y el resultado de tachos son archivos estáticos de `public/`: se sirven sin costo extra.
- El puerto 3101 de `package.json` no afecta a Vercel.
- Alternativa sin Vercel: la versión estática de GitHub Pages (sección 0).

---

## 5. Estructura

```
app/            rutas (Next.js App Router): /, /aire, /uv, /clasificar, /mapa, /reportar, /acerca, /admin
components/     pantallas y piezas de UI
lib/            Open-Meteo, alertas, ubicación, clasificador, capa de datos (lib/data: local o Supabase)
config/         tachos.ts (colores INEN 2841, por confirmar) y campus.ts (polígono OSM del campus)
components/shell/  modo celular / presentación de escritorio y aviso de instalación
public/         service worker, modelo TF.js, resultado de tachos, QR
.github/        GitHub Action que publica en GitHub Pages
supabase/       migración SQL y semilla simulada
ml/             air_uv, classifier, bins, config, tests
docs/           mockup, base de datos, informe técnico, guion de la demo
```

## 6. Créditos y licencias de datos

- Aire y UV: [Open-Meteo](https://open-meteo.com/) Air Quality API, datos de Copernicus Atmosphere Monitoring Service (CAMS), CC-BY 4.0.
- Mapa: © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL).
- Clasificador: TrashNet (Gary Thung y Mindy Yang, MIT) y las clases `battery` y `biological` de "Garbage Classification (12 classes)" (publicado en Kaggle; **licencia por confirmar**).
- Colores de tachos: NTE INEN 2841:2014, **por confirmar con la norma y el municipio**.

Ingeniería de Software, ESPOCH · Equipo: `[NOMBRES DEL EQUIPO]`.
