# ml/bins — ¿Cuántos tachos necesita el campus y dónde?

Este módulo responde una pregunta concreta: **con la basura que se ve en el campus, ¿cuántos tachos hacen falta y en qué lugares?** La idea no es llenar el campus de tachos ni moverlos cada mes. Es cubrir la mayor cantidad de basura con el menor número de tachos, usando primero los que ya existen, y **repetir la evaluación cada 1–2 años**.

> ⚠️ **Los resultados que hay hoy en `output/` usan DATOS SIMULADOS** (`simulate.py`). Sirven para mostrar el método. Los números reales saldrán del recorrido del campus.

## Cómo correrlo

```bash
# desde la raíz del proyecto, con el entorno .venv
.venv/bin/pip install -r ml/requirements.txt

.venv/bin/python ml/bins/report.py                       # escenario SIMULADO
.venv/bin/python ml/bins/report.py --csv recorrido.csv   # datos del recorrido
.venv/bin/python ml/bins/report.py --geojson datos.geojson
.venv/bin/python ml/bins/report.py --supabase            # tablas de Supabase (.env.local)

# opciones
--radio 30            # R: metros que una persona camina hasta un tacho
--eps auto            # tamaño de zona de DBSCAN (auto = gráfico de k-distancias)
--min-samples 6       # peso mínimo para que un grupo de reportes sea "zona"
--cobertura-zona 0.9  # parte de cada zona que debe quedar cubierta
```

Tarda unos segundos. Deja en `ml/bins/output/`:

| Archivo | Qué es |
|---|---|
| `informe.md` | Informe para leer: número recomendado, tachos a mantener, reubicar, nuevos y sobrantes, cobertura antes y después, curva. |
| `mapa.html` | Mapa interactivo (ábrelo en el navegador; necesita internet para el fondo de OpenStreetMap). Capas: reportes, zonas, tachos actuales, recomendación con su radio. |
| `resultado.json` | Lo que lee la app. Se copia a `public/data/tachos-resultado.json` (tipo en `lib/bins-result.ts`). |
| `curva_cobertura.png` | Basura cubierta vs. número de tachos. |
| `k_distancias.png` | Gráfico para elegir `eps`. |
| `escenario-simulado.csv` | El escenario simulado escrito con el formato del recorrido (sirve de ejemplo). Lo genera `simulate.py`. |

Archivos de código:

| Archivo | Qué hace |
|---|---|
| `simulate.py` | Escenario simulado y reproducible (semilla fija 2841). |
| `load.py` | Carga CSV, GeoJSON o Supabase; valida; proyecta a metros (UTM 17S, EPSG:32717). |
| `model.py` | DBSCAN + set covering + maximal covering + tipo de tacho + plan de acción. |
| `report.py` | Corre todo y escribe las salidas. |
| `generate_seed.py` | Copia el escenario simulado a la semilla de la app (`lib/data/seed/`, `supabase/seed.sql`), así el mapa de la app muestra los mismos datos. |

Pruebas: `.venv/bin/python -m pytest ml/tests/test_bins.py` (casos hechos a mano con respuesta conocida, por ejemplo "3 grupos separados → 3 tachos").

---

## El método, en simple

Imagina que tienes en un mapa del campus cada lugar donde alguien vio basura tirada durante un semestre.

### 1. Pesar cada reporte

No es lo mismo un papel que una funda llena. Cada reporte pesa según la cantidad:

| Cantidad | Peso |
|---|---|
| poca | 1 |
| media | 2 |
| mucha | 4 |

### 2. Encontrar las zonas donde la basura se repite (DBSCAN)

DBSCAN es un algoritmo que agrupa puntos cercanos. Funciona con dos reglas:

- **eps** (metros): dos reportes son "vecinos" si están a menos de eps metros.
- **min_samples** (peso): un grupo es una **zona de acumulación** solo si junta al menos ese peso. Con 6, hacen falta por ejemplo 3 reportes de cantidad media o 2 de mucha en el mismo sitio.

Lo que no forma grupo queda como **ruido**: basura ocasional (un papel que se voló). El ruido **no** pide un tacho propio; si algún tacho lo alcanza, mejor, pero no se pone un tacho solo por él. Así se evita "llenar el campus de tachos".

**¿Cómo se elige eps? Con el gráfico de k-distancias** (`k_distancias.png`). Para cada reporte se mide la distancia a su 4.º vecino más cercano y se ordenan de menor a mayor. En las zonas densas esa distancia es corta (pocos metros); en la basura suelta se dispara. La curva es plana y de pronto sube: ese **codo** separa "zona" de "ruido" y es el eps. El programa lo encuentra solo (el punto más alejado de la recta que une los extremos de la curva) y lo limita entre 10 y 50 m, que es lo razonable en un campus. Se puede fijar a mano con `--eps`.

