# CONTRATO_API.md — lo único que comparten backend y frontend

Este archivo es la frontera entre los dos. Christian (backend) lo implementa tal cual. Alejandro (frontend) lo consume tal cual. Mientras el contrato no cambie, ninguno necesita ver el código del otro.

**Regla de cambios:** nadie cambia una ruta, un campo o un nombre por su cuenta. Primero se edita este archivo, se avisa al otro, y solo después se cambia el código. Si un asistente de IA propone cambiar el contrato, se detiene y pregunta.

## Generalidades

- URL base: `https://{api-id}.execute-api.{region}.amazonaws.com` (Christian la entrega en la Parada conjunta 1).
- Todo es JSON, en UTF-8. Nombres de campos en español, minúsculas con guion bajo.
- Tiempos siempre en **segundos enteros desde el inicio del archivo de video subido** (`inicio_seg`). El frontend los convierte a `hh:mm:ss`.
- CORS abierto (`*`) durante el hackathon. Sin autenticación: es una demo.
- Los identificadores son texto opaco. El frontend no los interpreta.

## Estados de una audiencia

`creada` → `transcribiendo` → `extrayendo` → `indexando` → `lista`

En cualquier punto puede pasar a `error`. El frontend consulta el estado cada 5 segundos hasta que sea `lista` o `error`.

## Formato de error (todas las rutas)

```json
{ "error": { "codigo": "NO_ENCONTRADA", "mensaje": "La audiencia no existe" } }
```

| HTTP | codigo | Cuándo |
|---|---|---|
| 400 | `SOLICITUD_INVALIDA` | Falta un campo o tiene mal formato |
| 404 | `NO_ENCONTRADA` | El id no existe |
| 409 | `NO_LISTA` | Se pidió algo que requiere estado `lista` |
| 500 | `ERROR_INTERNO` | Cualquier otra falla |

## Rutas

### 1. `POST /audiencias` — crear y pedir enlaces de subida

Solicitud:

```json
{
  "titulo": "Caso Carvajal Carvajal vs. Colombia - testigo 1",
  "video": { "nombre": "tramo.mp4", "tipo": "video/mp4" },
  "documentos": [
    { "nombre": "sentencia.pdf" },
    { "nombre": "alegatos_estado.pdf" }
  ],
  "desfase_seg": 926
}
```

`desfase_seg` es opcional (por defecto 0). Sirve cuando el video subido es un recorte: es el segundo del video original en que empieza el recorte. El frontend puede mostrar el minuto original sumándolo.

Respuesta `201`:

```json
{
  "audiencia_id": "aud_8f3k2",
  "subida_video": {
    "url": "https://...enlace-firmado...",
    "metodo": "PUT",
    "encabezados": { "Content-Type": "video/mp4" }
  },
  "subida_documentos": [
    { "nombre": "sentencia.pdf", "url": "https://...", "metodo": "PUT",
      "encabezados": { "Content-Type": "application/pdf" } }
  ]
}
```

El frontend sube cada archivo directo a S3 con `PUT` a esa `url`, enviando exactamente esos encabezados. Los enlaces vencen en 1 hora.

### 2. `POST /audiencias/{id}/procesar` — arrancar el análisis

Se llama una sola vez, cuando terminaron todas las subidas. Sin cuerpo.

Respuesta `202`:

```json
{ "audiencia_id": "aud_8f3k2", "estado": "transcribiendo" }
```

### 3. `GET /audiencias` — listar

Respuesta `200`:

```json
{
  "audiencias": [
    { "audiencia_id": "aud_8f3k2", "titulo": "Caso Carvajal...", "estado": "lista",
      "creada_en": "2026-12-12T15:04:00Z" }
  ]
}
```

### 4. `GET /audiencias/{id}` — detalle y estado

Respuesta `200`:

