# Audiencia al Minuto

Convierte el video de una audiencia judicial en una línea de tiempo de hechos. Cada punto lleva al momento exacto del video en que se dijo.

- **Demo:** **[PENDIENTE: enlace de Amplify]**
- **Video (menos de 5 minutos):** **[PENDIENTE: enlace]**

## El problema

Después de una audiencia, el abogado tiene que volver a lo que se dijo: quién lo dijo, en qué minuto y si coincide con los documentos del caso. Hoy lo hace adelantando y devolviendo un video de horas, con el expediente abierto al lado.

## Para quién

Para abogados litigantes y sus equipos, y para cualquiera que deba citar con precisión una audiencia grabada.

## Qué hace

1. **Línea de tiempo.** Extrae los hechos, las afirmaciones y las admisiones. Cada uno trae el minuto, quién habla y la cita textual. Al tocarlo, el video salta a ese momento.
2. **Diferencias a revisar.** Compara lo dicho en la audiencia con los documentos del caso y muestra ambas versiones, con la página. **[PENDIENTE: confirmar que la ruta 6 está publicada; si no, quitar este punto]**
3. **Preguntas.** Responde sobre la audiencia y los documentos, con citas que llevan al minuto o a la página. Si el material no contiene la respuesta, lo dice.
4. **Transcripción.** Sigue la voz mientras corre el video y permite buscar.

El sistema señala y cita. No da veredictos, no califica a quien declara y no reemplaza la revisión del abogado.

## Cómo funciona

![Arquitectura en AWS: el navegador usa Amplify, API Gateway y S3; las funciones Lambda usan Transcribe, EventBridge, DynamoDB y un modelo de lenguaje](imagenes/arquitectura.svg)

Los números son los del diagrama:

1. Amplify entrega la aplicación al navegador.
2. El navegador pide crear la audiencia y la API le devuelve enlaces temporales de subida.
3. El video y los PDF van directo a S3, sin pasar por nuestro código.
4. Al confirmar la subida, una función Lambda le pide la transcripción a Amazon Transcribe, con el tiempo de cada palabra y los hablantes separados.
5. Cuando Transcribe termina, EventBridge activa la función que extrae los hechos con el modelo de lenguaje y comprueba cada cita. El resultado queda en DynamoDB y S3.
6. Cada pregunta se responde con fragmentos del material de esa audiencia y con citas comprobadas.

### Por qué se puede confiar en las citas

- Cada cita que propone el modelo se busca en la transcripción. **Si no está, el hecho se descarta.**
- El minuto y el hablante no los escribe el modelo: salen de la transcripción.
- Las respuestas usan solo fragmentos del material de esa audiencia, y cada cita se comprueba antes de mostrarla.

## Servicios de AWS

| Servicio | Para qué lo usamos |
|---|---|
| Amplify Hosting | Publicar la aplicación web |
| API Gateway | Recibir las solicitudes de la aplicación |
| Lambda | Ejecutar nuestro código: la API, el inicio de la transcripción y la extracción de hechos |
| Transcribe | Pasar el audio a texto en español, con tiempos y hablantes |
| EventBridge | Avisar que la transcripción terminó, sin tener que consultarla |
| S3 | Guardar videos, documentos, transcripciones y el texto de los PDF |
| DynamoDB | Guardar el estado de cada audiencia y sus hechos |
| Secrets Manager | Guardar la clave del modelo fuera del código |
| CloudWatch | Guardar los registros de las funciones durante 7 días |
| Bedrock | **[PENDIENTE: dejar esta fila si el modelo final corre en Bedrock. Si se usa la API de Anthropic, quitarla y decirlo aquí: no es un servicio de AWS]** |

Las funciones, la API y la regla de EventBridge están definidas con AWS SAM en [`backend/template.yaml`](backend/template.yaml).

## Resultados

Medidos con una audiencia pública de la Corte Interamericana de Derechos Humanos: el caso Carvajal Carvajal vs. Colombia.

| Medida | Valor |
|---|---|
| Duración del video | 34 min 22 s |
| Hechos extraídos | **[PENDIENTE]** |
| Tiempo de proceso | **[PENDIENTE]** |
| Costo | **[PENDIENTE]** |

## Cómo correrlo

### Solo la aplicación web, con datos de prueba

Necesita Node 22.12 o superior. No hace falta una cuenta de AWS.

```
git clone https://github.com/delicop/hackathon.git
cd hackathon/frontend
npm ci
cp .env.example .env.local
npm run dev
```

El video de la audiencia no está en el repositorio. Más detalles en [`frontend/README.md`](frontend/README.md).

### Con el backend en su equipo

Necesita [`uv`](https://docs.astral.sh/uv/) y `ffmpeg`. En Windows, use WSL. S3 y DynamoDB se simulan en memoria, y los hechos de los videos que suba también son simulados.

```
cd backend
./local/iniciar.sh
```

La API queda en `http://localhost:8000`. Para conectarla, ponga en `frontend/.env.local`:

```
VITE_USAR_PRUEBAS=false
VITE_API_URL=http://localhost:8000
```

Para usar las preguntas hay que elegir un modelo; las opciones están en [`backend/.env.example`](backend/.env.example).

### En AWS

**[PENDIENTE: Christian confirma estos pasos]**

1. Cree un bucket de S3 que acepte `PUT` y `GET` desde el navegador, una tabla de DynamoDB con claves `pk` y `sk` de texto y, si usa la API de Anthropic, un secreto con la clave.
2. Desde `backend/`, ejecute `sam build` y `sam deploy --guided`, con los nombres de esos recursos.
3. Conecte el repositorio a Amplify Hosting y configure `VITE_USAR_PRUEBAS=false` y `VITE_API_URL` con la dirección que entrega SAM.

## Organización del repositorio

| Carpeta o archivo | Contenido |
|---|---|
| [`CONTRATO_API.md`](CONTRATO_API.md) | Las rutas y los campos que comparten la web y el backend |
| [`frontend/`](frontend/) | Aplicación web, en React |
| [`backend/`](backend/) | API y proceso de las audiencias, en Python |
| [`frontend-prueba/`](frontend-prueba/) | Pantalla sencilla para probar la API |

## Límites actuales

- Es una demostración sin inicio de sesión: suba solo material público.
- Acepta video en MP4 o WebM y documentos en PDF con texto, no escaneados.
- La transcripción y el análisis pueden tener errores. Verifique cada punto contra la fuente.

## Integrantes

- **[PENDIENTE: nombre completo]** (Christian): backend
- **[PENDIENTE: nombre completo]** (Alejandro): frontend
