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
const cacheAudios = new Map() // texto -> Audio (se comparte entre audiencias)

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
