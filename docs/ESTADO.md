# Estado del proyecto — para Alejandro

Actualizado el sábado 12 de diciembre de 2026. Las rutas y los campos exactos están en [`CONTRATO_API.md`](../CONTRATO_API.md); si algo de aquí no coincide, manda el contrato.

## En una frase

El backend ya funciona **en local**, sin cuenta de AWS, y tu frontend se puede conectar hoy. Todavía **no hay nada desplegado en AWS**, así que aún no existe la URL pública de la API.

## Cómo vamos

| Parte | Estado |
|---|---|
| Rutas 1 a 5: crear, procesar, listar, detalle, hechos | Funcionan en local |
| Ruta 9: `turnos`, la transcripción | Funciona en local. **Es nueva** |
| Ruta 7: chat | Funciona en local. Falta conectarlo a Bedrock y a la Knowledge Base |
| Ruta 6: diferencias | Pendiente |
| Ruta 8: renombrar hablantes (opcional) | Pendiente |
| Transcribe, Bedrock, Knowledge Base y despliegue | Pendiente: falta configurar la cuenta de AWS |

### Qué es real y qué es simulado

- **Real:** las rutas, las validaciones, los errores, los enlaces de subida y los estados.
- **Simulado:** S3 y DynamoDB corren en memoria. Si subes un video, los hechos que salen son inventados y empiezan por `[Simulado]`.
- **Chat:** responde de verdad sobre la transcripción y los PDF, pero en local usa Claude Code como modelo temporal.
- **Caso real de muestra:** el tramo de Carvajal, con transcripción hecha con Whisper y 42 hechos redactados a mano a partir de ella. Sirve para ver la pantalla con contenido de verdad; la app todavía no los extrae sola.

## Lo que cambió en el contrato

`GET /audiencias/{id}/turnos` devuelve la transcripción en orden, para mostrar lo que se va diciendo mientras corre el video. `hablante_id` puede venir en `null`. Las demás rutas no cambiaron.

## Correrlo en tu equipo

Necesitas `git`, [`uv`](https://docs.astral.sh/uv/) y `ffmpeg`. En Windows, hazlo dentro de WSL.

```
git clone https://github.com/delicop/hackathon.git
cd hackathon
git switch backend
cd backend
./local/iniciar.sh
```

La API queda en `http://localhost:8000`, con una audiencia de prueba ya lista. Todo vive en memoria: al cerrarla se borra. Déjala abierta y usa otra terminal para lo demás.

En tu frontend:

```
VITE_API_URL=http://localhost:8000
VITE_USAR_PRUEBAS=false
```

La página publicada en Amplify no puede usar esa dirección: necesita la API en AWS. Mientras tanto, déjala allá con `VITE_USAR_PRUEBAS=true`.

### Cargar el caso real

El video, los PDF y la transcripción no están en el repositorio. Pídele a Christian la carpeta `material/` y ponla en la raíz del proyecto. Con la API encendida, desde `backend/`:

```
uv run --no-project --python 3.12 --with boto3 python local/cargar_real.py ../material
```

### Usar el chat

Necesita el comando `claude` (Claude Code) instalado y con tu sesión iniciada, y consume de tu plan. Sin él, la ruta 7 responde `500 ERROR_INTERNO` y lo demás sigue funcionando; para tu pantalla puedes usar el ejemplo del contrato.

### Ver la pantalla de prueba

`frontend-prueba/` es una pantalla desechable que hicimos para probar la API. **No reemplaza la tuya**, pero muestra cómo usar cada ruta. Desde la raíz:

```
python3 -m http.server 5173 -d frontend-prueba
```

Abre `http://localhost:5173`. Si Vite ya usa ese puerto, cambia el número.

## Detalles útiles para tu frontend

- **Subida:** envía exactamente los `encabezados` que devuelve la API, o S3 rechazará el archivo.
- **Estado:** consulta cada 5 segundos hasta `lista` o `error`. No vuelvas a asignar el `src` del video en cada consulta, porque lo reinicia.
- **`procesar`:** llamarla dos veces no lanza el proceso dos veces.
- **Antes de `lista`:** `hechos` y `turnos` responden `409 NO_LISTA`.
- **Chat:** si no hay información, llega `200` con `citas` vacío; no es un error. Puede tardar más de 20 segundos en preguntas muy generales, así que conviene sugerir preguntas concretas.
- **Turno actual:** es el último con `inicio_seg` menor o igual al tiempo del video. Entre dos turnos puede haber un hueco de 1 segundo que no es un silencio.
- **Video del caso:** el comando `-c copy` de la guía puede correr el inicio unos segundos. El `tramo.mp4` de `material/` ya está cortado exacto; usa ese.

## Cómo está organizado el repositorio

```
CONTRATO_API.md      lo único compartido
docs/ESTADO.md       este archivo
backend/
  src/entradas/      lo que dispara AWS
  src/logica/        reglas, sin nada de AWS
  src/servicios/     lo único que habla con AWS
  local/             simulación para correr sin cuenta
  tests/
frontend-prueba/     pantalla desechable de prueba
frontend/            la tuya (por crear)
```

## Ramas

- `backend`: donde trabaja Christian.
- `frontend`: créala para lo tuyo, a partir de `backend`, y trabaja dentro de `frontend/`:
  `git switch -c frontend origin/backend`
- `desarrollo`: donde se juntan las dos.
- `main`: solo lo estable.

## Lo que sigue

1. Configurar AWS y probar Transcribe y Bedrock con el tramo real.
2. Que la app extraiga los hechos sola.
3. Desplegar la API y pasarte la URL pública (Parada conjunta 1).
4. Diferencias contra los documentos (ruta 6).

## Para acordar entre los dos

- **Reintentar una audiencia en `error`:** el contrato no dice qué hacer. Propuesta: volver a subirla como nueva.
- **Preguntas sin respuesta directa:** los tipos actuales (`hecho`, `afirmacion`, `admision`) no cubren cuando alguien no contesta.
- **Material público de terceros:** confirmar que las reglas de la hackathon permiten mostrar el video de la Corte.
