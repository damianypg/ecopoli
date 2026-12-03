# Informe: cuántos tachos necesita el campus y dónde

> **DATOS SIMULADOS.** Este informe usa un escenario de prueba generado por `ml/bins/simulate.py`. Los reportes, tachos y sitios NO son un relevamiento real del campus ESPOCH; sirven para mostrar el método. Los números cambiarán con los datos del recorrido.

- Fuente: Escenario simulado (simulate.py)
- Periodo de los reportes: 2026-04-06 a 2026-08-27
- Generado: 2026-12-02 con `ml/bins/report.py`

## Resumen

| | Valor |
|---|---|
| Tachos actuales | **20** |
| **Tachos recomendados** | **14** |
| … se mantienen donde están | 5 |
| … se reubican (se mueve un tacho actual) | 9 |
| … nuevos (hay que comprarlos) | 0 |
| Tachos actuales que sobran | 6 |
| Basura cubierta hoy (a ≤ 30 m de un tacho) | 44 % |
| Basura cubierta con la propuesta | **81 %** |
| Basura de las zonas de acumulación cubierta hoy → con la propuesta | 51 % → 94 % |
| Para cubrir el 100 % de cada zona harían falta | 22 tachos (84 % del total) |

Se analizaron 240 reportes (peso total 457; poca = 1, media = 2, mucha = 4). DBSCAN encontró **11 zonas de acumulación**; 44 reportes (peso 65) quedaron sueltos como basura ocasional y no justifican un tacho por sí solos.

### Respuesta corta

El campus necesita **14 puntos con tacho** (6 menos que hoy). No hace falta comprar todo nuevo: 5 se quedan donde están, 9 se mueven desde lugares donde casi no hay basura. Con eso la basura a menos de 30 m de un tacho pasa de 44 % a 81 %.

## Curva de cobertura: ¿cuántos tachos vale la pena tener?

![Cobertura vs número de tachos](curva_cobertura.png)

Para cada número de tachos P, el modelo de *maximal covering* busca la mejor ubicación posible y calcula qué parte de la basura queda a ≤ R metros. Los primeros tachos cubren mucho; después cada tacho extra agrega cada vez menos.

- Con **11 tachos** ya se llega al punto de rendimiento decreciente: desde ahí, cada tacho adicional cubre menos del 3 % de la basura. Es el **mínimo razonable** si el presupuesto es muy ajustado.
- La recomendación (**14**) es la del set covering: el menor número que cubre al menos el 90 % de la basura de **cada** zona, para que ninguna zona quede desatendida.
- Cubrir el 100 % de cada zona costaría 22 tachos: 8 más para ganar 3,5 puntos de cobertura: poco a cambio de bastante.

| Tachos (P) | Basura cubierta | Ganancia del último tacho |
|---|---|---|
| 1 | 13,1 % | +13,1 % |
| 2 | 23,9 % | +10,7 % |
| 3 | 33,9 % | +10,1 % |
| 4 | 42,0 % | +8,1 % |
| 5 | 48,6 % | +6,6 % |
| 6 | 54,7 % | +6,1 % |
| 7 | 60,2 % | +5,5 % |
| 8 | 65,0 % | +4,8 % |
| 9 | 68,7 % | +3,7 % |
| 10 | 72,2 % | +3,5 % |
| 11 ← rendimiento decreciente | 75,3 % | +3,1 % |
| 12 | 77,2 % | +2,0 % |
| 13 | 79,0 % | +1,8 % |
| 14 ← recomendado | 80,7 % | +1,8 % |
| 15 | 81,8 % | +1,1 % |
| 16 | 82,7 % | +0,9 % |
| 17 | 83,6 % | +0,9 % |
| 18 | 84,0 % | +0,4 % |
| 19 | 84,2 % | +0,2 % |
| 20 | 84,5 % | +0,2 % |
| 21 | 84,7 % | +0,2 % |
| 22 | 84,9 % | +0,2 % |
| 23 | 85,1 % | +0,2 % |
| 24 | 85,3 % | +0,2 % |
| 25 | 85,6 % | +0,2 % |

