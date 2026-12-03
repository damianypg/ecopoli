# EcoPoli — Informe técnico

**Materia:** Sostenibilidad Ambiental · Escuela Superior Politécnica de Chimborazo (ESPOCH), Riobamba
**Carrera:** Ingeniería de Software · **Equipo:** `[NOMBRES DEL EQUIPO]`
**Fecha:** diciembre de 2026 · **Versión:** prototipo funcional para la presentación

> Todo lo relacionado con tachos y reportes de basura del campus usa **datos simulados** hasta que se haga el recorrido del campus. Las métricas de aire, UV y del clasificador son **reales** (obtenidas al entrenar y evaluar los modelos con datos públicos).

---

## 1. Problema

En Riobamba y en el campus de la ESPOCH conviven tres problemas ambientales cotidianos que el ciudadano no ve con facilidad:

1. **Radiación ultravioleta extrema.** Riobamba está a unos 2 750 m de altura y casi sobre la línea ecuatorial. A esa altura la atmósfera filtra menos radiación. En el histórico de CAMS para Riobamba (1 582 días, 2022–2026), el pico del UV **con cielo despejado** llega a 11 o más (nivel "extremo") prácticamente todos los días (mediana 15,5), y el pico **con las nubes reales** llega a nivel extremo en el 23 % de los días (mediana 9, "muy alto"). La gente sabe que "el sol quema", pero no a qué hora ni cuánto.
2. **Calidad del aire.** Tráfico, quemas, polvo y la ceniza de volcanes activos como el Sangay pueden empeorar el aire. No hay una forma sencilla de consultar el estado del aire en el lugar donde uno está.
3. **Residuos mal separados y mal ubicados.** Aunque existe una norma de colores para separar residuos (NTE INEN 2841), las personas dudan a qué tacho va cada cosa. Además, en el campus hay sitios con basura acumulada y tachos en lugares por donde casi nadie pasa. Poner más tachos no resuelve el problema si están mal ubicados.

## 2. Objetivos de Desarrollo Sostenible

| ODS | Cómo lo aborda EcoPoli |
|---|---|
| **3 · Salud y bienestar** | Alerta de UV y de calidad del aire con recomendaciones concretas (protector, horarios, evitar ejercicio al aire libre). |
| **11 · Ciudades y comunidades sostenibles** | Información ambiental abierta para la ciudad; reportes ciudadanos de basura acumulada en el espacio público del campus. |
| **12 · Producción y consumo responsables** | Clasificación correcta de residuos en la fuente, que es lo que permite reciclar. |
| **13 · Acción por el clima** | Conciencia sobre la exposición ambiental; datos abiertos que se pueden usar para decidir. |

## 3. Solución

EcoPoli es una aplicación web progresiva (PWA): se abre desde el navegador del celular, se puede instalar como app y abre sin conexión. Tiene cuatro piezas:

| Pieza | Qué ve el usuario | Qué hay detrás |
|---|---|---|
| **Calidad del aire** | Índice AQI, PM2.5, PM10, ozono, NO₂, recomendación y pronóstico de 24 h | Open-Meteo Air Quality API (modelo CAMS de Copernicus) |
| **Radiación UV** | Índice actual, pico del día, curva por hora, comparación con Guayaquil, Quito y Puyo, consejos | La misma API (`uv_index`, `uv_index_clear_sky`) |
| **Clasificar residuo** | Toma una foto y la app dice a qué tacho va, con su color y cómo prepararlo | Red neuronal MobileNetV2 que corre en el propio celular (TensorFlow.js) |
| **Mapa del campus** | Reportes de basura, tachos actuales y tachos sugeridos; botón para reportar | Modelo de ubicación: DBSCAN + optimización (set covering) |

Principios de diseño:

- **Privacidad:** los reportes son anónimos; a las fotos se les quitan los metadatos (incluida la ubicación GPS); la foto de Clasificar no se guarda salvo que el usuario corrija el resultado; la app explica para qué pide la ubicación o la cámara antes de pedirla.
- **Honestidad con los datos:** todo dato simulado dice "simulado"; los datos de aire y UV se presentan como modelados, no como un sensor en la calle.
- **Funciona sin servidor propio:** sin base de datos configurada, la app usa datos locales; con Supabase, los reportes se comparten.

## 4. Arquitectura

```mermaid
flowchart LR
    subgraph Celular["Celular (navegador / PWA)"]
        UI["Next.js + React<br/>Inicio · Aire · UV · Clasificar · Mapa · Reportar"]
        TFJS["TensorFlow.js<br/>modelo MobileNetV2 (4,6 MB)"]
        SW["Service worker<br/>caché sin conexión"]
        LS[("localStorage<br/>modo local")]
    end

    subgraph Externos["Servicios externos gratuitos"]
        OM["Open-Meteo<br/>Air Quality API (CAMS)"]
        OSM["OpenStreetMap<br/>teselas del mapa"]
    end

    subgraph Supabase["Supabase (opcional)"]
        PG[("Postgres + PostGIS<br/>bins · litter_reports · candidate_sites<br/>classifications · evaluations")]
        ST[("Storage<br/>fotos sin EXIF")]
    end

    subgraph ML["ml/ (Python, fuera de línea)"]
        AIR["air_uv<br/>histórico + pronóstico"]
        CLS["classifier<br/>entrenamiento Keras → TF.js"]
        BINS["bins<br/>DBSCAN + set covering"]
    end

    UI -- "aire y UV" --> OM
    UI -- "mapa" --> OSM
    UI --> TFJS
    UI <--> LS
    UI <-- "si hay claves" --> PG
    UI -- "foto al corregir" --> ST
    CLS -- "public/models/residuos" --> TFJS
    PG -- "reportes, tachos, sitios" --> BINS
    BINS -- "tachos-resultado.json" --> UI
    OM -- "histórico" --> AIR
    SW -.-> UI
```

| Capa | Tecnología | Por qué |
|---|---|---|
| Interfaz | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 | Estándar, rápido, se despliega gratis |
| Mapas | Leaflet + OpenStreetMap | Gratis y sin clave |
| Datos | Supabase (Postgres + PostGIS + Storage) con respaldo local | Consultas geográficas; la app funciona aunque no esté configurado |
| Aire y UV | Open-Meteo | Gratis, sin clave, licencia CC-BY 4.0 |
| Clasificador | TensorFlow/Keras → TensorFlow.js | Corre en el celular: la foto no sale del dispositivo |
| Análisis | Python: pandas, scikit-learn, PuLP + HiGHS, folium | Herramientas abiertas y reproducibles |
| Panel de administración | Contraseña en el servidor, cookie firmada de 8 h | Protege el informe interno |

Calidad: 62 pruebas automáticas en TypeScript (vitest) y 50 en Python (pytest), lint y build sin errores.

## 5. Datasets

Un **dataset** es una tabla (o una carpeta de fotos) con ejemplos ordenados que sirve para estudiar un fenómeno o entrenar un modelo.

| Dataset | Qué es | Tamaño | Uso | Licencia |
|---|---|---|---|---|
| **Histórico de aire y UV de Riobamba** | Valores por hora de PM2.5, PM10, ozono, NO₂, CO, AQI y UV para el centro de Riobamba, generados por el modelo atmosférico CAMS de Copernicus y servidos por Open-Meteo | 37 968 horas (3 de agosto de 2022 → 1 de diciembre de 2026), 8 variables | Explorar patrones y entrenar el modelo de pronóstico | CC-BY 4.0 |
| **TrashNet** | Fotos de residuos sobre fondo blanco tomadas en EE. UU. (Stanford): cartón, vidrio, metal, papel, plástico y basura no reciclable | ~2 500 fotos, 6 clases | Entrenar el clasificador | MIT |
| **Garbage Classification (12 clases)** — solo `battery` y `biological` | Fotos de pilas y de restos orgánicos recopiladas de internet | ~1 900 fotos de esas 2 clases | Agregar los tachos rojo (peligrosos) y verde (orgánicos), que TrashNet no tiene | Por verificar en Kaggle |
| **Escenario simulado del campus** | 240 reportes de basura (un semestre), 20 tachos actuales y 80 sitios candidatos dentro del polígono real del campus, generados por `ml/bins/simulate.py` con semilla fija | 340 registros | Probar el método de ubicación de tachos | **Simulado**, propio |
| **Polígono del campus** | Límite de la ESPOCH en OpenStreetMap (≈120 ha) | 29 vértices | Validar que los reportes estén dentro del campus y generar el escenario | ODbL |