**¿Y min_samples?** La regla general para DBSCAN en 2 dimensiones es al menos 3–4 puntos. Como aquí cada punto tiene peso, se pide un peso de 6: algo que se repite, no un hallazgo aislado. Con un semestre de datos es un umbral bajo pero no trivial. Si hay muchos más reportes (por ejemplo, la app se usa mucho), conviene subirlo.

### 3. Elegir el menor número de tachos que cubre las zonas (set covering)

Un tacho "cubre" la basura que está a **R metros** o menos (por defecto **30 m**, lo que alguien camina para botar algo).

Los lugares posibles para un tacho son:
- los **tachos que ya existen**, y
- los **sitios candidatos** que el equipo anotó en el recorrido (lugares donde sí se puede poner un tacho: hay piso firme, no estorba, el personal de limpieza llega).

El modelo de **set covering** (programación entera con PuLP) busca **el menor número de tachos** tal que **cada zona** quede cubierta al menos en un **90 %** de su basura. ¿Por qué 90 % y no 100 %? Porque las zonas tienen bordes dispersos, y perseguir los últimos reportes del borde cuesta muchos tachos por muy poca basura. El informe muestra los dos números: en el escenario simulado, el 90 % pide 14 tachos y el 100 % pide 22 (8 más para ganar unos 3,5 puntos de cobertura). Con `--cobertura-zona 1` se usa el criterio estricto.

Cuando hay empate (varias soluciones con el mismo número de tachos), se elige:
1. la que **usa más tachos existentes** (menos compras, menos cambios): es el "pequeño costo" de un tacho nuevo;
2. y, si sigue el empate, la que cubre más basura en total.

El orden importa: primero el número, después el costo. Un tacho existente nunca hace que el modelo recomiende **más** tachos de los necesarios.

### 4. ¿Cuántos tachos vale la pena tener? (maximal covering)

Otra forma de preguntar: "si solo tengo P tachos, ¿dónde los pongo para cubrir la mayor cantidad de basura?". El modelo de **maximal covering** lo resuelve para P = 1, 2, 3… y dibuja la **curva de cobertura** (`curva_cobertura.png`).

La curva sube rápido al principio (los primeros tachos van a las zonas con más basura) y luego se aplana. El informe marca:
- **rendimiento decreciente**: desde ahí, cada tacho extra cubre menos del 3 % de la basura. Es el mínimo razonable si el presupuesto es muy ajustado;
- **recomendado**: el resultado del set covering (ninguna zona queda desatendida);
- **hoy**: cuántos tachos hay y cuánta basura cubren. Si el punto de "hoy" está muy por debajo de la curva, el problema no es la cantidad de tachos sino **dónde están**.

### 5. Qué tacho poner y qué hacer con los actuales

- **Color**: el de la categoría de residuo que más pesa entre los reportes a ≤ R del tacho (INEN 2841: azul reciclables, verde orgánicos, negro no reciclables, rojo peligrosos, naranja especiales; **por confirmar con la norma y el municipio**). Si otra categoría tiene ≥ 30 % del peso, se sugiere un **punto doble** (dos tachos juntos).
- **Mantener**: un tacho actual que quedó elegido. Si su color no coincide con la basura de su zona, o está dañado o sin tapa, el informe lo dice.
- **Reubicar**: un tacho actual que no quedó elegido se mueve a un sitio nuevo que sí lo necesita, en vez de comprar uno. Se emparejan tachos y sitios para que la distancia total de los traslados sea mínima. Los tachos **rojos y naranjas no se reubican** como tacho común (suelen estar junto a un laboratorio o taller por una razón que el modelo no ve).
- **Nuevo**: hace falta comprarlo (solo si ya no quedan tachos actuales para mover).
- **Sobrante**: tacho actual que ya no hace falta. El informe dice cuánta basura dejaría de cubrirse al quitarlo (en general, nada: está en un lugar sin reportes o junto a otro tacho).

### Resultado con el escenario simulado

| | |
|---|---|
| Tachos actuales | 20 |
| Recomendados | **14** (5 se mantienen, 9 se reubican, 0 nuevos, 6 sobran) |
| Basura a ≤ 30 m de un tacho | **44 % → 81 %** |

Es decir: **con menos tachos, mejor ubicados, se cubre casi el doble de basura**. Repetimos: datos simulados.

---

## Formato de los datos del recorrido

### CSV (un solo archivo)

Una fila por cosa encontrada. La columna `registro` dice qué es: `reporte` (basura acumulada), `tacho` (tacho existente) o `candidato` (lugar donde se podría poner un tacho). Las columnas que no aplican se dejan vacías. Acepta coma, punto y coma o tabulador como separador, y UTF-8. Los nombres de columna coinciden con las tablas de la base de datos (`supabase/migrations/20261202000100_base.sql`).