```json
{
  "audiencia_id": "aud_8f3k2",
  "titulo": "Caso Carvajal Carvajal vs. Colombia - testigo 1",
  "estado": "lista",
  "mensaje_error": null,
  "creada_en": "2026-12-12T15:04:00Z",
  "duracion_seg": 2062,
  "desfase_seg": 926,
  "video_url": "https://...enlace-firmado-de-lectura...",
  "hablantes": [
    { "hablante_id": "spk_0", "nombre": "Hablante 1" },
    { "hablante_id": "spk_1", "nombre": "Hablante 2" }
  ],
  "documentos": [ { "nombre": "sentencia.pdf" }, { "nombre": "alegatos_estado.pdf" } ],
  "totales": { "hechos": 42, "diferencias": 5 }
}
```

- `video_url` vence en 1 hora; si el reproductor falla, el frontend vuelve a pedir esta ruta.
- Antes de `lista`, `duracion_seg`, `hablantes` y `totales` pueden venir en `null`.

### 5. `GET /audiencias/{id}/hechos` — línea de tiempo

Requiere estado `lista`. Vienen ordenados por `inicio_seg`.

```json
{
  "hechos": [
    {
      "hecho_id": "h_0007",
      "inicio_seg": 312,
      "fin_seg": 340,
      "hablante_id": "spk_1",
      "tipo": "afirmacion",
      "texto": "La testigo dice que presentó la denuncia el mismo día de los hechos.",
      "cita": "yo fui ese mismo día a poner la denuncia"
    }
  ]
}
```

`tipo` solo puede ser: `hecho` (algo que pasó, con fecha o lugar), `afirmacion` (algo que el hablante sostiene), `admision` (algo que reconoce al ser preguntado).

`texto` es el resumen en una frase. `cita` son palabras textuales de la transcripción, de máximo 200 caracteres.

### 6. `GET /audiencias/{id}/diferencias` — puntos a revisar contra los documentos

Requiere estado `lista`.

```json
{
  "diferencias": [
    {
      "diferencia_id": "d_0002",
      "hecho_id": "h_0007",
      "inicio_seg": 312,
      "hablante_id": "spk_1",
      "resultado": "difiere",
      "dicho_en_audiencia": "Presentó la denuncia el mismo día de los hechos.",
      "dice_el_documento": "El documento ubica la denuncia varios días después.",
      "documento": "sentencia.pdf",
      "pagina": 14,
      "explicacion": "Las fechas de la denuncia no coinciden."
    }
  ]
}
```

- `resultado` solo puede ser `difiere` (el documento dice otra cosa) o `no_aparece` (el documento no lo menciona).
- `pagina` puede ser `null` si no se pudo determinar.
- En pantalla esto se llama **"Diferencias a revisar"**. Nunca "contradicción", "mentira" ni "falso".

### 7. `POST /audiencias/{id}/preguntas` — chat

Requiere estado `lista`. Responde en menos de 25 segundos.

Solicitud:

```json
{ "pregunta": "¿Qué dijo la testigo sobre las amenazas?" }
```

Respuesta `200`:

```json
{
  "respuesta": "La testigo relató que ... [1] y que ... [2].",
  "citas": [
    { "numero": 1, "fuente": "video", "inicio_seg": 845,
      "texto": "fragmento textual de la transcripción",
      "documento": null, "pagina": null },
    { "numero": 2, "fuente": "documento", "inicio_seg": null,
      "texto": "fragmento textual del PDF",
      "documento": "sentencia.pdf", "pagina": 22 }
  ]
}
```

- Las marcas `[1]`, `[2]` dentro de `respuesta` corresponden a `citas[].numero`.
- Si no hay información suficiente, `respuesta` lo dice y `citas` viene vacío. El backend no inventa.

### 8. (Opcional, solo si sobra tiempo) `PUT /audiencias/{id}/hablantes`

Para cambiar "Hablante 1" por "Testigo", "Juez", etc.

```json
{ "hablantes": [ { "hablante_id": "spk_0", "nombre": "Representante de las víctimas" } ] }
```

Respuesta `200`: la misma lista ya actualizada.

### 9. `GET /audiencias/{id}/turnos` — transcripción para seguir el video

Agregada el 12 de diciembre. Requiere estado `lista`. Vienen ordenados por `inicio_seg`.

