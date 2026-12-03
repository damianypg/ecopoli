# Guion de la demo — EcoPoli (5 minutos)

Presentación del lunes · Sostenibilidad Ambiental · ESPOCH

## Antes de entrar al aula (preparación, 15 min)

1. **Arranca la app** en el servidor (versión de producción):
   ```bash
   cd ~/proyectos/ecopoli
   npm run build && npm run start      # deja esta terminal abierta
   ```
2. **Ábrela en el celular**: la versión publicada <https://damianypg.github.io/ecopoli/> (HTTPS: la cámara en vivo funciona) o, en la red local, `http://<IP-del-servidor>:3101`.
3. **Recorre todas las pantallas una vez** con internet: Inicio, Aire, UV, Clasificar (clasifica una foto), Mapa, Reportar, Acerca de. Esto deja en caché las páginas, el modelo (4,6 MB) y los últimos datos de aire y UV (sirven hasta 24 h si luego falla la red).
4. **Instala la app** ("Agregar a pantalla de inicio") para abrirla a pantalla completa.
5. **Abre `/admin/informe`** en una pestaña aparte (en la versión publicada es una vista de demostración sin contraseña; en la del servidor pide la de `.env.local`).
6. **Objetos para clasificar:** una botella PET, una cáscara de plátano o de naranja, una pila. Son las clases más confiables. Evita papel arrugado (a veces lo manda al tacho negro). Ten también 3 fotos de esos objetos en la galería por si la cámara no funciona.
7. **Plan B visual:** capturas de pantalla de cada pantalla en el celular y en la laptop (ver "Si algo falla").
8. Proyección: si se proyecta el celular, sube el brillo y desactiva las notificaciones (modo No molestar).

---

## Recorrido

### 0:00 – 0:40 · El problema (sin app todavía)

> "Riobamba está a 2 750 metros, casi sobre la línea ecuatorial. En el histórico de Copernicus, el UV con cielo despejado pasa de 11 —nivel extremo— prácticamente todos los días. Además, no sabemos a qué tacho va cada residuo, y en el campus hay tachos donde nadie bota basura y basura donde no hay tachos. EcoPoli junta estas tres cosas en una app. Cubre los ODS 3, 11, 12 y 13."

### 0:40 – 1:30 · Inicio → UV

- **Inicio:** señala la alerta de arriba. *"La app compara el aire y el UV y te muestra el peor de los dos, con qué hacer."*
- Toca la tarjeta de **UV**: índice actual, **pico del día** y la curva de 7 a 17 h con los colores de la escala.
- Señala la franja regional: *"Mismo día: Guayaquil, Riobamba, Quito y Puyo. La Sierra tiene el UV más alto."*
- *"Con cielo despejado el pico llegaría a…"* — explica que las nubes bajan el UV pero no lo eliminan.

### 1:30 – 2:10 · Aire

- AQI grande, nivel y escala. PM2.5, PM10, ozono, NO₂.
- Próximas 24 h cada 3 h.
- **Di la limitación tú primero:** *"Estos datos son del modelo atmosférico CAMS de Copernicus vía Open-Meteo, con celdas de 45 km. No es un sensor en la esquina; por eso, como trabajo futuro, proponemos sensores propios con ESP32 para validarlo."*

### 2:10 – 3:20 · Clasificar (el momento fuerte)

- Desde Inicio: **"Clasificar un residuo"** (o el botón de cámara central).
- Apunta a la **botella PET** → resultado: plástico, % de confianza, **tacho azul**, consejo ("enjuágala, aplástala").
- Repite con la **cáscara** → tacho verde. Si hay tiempo, la **pila** → tacho rojo.
- *"El modelo corre dentro del celular: la foto no se sube a ningún servidor. Es MobileNetV2 entrenado con 4 457 fotos; acierta el tacho en el 95 % de las fotos de prueba."*
- Toca **Corregir** y muestra la lista: *"Si se equivoca, el usuario corrige y esa foto (sin ubicación) sirve para reentrenarlo con residuos de aquí."* Cierra sin guardar.
- Si no reconoce algo, sale "No estoy seguro" con dos opciones: *"Preferimos que diga que no sabe a que mande algo al tacho equivocado."*

### 3:20 – 4:30 · Mapa y modelo de tachos