| Columna | Para | Obligatoria | Valores |
|---|---|---|---|
| `registro` | todos | sí | `reporte`, `tacho`, `candidato` |
| `id` | todos | no | texto único (si falta se numera) |
| `lat`, `lon` | todos | **sí** | grados decimales WGS84 (GPS del teléfono), ej. `-1.65452`, `-78.67846` |
| `fecha` | todos | no | ISO 8601, ej. `2027-04-15T10:30:00-05:00` |
| `waste_type` | reporte | sí | `reciclables`, `organicos`, `no_reciclables`, `peligrosos`, `especiales` (el dominante) |
| `quantity` | reporte | sí | `poca`, `media`, `mucha` |
| `source` | reporte | no | `recorrido` (por defecto) o `app` |
| `color` | tacho | sí* | `azul`, `verde`, `negro`, `rojo`, `naranja` |
| `category` | tacho | sí* | igual que `waste_type` (*basta con `color` o `category`) |
| `capacity_l` | tacho | no | litros, ej. `120` |
| `condition` | tacho | no | `bueno`, `danado`, `sin_tapa` |
| `fill_level` | tacho | no | `vacio`, `medio`, `lleno`, `desbordado` |
| `litter_around` | tacho | no | `ninguna`, `poca`, `mucha` (basura alrededor del tacho) |
| `campus_zone` | tacho | no | texto libre, ej. `Centro` |
| `description` | candidato | no | ej. `Junto a la puerta del bar` |
| `feasible` | candidato | no | `true`/`false` (por defecto `true`; `false` = se anotó pero no sirve) |
| `notes` | todos | no | observaciones |
| `simulated` | todos | no | `true` solo para datos de prueba (por defecto `false`) |

Ejemplo:

```csv
registro,id,lat,lon,fecha,waste_type,quantity,source,color,category,capacity_l,condition,fill_level,litter_around,campus_zone,description,feasible,notes,simulated
reporte,r001,-1.65060,-78.68450,2027-04-15T10:30:00-05:00,reciclables,media,recorrido,,,,,,,,,,,false
tacho,t001,-1.65059,-78.68445,2027-04-15T10:32:00-05:00,,,,azul,reciclables,120,bueno,lleno,poca,Centro,,,,false
candidato,c001,-1.65070,-78.68440,,,,,,,,,,,,Junto a la puerta del bar,true,,false
```

`output/escenario-simulado.csv` es un ejemplo completo con este formato.

**Qué hace el cargador con errores**: descarta filas sin `lat`/`lon` válidos, cambia `waste_type`/`quantity` desconocidos por `no_reciclables`/`media`, deduce la categoría de un tacho por su color y avisa de los puntos fuera del polígono del campus. Todos los avisos salen en el informe; nunca se inventan coordenadas.

**Recomendaciones para el recorrido** (la guía completa se hará con el formulario):
- Recorrer **todo** el campus con una ruta fija, no solo donde "se sabe" que hay basura; si no, el modelo solo ve lo que se fue a buscar.
- Repetir el recorrido varias veces en el semestre, a distintas horas (después del almuerzo, fin de la tarde).
- Anotar **candidatos** cerca de cada lugar con basura: el modelo solo puede recomendar sitios que alguien anotó. Si el informe dice "reportes sin ningún sitio posible a ≤ R", falta anotar candidatos ahí.

### GeoJSON

Una `FeatureCollection` de puntos (`Point`, coordenadas `[lon, lat]`) con las mismas columnas en `properties` (sin `lat`/`lon`).

### Supabase

Con `NEXT_PUBLIC_SUPABASE_URL` (o `SUPABASE_URL`) y una clave en el entorno o en `.env.local`, `--supabase` lee `litter_reports`, `bins` y `candidate_sites` por la API REST. Con la clave `anon` solo se ve lo que permiten las políticas RLS; para leer todo, usar `SUPABASE_SERVICE_ROLE_KEY` (nunca en el navegador ni en el repo). No se lee `recorded_by`.

### Distancias

Las coordenadas GPS (grados) se convierten a metros con la proyección **UTM zona 17 Sur (EPSG:32717)**, la de Riobamba. En un área del tamaño del campus el error de distancia es de milímetros.

---

## Protocolo de reevaluación (cada 1–2 años)

