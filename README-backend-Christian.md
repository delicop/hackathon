# Backend — guía de construcción (Christian)

Proyecto: app que recibe el video de una audiencia y los PDF del caso, y entrega una línea de tiempo de hechos con el minuto exacto, las diferencias contra los documentos y un chat que cita el minuto.

Esta guía es para construir el backend paso a paso, con un asistente de IA o a mano. El frontend lo hace Alejandro en paralelo. Lo único compartido es `CONTRATO_API.md`.

## Instrucciones para el asistente de IA

1. Trabaja **un paso a la vez**, en el orden de esta guía. No adelantes pasos.
2. Cada paso termina en una **PARADA**. Al llegar, detente, muestra cómo comprobar y espera a que la persona confirme que pasó. No sigas sin esa confirmación.
3. `CONTRATO_API.md` manda. No cambies rutas, campos ni nombres. Si algo del contrato no se puede cumplir, detente y dilo.
4. No toques nada del frontend ni crees archivos fuera de esta carpeta.
5. Todo el código debe ser nuevo, escrito para este proyecto. No copies código de otros repositorios de la persona.
6. Nada de llaves ni secretos en el repositorio. Configuración por variables de entorno.
7. Prefiere lo simple: funciones Lambda pequeñas en Python, sin frameworks pesados.

## Alcance

| Sí es de este lado | No es de este lado |
|---|---|
| S3, Transcribe, Bedrock, DynamoDB, Knowledge Base, API Gateway, Lambdas | Pantallas, reproductor, estilos, Amplify |
| Cumplir `CONTRATO_API.md` | Conseguir el video y los PDF (los entrega Alejandro) |
| Sección técnica del README final y datos para el diagrama | Guion y grabación del video |

## Decisiones ya tomadas

- **Región:** `us-east-1`.
- **Lenguaje:** Python 3.12 en Lambda, con `boto3`.
- **Despliegue:** AWS SAM (`template.yaml`) si ya lo manejas; si no, consola. Lo que importa es que funcione el sábado.
- **Modelo de texto:** el que tengan habilitado en Bedrock. Su identificador va en la variable `MODELO_TEXTO`, nunca escrito en el código.
- **Tiempos:** siempre segundos enteros desde el inicio del archivo subido.

## Recursos y nombres

| Recurso | Nombre sugerido | Para qué |
|---|---|---|
| Bucket S3 | `audiencias-datos-{cuenta}` | Todo: videos, PDF, transcripciones, fragmentos para el índice |
| Tabla DynamoDB | `audiencias` | Estado, hechos y diferencias |
| Knowledge Base | `audiencias-kb` | Índice para el chat y para comparar con documentos |
| API HTTP | `audiencias-api` | Las rutas del contrato |

### Carpetas dentro del bucket

```
videos/{audiencia_id}/{archivo}.mp4
documentos/{audiencia_id}/{archivo}.pdf
transcripciones/{audiencia_id}/crudo.json        (salida de Transcribe)
transcripciones/{audiencia_id}/turnos.json       (ya normalizada)
indice/{audiencia_id}/t_0001.txt                 (fragmentos de transcripción)
indice/{audiencia_id}/t_0001.txt.metadata.json
indice/{audiencia_id}/{archivo}.pdf              (copia de cada PDF)
indice/{audiencia_id}/{archivo}.pdf.metadata.json
```

### Tabla DynamoDB (una sola tabla)

Clave de partición `pk` (texto), clave de orden `sk` (texto).

| pk | sk | Contenido |
|---|---|---|
| `AUD#{id}` | `META` | titulo, estado, mensaje_error, creada_en, duracion_seg, desfase_seg, video_key, documentos, hablantes |
| `AUD#{id}` | `HECHO#{inicio_seg con 6 dígitos}#{hecho_id}` | Los campos de un hecho del contrato |
| `AUD#{id}` | `DIF#{inicio_seg con 6 dígitos}#{diferencia_id}` | Los campos de una diferencia del contrato |
| `LISTA` | `{creada_en}#{id}` | audiencia_id, titulo, estado (para `GET /audiencias`) |

Con el `inicio_seg` relleno a 6 dígitos, una consulta por prefijo `HECHO#` ya devuelve todo ordenado por tiempo.

### Funciones Lambda

| Función | La dispara | Hace |
|---|---|---|
| `api` | API Gateway | Todas las rutas del contrato |
| `iniciar_transcripcion` | La ruta `procesar` (la invoca `api`) | Arranca el trabajo de Transcribe |
| `procesar_transcripcion` | Evento de S3 al aparecer `transcripciones/*/crudo.json` | Normaliza, extrae hechos, prepara el índice, calcula diferencias |

Si `procesar_transcripcion` se acerca al límite de 15 minutos, se parte en dos. No antes.

---

## Paso B0 — Cuenta y herramientas

1. Crear el repositorio nuevo (o la carpeta `backend/` si usan un solo repositorio).
2. Configurar AWS CLI con un usuario propio, región `us-east-1`.
3. Crear una alerta de presupuesto de 20 USD.
4. En la consola de Bedrock, confirmar que tienen acceso a un modelo de texto y a un modelo de embeddings.