- **Mapa** → señala la franja **"Datos simulados"**. *"Todavía no hicimos el recorrido del campus; estos datos son un escenario simulado para probar el método."*
- Filtro **Reportes**: puntos naranja de basura. Filtro **Tachos**: los actuales con su color. **Ambos**: los tachos sugeridos numerados con su halo de 30 m.
- Abre el resumen de abajo: *"Con este escenario, el modelo dice que el campus necesita 14 tachos, no 20: mantener 5, mover 9 y retirar 6. La basura a menos de 30 m de un tacho pasa del 44 al 81 %. No se trata de poner más tachos, sino de ponerlos donde está la basura."*
- Cómo lo calcula, en una frase: *"DBSCAN encuentra las zonas donde la basura se repite y un modelo de optimización elige el menor número de tachos que las cubre. Se repite cada uno o dos años."*
- (Opcional, 15 s) Pestaña de **`/admin/informe`**: la curva de cobertura (*"después de 11 tachos, cada uno extra aporta menos del 3 %"*).
- Toca **"Reportar basura aquí"**: elige tipo y cantidad, envía → "¡Gracias!" → "Ver en el mapa".

### 4:30 – 5:00 · Cierre

> "EcoPoli usa datos abiertos y herramientas gratuitas. Lo siguiente: hacer el recorrido del campus para reemplazar los datos simulados, reentrenar el clasificador con fotos de aquí y validar aire y UV con sensores propios. Gracias."

---

## Si algo falla

| Problema | Qué hacer | Qué decir |
|---|---|---|
| **No hay internet en el aula** | Usa la app ya abierta en el celular: las páginas y el modelo están en caché (paso 3). Aire y UV muestran el **último dato guardado** con el aviso "Sin conexión con Open-Meteo… (hh:mm)". El clasificador funciona igual (corre en el celular). El Mapa muestra los puntos sobre un fondo neutro con el contorno del campus. | *"Sin internet la app sigue funcionando con el último dato y lo avisa."* Esto suma puntos: muéstralo a propósito. |
| **El celular no llega al servidor** | Comparte datos del celular a la laptop y abre `http://localhost:3101` en la laptop, o activa el hotspot del celular. Si nada funciona: capturas de pantalla (plan B). | — |
| **La cámara no abre** (sin HTTPS o sin permiso) | Toca **"Subir foto"** y elige una de las fotos de la galería. | *"La cámara del navegador exige HTTPS; en la versión publicada funciona directo."* |
| **El clasificador se equivoca** | No lo escondas: toca **Corregir**. | *"Por esto existe el botón Corregir: el dataset no es ecuatoriano y lo vamos a reentrenar con fotos locales."* |
| **Open-Meteo no responde y no hay dato guardado** | Toca "Reintentar"; si sigue, pasa a Clasificar y Mapa (no dependen de Open-Meteo) y muestra la captura de Aire/UV. | — |
| **No entra a `/admin`** | Falta `ADMIN_PASSWORD` en `.env.local`: sáltalo, el resumen del Mapa ya muestra el resultado. | — |
| **La laptop/servidor se apaga** | Plan B: capturas de pantalla + `ml/bins/output/mapa.html` y `docs/informe-tecnico.md` abiertos en la laptop. | — |

## Preguntas probables

- **¿Los datos de aire son reales?** Son reales del modelo CAMS (Copernicus), no de una estación en Riobamba. Por eso la app lo aclara y proponemos validarlos con sensores.
- **¿Por qué 14 tachos?** Es el menor número que cubre al menos el 90 % de cada zona de acumulación con un radio de 30 m. Para el 100 % harían falta 22: 8 tachos más para 3,5 puntos de cobertura. Ojo: datos simulados.
- **¿Qué tan bueno es el clasificador?** 87,6 % por clase y 95,2 % por tacho en 669 fotos de prueba. Su punto débil es la basura común no reciclable. Con fotos reales del campus se espera menos, por eso existe "Corregir".
- **¿Y la privacidad?** Reportes anónimos, fotos sin metadatos GPS, la foto de Clasificar no se guarda salvo que el usuario corrija, y la app explica antes de pedir cámara o ubicación.
- **¿Cuánto cuesta?** Cero: Open-Meteo, OpenStreetMap, Supabase y Vercel tienen planes gratuitos.
