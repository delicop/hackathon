# Voz, memoria y ficha del caso: guía para el React

Todo está probado en `frontend-prueba/app.js` (JS simple). Aquí va la versión para tu código: `api/cliente.js`, `componentes/Chat.jsx` y un hook nuevo. Rutas en `CONTRATO_API.md` (7 con `historial`, 11, 12, 13).

## 1. `api/cliente.js`: rutas nuevas

```js
// dentro de `reales` (y su equivalente en ./pruebas):
preguntar: (id, pregunta, historial = []) =>
  pedir('POST', `${rutaDe(id)}/preguntas`, { pregunta, historial }),
obtenerResumen: (id) => pedir('GET', `${rutaDe(id)}/resumen`),
hablar: (texto) => pedir('POST', '/voz/hablar', { texto }),            // -> { audio_base64, formato:'mp3' }
escuchar: (audioBase64) => pedir('POST', '/voz/escuchar', { audio_base64: audioBase64, formato: 'webm' }), // -> { texto }
```

## 2. Memoria en el chat

En `Chat.jsx`, al enviar, mande los últimos 4 turnos ya respondidos (también en modo texto):

```js
const historial = mensajes.filter((m) => m.datos).slice(-4)
  .map((m) => ({ pregunta: m.pregunta, respuesta: m.datos.respuesta }))
poner({ pregunta, datos: await preguntar(id, pregunta, historial) })
```

Con `enviar` devolviendo `datos` (o `null` si falló) se puede reutilizar desde la voz.

## 3. Ficha del caso (ruta 11)

`resumen` trae marcas `[n]` y `citas` con la misma forma que el chat: reutilice el componente que ya convierte `[n]` en botones. `personas` es `[{nombre, papel}]`. Si `resumen` viene vacío o la ruta falla, no muestre nada. En 1366x768 funciona bien como `<details>` plegado sobre el chat con altura máxima y scroll propio.

## 4. Hook `useConversacionVoz`

Copie a `src/utilidades/useConversacionVoz.js`. Recibe `enviar(pregunta)` (la función del chat, que debe devolver los `datos` de la respuesta o `null`) e `irA` solo si quiere cortar la voz al hacer clic en una cita.