El total del clasificador fue de **4 457 fotos**, divididas 70 % entrenamiento, 15 % validación y 15 % prueba (669 fotos que el modelo nunca vio).

Cada clase del modelo se asigna a un tacho según NTE INEN 2841 (asignación **por confirmar con la norma y el municipio**):

| Tacho | Color | Clases del modelo |
|---|---|---|
| Reciclables | Azul | plástico, vidrio, metal, papel, cartón |
| Orgánicos | Verde | orgánico (`biological`) |
| No reciclables | Negro | basura común (`trash`) |
| Peligrosos | Rojo | pilas (`battery`) |
| Especiales | Naranja | *(sin datos todavía)* |

## 6. Modelos y métricas obtenidas

### 6.1 Pronóstico de aire y UV (análisis)

**Pregunta:** ¿se puede pronosticar el UV y el PM2.5 de mañana mejor que con reglas simples?
**Modelo:** HistGradientBoosting (scikit-learn) con hora, día del año, elevación del sol y valores de los días anteriores.
**Evaluación:** el último año completo (2 dic 2025 → 1 dic 2026) como prueba, sin usarlo al entrenar. Se compara con dos referencias: **persistencia** ("mañana igual que hoy") y **climatología** (promedio de ese mes a esa hora).

| Variable | Persistencia | Climatología | Modelo | Mejora vs. persistencia |
|---|---|---|---|---|
| UV (horas de sol, 7–17 h) | 1,37 | 1,39 | **1,29** | 6 % |
| PM2.5 (µg/m³) | 3,72 | 3,73 | **2,60** | 30 % |

*Métrica: error absoluto medio (MAE); menos es mejor.*

**Lectura:** el modelo le gana a las dos referencias, pero en UV por poco: el UV depende de las nubes de mañana, que no se adivinan con datos de ayer. En PM2.5 la mejora es clara, aunque parte de ella viene de aprender el ciclo diario del propio modelo CAMS. Por eso la app **muestra el pronóstico oficial de CAMS**, no este modelo; el modelo es un ejercicio de análisis para la materia.

Dato relevante encontrado: al comparar fuentes para el mismo día, el UV con cielo despejado en Riobamba salió **16,2** en CAMS y **9,85** en el modelo meteorológico general de Open-Meteo. Se eligió CAMS porque a 2 750 m los valores medidos con cielo despejado suelen pasar de 14; la otra fuente subestimaría el riesgo.

### 6.2 Clasificador de residuos

**Modelo:** MobileNetV2 preentrenado en ImageNet (transfer learning). Primero se entrena solo la capa final (6 épocas) y luego se ajustan las últimas capas de la red (6 épocas). Imágenes de 224 × 224, aumentos (giros, recortes, brillo), pesos por clase para compensar clases con menos fotos.
**Entrenamiento:** en CPU de 4 núcleos, sin GPU, 32 minutos.
**Exportación:** TensorFlow.js, 4,6 MB. Se verificó que da la misma clase que el modelo original (diferencia máxima de probabilidad 0,011).

| Métrica en las 669 fotos de prueba | Valor |
|---|---|
| Acierto por clase (8 clases) | **87,6 %** |
| La clase correcta está entre las 2 más probables | 95,8 % |
| **Acierto por tacho** (lo que le importa al usuario) | **95,2 %** |