1. **Medir antes** (línea base). Durante **al menos un semestre** académico, recorrer el campus con la ruta fija y registrar reportes, tachos y sitios candidatos. Sumar también los reportes de la app.
2. **Correr el modelo**: `report.py --csv recorrido.csv` (o `--supabase`). Revisar el informe y el mapa **en campo** con el área de mantenimiento: ¿se puede poner un tacho ahí?, ¿hay una razón para un tacho que el modelo marca como sobrante?
3. **Implementar** los cambios de una sola vez: reubicar, retirar, comprar, repintar o rotular colores. Anotar la fecha.
4. **Dejar estable** la ubicación de los tachos. No se mueven cada mes: la gente aprende dónde están.
5. **Medir después**: el semestre siguiente, el mismo recorrido, la misma ruta y frecuencia.
6. **Indicador de impacto**: **basura fuera de los tachos** = peso total de los reportes por recorrido (o por semana), antes vs. después. También: % de esa basura a ≤ R de un tacho y número de zonas de acumulación. Si la basura fuera de los tachos baja, la intervención funcionó; si no baja aunque la cobertura subió, el problema es otro (hábitos, recolección, tachos llenos) y hace falta otra acción (campaña, frecuencia de recolección, capacidad).
7. **Repetir en 1–2 años** o antes si el campus cambia (un edificio nuevo, un bar que se mueve, una parada nueva). Guardar cada corrida en la tabla `evaluations` (parámetros + `resultado.json`) para comparar.

Para que la comparación sea justa: usar el **mismo R, eps (fijado a mano con el valor de la primera vez) y min_samples** en ambas corridas, y la misma ruta de recorrido.

---

## Parámetros: cuándo cambiarlos

| Parámetro | Por defecto | Subirlo si… | Bajarlo si… |
|---|---|---|---|
| `--radio` (R) | 30 m | el campus es muy abierto y la gente camina más | hay muchos obstáculos (escaleras, muros) |
| `--eps` | automático | las zonas salen partidas en pedazos | zonas distintas se juntan en una sola |
| `--min-samples` | 6 | hay muchísimos reportes y salen zonas sin importancia | hay pocos reportes y no aparece ninguna zona |
| `--cobertura-zona` | 0,9 | se quiere cubrir los bordes de cada zona (más tachos) | el presupuesto es muy ajustado |

## Límites

- El modelo solo ve la basura **reportada**: lo que no se reporta parece limpio.
- R es una distancia en línea recta, no a pie.
- No modela capacidad ni frecuencia de recolección: un punto con mucha basura puede necesitar un tacho más grande, no dos.
- Los tipos de tacho salen del tipo de residuo **dominante** anotado en cada reporte, que es una estimación visual.

---

## Detalle técnico (formulación)

Notación: reportes i con peso wᵢ; sitios j (existentes E y candidatos C); aᵢⱼ = 1 si dist(i, j) ≤ R; zonas k con reportes Iₖ (solo los alcanzables, con algún aᵢⱼ = 1); α = cobertura exigida por zona.

Variables: xⱼ ∈ {0, 1} (hay tacho en j); zᵢ ∈ [0, 1] (reporte i cubierto).

**Set covering con cobertura por zona** (lexicográfico):

```
zᵢ ≤ Σⱼ aᵢⱼ xⱼ                         ∀ i
Σ_{i∈Iₖ} wᵢ zᵢ ≥ α · Σ_{i∈Iₖ} wᵢ          ∀ zona k
1) min Σⱼ xⱼ                         → P*
2) min Σ_{j∈C} xⱼ   s.a. Σⱼ xⱼ = P*   (preferir existentes)
3) max Σᵢ wᵢ zᵢ     s.a. lo anterior  (más basura cubierta)
```

Con α = 1 es el set covering clásico (Toregas et al., 1971).

**Maximal covering** (Church y ReVelle, 1974), para cada P:

```
max Σᵢ wᵢ zᵢ   s.a.  zᵢ ≤ Σⱼ aᵢⱼ xⱼ,  Σⱼ xⱼ ≤ P
desempate: min Σ_{j∈C} xⱼ manteniendo la cobertura óptima
```

Solver: HiGHS (vía PuLP 4). Se usa **sin presolve** porque el presolve de HiGHS 1.16 declaró infactible un modelo factible de la etapa 2 (ver `DECISIONES.md`); los modelos son pequeños (≈100 sitios × 240 reportes) y se resuelven en milisegundos.

**Reubicación**: problema de asignación (algoritmo húngaro, `scipy.optimize.linear_sum_assignment`) entre tachos actuales no elegidos y sitios nuevos elegidos, minimizando la distancia total.

Referencias:
- Ester, M., Kriegel, H.-P., Sander, J., Xu, X. (1996). *A density-based algorithm for discovering clusters in large spatial databases with noise*. KDD-96.
- Toregas, C., Swain, R., ReVelle, C., Bergman, L. (1971). *The location of emergency service facilities*. Operations Research 19(6).
- Church, R., ReVelle, C. (1974). *The maximal covering location problem*. Papers of the Regional Science Association 32.
- INEN (2014). NTE INEN 2841: Gestión ambiental. Estandarización de colores para recipientes de depósito y almacenamiento temporal de residuos sólidos.