### PARADA B0 — comprobar

- `aws sts get-caller-identity` devuelve tu cuenta.
- Un script de 10 líneas con `bedrock-runtime` y la operación `converse` responde "hola" con el modelo elegido.
- Anotar el identificador del modelo en `MODELO_TEXTO`.

No seguir si Bedrock no responde: todo lo demás depende de esto.

## Paso B1 — Bucket y una transcripción a mano

1. Crear el bucket y la tabla.
2. Subir a mano `tramo.mp4` (lo entrega Alejandro; mientras llega, usar cualquier video corto en español con dos personas hablando).
3. Lanzar un trabajo de Transcribe desde la CLI o un script, con: idioma `es-US`, separación de hablantes activada, máximo 10 hablantes, salida en `transcripciones/{id}/crudo.json`.

### PARADA B1 — comprobar

- El trabajo termina en estado `COMPLETED`.
- El JSON trae palabras con `start_time` y etiquetas de hablante.
- Abrir el video en un minuto cualquiera y leer el JSON en ese mismo minuto: el texto coincide con lo que se oye.
- Anotar cuánto tardó. Si tarda más que la duración del video, avisar: afecta la demo.

## Paso B2 — Normalizar a turnos

Escribir `normalizar.py` con una función que convierta el JSON crudo en una lista de turnos:

```json
[ { "inicio_seg": 0, "fin_seg": 14, "hablante_id": "spk_0", "texto": "..." } ]
```

Reglas: un turno nuevo cada vez que cambia el hablante; si un mismo hablante pasa de 60 segundos seguidos, cortar en la siguiente pausa. Guardar el resultado en `turnos.json`. Guardar `duracion_seg` y la lista de hablantes en `META`.

### PARADA B2 — comprobar

- Ningún turno vacío, tiempos siempre crecientes.
- Con el tramo real: el índice oficial de la Corte dice que el Estado empieza a preguntar en 00:39:29 del video original. El recorte arranca en 00:15:26, así que en el recorte eso cae cerca del segundo 1443 (24:03). Debe verse un cambio de hablante alrededor de ahí.
- Escribir una prueba automática pequeña con un JSON de ejemplo.

## Paso B3 — Extraer hechos con Bedrock

1. Partir los turnos en bloques de unos 8 minutos, con 1 minuto de traslape.
2. Por cada bloque, llamar al modelo con `converse` pidiendo **solo JSON** con la lista de hechos. El prompt debe exigir:
   - `tipo` solo `hecho`, `afirmacion` o `admision`.
   - `cita` textual, copiada de la transcripción, de máximo 200 caracteres.
   - `inicio_seg` y `fin_seg` tomados de los turnos, nunca inventados.
   - Si el bloque no tiene nada relevante, devolver lista vacía.
3. Validar cada hecho antes de guardarlo: que la `cita` exista de verdad en el texto del bloque (comparación sin mayúsculas ni tildes) y que el tiempo caiga dentro del bloque. Lo que no pase, se descarta.
4. Quitar duplicados del traslape (misma cita o mismo `inicio_seg` con texto casi igual).
5. Guardar en DynamoDB con la clave `HECHO#...`.

### PARADA B3 — comprobar

- Salen entre 20 y 80 hechos para el tramo de 34 minutos. Si salen 5 o 300, ajustar el prompt antes de seguir.
- Elegir 5 hechos al azar: ir al video en ese segundo y oír la cita. Deben coincidir los 5.
- Cero hechos con cita que no esté en la transcripción.

## Paso B4 — API de lectura

Crear la API HTTP y la función `api` con las rutas 1, 2, 3, 4 y 5 del contrato.

- Ruta 1: genera `audiencia_id`, escribe `META` y `LISTA`, devuelve enlaces firmados `PUT`.
- Ruta 2: por ahora solo cambia el estado (el encadenamiento real es el paso B5).
- Ruta 4: incluye `video_url` como enlace firmado de lectura.
- CORS en la API **y** en el bucket (el navegador sube directo a S3 y reproduce desde S3): permitir `PUT` y `GET` desde cualquier origen, y exponer el encabezado `ETag`.

### PARADA B4 — comprobar

- Con `curl`, cada ruta devuelve exactamente la forma del contrato. Comparar campo por campo.
- Subir un archivo pequeño con el enlace `PUT` desde `curl` y verlo en el bucket.
- Abrir `video_url` en el navegador: el video se reproduce y permite adelantar.

### PARADA CONJUNTA 1 (sábado en la noche, con Alejandro)

Entregar la URL base. Alejandro apaga sus datos de prueba y apunta a la API real. Se aprueba si la línea de tiempo real aparece y el clic en un hecho lleva al minuto correcto. Lo que falle se anota y se corrige antes de dormir.

## Paso B5 — Encadenar todo

1. `procesar` invoca `iniciar_transcripcion`, que lanza Transcribe y pone estado `transcribiendo`.
2. Un evento de S3 sobre `transcripciones/` con sufijo `crudo.json` dispara `procesar_transcripcion`.
3. Esa función normaliza (estado `extrayendo`), extrae hechos, y deja el estado en `lista` (por ahora, sin índice).
4. Cualquier excepción: estado `error` y `mensaje_error` con texto entendible.