## Zonas de acumulación (DBSCAN)

| Zona | Reportes | Peso | Tamaño (radio) | Residuo dominante | Cubierta hoy | Con la propuesta |
|---|---|---|---|---|---|---|
| 2 | 29 | 67 | 36 m | Reciclables | 0 % | 93 % |
| 6 | 26 | 62 | 46 m | Orgánicos | 98 % | 97 % |
| 1 | 24 | 53 | 34 m | Reciclables | 100 % | 92 % |
| 8 | 27 | 48 | 43 m | No reciclables | 81 % | 96 % |
| 7 | 20 | 32 | 51 m | Reciclables | 0 % | 78 % |
| 4 | 16 | 31 | 34 m | Reciclables | 0 % | 97 % |
| 0 | 16 | 29 | 44 m | No reciclables | 0 % | 97 % |
| 5 | 14 | 25 | 25 m | Reciclables | 100 % | 100 % |
| 3 | 12 | 23 | 28 m | Reciclables | 96 % | 96 % |
| 9 | 8 | 14 | 24 m | Reciclables | 0 % | 100 % |
| 10 | 4 | 8 | 22 m | No reciclables | 0 % | 100 % |

## Tachos a mantener (5)

| Tacho | Ubicación (lat, lon) | Color hoy | Color recomendado | Cubre | Observaciones |
|---|---|---|---|---|---|
| `b916b5a2` | -1.65452, -78.67846 | azul | **verde** | 24 reportes | Hoy es azul; la basura de su zona es sobre todo orgánicos: cambiar a verde o sumar un tacho verde. Conviene un punto doble: también azul (reciclables). |
| `8cbde029` | -1.65059, -78.68445 | azul | **azul** | 23 reportes | Estado: dañado → reparar o reemplazar. Conviene un punto doble: también verde (orgánicos). |
| `4714bfd0` | -1.64909, -78.68503 | negro | **negro** | 18 reportes | Estado: dañado → reparar o reemplazar. Conviene un punto doble: también azul (reciclables). |
| `49e14a96` | -1.65345, -78.68050 | azul | **azul** | 14 reportes | Estado: sin tapa → reparar o reemplazar. |
| `97fdb45d` | -1.65596, -78.67646 | negro | **negro** | 11 reportes | Conviene un punto doble: también azul (reciclables). |

## Tachos a reubicar (9)

Son tachos actuales en lugares con poca basura. En vez de comprar uno nuevo, se mueven a un sitio que sí la necesita.

| Tacho | Desde | Hacia | Distancia | Color recomendado | Cubre | Observaciones |
|---|---|---|---|---|---|---|
| `086ea1a5` | -1.65439, -78.67344 | -1.65683, -78.67455 | 296 m | **azul** | 16 reportes | El tacho que se mueve es negro: rotularlo/pintarlo de azul. Conviene un punto doble: también verde (orgánicos). |
| `7dbaa778` | -1.65762, -78.67772 | -1.65798, -78.67746 | 49 m | **azul** | 15 reportes | El tacho que se mueve es negro: rotularlo/pintarlo de azul. Conviene un punto doble: también negro (no reciclables). |
| `efbededf` | -1.65617, -78.67271 | -1.65717, -78.67445 | 224 m | **azul** | 11 reportes | El tacho que se mueve es negro: rotularlo/pintarlo de azul. Conviene un punto doble: también verde (orgánicos). |
| `4d532103` | -1.65444, -78.67860 | -1.65996, -78.67849 | 610 m | **negro** | 15 reportes | El tacho que se mueve es azul: rotularlo/pintarlo de negro. |
| `213d5299` | -1.64900, -78.68496 | -1.64884, -78.68509 | 23 m | **azul** | 8 reportes | Conviene un punto doble: también negro (no reciclables). |
| `30b17dbd` | -1.65279, -78.68377 | -1.65233, -78.68146 | 263 m | **azul** | 9 reportes | El tacho que se mueve es verde: rotularlo/pintarlo de azul. Conviene un punto doble: también negro (no reciclables). |
| `0af3d7cc` | -1.65723, -78.67571 | -1.65915, -78.67590 | 214 m | **azul** | 8 reportes | Conviene un punto doble: también verde (orgánicos). |
| `3a3dd769` | -1.65293, -78.68175 | -1.65254, -78.68133 | 63 m | **azul** | 8 reportes | El tacho que se mueve es negro: rotularlo/pintarlo de azul. |
| `0a7cdb42` | -1.65057, -78.68330 | -1.65160, -78.68265 | 135 m | **negro** | 4 reportes | — |