```js
import { useCallback, useEffect, useRef, useState } from 'react'
import { escuchar, hablar } from '../api/cliente.js'

const MAX_GRABACION_MS = 28_000 // el servidor acepta 30 s
const NO_ENTENDI = 'No te escuché bien, ¿puedes repetir?'
const SIN_INFO = 'No hay información sobre eso en el material de esta audiencia.'
const RELLENOS = [
  'Déjame revisar lo que dijo la testigo.',
  'Un momento, busco en la transcripción y en los documentos.',
  'Estoy comprobando las citas.',
]
const cacheAudios = new Map() // 'voz|texto' -> Audio o Promise (ver sección 7: no se pre-generan)

const aAudio = (b64) => new Audio(`data:audio/mpeg;base64,${b64}`)
const partirFrases = (t) =>
  t.replace(/\[\d+\]/g, '').split(/(?<=[.!?:;])\s+/).map((f) => f.trim()).filter((f) => f.length > 1)
const blobABase64 = (blob) =>
  new Promise((ok, mal) => {
    const l = new FileReader()
    l.onload = () => ok(String(l.result).split(',')[1]) // quita "data:...;base64,"
    l.onerror = () => mal(new Error('No se pudo leer la grabación'))
    l.readAsDataURL(blob)
  })

// estado: '' | 'Escuchando…' | 'Pensando…' | 'Hablando…'
export default function useConversacionVoz(enviar) {
  const [estado, setEstado] = useState('')
  const [error, setError] = useState('')
  const gen = useRef(0)          // sube al cortar: lo viejo se descarta
  const audioActual = useRef(null)
  const mic = useRef(null)       // MediaStream (se pide el permiso una sola vez)
  const grabador = useRef(null)
  const trozos = useRef([])
  const quiere = useRef(false)
  const temporizador = useRef(null)
  const rellenoN = useRef(0)
  const enviarRef = useRef(enviar)
  enviarRef.current = enviar

  // Pre-genera las frases fijas; si fallan, la voz sigue sin relleno.
  useEffect(() => {
    for (const t of [...RELLENOS, NO_ENTENDI, SIN_INFO]) {
      if (cacheAudios.has(t)) continue
      cacheAudios.set(t, null)
      hablar(t).then((r) => cacheAudios.set(t, aAudio(r.audio_base64))).catch(() => cacheAudios.delete(t))
    }
  }, [])

  const detener = useCallback(() => {
    gen.current++
    audioActual.current?.pause()
    audioActual.current = null
  }, [])
  useEffect(() => detener, [detener]) // al desmontar o cambiar de audiencia

  // Resuelve al terminar o al cortarse; nunca rechaza.
  const reproducir = (audio) =>
    new Promise((fin) => {
      audioActual.current = audio
      audio.currentTime = 0
      const listo = () => {
        for (const ev of ['ended', 'pause', 'error']) audio.removeEventListener(ev, listo)
        fin()
      }
      for (const ev of ['ended', 'pause', 'error']) audio.addEventListener(ev, listo)
      audio.play().catch(listo)
    })

  // Pide la voz de la frase i+1 mientras suena la i.
  async function hablarRespuesta(texto, g) {
    const frases = partirFrases(texto)
    if (!frases.length) return
    let siguiente = hablar(frases[0].slice(0, 1500))
    for (let i = 0; i < frases.length && g === gen.current; i++) {
      const audio = aAudio((await siguiente).audio_base64)
      if (i + 1 < frases.length) {
        siguiente = hablar(frases[i + 1].slice(0, 1500))
        siguiente.catch(() => {})
      }
      if (g !== gen.current) return
      setEstado('Hablando…')
      await reproducir(audio)
    }
  }

  async function procesar(blob) {
    let g = 0
    try {
      setEstado('Pensando…')
      const { texto } = await escuchar(await blobABase64(blob))
      g = ++gen.current
      const pregunta = (texto || '').trim()
      if (!pregunta) {
        const a = cacheAudios.get(NO_ENTENDI)
        if (a) { setEstado('Hablando…'); await reproducir(a) }
        return
      }
      const relleno = cacheAudios.get(RELLENOS[rellenoN.current++ % RELLENOS.length])
      if (relleno) reproducir(relleno) // en paralelo a la pregunta
      const datos = await enviarRef.current(pregunta) // el chat pinta la pregunta y la respuesta
      relleno?.pause()
      if (!datos || g !== gen.current) return
      const fijo = cacheAudios.get(SIN_INFO)
      if (datos.respuesta.trim() === SIN_INFO && fijo) { setEstado('Hablando…'); await reproducir(fijo) }
      else await hablarRespuesta(datos.respuesta, g)
    } catch (e) {
      setError(e.message)
    } finally {
      if (g === gen.current && !quiere.current) setEstado('')
    }
  }

  const empezar = useCallback(async () => {
    if (quiere.current) return
    quiere.current = true
    setError('')
    detener() // barge-in: si habla, se corta
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('Este navegador no permite grabar audio.')
      mic.current ??= await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      quiere.current = false
      setError(e.name === 'NotAllowedError' ? 'Permiso de micrófono denegado.'
        : e.name === 'NotFoundError' ? 'No se encontró un micrófono.' : e.message)
      return
    }
    if (!quiere.current) return // soltó antes de que empezara
    trozos.current = []
    const g = new MediaRecorder(mic.current, { mimeType: 'audio/webm;codecs=opus' })
    g.ondataavailable = (ev) => ev.data.size && trozos.current.push(ev.data)
    g.onstop = () => procesar(new Blob(trozos.current, { type: 'audio/webm' }))
    grabador.current = g
    g.start()
    setEstado('Escuchando…')
    temporizador.current = setTimeout(terminar, MAX_GRABACION_MS)
  }, [detener])

  const terminar = useCallback(() => {
    quiere.current = false
    clearTimeout(temporizador.current)
    if (grabador.current?.state === 'recording') grabador.current.stop()
  }, [])

  // Barra espaciadora = mantener para hablar (si el foco no está en un campo).
  useEffect(() => {
    const campo = (el) => el && (['INPUT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable)
    const abajo = (e) => { if (e.code === 'Space' && !e.repeat && !campo(e.target)) { e.preventDefault(); empezar() } }
    const arriba = (e) => { if (e.code === 'Space' && quiere.current) { e.preventDefault(); terminar() } }
    document.addEventListener('keydown', abajo)
    document.addEventListener('keyup', arriba)
    return () => { document.removeEventListener('keydown', abajo); document.removeEventListener('keyup', arriba) }
  }, [empezar, terminar])

  return {
    estado, error, detener,
    // props para el botón: <button {...botonVoz}>🎤 Mantener para hablar</button>
    botonVoz: {
      onPointerDown: (e) => { e.preventDefault(); empezar() },
      onPointerUp: terminar, onPointerLeave: terminar, onPointerCancel: terminar,
    },
  }
}
```

### Uso en `Chat.jsx`