### PARADA B5 — comprobar

- Subir un video nuevo solo con `curl` (rutas 1 y 2) y esperar. Sin tocar la consola, el estado llega a `lista` y `hechos` responde.
- Forzar un error (subir un archivo que no sea video) y ver que el estado queda en `error` con mensaje.

## Paso B6 — Knowledge Base

1. Preparar los fragmentos de transcripción: un `.txt` por cada bloque de unos 2 minutos, con este formato de línea para que el minuto viaje dentro del texto:

   ```
   [inicio_seg=312] spk_1: yo fui ese mismo día a poner la denuncia
   ```

2. Junto a cada `.txt`, un archivo `.metadata.json`:

   ```json
   { "metadataAttributes": { "audiencia_id": "aud_8f3k2", "fuente": "video", "inicio_seg": 300 } }
   ```

3. Copiar cada PDF a `indice/{id}/` con su `.metadata.json` (`fuente`: `documento`, `documento`: nombre del archivo).
4. Crear la Knowledge Base en la consola: origen de datos S3 apuntando a `indice/`, almacén de vectores **S3 Vectors**, modelo de embeddings multilingüe.
5. Sincronizar.

### PARADA B6 — comprobar

- La sincronización termina sin archivos fallidos. Si falla por tamaño de metadatos, reducir el tamaño de los fragmentos y reintentar.
- En la prueba de la consola, hacer 3 preguntas cuya respuesta ya conoces por el video. Las citas deben traer el fragmento correcto.
- Probar una búsqueda filtrando por `audiencia_id`: no deben aparecer fragmentos de otra audiencia.

## Paso B7 — Chat (ruta 7)

1. Recuperar los 6 a 8 fragmentos más relevantes de la Knowledge Base, filtrando por `audiencia_id`.
2. Armar el prompt con esos fragmentos numerados y pedir respuesta con marcas `[1]`, `[2]`. Instrucción explícita: si los fragmentos no alcanzan, decirlo y no inventar.
3. Construir `citas`: para fragmentos de video, sacar `inicio_seg` de la línea citada; para PDF, nombre del documento y página si la Knowledge Base la entrega (si no, `null`).
4. Al terminar el paso B6 dentro del flujo automático, agregar el estado `indexando` antes de `lista`.

### PARADA B7 — comprobar

- Tres preguntas con respuesta conocida: la respuesta es correcta y cada cita abre el minuto correcto.
- Una pregunta sin respuesta en el material ("¿de qué color era el carro?"): debe decir que no hay información, con `citas` vacío.
- Tiempo de respuesta menor a 25 segundos.

### PARADA CONJUNTA 2 (domingo al mediodía, con Alejandro)

Alejandro conecta el chat. Se aprueba con tres preguntas reales cuyas citas saltan al minuto correcto en el reproductor.

## Paso B8 — Diferencias (ruta 6)

1. Tomar solo los hechos de tipo `afirmacion` y `admision`.
2. Por cada uno, recuperar de la Knowledge Base los 3 fragmentos de **documentos** más cercanos (filtro `fuente = documento` y `audiencia_id`).
3. Preguntar al modelo, con salida solo JSON: ¿el documento dice lo mismo, dice otra cosa, o no lo menciona? Guardar únicamente `difiere` y `no_aparece`. Exigir que `dice_el_documento` sea fiel al fragmento.
4. Para no inflar: guardar `no_aparece` solo si el hecho tiene fecha, lugar o nombre propio.

### PARADA B8 — comprobar

- Leer **todas** las diferencias una por una contra el PDF. Las que sean falsas se corrigen ajustando el prompt, no borrándolas a mano.
- Mejor 4 diferencias sólidas que 30 dudosas. Si no sale ninguna sólida, la pantalla muestra "sin diferencias encontradas" y la demo se apoya en la línea de tiempo y el chat.
- Ningún texto usa "mentira", "falso" ni "contradicción".

### PARADA CONJUNTA 3 (domingo en la noche, con Alejandro)

Flujo completo desde la pantalla de subir, con un video nuevo, hasta `lista`, sin tocar la consola. Es el ensayo general de la demo.

## Paso B9 — Lunes: cierre

1. Solo correcciones. Nada nuevo.
2. Dejar procesada y lista la audiencia de la demo desde temprano, para no depender de procesar en vivo.
3. Revisar el costo acumulado en la consola de facturación.
4. Entregar a Alejandro para el README final y el video: lista de servicios usados y para qué, y los números reales (minutos procesados, hechos extraídos, tiempo de proceso, costo).
5. Código congelado a las 12 m.

## Lista de comprobación final

- [ ] Todas las rutas del contrato responden con la forma exacta.
- [ ] Un video nuevo llega a `lista` sin intervención.
- [ ] El chat no inventa cuando no hay información.
- [ ] Sin llaves ni secretos en el repositorio.
- [ ] Commits con fechas del 11 al 14 de diciembre.
