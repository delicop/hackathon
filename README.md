# Audiencia al Minuto

Convierte el video de una audiencia judicial en una línea de tiempo de hechos. Cada punto lleva al momento exacto del video en que se dijo.

- **Demo:** https://main.d2lzb7zgtuqchh.amplifyapp.com
- **Video (menos de 5 minutos):** **[PENDIENTE: enlace]**

## El problema

Después de una audiencia, el abogado tiene que volver a lo que se dijo: quién lo dijo, en qué minuto y si coincide con los documentos del caso. Hoy lo hace adelantando y devolviendo un video de horas, con el expediente abierto al lado.

## Para quién

Para abogados litigantes y sus equipos, y para cualquiera que deba citar con precisión una audiencia grabada.

## Qué hace

1. **Línea de tiempo.** Extrae los hechos, las afirmaciones y las admisiones. Cada uno trae el minuto, quién habla y la cita textual. Al tocarlo, el video salta a ese momento.
2. **Diferencias a revisar.** Compara lo dicho en la audiencia con los documentos del caso y muestra ambas versiones, con la página.
3. **Preguntas.** Responde sobre la audiencia y los documentos, con citas que llevan al minuto o a la página. Si el material no contiene la respuesta, lo dice.
4. **Conversación por voz.** Las mismas preguntas, habladas: la aplicación escucha, busca y responde en voz alta.
5. **Resumen y momentos a revisar.** Un resumen del caso con sus fuentes y los momentos en que una pregunta quedó sin respuesta directa o hubo que repetirla.
6. **Transcripción.** Sigue la voz mientras corre el video y permite buscar.
7. **Notas e informe.** El abogado anota sobre la audiencia y descarga un informe en Word, con sus notas aparte del análisis.

El sistema señala y cita. No da veredictos, no califica a quien declara y no reemplaza la revisión del abogado.

## Cómo funciona

![Arquitectura en AWS: el navegador usa Amplify, API Gateway y S3; las funciones Lambda usan Transcribe, EventBridge, DynamoDB, Polly y, fuera de AWS, el modelo Claude](imagenes/arquitectura.svg)

Los números son los del diagrama:

1. Amplify entrega la aplicación al navegador.
2. El navegador pide crear la audiencia y la API le devuelve enlaces temporales de subida.
3. El video y los PDF van directo a S3, sin pasar por nuestro código.
4. Al confirmar la subida, una función Lambda le pide la transcripción a Amazon Transcribe, con el tiempo de cada palabra y los hablantes separados.
5. Cuando Transcribe termina, EventBridge activa la función que extrae los hechos con Claude y comprueba cada cita. El resultado queda en DynamoDB y S3.
6. Cada pregunta se responde con fragmentos del material de esa audiencia y con citas comprobadas.
7. Si la pregunta es hablada, Transcribe la pasa a texto y Amazon Polly lee la respuesta.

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
| Transcribe | Pasar a texto en español el video, con tiempos y hablantes, y las preguntas habladas |
| Polly | Leer las respuestas en voz alta |
| EventBridge | Avisar que la transcripción terminó, sin tener que consultarla |
| S3 | Guardar videos, documentos, transcripciones y el texto de los PDF |
| DynamoDB | Guardar el estado de cada audiencia, sus hechos y las notas |
| Secrets Manager | Guardar la clave del modelo fuera del código |
| CloudWatch | Guardar los registros de las funciones durante 7 días |

El modelo de lenguaje es Claude Sonnet 5.5, por la API de Anthropic: no es un servicio de AWS. El código también admite Amazon Bedrock con un parámetro del despliegue (`ModeloProveedor=bedrock`).

Las funciones, la API y la regla de EventBridge están definidas con AWS SAM en [`backend/template.yaml`](backend/template.yaml).

## Resultados

Medidos con una audiencia pública de la Corte Interamericana de Derechos Humanos: el caso Carvajal Carvajal vs. Colombia.

| Medida | Valor |
|---|---|
| Duración del video | 34 min 22 s |
| Personas que hablan | 6 |
| Hechos extraídos | 50 |
| Diferencias a revisar | 1 |
| Tiempo de proceso | Unos 6 minutos (estimado: transcripción más análisis) |
| Costo, con 3 documentos | Unos 1,34 USD (estimado: 0,82 de Transcribe y 0,52 del modelo) |

La diferencia: en 00:17:13 la declarante habla del 15 de abril de 1999 y el escrito del Estado, en la página 58, del 16 de abril.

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

Necesita una cuenta de AWS, [AWS SAM](https://docs.aws.amazon.com/serverless-application-model/) y una clave de la API de Anthropic.

1. Cree un bucket de S3 que acepte `PUT` y `GET` desde el navegador, una tabla de DynamoDB con claves `pk` y `sk` de texto y un secreto en Secrets Manager con la clave.
2. Desde `backend/`, ejecute `sam build` y `sam deploy --guided`. Los parámetros `Bucket`, `Tabla` y `SecretoAnthropic` son los nombres de esos recursos. La dirección de la API sale en `UrlApi`.
3. Conecte el repositorio a Amplify Hosting y configure `VITE_USAR_PRUEBAS=false` y `VITE_API_URL` con esa dirección.

## Organización del repositorio

| Carpeta o archivo | Contenido |
|---|---|
| [`CONTRATO_API.md`](CONTRATO_API.md) | Las rutas y los campos que comparten la web y el backend |
| [`frontend/`](frontend/) | Aplicación web, en React |
| [`backend/`](backend/) | API y proceso de las audiencias, en Python |
| [`frontend-prueba/`](frontend-prueba/) | Pantalla sencilla para probar la API |

## Límites actuales

- Es una demostración sin inicio de sesión: suba solo material público. Quien tenga la dirección de una audiencia puede leer y borrar sus notas.
- Hay un límite diario para todos: 10 videos, 300 preguntas y 600 llamadas de voz.
- La conversación por voz se probó en Chrome.
- Acepta video en MP4 o WebM y documentos en PDF con texto, no escaneados.
- La transcripción y el análisis pueden tener errores. Verifique cada punto contra la fuente.

## Integrantes

- **[PENDIENTE: nombre completo]** (Christian): backend
- **[PENDIENTE: nombre completo]** (Alejandro): frontend