| Clase | Precisión | Sensibilidad (recall) |
|---|---|---|
| Pilas | 97 % | 99 % |
| Orgánico | 99 % | 99 % |
| Cartón | 92 % | 77 % |
| Vidrio | 82 % | 81 % |
| Metal | 76 % | 85 % |
| Papel | 87 % | 74 % |
| Plástico | 80 % | 78 % |
| Basura común | **43 %** | 75 % |

**Lectura:**
- La mayoría de los errores son entre reciclables (vidrio ↔ plástico, papel ↔ cartón): el tacho sigue siendo el azul. Por eso el acierto por tacho es mayor que por clase.
- El error más importante: 20 reciclables (sobre todo papel) fueron enviados al tacho negro. La clase "basura común" tiene pocas fotos y es muy variada.
- Pilas y orgánicos salen casi perfectos, en parte porque vienen de otro dataset con otro estilo de foto: el modelo puede reconocer "de qué dataset viene la foto". En fotos reales hay que esperar menos.
- Si la confianza es menor a 60 %, la app dice "No estoy seguro" y muestra las dos opciones más probables.

### 6.3 Ubicación de tachos

Se explica en la sección siguiente. Resultado con el **escenario simulado**:

| | Valor (SIMULADO) |
|---|---|
| Tachos actuales | 20 |
| **Tachos recomendados** | **14** (5 se mantienen, 9 se reubican, 0 nuevos, 6 sobran) |
| Basura a ≤ 30 m de un tacho | **44 % → 81 %** |
| Basura de las zonas de acumulación cubierta | 51 % → 94 % |
| Zonas de acumulación encontradas | 11 (eps = 29 m) |
| Para cubrir el 100 % de cada zona | 22 tachos |
| Punto de rendimiento decreciente | 11 tachos |

En el escenario simulado, **menos tachos, mejor ubicados, cubren casi el doble de basura**. Estos números cambiarán con los datos reales del recorrido.

## 7. Metodología de ubicación de tachos

La pregunta es: **¿cuántos tachos necesita el campus y dónde?** No se busca llenar el campus de tachos ni moverlos cada mes: la evaluación se repite **cada 1 o 2 años**.

1. **Recolección.** Durante un semestre se registran reportes de basura acumulada (ubicación, tipo de residuo y cantidad), los tachos existentes (ubicación, color, estado) y sitios candidatos donde sí se puede poner un tacho. Fuentes: el recorrido del equipo y los reportes de la app.
2. **Peso de cada reporte.** Poca = 1, media = 2, mucha = 4.
3. **Zonas de acumulación (DBSCAN).** Algoritmo que agrupa reportes cercanos. Un grupo es zona si junta un peso mínimo de 6 dentro de una distancia *eps*. *eps* se elige con el gráfico de k-distancias (el "codo" de la curva; en el escenario simulado, 29 m). Lo que no forma grupo es basura ocasional y no justifica un tacho propio.
4. **Mínimo número de tachos (set covering).** Programación entera (PuLP + HiGHS). Un tacho cubre la basura a 30 m o menos. Se elige el menor número de tachos, entre los existentes y los sitios candidatos, que cubra al menos el 90 % de cada zona. Ante empate, se prefiere usar tachos existentes y luego cubrir más basura.
5. **Curva de cobertura (maximal covering).** Para 1, 2, 3… tachos se calcula la máxima basura que se puede cubrir. La curva muestra desde qué número cada tacho adicional aporta poco (< 3 %).
6. **Plan de acción.** Color del tacho según el residuo que domina a su alrededor (punto doble si otra categoría pasa del 30 %); qué tachos se **mantienen**, cuáles se **reubican** (emparejamiento que minimiza la distancia total de traslado), cuáles son **nuevos** y cuáles **sobran**. Los tachos rojos y naranjas no se reubican automáticamente: se revisan en campo.
7. **Salidas.** Informe en Markdown, mapa interactivo, curva de cobertura y un JSON que lee la app (Mapa e informe de administración).