```json
{
  "turnos": [
    { "inicio_seg": 312, "fin_seg": 326, "hablante_id": "spk_1",
      "texto": "yo fui ese mismo día a poner la denuncia" }
  ]
}
```

- `hablante_id` puede ser `null` si no se sabe quién habla.
- Puede haber silencios entre un turno y el siguiente.
- Si la audiencia no tiene transcripción guardada, `turnos` viene vacío.

### 10. `GET /audiencias/{id}/enfoque` — área del caso y preguntas sugeridas

Agregada el 13 de diciembre. Requiere estado `lista`.

```json
{
  "area": "derechos_humanos",
  "area_nombre": "Derechos humanos (Corte Interamericana)",
  "preguntas_sugeridas": [
    "¿Qué derechos se alegan violados?",
    "¿Qué hizo el Estado para investigar?",
    "¿Hubo medidas de protección para la familia?"
  ]
}
```

- `area` solo puede ser: `penal`, `civil`, `laboral`, `familia`, `derechos_humanos` u `otro`.
- `preguntas_sugeridas` trae entre 3 y 6 preguntas, pensadas como las haría un abogado de esa área. El frontend las muestra como botones del chat (ruta 7).
- Si no se puede determinar el área, `area` es `otro` y las preguntas son generales.
- La ruta 7 no cambia de forma. El chat sigue respondiendo solo con citas, nunca da veredicto ni consejo legal.

### Agregado el 13 de diciembre: conversación por voz y memoria

**Ruta 7 (chat): campo opcional `historial` en la solicitud.** Sin él, todo funciona igual que antes.

```json
{
  "pregunta": "¿Y quién más estaba con ella?",
  "historial": [
    { "pregunta": "¿Hubo amenazas contra la familia?", "respuesta": "La declarante dice que su hermana Gloria ... [1]." }
  ]
}
```

- El frontend manda como máximo los últimos 4 turnos. El backend usa el historial solo para entender la pregunta. Las citas siempre salen del material.

### 11. `GET /audiencias/{id}/resumen` — ficha del caso

Requiere estado `lista`.

```json
{
  "resumen": "Audiencia ante la Corte Interamericana sobre el homicidio del periodista Nelson Carvajal [1] ...",
  "personas": [ { "nombre": "Judith Carvajal Carvajal", "papel": "declarante, hermana de la víctima" } ],
  "citas": [ { "numero": 1, "fuente": "video", "inicio_seg": 60, "texto": "...", "documento": null, "pagina": null } ]
}
```

- `citas` tiene la misma forma que en la ruta 7. Cada frase de `resumen` lleva su marca `[n]`.
- Si no se pudo generar, `resumen` viene vacío y `personas` y `citas` vienen como listas vacías.

### 12. `POST /voz/hablar` — leer un texto en voz alta (Amazon Polly)

Solicitud: `{ "texto": "Déjame revisar lo que dijo la testigo." }` (máximo 1500 caracteres; las marcas `[n]` se quitan antes de leer).

Respuesta `200`: `{ "audio_base64": "...", "formato": "mp3" }`

### 13. `POST /voz/escuchar` — pasar una pregunta hablada a texto (Amazon Transcribe)

Solicitud: `{ "audio_base64": "...", "formato": "webm" }`. Es un clip corto grabado en el navegador, de máximo 30 segundos.

Respuesta `200`: `{ "texto": "¿Hubo amenazas contra la familia?" }`. Viene vacío si no se entendió nada.

### Agregado el 13 de diciembre: notas, momentos, informe y voces

**Ruta 12 (voz/hablar): campo opcional `voz`** en la solicitud: `mia` (por defecto), `lupe` o `andres`.

**Ruta 7 (chat): campo opcional `nota_agregada` en la respuesta.** Si la persona pide anotar algo ("anota en el informe que..."), el chat guarda la nota, lo confirma en `respuesta`, deja `citas` vacío y devuelve la nota con la forma de la ruta 14. En los demás casos viene en `null`.

**Ruta 7 (chat): campo `tipo` en la respuesta.** Puede ser:

- `material`: respuesta sobre el caso, con citas.
- `sin_informacion`: se buscó en el material y no está. `citas` viene vacío.
- `charla`: saludo, "¿me escuchas?", "gracias", "¿qué puedes hacer?" o un pedido de aclaración. `citas` viene vacío y la respuesta nunca afirma nada sobre el caso.
- `nota`: se guardó una nota (ver `nota_agregada`).

### 14. Notas del abogado

- `GET /audiencias/{id}/notas` responde `{ "notas": [ ... ] }`, de la más antigua a la más nueva.
- `POST /audiencias/{id}/notas` con `{ "texto": "Pedir copia del expediente.", "inicio_seg": 985 }` responde `201` con la nota. `inicio_seg` es opcional. `texto`: máximo 1000 caracteres.
- `POST /audiencias/{id}/notas/{nota_id}/borrar` responde `200` con `{ "nota_id": "n_0001" }`.

```json
{ "nota_id": "n_0001", "texto": "Pedir copia del expediente.", "inicio_seg": 985, "creada_en": "2026-12-13T23:40:00Z" }
```

- Las notas son de quien las escribe: el sistema no las comprueba ni las usa como fuente de citas.

### 15. `GET /audiencias/{id}/momentos` — momentos a revisar

```json
{
  "momentos": [
    { "momento_id": "m_0001", "tipo": "sin_respuesta_directa", "inicio_seg": 1642, "hablante_id": "spk_2",
      "pregunta": "cita textual de la pregunta", "respuesta": "cita textual de la respuesta",
      "descripcion": "Se le preguntó por su percepción y remitió a lo ya declarado." }
  ]
}
```

- `tipo` solo puede ser `sin_respuesta_directa` o `pidio_repetir`.
- Describe lo que pasó en la transcripción. No interpreta emociones, intención ni credibilidad.

### 16. `POST /audiencias/{id}/informe` — informe descargable en Word

Solicitud: `{ "preparado_por": "Nombre de quien firma" }` (opcional, máximo 100 caracteres).

Respuesta `200`: `{ "url": "https://...enlace-firmado...", "nombre": "informe.docx" }`

- Trae resumen, personas, hechos, diferencias, momentos y, en un apartado separado, las notas del abogado.
- Al final lleva una ficha técnica: modelo de IA usado, fecha, duración del video, tiempo de proceso, tokens y costo estimado. Lo que no se midió dice "no medido".

### 17. `POST /voz/escuchar/enlace` — transcripción en vivo

Sin cuerpo. Respuesta `200`: `{ "url": "wss://...", "formato": "pcm", "frecuencia": 16000, "vence_en_seg": 60 }`

- Es un enlace firmado de Amazon Transcribe Streaming (español). El navegador abre la conexión y manda el audio mientras la persona habla, así el texto está casi listo cuando termina.
- Se pide uno por turno de voz. Cuenta para el límite diario de voz.
- Si falla, el frontend usa la ruta 13, que sigue igual.

### Límites de uso

Si se pasa el límite diario, las rutas que gastan (2, 7, 12 y 13) responden `429` con el formato de error común y código `LIMITE_DE_USO`.

## Paradas conjuntas (los dos al tiempo)

| Parada | Cuándo | Qué se prueba juntos | Queda aprobado si |
|---|---|---|---|
| **Conjunta 1** | Sábado en la noche | Rutas 1 a 5 reales contra el frontend | La línea de tiempo real se ve y el clic salta al minuto correcto |
| **Conjunta 2** | Domingo al mediodía | Ruta 7 (chat) | Tres preguntas reales responden con citas que abren el minuto correcto |
| **Conjunta 3** | Domingo en la noche | Ruta 6 y flujo completo desde subir | Un video nuevo pasa de subir a `lista` sin tocar la consola de AWS |
| **Congelado** | Lunes 12 m. | Nada nuevo | Solo se corrigen errores que rompan la demo |

Hasta cada parada conjunta, el frontend trabaja con datos de prueba que copian exactamente los ejemplos de este archivo.