```jsx
const voz = useConversacionVoz(enviar) // enviar(pregunta) -> datos | null
...
<button type="button" className={voz.estado === 'Escuchando…' ? 'grabando' : ''} {...voz.botonVoz}>
  🎤 Mantener para hablar
</button>
<span aria-live="polite">{voz.estado}</span>
{voz.error && <p role="alert">{voz.error}</p>}
```

- Al hacer clic en una cita de video llame también a `voz.detener()` antes de `irA(...)`.
- Al cambiar de audiencia el hook se desmonta si el `Chat` tiene `key={id}`: corta la voz y descarta lo pendiente.
- `enviar` debe pintar la pregunta transcrita como mensaje del usuario (es el mismo camino que el texto).

## 5. Cosas que conviene saber

- Chrome exige un clic o tecla previos para reproducir audio: el botón de hablar ya cuenta como gesto.
- `getUserMedia` solo funciona en `https` o `localhost`.
- No hice modo manos libres (corte por silencio); solo mantener para hablar.
- Si `/voz/hablar` falla, el hook solo muestra el error; el texto sigue funcionando.
- Probado contra la API de AWS con Chrome y un micrófono falso (`pregunta.mp3`): grabar, transcribir, relleno, respuesta y voz por frases.


---

# Ampliación: voces, notas, momentos, diferencias, informe y límite de uso

Todo probado en `frontend-prueba/app.js` contra AWS. Rutas 6, 14, 15, 16 y cambios en 7 y 12 de `CONTRATO_API.md`.

## 6. `api/cliente.js`: rutas nuevas

```js
hablar: (texto, voz = 'mia') => pedir('POST', '/voz/hablar', { texto, voz }), // voz en minúsculas: mia | lupe | andres
listarNotas: (id) => pedir('GET', `${rutaDe(id)}/notas`),                    // { notas: [...] }
crearNota: (id, texto, inicioSeg) =>
  pedir('POST', `${rutaDe(id)}/notas`, inicioSeg == null ? { texto } : { texto, inicio_seg: inicioSeg }),
borrarNota: (id, notaId) => pedir('POST', `${rutaDe(id)}/notas/${encodeURIComponent(notaId)}/borrar`),
obtenerMomentos: (id) => pedir('GET', `${rutaDe(id)}/momentos`),
obtenerDiferencias: (id) => pedir('GET', `${rutaDe(id)}/diferencias`), // si ya la tiene, no la duplique
pedirInforme: (id, preparadoPor) =>
  pedir('POST', `${rutaDe(id)}/informe`, preparadoPor ? { preparado_por: preparadoPor } : {}),
```

**Límite diario (429).** Dentro de `pedir`, después de leer `datos`:

```js
if (respuesta.status === 429 && !datos?.error) {
  throw new ErrorApi('LIMITE_DE_USO', 'Hay demasiadas solicitudes seguidas. Espere unos segundos e intente de nuevo.')
}
```

El 429 de la app trae `error.mensaje` (código `LIMITE_DE_USO`): el código que ya tiene lo muestra. El de API Gateway llega sin `error` y por eso el texto propio. Las rutas que gastan son 2, 7, 12 y 13.

## 7. Selector de voz y cupo diario de voz

Hay 600 llamadas de voz al día para todos, así que **no pre-genere los rellenos al abrir cada audiencia**. En el hook:

- Guarde la voz en `localStorage` con `try/catch` y pásela a `hablar(texto, voz)`.
- Clave de cache `voz|texto`. Cambiar de voz corta lo que suena (`detener()`).
- Genere un relleno solo cuando se usa el micrófono: al empezar a grabar lance `hablar` del siguiente relleno (sin esperar); cuando llega la transcripción, úselo si ya está listo y si no, siga sin relleno. "No te escuché bien" y "No hay información..." solo se generan cuando hacen falta.

```js
const [voz, setVoz] = useState(() => { try { return localStorage.getItem('voz') || 'mia' } catch { return 'mia' } })
function elegirVoz(v) { setVoz(v); detener(); try { localStorage.setItem('voz', v) } catch {} }

// devuelve el Audio si ya está listo (o null y lo empieza a generar); con esperar=true espera
function audioFijo(texto, esperar) {
  const clave = `${vozRef.current}|${texto}`
  const g = cacheAudios.get(clave)
  if (g instanceof Audio) return esperar ? Promise.resolve(g) : g
  let p = g
  if (!p) {
    p = hablar(texto, vozRef.current).then((r) => { const a = aAudio(r.audio_base64); cacheAudios.set(clave, a); return a })
    p.catch(() => cacheAudios.delete(clave))
    cacheAudios.set(clave, p)
  }
  return esperar ? p : null
}
```