## Tachos nuevos (0)

Ninguno: alcanza con mantener y reubicar los tachos actuales.

## Tachos que sobran (6)

Se pueden retirar, guardar como repuesto o dejar si hay otra razón (por ejemplo, eventos). La columna "basura que se deja de cubrir" es la que SOLO ese tacho alcanzaba.

| Tacho | Ubicación (lat, lon) | Color | Basura que se deja de cubrir | Nota |
|---|---|---|---|---|
| `5c290462` | -1.65045, -78.68447 | negro | peso 4 de 47 |  |
| `f2172f83` | -1.65052, -78.68462 | negro | peso 4 de 48 |  |
| `85d209da` | -1.64847, -78.68318 | azul | nada (no hay reportes a ≤ R) |  |
| `478f25d6` | -1.65023, -78.68281 | negro | nada (no hay reportes a ≤ R) |  |
| `e091e626` | -1.65752, -78.67562 | rojo | nada (no hay reportes a ≤ R) | Tacho rojo (peligrosos): revisar en campo antes de retirarlo; no se reubica como tacho común. |
| `d79da7fa` | -1.64898, -78.68366 | azul | nada (no hay reportes a ≤ R) |  |

## Mapa

Abre [`mapa.html`](mapa.html) en el navegador (necesita internet para las teselas de OpenStreetMap). Capas: reportes, zonas DBSCAN, tachos actuales y recomendación con su radio de cobertura.

## Parámetros y cómo se eligieron

![Gráfico de k-distancias](k_distancias.png)

- **R = 30 m**: distancia máxima que una persona camina para botar algo. Un tacho cubre la basura dentro de ese radio.
- **eps = 29 m** (automático): para cada reporte se mide la distancia a su 4.º vecino más cercano y se ordenan. En las zonas densas esa distancia es corta; en la basura suelta se dispara. El **codo** de la curva separa los dos casos y es el eps (acotado entre 10 y 50 m).
- **min_samples = 6** (en peso): una zona necesita al menos ese peso a menos de eps metros, por ejemplo 3 reportes de cantidad media o 2 de mucha. Evita que dos papeles sueltos cuenten como zona.
- **Cobertura exigida por zona = 90 %** de su basura alcanzable.
- **Preferencia por los tachos actuales**: entre las soluciones con el mínimo número de tachos se elige la que usa más tachos existentes (menos compras y menos cambios).
- **Tipo de tacho**: el color de la categoría con más peso entre los reportes a ≤ R. Si otra categoría tiene ≥ 30 % se sugiere un punto doble.
- Distancias en metros con proyección UTM 17S (EPSG:32717).

## Avisos

- 3 reportes de zonas no tienen ningún sitio posible a ≤ 30 m: agrega sitios candidatos cerca de ellos en el próximo recorrido.

## Límites

- El modelo solo ve la basura **reportada**: lugares que nadie reporta parecen limpios. Por eso el recorrido del equipo es sistemático y no solo depende de la app.
- El radio R es una línea recta; escaleras, muros o jardineras pueden hacer que la caminata real sea más larga.
- No considera la capacidad del tacho ni la frecuencia de recolección; un punto con mucha basura puede necesitar un tacho más grande, no dos.
- Los colores siguen NTE INEN 2841:2014, **por confirmar con la norma y el municipio**.