Por qué 90 % y no 100 %: los bordes dispersos de las zonas hacen que el último 10 % cueste muchos tachos. En el escenario simulado, el 100 % pide 22 tachos (8 más) para ganar 3,5 puntos de cobertura.

Detalle completo, formato del CSV del recorrido y protocolo de reevaluación: `ml/bins/README.md`.

## 8. Limitaciones

- **Aire y UV son datos modelados, no medidos.** Open-Meteo entrega el modelo CAMS con celdas de unos 45 km: Riobamba y el campus caen en la misma celda. No detecta un foco local (un bus, una quema cercana). La app lo dice junto a los datos.
- **El clasificador no se entrenó con residuos ecuatorianos.** TrashNet son fotos de EE. UU. sobre fondo blanco; los envases, marcas y fondos del campus son distintos. El acierto en la calle será menor que el 95 % medido en el laboratorio.
- **Categorías incompletas.** El tacho naranja (especiales) no tiene datos: el modelo nunca lo dirá. En peligrosos solo reconoce pilas (no medicamentos ni químicos).
- **Datos del campus simulados.** Los tachos y reportes que muestra la app y el resultado de 14 tachos salen de un escenario simulado. Los números reales dependen del recorrido del equipo.
- **Colores de tachos por confirmar** con el texto de la NTE INEN 2841 y con lo que usa el municipio de Riobamba y la ESPOCH.
- **Sin pruebas con usuarios todavía.** La app se probó con pruebas automáticas, no con personas.
- **La base de datos en la nube aún no está configurada**; sin ella, los reportes quedan solo en el celular de quien los hizo.

## 9. Trabajo futuro

1. **Sensores propios con ESP32** para validar aire y UV: un sensor de partículas (p. ej. PMS5003) y uno de UV (p. ej. GUVA-S12SD o VEML6075) en el campus, enviando datos a Supabase. Sirve para medir cuánto se desvía el modelo CAMS en Riobamba y, si hace falta, corregirlo.
2. **Reentrenar el clasificador con fotos locales**: fotos tomadas en el campus y las correcciones que hacen los usuarios con el botón "Corregir" (revisadas a mano antes de usarlas). Completar medicamentos, químicos, electrónicos y voluminosos.
3. **Hacer el recorrido del campus** con un formulario en la app, cargar los datos reales y correr `ml/bins` para obtener la recomendación real. Repetir cada 1–2 años.
4. **Configurar Supabase** y restringir el registro de tachos a administradores.
5. **Validar con la Dirección de Mantenimiento de la ESPOCH** y con el municipio el número de tachos, los colores y la logística de recolección.
6. **Pruebas de usabilidad** con estudiantes y personal del campus.

## 10. Reproducibilidad

Todo el código, las pruebas y los pasos para repetir cada resultado están en el repositorio: `README.md` (cómo correr cada parte), `ml/*/README.md` (detalle de cada modelo), `DECISIONES.md` (cada decisión técnica con su razón) y `docs/guion-demo.md` (demo).

## Fuentes de datos y atribuciones

- Open-Meteo Air Quality API — <https://open-meteo.com/en/docs/air-quality-api>. Datos de Copernicus Atmosphere Monitoring Service (CAMS), CC-BY 4.0.
- Thung, G. y Yang, M. (2016). *Classification of Trash for Recyclability Status* (TrashNet). Stanford University. Licencia MIT.
- Mostafa, M. *Garbage Classification (12 classes)*, Kaggle (licencia por verificar).
- Sandler, M. et al. (2018). *MobileNetV2: Inverted Residuals and Linear Bottlenecks*. CVPR.
- Ester, M. et al. (1996). *A density-based algorithm for discovering clusters in large spatial databases with noise* (DBSCAN). KDD.
- Church, R. y ReVelle, C. (1974). *The maximal covering location problem*. Papers of the Regional Science Association.
- OpenStreetMap, © colaboradores de OpenStreetMap (ODbL).
- INEN. NTE INEN 2841:2014. *Gestión ambiental. Estandarización de colores para recipientes de depósito y almacenamiento temporal de residuos sólidos*.
