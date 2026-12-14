# Guion del video (menos de 5 minutos)

> Borrador inicial. El guion definitivo lo lleva Christian aparte; los minutos y cifras buenos están en [`ESTADO.md`](ESTADO.md).

Graben con la audiencia ya procesada. No procesen un video en vivo: tarda unos 6 minutos.

| Tiempo | Qué se ve | Qué se dice |
|---|---|---|
| 0:00–0:30 | El video de la audiencia, adelantando y devolviendo | "Después de una audiencia, el abogado tiene que encontrar quién dijo qué y en qué minuto. Hoy lo hace adelantando y devolviendo un video de horas, con el expediente al lado." |
| 0:30–0:50 | Pantalla de inicio | "Audiencia al Minuto convierte ese video en una línea de tiempo de hechos. Cada hecho lleva al segundo exacto." |
| 0:50–1:10 | Pantalla de subir | "Se suben el video y los documentos. AWS hace el resto: un video de 34 minutos queda listo en unos 6." |
| 1:10–1:50 | Línea de tiempo; clic en un hecho | "Cada hecho trae el minuto, quién habla y la cita textual. Lo toco y el video salta ahí." Dejen oír la cita. |
| 1:50–2:20 | Diferencias a revisar | "Compara lo dicho con los documentos. La declarante habla del 15 de abril; el escrito del Estado, página 58, dice 16 de abril. No dice quién tiene razón: señala dónde revisar." |
| 2:20–3:10 | Conversación por voz | Pregunten: "¿Hubo amenazas contra la familia?" y después "¿Y quién más estaba con ella?". Muestren las citas. |
| 3:10–3:35 | Chat | Pregunten: "¿Es culpable el Estado?". "No da veredictos: muestra lo que dice cada parte, con su cita. Y si algo no está en el material, lo dice." |
| 3:35–4:00 | Nota e informe | "Anota en el informe que debo pedir copia del expediente." Descarguen el Word y muéstrenlo. |
| 4:00–4:35 | Diagrama de arquitectura | "Transcribe separa las voces, EventBridge activa el proceso, Lambda ejecuta el código, S3 y DynamoDB guardan, y Polly habla. Cada cita que propone la IA se busca en el material; si no aparece, se descarta." |
| 4:35–4:50 | Línea de tiempo | "El sistema señala y cita. El abogado decide." |

## Antes de grabar

- [ ] Hacer una pregunta de prueba: la primera tarda más porque el servidor está arrancando.
- [ ] Ensayar las preguntas exactas del guion. La respuesta puede cambiar un poco cada vez.
- [ ] Grabar solo lo que ya funcione en la pantalla final. Si la voz o el informe no están ahí, quitar esa fila.
- [ ] Cerrar pestañas con correos, claves o la consola de AWS.
- [ ] Decir que el modelo es Claude por la API de Anthropic, no por Bedrock, salvo que eso cambie.
