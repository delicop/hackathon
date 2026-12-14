# Estado del proyecto — para Alejandro

Actualizado el domingo 13 de diciembre de 2026, 8 p. m. Las rutas y los campos exactos están en [`CONTRATO_API.md`](../CONTRATO_API.md); si algo de aquí no coincide, manda el contrato.

## En una frase

El backend está **completo y desplegado en AWS**, y quedó **congelado**: solo se tocará para corregir fallos. Lo que falta es que tu pantalla use lo nuevo y publicarla.

## Qué hacer, en orden

El código se congela el **lunes 14 a las 12 m.** Si no alcanza el tiempo, corta desde abajo.

| # | Qué | Rutas | Dónde está explicado |
|---|---|---|---|
| 1 | Unir `desarrollo` en tu rama y conectar la API real | 1 a 5, 9 | Abajo |
| 2 | Diferencias, área del caso y preguntas sugeridas | 6, 10 | Contrato |
| 3 | Chat: mandar `historial` y leer `tipo` | 7 | Guía, sección 2 |
| 4 | Ficha del caso | 11 | Guía, sección 3 |
| 5 | Informe en Word | 16 | Guía, sección 11 |
| 6 | Notas del abogado | 14 | Guía, sección 8 |
| 7 | Conversación por voz | 12, 13 | Guía, sección 4 |
| 8 | Momentos a revisar | 15 | Guía, sección 9 |
| 9 | Selector de voz | 12 | Guía, sección 7 |
| 10 | Voz más rápida, con transcripción en vivo | 17 | Solo en `frontend-prueba/` |

La guía es [`VOZ_PARA_ALEJANDRO.md`](VOZ_PARA_ALEJANDRO.md): trae el código para copiar en tu React.

## Conectar tu pantalla

```
git switch frontend
git fetch origin
git merge origin/desarrollo
```

No debería haber conflictos: tú no tocaste `backend/` y nosotros no tocamos `frontend/`.

En `frontend/.env.local`, y después en las variables de Amplify:

```
VITE_USAR_PRUEBAS=false
VITE_API_URL=<la dirección que te pasa Christian>
```

Ya hay audiencias procesadas. Usa **"Caso Carvajal… - testigo (AWS)"** para probar y para la demo. No la vuelvas a subir: procesarla cuesta, y la diferencia no sale en todas las corridas.

## Ver cómo quedó todo

`frontend-prueba/` es una pantalla desechable que ya usa todas las rutas. Sirve para ver el comportamiento antes de copiarlo. Desde la raíz:

```
python3 -m http.server 5173 -d frontend-prueba
```

Abre `http://localhost:5173/?api=<la dirección de la API>`. Para la voz, usa audífonos.

## Lo que más puede confundir

- **Segundo exacto:** `inicio_seg` de hechos, citas, diferencias y momentos es el segundo en que se dice la cita, no el comienzo del turno. No lo busques con igualdad exacta entre los turnos: el turno actual es el último con `inicio_seg` menor o igual.
- **Momentos:** `inicio_seg` es el comienzo de la respuesta. La pregunta puede empezar hasta 40 segundos antes.
- **Chat, campo `tipo`:** `material`, `sin_informacion`, `charla` o `nota`. Una charla ("¿me escuchas?") llega sin citas y es correcta.
- **Frases sin marca `[n]`:** el chat puede empezar con "Esta aplicación no da veredictos…" y terminar con "No aparece en el material: …". Muéstralas como texto normal.
- **Tiempos del chat:** entre 3 y 14 segundos. Muestra un indicador.
- **Límites diarios para todos:** 300 preguntas, 10 videos y 600 llamadas de voz. Al pasarlos llega `429` con `LIMITE_DE_USO`: muestra su mensaje. No pidas audios al abrir una audiencia, solo al usar la voz.
- **Informe:** pide la `url` en cada clic, porque vence en una hora.
- **Notas:** no hay usuarios ni contraseñas. Cualquiera con el enlace puede verlas y borrarlas.
- **Palabras:** en pantalla siempre "Diferencias a revisar". Nunca "contradicción", "mentira" ni "falso".

## Datos para tu README

Reemplazan los que dicen PENDIENTE. Son de la audiencia de Carvajal.

| Medida | Valor |
|---|---|
| Duración del video | 34 min 22 s |
| Hablantes detectados | 6 |
| Hechos extraídos | 50 |
| Diferencias a revisar | 1 |
| Tiempo de proceso | unos 6 minutos (estimado sumando transcripción y análisis) |
| Costo por audiencia, con 3 PDF | unos 1,34 USD (estimado: 0,82 de Transcribe y 0,52 del modelo) |

- **Diferencias:** la ruta 6 está publicada; deja ese punto. La declarante habla del 15 de abril de 1999 (17:13) y el escrito del Estado, página 58, del 16 de abril.
- **Bedrock:** quita la fila. El modelo es Claude Sonnet 5.5 por la API de Anthropic, con la clave en Secrets Manager. Intentamos usar Claude en Bedrock y la cuenta no lo habilitó. El código lo permite con un parámetro del despliegue (`ModeloProveedor=bedrock`).
- **Servicios que faltan en tu tabla:** Amazon Polly (lee las respuestas) y Transcribe en vivo (entiende las preguntas habladas).
- **Desplegar:** desde `backend/`, `sam build` y `sam deploy --guided`, con los parámetros `Bucket`, `Tabla` y `SecretoAnthropic`. La dirección sale en `UrlApi`.

## Publicar

La cuenta de AWS es de Christian, así que él conecta Amplify a la rama `frontend`. Después, cada push tuyo actualiza la página. Avísale cuando tu rama esté lista.

## Lo que no está probado

- La voz con parlantes (eco) y en navegadores distintos de Chrome.
- El informe abierto en Microsoft Word; solo se revisó en LibreOffice.
- Un video nuevo de principio a fin con la última versión del backend.
- Varias personas usando la app al mismo tiempo.

## Ramas

- `frontend`: la tuya. `backend`: la de Christian. `desarrollo`: donde se juntan. `main`: solo lo estable, al final.