Sustituya en el hook: el `useEffect` que pre-generaba por llamadas a `audioFijo(...)` (al empezar a grabar, el siguiente relleno sin esperar; para `NO_ENTENDI` y `SIN_INFO`, `await audioFijo(t, true).catch(() => null)`), y pase `vozRef.current` a `hablar` también en `hablarRespuesta`. `vozRef` es un `useRef` que se actualiza con `voz`.

```jsx
<select value={voz} onChange={(e) => elegirVoz(e.target.value)} aria-label="Voz">
  <option value="mia">Mia</option><option value="lupe">Lupe</option><option value="andres">Andrés</option>
</select>
```

## 8. Notas del abogado (ruta 14) y `nota_agregada` en el chat

Dónde: un apartado plegable "Notas del abogado" (junto a hechos, no dentro del chat), con el rótulo "Escritas por usted. El sistema no las comprueba ni las usa como fuente."

```jsx
function Notas({ id, irA }) {
  const [notas, setNotas] = useState([])
  const [texto, setTexto] = useState('')
  const [conMinuto, setConMinuto] = useState(false)
  const [aviso, setAviso] = useState('')
  const cargar = useCallback(() => listarNotas(id).then((d) => setNotas(d.notas)).catch((e) => setAviso(e.message)), [id])
  useEffect(() => { cargar() }, [cargar])

  async function agregar(ev) {
    ev.preventDefault()
    if (!texto.trim()) return
    try {
      await crearNota(id, texto.trim(), conMinuto ? Math.floor(videoRef.current.currentTime) : null)
      setTexto(''); setAviso('Nota guardada'); cargar()
    } catch (e) { setAviso(e.message) }
  }
  async function borrar(n) { try { await borrarNota(id, n.nota_id); cargar() } catch (e) { setAviso(e.message) } }
  // render: <li>{n.inicio_seg != null && <button onClick={() => irA(n.inicio_seg)}>{aTexto(n.inicio_seg)}</button>} {n.texto} <button onClick={() => borrar(n)}>Borrar</button></li>
}
```

Desde el chat: si la respuesta trae `nota_agregada` distinta de `null`, el servidor ya la guardó. En `Chat.jsx`, después de recibir `datos`:

```js
if (datos.nota_agregada) { refrescarNotas(); setAviso('Nota guardada') }
```

Esto aplica también por voz (el hook llama a `enviar`, que es el mismo camino). Muestre de ejemplo: "Anota en el informe que debo pedir copia del expediente" (en la prueba es un botón que lo envía al chat).

## 9. Momentos a revisar (ruta 15)

```js
const SEGUNDOS_PREVIOS = 8 // para oír la pregunta
const NOMBRES = { sin_respuesta_directa: 'Sin respuesta directa', pidio_repetir: 'Pidió repetir' }
// por cada momento: tipo, descripcion, "Pregunta: «…»", "Respuesta: «…»" y un botón de minuto:
<button onClick={() => irA(Math.max(0, m.inicio_seg - SEGUNDOS_PREVIOS))}>{aTexto(m.inicio_seg)}</button>
```

Lista vacía: "No se encontraron momentos para revisar". Describen lo que pasó, no interpretan: no agregue lenguaje de credibilidad.

## 10. Diferencias a revisar (ruta 6)

Si su pantalla ya la tiene, no la duplique. Si no: por cada una, `resultado` (`difiere` → "El documento dice otra cosa", `no_aparece` → "No aparece en el documento"), `dicho_en_audiencia`, `dice_el_documento`, documento + página (si `pagina` no es null), `explicacion` y el minuto clicable a `inicio_seg`. Nunca "contradicción", "mentira" ni "falso".

## 11. Informe en Word (ruta 16)

Pida el enlace **en cada clic** (vence). Para que el navegador no lo bloquee como ventana emergente, no use `window.open` después del `await`: use un `<a>` con `click()`.

```js
async function descargarInforme(id, firma) {
  const { url, nombre } = await pedirInforme(id, firma?.trim())
  const a = document.createElement('a')
  a.href = url
  a.download = nombre || 'informe.docx'
  document.body.append(a); a.click(); a.remove()
}
```

Un campo de texto opcional "Preparado por" (máx. 100 caracteres) y un botón "Descargar informe (Word)"; deshabilite el botón mientras espera y muestre `error.message` si falla. Probado: baja `informe.docx`, que abre como .docx con la firma y las notas.

## 12. Cuándo cargar qué

Al abrir una audiencia `lista`: hechos, turnos, enfoque, resumen, **notas, momentos y diferencias** (todas GET sin cupo de voz). La voz, el chat y el informe solo cuando la persona las usa.
