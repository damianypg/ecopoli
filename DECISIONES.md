# DECISIONES — EcoPoli

Decisiones tomadas sin supervisión. Formato: fecha · decisión · por qué · alternativa descartada.

---

### 2026-12-02 · Puerto 3101 en lugar de 3100
- **Decisión:** `npm run dev` y `npm run start` escuchan en `0.0.0.0:3101`.
- **Por qué:** al arrancar, el 3100 estaba ocupado por un `next-server` en 127.0.0.1 que no lanzó esta sesión. `DECISIONES-NOCHE.md` pide usar el siguiente libre entre 3100 y 3199 y no tocar procesos ajenos.
- **Descartado:** detener el proceso del 3100 (no es nuestro). Si el 3100 se libera, basta con cambiar el número en `package.json`.

### 2026-12-02 · Next.js armado a mano, sin `create-next-app`
- **Decisión:** `package.json`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs` y `next.config.ts` escritos a mano siguiendo la plantilla oficial; luego `npm install`.
- **Por qué:** la carpeta ya tenía archivos (CLAUDE.md, docs/, prompts/…) y `create-next-app` se niega; el resultado es equivalente y evita mover archivos desde una carpeta temporal.
- **Descartado:** crear en carpeta temporal y mover (más pasos, mismo resultado).

### 2026-12-02 · Versiones: Next 16.4.6, React 19, Tailwind 4, ESLint 9
- **Por qué:** últimas estables al momento. Tailwind 4 define los tokens en CSS (`@theme` en `app/globals.css`) en vez de `tailwind.config`.
- **Descartado:** Tailwind 3 (config JS), innecesario.

### 2026-12-02 · Botón central de cámara en la barra inferior
- **Decisión:** la barra tiene Inicio · Aire · [botón cámara] · UV · Mapa.
- **Por qué:** así aparece en el mockup aprobado (`aria-label="Clasificar residuo con la cámara"`). Clasificar también se abre desde "Acciones rápidas" de Inicio, como dice CLAUDE.md.

### 2026-12-02 · Íconos con lucide-react
- **Decisión:** `components/icons.tsx` reexporta íconos de `lucide-react`.
- **Por qué:** CLAUDE.md lo pide; un intento previo había dejado SVG inline porque no podía usar npm.

### 2026-12-02 · Íconos PNG generados con un script sin dependencias
- **Decisión:** `scripts/gen-icons.py` dibuja los PNG con la librería estándar de Python (`npm run icons`). *(Reemplazado después por el kit de marca oficial; ver "Logo oficial" al final.)*
- **Por qué:** no hay ImageMagick ni Pillow garantizados y no se instalan paquetes del sistema.

### 2026-12-02 · Service worker propio y solo en producción
- **Decisión:** `public/sw.js` escrito a mano (sin next-pwa/serwist), registrado solo con `NODE_ENV=production`. Páginas: red primero con respaldo en caché; estáticos: caché primero; APIs externas y `/admin` nunca se cachean.
- **Por qué:** suficiente para que la PWA sea instalable y abra sin red; evita dependencias que pueden romperse con Next 16 y evita caché confusa en desarrollo.

### 2026-12-02 · Ruta `/acerca` añadida desde la fase 0
- **Por qué:** `DECISIONES-NOCHE.md` §8 pide una pantalla "Acerca de" dentro de la app.

---

## Fase 1 · Base de datos

### 2026-12-02 · Inserción abierta en `bins` y `candidate_sites` (A RESTRINGIR)
- **Decisión:** RLS permite a `anon` insertar tachos y sitios candidatos (y reportes/clasificaciones). Nadie puede insertar filas con `simulated = true` desde la app; `evaluations` solo con `service_role`.
- **Por qué:** MVP académico, sin login de usuarios todavía; lo pidió el prompt de la fase.
- **Pendiente:** antes de un uso real, limitar `bins` y `candidate_sites` a administradores autenticados (Supabase Auth o un route handler con `service_role` detrás de `/admin`).
- **Descartado:** cerrar la inserción ya (rompería el flujo de registro de tachos del recorrido futuro).

### 2026-12-02 · `recorded_by` oculto con permisos por columna
- **Decisión:** se revoca `SELECT` de `bins` a `anon`/`authenticated` y se concede por columna sin `recorded_by`. `SupabaseStore` lista columnas explícitas.
- **Por qué:** DECISIONES-NOCHE §7 (solo el administrador ve quién registró). RLS filtra filas, no columnas.
- **Descartado:** una vista pública sin la columna (dos nombres para la misma tabla, más confuso).

### 2026-12-02 · Corregir clasificación vía función `security definer`
- **Decisión:** `correct_classification(id, clase, foto)` en vez de dar `UPDATE` a `anon`. Solo corrige una vez y dentro de 24 h. Se agregó `photo_url` a `classifications` (la foto se guarda solo al corregir, §7).
- **Descartado:** insertar la clasificación recién al final (se perdería el registro de predicciones no corregidas).

### 2026-12-02 · Columnas `lat`/`lon` generadas + escritura EWKT
- **Por qué:** PostgREST devuelve `geography` como WKB hexadecimal; con columnas generadas el cliente no necesita decodificarlo ni una vista aparte.

### 2026-12-02 · Valores de dominio como `text` + `CHECK` con slugs ASCII
- **Decisión:** `danado`, `sin_tapa`, `vacio`… en la base; etiquetas con tilde en `lib/data/types.ts` (`LABELS`).
- **Descartado:** `ENUM` de Postgres (cambiarlo exige `ALTER TYPE`); valores con tildes/espacios (propensos a errores al escribir consultas).

### 2026-12-02 · Columna `simulated` también en `candidate_sites` y `evaluations`
- **Por qué:** §7: todo dato simulado lleva la marca en la base. La semilla incluye 30 sitios candidatos simulados que la fase 5 necesitará.

### 2026-12-02 · Polígono del campus desde OSM (Nominatim)
- **Decisión:** se usa el límite OSM way 268181656 (≈120 ha), simplificado a 29 vértices con `scripts/simplify-campus.py`. Centro corregido a −1.6544579, −78.6798893 (el de CLAUDE.md estaba ≈320 m al este).
- **Descartado:** dibujar un polígono a ojo.

### 2026-12-02 · Semilla generada por script determinista
- **Decisión:** `ml/bins/generate_seed.py` (semilla fija 2841) escribe `lib/data/seed/campus-simulado.json` y `supabase/seed.sql`. Los reportes se concentran en 4 focos simulados (80 %) + ruido (20 %) para que DBSCAN (fase 5) tenga algo que encontrar. Zonas del campus = división geométrica simple ("Noroeste", "Centro", "Sureste", "Sur"), no facultades reales.
- **Descartado:** puntos uniformes (DBSCAN no encontraría clusters y la demo no mostraría nada útil).

### 2026-12-02 · LocalStore: semilla + datos del usuario por separado
- **Decisión:** la semilla se lee siempre del JSON; `localStorage` guarda solo lo agregado (`ecopoli:v1:<tabla>`). Sin `window` usa memoria.
- **Por qué:** actualizar la semilla no exige borrar el almacenamiento y no se gasta cuota de `localStorage` copiándola.

### 2026-12-02 · Supabase se activa solo con URL **y** clave anon
- **Por qué:** con solo la URL el cliente fallaría en cada consulta; mejor quedarse en modo local.

### 2026-12-02 · Vitest para los tests de TypeScript
- **Por qué:** funciona con TS y el alias `@/` sin Babel; `npm test`. Jest descartado (más configuración).

## Fase 3 · Aire y UV

### 2026-12-02 · UV desde la Air Quality API (CAMS), no desde la Forecast API
- **Decisión:** aire y UV salen de `air-quality-api.open-meteo.com` (`uv_index`, `uv_index_clear_sky`), con `current`, `hourly`, `timezone=America/Guayaquil` y `forecast_days=2`.
- **Por qué:** la documentación oficial confirma que `uv_index` está en esta API. Comparando el mismo día para Riobamba, el UV con cielo despejado salió en 16,2 con CAMS y en 9,85 con la Forecast API. A 2 750 m en el ecuador, los valores medidos con cielo despejado suelen pasar de 14, así que la Forecast API subestima el riesgo. Además, así basta una sola fuente y una sola atribución.
- **Descartado:** Forecast API para UV (subestima los picos de altura).

### 2026-12-02 · Ubicación: campus por defecto y GPS solo al tocar "Usar mi ubicación"
- **Decisión:** se muestra el centro del campus y se pide la geolocalización solo cuando el usuario toca el botón, con una frase que explica para qué sirve (DECISIONES-NOCHE §7). Si la niega o falla, se vuelve al campus. Si la aceptó antes, se vuelve a pedir sola en las siguientes visitas. Las coordenadas se redondean a 2 decimales (~1 km) antes de enviarlas y no se guardan.
- **Descartado:** pedir el permiso al abrir la pantalla (pide la ubicación sin explicar antes para qué).

### 2026-12-02 · Caché de 10 min en memoria + localStorage, por ubicación redondeada
- **Por qué:** cambiar de pantalla (Inicio, Aire, UV) no repite peticiones; "Reintentar" ignora la caché.

### 2026-12-02 · Mapa regional = franja de 4 ciudades reales con el pico del día
- **Decisión:** Guayaquil (Costa), Riobamba y Quito (Sierra) y Puyo (Amazonía) en una sola petición con varias coordenadas. Se muestra el pico del día de cada una y "Tú" en la más cercana (si está a menos de 60 km).
- **Descartado:** un mapa Leaflet con tiles en esta pantalla (más peso y ningún dato extra) y valores inventados.

### 2026-12-02 · De noche la pantalla UV muestra el día siguiente
- **Por qué:** desde las 18 h el UV es 0 y la curva de hoy ya no sirve; la etiqueta dice "Pico de mañana".

### 2026-12-02 · Histórico desde 2022-08-03, centro de Riobamba
- **Por qué:** el modelo global CAMS en Open-Meteo existe "desde agosto de 2022" (documentación) y antes de esa fecha la API devuelve vacío. Se descarga el centro de la ciudad porque el dataset describe a Riobamba y la celda de CAMS (~45 km) es la misma que la del campus.
- **Descartado:** el reanálisis europeo desde 2013 (no cubre Ecuador).

### 2026-12-02 · Modelo: HistGradientBoosting con early stopping desactivado + 2 baselines
- **Decisión:** se compara con la persistencia (lo que pedía el prompt) y además con la climatología (mes × hora). La pérdida (cuadrática o absoluta) se elige con un año de validación anterior al año de prueba. El MAE de UV se calcula de 7 a 17 h.
- **Por qué:** con más de 10 000 filas, sklearn activa solo el early stopping con una validación aleatoria. Con pérdida absoluta y la mitad de las horas en UV = 0, se detenía muy pronto y predecía 0 todo el día. Contar las horas de noche en el MAE de UV inflaría el acierto con ceros triviales.
- **Resultado honesto:** UV mejora solo un 6 % frente a la persistencia (las nubes no se adivinan con datos de ayer). PM2.5 mejora un 30 %, en parte porque aprende el ciclo diario del propio CAMS. La app usa el pronóstico de CAMS, no este modelo.

### 2026-12-02 · El CSV del histórico no se versiona
- **Decisión:** `ml/air_uv/data/*.csv` en `.gitignore`. Se versionan `descarga.json`, los gráficos y `metrics.json`.
- **Por qué:** pesa 2 MB y se regenera en un minuto con `download.py`. DECISIONES-NOCHE §10 pide no subir los datasets.

## Fase 4 · Clasificador de residuos

### 2026-12-02 · TrashNet + pilas y orgánicos de un segundo dataset público
- **Decisión:** TrashNet (versión reducida, Hugging Face `garythung/trashnet`, verificada con SHA-256) para cardboard/glass/metal/paper/plastic/trash, más **solo** las carpetas `battery` y `biological` de "Garbage Classification (12 classes)" (copia pública en Hugging Face, sin credenciales).
- **Por qué:** TrashNet no tiene orgánicos ni peligrosos. Sin `biological` el modelo mandaría una cáscara de plátano al tacho negro o al azul, el error más visible en una demo. El prompt de la fase permite "otro equivalente de Hugging Face" y anticipa la clase `biological`.
- **Descartado:** solo TrashNet (2 de 5 tachos sin ninguna clase); usar las 12 clases (sus cardboard/paper/plastic/trash incluyen fotos de TrashNet → fuga entre train y test; `clothes` y `shoes` no tienen tacho claro); datasets de Kaggle (piden credenciales).
- **Ojo:** la licencia del segundo dataset no está indicada en Hugging Face; hay que verificarla en Kaggle (licencia por confirmar).

### 2026-12-02 · `.venv-tf` con Python 3.12 y tensorflowjs sin dependencias
- **Decisión:** TensorFlow 2.19.1 en `.venv-tf` (DECISIONES-NOCHE §6). tensorflowjs 4.22 se instala con `--no-deps`; `export_tfjs.py` reemplaza por módulos vacíos `tensorflow_decision_forests` y `jax`, que el convertidor importa al arrancar pero no usa para un SavedModel.
- **Por qué:** `uv` resolvió tensorflowjs 3.18 (roto con numpy 2). La 4.22 exige `tensorflow-decision-forests`, que pide `tensorflow==2.19.0` exacto, y JAX/Flax (cientos de MB).
- **Descartado:** bajar TensorFlow a 2.19.0 (instalación de 600 MB más, para un paquete que no se usa); un tercer entorno solo para convertir (más piezas).

### 2026-12-02 · Graph model con la normalización dentro del modelo
- **Decisión:** el modelo recibe píxeles 0–255 (capa `Rescaling` dentro) y se exporta como SavedModel → `tfjs_graph_model` con pesos float16 (4,6 MB).
- **Por qué:** el navegador no tiene que replicar el preprocesado de MobileNetV2 (fuente típica de errores silenciosos). El layers model de Keras 3 no se convierte de forma fiable. float16 pesa la mitad y casi no cambia las probabilidades (lo comprueba `scripts/check-tfjs-model.mjs`).
- **Descartado:** cuantizar a uint8 (2,3 MB, pero más pérdida); aumentos dentro del modelo (se hacen en el pipeline de `tf.data` para no exportar capas aleatorias).

### 2026-12-02 · Foto cuadrada y recorte central
- **Decisión:** la app recorta el cuadrado central de la cámara o de la foto subida (el visor también es cuadrado) y lo escala a 224 × 224.
- **Por qué:** el modelo se entrenó con fotos escaladas a 224 × 224; deformarlas empeora la predicción. El visor cuadrado le muestra al usuario qué parte se analiza.
- **Descartado:** el visor de 180 × 280 del mockup (no coincidía con lo que se analiza).

### 2026-12-02 · Qué se guarda al clasificar
- **Decisión:** cada resultado guarda en `classifications` solo la clase predicha y la confianza (sin foto ni ubicación). Al tocar "Corregir" se sube la foto, re-codificada en un canvas (sin EXIF), de 448 × 448, y la clase correcta.
- **Por qué:** DECISIONES-NOCHE §7 (la foto solo se guarda al corregir). Con la predicción también guardada se puede medir cuántas veces se corrige.
- **Descartado:** guardar la ubicación (no hace falta para reentrenar).

### 2026-12-02 · "Corregir" ofrece clases que el modelo aún no conoce
- **Decisión:** además de las 8 clases del modelo, la lista incluye Medicamento, Envase de químico (rojo), Aparato electrónico y Residuo voluminoso (naranja).
- **Por qué:** es la forma de juntar fotos propias de Peligrosos y Especiales para el siguiente entrenamiento.

### 2026-12-02 · "No estoy seguro" por debajo de 60 %
- **Decisión:** si la clase más probable tiene menos de 60 %, se muestran las dos opciones más probables con su tacho. Si las dos van al mismo tacho (papel o cartón), se dice igual a qué tacho va.
- **Por qué:** lo pide la fase, y en el caso papel/cartón el usuario igual sabe qué hacer.

### 2026-12-02 · Clasificar sin barra inferior
- **Decisión:** `/clasificar` es una vista de cámara a pantalla completa (como el mockup, que no tiene barra); se sale con la X.

### 2026-12-02 · Tarjeta del tacho con contraste ≥ 4,5:1
- **Decisión:** `readablePair()` elige texto blanco o tinta y, si ninguno llega a 4,5:1 (el azul `#2F6FD6` con blanco da 4,3), oscurece un poco el fondo.
- **Por qué:** CLAUDE.md pide contraste 4,5:1; no se cambian los colores de `config/tachos.ts` porque también los usa el mapa.

### 2026-12-02 · El modelo del service worker va "red primero"
- **Decisión:** `/models/*` se pide primero a la red y se usa la caché solo sin conexión; `VERSION` del service worker pasa a `ecopoli-v2`.
- **Por qué:** al reentrenar, los archivos se llaman igual; con "caché primero" los teléfonos se quedarían con el modelo viejo.

## Fase 5 · Optimización de tachos

### 2026-12-02 · Cada zona se cubre al menos en un 90 % (no el 100 % de los reportes)
- **Decisión:** el set covering exige que cada zona DBSCAN quede cubierta en ≥ 90 % de su peso alcanzable (`--cobertura-zona 0.9`). El informe muestra también cuántos tachos pediría el 100 %.
- **Por qué:** con el criterio estricto (todo reporte de zona a ≤ 30 m) el escenario simulado pedía 22 tachos, más que los 20 actuales, para ganar 3,5 puntos de cobertura sobre los 14 que pide el 90 %. Los bordes dispersos de las zonas disparan el número de tachos, que es justo lo que el usuario no quiere ("no llenar el campus de tachos"). El 90 % se calcula sobre lo alcanzable desde algún sitio para que el modelo nunca sea infactible.
- **Descartado:** exigir solo los puntos núcleo de DBSCAN (seguía pidiendo 19–21 tachos con eps automático); cubrir solo el centroide de cada zona (ignora zonas grandes).

### 2026-12-02 · Preferencia por tachos existentes en orden lexicográfico
- **Decisión:** se resuelve en etapas: (1) mínimo número de tachos, (2) con ese número, mínimo de tachos nuevos, (3) máxima basura cubierta. En maximal covering: máxima cobertura y luego mínimo de nuevos.
- **Por qué:** cumple el "pequeño costo para tachos nuevos" sin que ese costo pueda subir el número total. Con un único objetivo ponderado (1 por tacho + ε por nuevo) hay que elegir ε según el tamaño del problema y, si es grande, el modelo prefiere más tachos existentes a menos nuevos.
- **Descartado:** objetivo ponderado con ε fijo.

### 2026-12-02 · HiGHS (highspy) sin presolve como solver de PuLP
- **Decisión:** `highspy` en `.venv` y solver HiGHS con `presolve=off`. Agregados `highspy` y `pyproj` a `ml/requirements.txt` (y `scipy`, que ya venía con scikit-learn, ahora se usa directo).
- **Por qué:** PuLP 4.3 ya no incluye CBC (`listSolvers(onlyAvailable=True)` daba vacío) y cambió su API (`prob.add_variable`, `solve()` devuelve un objeto). El presolve de HiGHS 1.16 declaró **infactible** un modelo factible de la etapa 2 (verificado: con `presolve=off` da óptimo 0, que es el correcto). Los modelos son pequeños y se resuelven en milisegundos sin presolve. `model.py` es compatible con PuLP 2–3 por si se instala otra versión.
- **Descartado:** bajar PuLP a 2.x (cambiar una versión fijada en la fase 0 por un solo módulo).

### 2026-12-02 · La semilla de la app sale del mismo escenario que el modelo
- **Decisión:** `generate_seed.py` ahora toma `simulate.py`: la app tiene 20 tachos, 240 reportes y 80 sitios simulados (antes 25/60/30 aleatorios). `report.py` copia el resultado a `public/data/tachos-resultado.json` (tipo en `lib/bins-result.ts`). Un test de Python y uno de vitest verifican que el resultado y la semilla coinciden.
- **Por qué:** el mapa de la fase 6 debe mostrar los mismos reportes y tachos con los que se calculó la recomendación; si no, los "tachos a mantener" no aparecerían donde están.
- **Descartado:** dejar dos escenarios distintos (app y modelo).

### 2026-12-02 · Escenario simulado: lugares genéricos, no edificios reales
- **Decisión:** 11 puntos de flujo con nombres genéricos ("Bar A (simulado)", "Bloque de aulas 2 (simulado)") en coordenadas plausibles dentro del polígono OSM, sin pretender que correspondan a edificios reales. 240 reportes en un semestre (80 % cerca de los puntos de flujo, 20 % ruido). 20 tachos con problemas típicos puestos a propósito (bien ubicados, redundantes, mal ubicados, sin tránsito) y zonas sin tacho.
- **Por qué:** CLAUDE.md prohíbe presentar datos inventados como reales; un nombre de edificio real con basura inventada confundiría.

### 2026-12-02 · Peso por cantidad: poca 1, media 2, mucha 4
- **Decisión:** `QUANTITY_WEIGHTS` en `load.py`.
- **Por qué:** un montón grande suele ser varias bolsas, no 1,5 veces uno mediano. Es un supuesto documentado y ajustable.

### 2026-12-02 · eps automático con el codo de k-distancias (k = 4), acotado a 10–50 m; min_samples = 6 en peso
- **Decisión:** el codo es el punto de la curva ordenada más alejado de la recta entre sus extremos. Con el escenario simulado da 29 m (≈ percentil 80, coherente con un 20 % de ruido).
- **Por qué:** es el método estándar de Ester et al. (1996), reproducible y se puede mostrar con un gráfico. min_samples = 6 = "3 reportes medianos o 2 grandes".

### 2026-12-02 · Tachos rojos y naranjas no se reubican como tacho común
- **Decisión:** si sobran, se listan como sobrantes con la nota "revisar en campo antes de retirarlo".
- **Por qué:** suelen estar junto a laboratorios o talleres por razones que el modelo no ve; repintar un tacho de peligrosos como azul sería un mal consejo.

### 2026-12-02 · Reubicación = asignación húngara entre sobrantes y sitios nuevos
- **Decisión:** `scipy.optimize.linear_sum_assignment` minimiza la distancia total de traslado. Solo se compra un tacho "nuevo" cuando ya no quedan tachos actuales para mover.
- **Descartado:** limitar la distancia de traslado (en un campus de 1,5 km cualquier tacho se puede mover con un vehículo).

### 2026-12-02 · /admin protegido con ADMIN_PASSWORD (no "sin login")
- **Decisión:** el prompt de la fase 6 decía "sin login por ahora", pero `DECISIONES-NOCHE.md` §3 (que manda según CLAUDE.md) pide contraseña simple. Se implementó: `proxy.ts` (el "middleware" de Next 16) valida en el servidor una cookie `ecopoli_admin` httpOnly, SameSite=Lax, `Secure` si llega por HTTPS, 8 h, path `/admin`. La cookie es `<vence>.<HMAC-SHA256(ADMIN_PASSWORD, vence)>`: no guarda la contraseña y cambiarla invalida todas las sesiones. Sin `ADMIN_PASSWORD`, el panel queda cerrado (nunca abierto por defecto). `/admin/login` + botón "Salir". Un solo rol.
- **Por qué:** el informe muestra datos internos; ocultar enlaces no protege nada. Es lo mínimo seguro y se reemplaza fácil por Supabase Auth.
- **Descartado:** dejarlo sin login (contradice DECISIONES-NOCHE); Supabase Auth (no hay Supabase esta noche).

### 2026-12-02 · Informe de admin desde el JSON estático (o `evaluations` si existe)
- **Decisión:** `/admin/informe` y el Mapa usan `loadLatestBinsResult()`: primero la última fila de `evaluations` si trae el resultado completo, si no `public/data/tachos-resultado.json`. La curva de cobertura se dibuja en SVG propio (una serie, sin librería de gráficos) con tabla equivalente.
- **Descartado:** incrustar `ml/bins/output/mapa.html` (folium carga CDNs externos; la app no debe depender de nada salvo Open-Meteo).

### 2026-12-02 · /reportar: punto marcado en un mapa, solo dentro del campus
- **Decisión:** el usuario toca un mini-mapa Leaflet (o usa el GPS de alta precisión, explicado antes de pedirlo). El botón "Reportar basura aquí" del Mapa pasa el centro del mapa como punto inicial. Se rechazan puntos fuera del polígono del campus. Coordenadas a 6 decimales (~0,1 m). Foto opcional reducida a 1024 px y re-codificada en canvas (sin EXIF/GPS), ≤ 900 KB. Se guarda con `source: "app"`, sin nombre ni ID.
- **Por qué:** el modelo de tachos solo analiza el campus; un reporte de otra ciudad ensuciaría los datos. La ubicación redondeada a 1 km de Aire/UV no sirve para ubicar un tacho.
- **Descartado:** formulario con lat/lon numéricas (inusable en el celular).

### 2026-12-02 · Si Open-Meteo falla, se muestra el último dato (hasta 24 h) marcado como desactualizado
- **Decisión:** `cached()` en `lib/openmeteo.ts` devuelve el último dato guardado con `stale: true` si la red falla (también al tocar Reintentar). Inicio, Aire y UV muestran el aviso "Sin conexión con Open-Meteo… último dato guardado (hh:mm)". Sin dato guardado → tarjeta de error con Reintentar. Pasadas 24 h, el dato viejo ya no se muestra.
- **Descartado:** mostrar datos de cualquier antigüedad (un UV de hace dos días engaña).

### 2026-12-02 · Sin enlace al informe de admin desde el Mapa ciudadano
- **Decisión:** el Mapa ya muestra el resumen de la recomendación; el informe completo queda solo en `/admin/informe`.
- **Por qué:** un enlace que lleva a una pantalla de contraseña confunde al ciudadano.

### 2026-12-02 · Service worker v3
- **Decisión:** se agregan `/reportar` y `/data/tachos-resultado.json` al shell; `/data/*` va "red primero" (se actualiza al recalcular) con caché para usar el Mapa sin conexión. `/admin` nunca se cachea.

## Fase 7 · Cierre

### 2026-12-02 · Cifras de UV del informe calculadas del histórico, no de memoria
- **Decisión:** el informe técnico y el guion citan que el pico de UV con cielo despejado llega a ≥ 11 en el 99,7 % de los días (mediana 15,5) y el pico con nubes reales en el 23 % (mediana 9), calculado sobre `ml/air_uv/data/riobamba_aire_uv_horario.csv` (1 582 días).
- **Por qué:** CLAUDE.md prohíbe presentar datos inventados como reales; una frase genérica tipo "el UV suele ser extremo" no se podía respaldar.
- **Descartado:** citar cifras de prensa o de otros estudios sin verificarlas.

### 2026-12-02 · Vercel documentado como opción, no ejecutado
- **Decisión:** README §4 explica el despliegue en Vercel (plan Hobby) y qué variables poner; no se creó ningún remoto ni despliegue.
- **Por qué:** CLAUDE.md y DECISIONES-NOCHE prohíben publicar esta noche y hacer `git push`.

### 2026-12-02 · Salidas de `ml/bins` regeneradas en la verificación final
- **Decisión:** se commitean `ml/bins/output/` y `public/data/tachos-resultado.json` tal como quedaron tras la corrida final.
- **Por qué:** solo cambian la fecha de generación y los IDs aleatorios de folium; los números son idénticos y así el repo refleja la última corrida verificada.

## Publicación en GitHub Pages

### 2026-12-02 · Versión estática con `GITHUB_PAGES=true`
- **Decisión:** `next.config.ts` activa `output: "export"`, `basePath: "/ecopoli"`, `trailingSlash` y `distDir: "out"` solo con `GITHUB_PAGES=true`. Las URLs escritas a mano (modelo, JSON de tachos, íconos, sw.js) pasan por `withBase()` de `lib/base-path.ts`. El manifest pasa a `app/manifest.ts` para que `start_url` y `scope` salgan con el prefijo.
- **Por qué:** así `npm run build && npm run start` sigue igual en un servidor, y el mismo código sirve para Pages. `distDir` aparte evita pisar el `.next` del servidor.
- **Descartado:** un repo con otro código solo para Pages (dos versiones que mantener).

### 2026-12-02 · Sin login ni middleware en Pages
- **Decisión:** se quitan `proxy.ts`, `/admin/login`, las server actions y `lib/admin-auth.ts`. `/admin/informe` queda pública, de solo lectura, con el aviso "Vista de demostración. En la versión real este panel requiere contraseña". La capa de datos fuerza el modo local en la versión estática.
- **Por qué:** una exportación estática no tiene servidor; una contraseña en el cliente no protege nada. El login sigue en la versión con servidor.

### 2026-12-02 · Presentación de escritorio en la misma URL
- **Decisión:** un script en `<head>` marca `<html>` como `ecopoli-desktop` (ventana > 768 px, fuera de iframe y sin instalar) o `ecopoli-embedded` (dentro del iframe). En escritorio se muestra `DesktopPresentation` con la app real en un `<iframe>` de 390 × 844 a la misma URL; dentro del iframe se simulan las zonas seguras de un iPhone (`--safe-top: 48px`).
- **Por qué:** una sola URL para compartir; el QR y el enlace siempre llevan a la app real. Decidir antes de pintar evita el parpadeo.
- **Descartado:** redirigir a una ruta `/marco` (cambia la URL y carga dos veces).

### 2026-12-02 · Historia nueva para el repo público
- **Decisión:** la rama `pages` es huérfana (sin el historial de `main`) y sus commits usan la identidad noreply de GitHub. No se publican las notas internas de trabajo (instrucciones de la noche, prompts, progreso y bloqueos con datos del servidor).
- **Por qué:** los commits de `main` llevan un correo personal y las notas internas tienen datos del servidor.

### 2026-12-02 · Texto oscuro sobre fondos oscuros: regla base fuera de las capas
- **Decisión:** las reglas base de `app/globals.css` (`a { color: inherit }`, formularios, botones) pasan a `@layer base`. La app queda solo en modo claro: `color-scheme: light`, `<meta name="color-scheme" content="light">` y la variante `dark:` de Tailwind atada a una clase que nunca se usa. `tests/contrast.test.ts` comprueba ≥ 4.5:1 en los colores fijos y en los niveles de aire y UV.
- **Por qué:** en Tailwind v4 las utilidades viven en capas y cualquier regla suelta les gana. `a { color: inherit }` anulaba `text-white` en todos los `<Link>`: el título de la tarjeta "Ahora en…" y el ícono de la cámara salían casi negros sobre `#1C2433`. No era el modo oscuro del sistema (la app no tenía `prefers-color-scheme`).

### 2026-12-02 · Espacio para la barra inferior
- **Decisión:** `#app-root` deja abajo `--bottom-nav-space` = 72 px (barra) + 30 px (cámara) + `max(20px, safe-area-inset-bottom)` + 24 px, en vez de `pb-32` fijo.
- **Por qué:** en iPhone, con la barra de gestos, 128 px no alcanzaban y "Acciones rápidas" quedaba tapada.

### 2026-12-02 · Logo oficial
- **Decisión:** se usan los archivos del kit `marca/` tal cual (copiados a `public/icons/` y `public/favicon.ico`); se borran los íconos genéricos y `scripts/gen-icons.py`, que los habría vuelto a dibujar. En la presentación de escritorio (fondo verde oscuro) se usa `ecopoli-logo-horizontal-oscuro.svg`, la variante del mismo kit para fondos oscuros; en "Acerca de" (fondo claro), `ecopoli-logo-horizontal.svg`. `marca/` no entra al build ni al repo.
- **Por qué:** el logo horizontal normal tiene "Eco" en `#16181D`: sobre `#143D2C` el contraste es ≈ 1,6:1.

### 2026-12-02 · Mapa de UV de Ecuador y un solo lugar por pantalla
- **Decisión:** en `/uv`, "Mapa regional" pasa a un mapa Leaflet (OSM, sin zoom con la rueda, 220 px) con 7 ciudades (Guayaquil, Manta, Quito, Riobamba, Cuenca, Puyo, Tena; una sola petición a Open-Meteo). Cada ciudad es un círculo con el pico del día en el color de la escala (variante con contraste ≥ 4,5:1). El lugar de la pantalla es un anillo oscuro con "Tú · N" (o "ESPOCH · N") y su valor sale de la misma serie que la tarjeta y el gráfico; ya no se marca "la ciudad más cercana".
- **Ubicación imprecisa:** si el dispositivo informa precisión peor que 3 km (típico de la ubicación por IP o red) no se usa: se muestra el campus con un aviso y el botón "Intentar de nuevo". Se pide `enableHighAccuracy` para que el teléfono use GPS.
- **Descartado:** mostrar la posición imprecisa con un círculo de error (los datos de aire y UV serían de otro lugar).

### 2026-12-02 · Enlaces "tachados" y la isla del marco
- **Decisión:** los enlaces usan `text-underline-position: under` y un desplazamiento fijo; la isla del teléfono de escritorio pasa a una franja del marco (52 px) fuera del iframe, y dentro del iframe ya no se simula zona segura superior.
- **Por qué:** en Safari el subrayado "desde la fuente" caía a media altura y parecía tachado; la isla superpuesta tapaba los títulos al hacer scroll.
