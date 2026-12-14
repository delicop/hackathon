# Voz, memoria y ficha del caso: guía para el React

> **Empieza por [`ESTADO.md`](ESTADO.md):** dice qué hacer primero y qué se puede dejar por fuera.
>
> **Dos cosas posteriores a esta guía:**
> - El chat ya devuelve `tipo` (ruta 7). Una respuesta `charla` llega sin citas y es correcta.
> - La pantalla de prueba transcribe en vivo mientras la persona habla (ruta 17), y por eso responde más rápido. El código está en `frontend-prueba/voz_stream.js` y `frontend-prueba/app.js`, pero **no está pasado a React**. Lo de esta guía funciona sin eso, solo que la voz es más lenta.

Todo está probado en `frontend-prueba/app.js` (JS simple). Aquí va la versión para tu código: `api/cliente.js`, `componentes/Chat.jsx` y un hook nuevo. Rutas en `CONTRATO_API.md` (7 con `historial`, 11, 12, 13).

## 1. `api/cliente.js`: rutas nuevas

```js
// (ver sección 4 para las versiones con tiempo máximo y cancelación de hablar, escuchar y preguntar)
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

## 4. Conversación por voz (un clic, sin mantener nada presionado)

Esta es la versión que **sí se ejecutó**: se probó en una copia de su `frontend/` (Vite + React 19, Chrome, micrófono falso, API de AWS real y rutas de voz interceptadas). Sustituye al hook de "mantener para hablar" de la primera versión de esta guía.

**Qué hace**

- Botón "🎤 Iniciar conversación" (un clic). Ya iniciada: "Silenciar micrófono" / "Activar micrófono" y "Terminar". Estados: Escuchando…, Te escucho… (detectó voz), Pensando…, Hablando…, Micrófono silenciado.
- Detecta la voz con un `AnalyserNode`: calibra el ruido de fondo (700 ms), exige ~250 ms de voz para abrir un turno y lo cierra tras ~1,2 s de silencio (máximo 28 s). **Nunca envía clips sin voz** (hay un cupo diario de 600 llamadas de voz para todos).
- Conserva el inicio de la frase: un `MediaRecorder` graba en espera y se reinicia cada ~2 s mientras no hay voz; al abrir el turno ya trae la primera palabra y el `webm` tiene su cabecera completa (no sirve recortar trozos).
- Bucle: turno → `/voz/escuchar` → relleno → `/preguntas` (con `historial`) → voz por frases → vuelve a escuchar solo. Texto vacío: avisa una vez seguida ("No te escuché bien…"), no en cada ruido.
- Interrupción: si la persona habla mientras la app habla, la app se calla y escucha (`getUserMedia` con `echoCancellation`, `noiseSuppression` y `autoGainControl`, y un umbral más alto mientras suena la voz).
- Pausa el video al iniciar. Si la persona lo reproduce (o toca una cita de video), deja de escuchar mientras suena y vuelve al pausarlo: así la voz de la audiencia no se toma como pregunta.
- Silenciar: `track.enabled = false` y descarta lo grabado. Terminar, cambiar de audiencia, desmontar o cerrar la página: detiene las pistas y cierra el `AudioContext` (se apaga el indicador del navegador). Tras 2 minutos sin voz se silencia solo y avisa.
- Tiempos máximos: escuchar 15 s, preguntas 30 s, hablar 10 s; un audio que no arranca en 10 s se abandona. Al vencer: mensaje claro y vuelve a escuchar; nunca se queda en "Pensando…".

**Respuesta pendiente (interrupciones como una persona)**

Si lo interrumpen, la respuesta no se pierde: queda **pendiente** (máximo una, la más reciente) con su pregunta, sus citas y las frases que faltaban. Si interrumpen en "Pensando…", `/preguntas` **no se cancela**: termina en segundo plano, la respuesta aparece en el chat escrito y queda pendiente sin hablar encima. Se decide con reglas en el navegador (sin llamar a otro modelo), y solo si la frase **entera** es la orden:

| Dice | Qué pasa |
|---|---|
| "ajá", "ok", "sí", "ya", "mm" | retoma desde el inicio de la frase cortada |
| "espera", "un momento", "para", "cállate" | "Claro, te escucho." y escucha |
| "sigue", "continúa", "en qué ibas", "qué me decías", "termina lo anterior" | "Te decía que…" y sigue con el texto ya comprobado. Sin pendiente: "No tengo nada pendiente. ¿Qué quieres saber?" |
| "olvídalo", "deja así", "ya no" | borra el pendiente: "Listo, lo dejamos ahí." |
| cualquier otra cosa | pregunta nueva (con `historial`). Al terminar, si sigue habiendo pendiente, ofrece **una vez**: "¿Quieres que siga con lo anterior?"; solo justo después, "sí" retoma y "no" olvida |
| ruido o texto vacío que cortó la voz | retoma solo |

Las órdenes y las ofertas **no** se envían a `/preguntas` ni entran al `historial`; la pregunta interrumpida sí, con su respuesta, cuando llega. En pantalla: "Respuesta pendiente: <pregunta>" con "Seguir" y "Descartar". Las frases fijas se piden a la voz una sola vez por voz y se reutilizan los audios ya pedidos de las frases pendientes.

**Archivos a copiar** (todo lo de abajo es lo probado):

1. `src/utilidades/vozLogica.js`: funciones puras (clasificar la frase, estado del pendiente). Cópielo de `frontend-prueba/voz_logica.js` y cambie el final (`const exportado = {…}; if (typeof module…`) por `export { …los mismos nombres… }`. Sus pruebas automáticas (16 casos: "para" contra "¿para qué fue a la Fiscalía?", "sí" con y sin oferta, "sigue" contra "¿sigue vivo?", interrupción pensando y hablando, dos interrupciones seguidas, cambio de audiencia) están en `frontend-prueba/pruebas_voz.js`; se corren con `node pruebas_voz.js` y cambian poco para React (`import` en vez de `require`).
2. `src/utilidades/conversacionVoz.js`: el motor (sin React).
3. `src/utilidades/useConversacionVoz.js`: el hook.
4. Cambios en `api/cliente.js` y `componentes/Chat.jsx`.

### `api/cliente.js`

`pedir` acepta `{ ms, senal }` (tiempo máximo y cancelación). Cancelar lanza `ErrorApi('CANCELADA')`, que el motor no muestra. Rutas nuevas (agréguelas también a la lista de `export const {…}`):

```js
async function pedir(metodo, ruta, cuerpo, { ms = ESPERA_MAXIMA_MS, senal } = {}) {
  // …igual que antes, con:
  //   signal: senal ? AbortSignal.any([senal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms),
  // y en el catch del fetch, antes del ErrorApi de SIN_CONEXION:
  //   if (senal?.aborted) throw new ErrorApi('CANCELADA', 'Cancelada')
}

preguntar: (id, pregunta, historial = [], senal) =>
  pedir('POST', `${rutaDe(id)}/preguntas`, { pregunta, historial }, { ms: 30_000, senal }),
hablar: (texto, voz = 'mia', senal) => pedir('POST', '/voz/hablar', { texto, voz }, { ms: 10_000, senal }),
escuchar: (audioBase64, senal) =>
  pedir('POST', '/voz/escuchar', { audio_base64: audioBase64, formato: 'webm' }, { ms: 15_000, senal }),
```

(Con `VITE_USAR_PRUEBAS=true` `hablar` y `escuchar` no existen en `./pruebas`: la voz solo funciona contra la API real.)

### `src/utilidades/conversacionVoz.js`

```js
// Conversación por voz sin teclas: un clic, detección de voz, interrupciones y respuesta pendiente.
// No depende de React: el hook useConversacionVoz.js la conecta a la pantalla.
import {
  FRASE_OFERTA, FRASE_OLVIDAR, FRASE_PAUSA, FRASE_RETOMAR, FRASE_SIN_PENDIENTE,
  alTerminarRespuesta, cambiarAudiencia, decidir, estadoInicial, interrumpirHablando,
  interrumpirPensando, llegoRespuesta, olvidar, partirFrases,
} from './vozLogica.js'

const TEXTO_NO_ENTENDI = 'No te escuché bien, ¿puedes repetir?'
const TEXTO_SIN_INFO = 'No hay información sobre eso en el material de esta audiencia.'
const RELLENOS = [
  'Déjame revisar lo que dijo la testigo.',
  'Un momento, busco en la transcripción y en los documentos.',
  'Estoy comprobando las citas.',
]
const MS_CALIBRACION = 700 // ruido de fondo al empezar
const MS_VOZ_PARA_ABRIR = 250
const MS_VOZ_PARA_INTERRUMPIR = 350
const MS_SILENCIO_PARA_CERRAR = 1200
const MS_VOZ_MINIMA = 300 // nunca se envía un clip con menos voz (hay un cupo diario)
const MS_PREVIO_MAX = 2000 // la grabación en espera se reinicia cada 2 s: conserva el inicio de la frase
const MS_MAX_TURNO = 28000 // el servidor acepta 30 s
const MS_SIN_VOZ_SILENCIAR = 120_000
const MS_INICIO_AUDIO = 10_000
const MS_MAX_AUDIO = 120_000
const UMBRAL_MINIMO = 0.015
const UMBRAL_HABLANDO_MINIMO = 0.03

const esCancelada = (e) => e?.codigo === 'CANCELADA'

// opciones: hablar(texto, senal) -> { audio_base64 }; escuchar(base64, senal) -> { texto };
// preguntar(pregunta, senal) -> datos | null (la pantalla pinta la pregunta y la respuesta);
// obtenerVideo() -> <video> | null; obtenerVoz() -> 'mia' | 'lupe' | 'andres'; alCambiar(estado).
export function crearConversacion({ hablar, escuchar, preguntar, obtenerVideo, obtenerVoz, alCambiar }) {
  let conv = null
  let dialogo = estadoInicial()
  let contadorPreguntas = 0
  let rellenoSiguiente = 0
  let audioActual = null
  let aviso = { texto: '', error: false }
  const audiosFijos = new Map() // 'voz|texto' -> Audio listo o Promise
  const audiosPorPendiente = new Map() // id -> audios ya pedidos de sus frases

  const publicar = () =>
    alCambiar({
      activa: !!conv,
      fase: conv?.fase ?? null,
      silenciada: !!conv?.silenciada,
      videoSonando: !!conv?.videoSonando,
      aviso,
      pendiente: dialogo.pendiente && { pregunta: dialogo.pendiente.pregunta, lista: !!dialogo.pendiente.frases },
    })
  const avisar = (texto, error = false) => { aviso = { texto, error }; publicar() }
  const ponerFase = (fase) => { if (conv) { conv.fase = fase; publicar() } }
  const crearAudio = (b64) => new Audio(`data:audio/mpeg;base64,${b64}`)

  // ---- audio ----
  const hayAudioSonando = () => !!audioActual && !audioActual.paused && !audioActual.ended

  // Resuelve al terminar, cortarse, fallar o vencer el tiempo: nunca se queda colgada.
  function reproducir(audio) {
    return new Promise((resolver) => {
      audioActual = audio
      audio.currentTime = 0
      const eventos = ['ended', 'pause', 'error']
      const relojes = []
      const fin = () => {
        relojes.forEach(clearTimeout)
        eventos.forEach((ev) => audio.removeEventListener(ev, fin))
        audio.removeEventListener('playing', arranco)
        if (audioActual === audio && audio.paused) audioActual = null
        resolver()
      }
      const arranco = () => clearTimeout(relojes[0])
      eventos.forEach((ev) => audio.addEventListener(ev, fin))
      audio.addEventListener('playing', arranco)
      relojes.push(setTimeout(() => { audio.pause(); fin() }, MS_INICIO_AUDIO)) // no arrancó
      relojes.push(setTimeout(() => { audio.pause(); fin() }, MS_MAX_AUDIO))
      audio.play().catch(fin)
    })
  }

  // Las frases fijas se piden una sola vez por voz (hay un cupo diario de llamadas de voz).
  function audioFijo(texto, esperar) {
    const clave = `${obtenerVoz()}|${texto}`
    const guardado = audiosFijos.get(clave)
    if (guardado instanceof Audio) return esperar ? Promise.resolve(guardado) : guardado
    let promesa = guardado
    if (!promesa) {
      promesa = hablar(texto).then((r) => { const a = crearAudio(r.audio_base64); audiosFijos.set(clave, a); return a })
      promesa.catch(() => audiosFijos.delete(clave))
      audiosFijos.set(clave, promesa)
    }
    return esperar ? promesa : null
  }

  async function decir(texto, vigente) {
    const a = await audioFijo(texto, true).catch(() => null)
    if (a && vigente()) { ponerFase('hablando'); await reproducir(a) }
  }

  // Dice las frases desde `desde`; true si las dijo todas. Si lo cortan, habla.indice queda en la frase cortada.
  async function hablarFrases(habla, desde, vigente, senal) {
    conv.habla = habla
    const pedir = (i) => {
      if (i >= habla.frases.length) return null
      if (!habla.audios[i]) {
        habla.audios[i] = hablar(habla.frases[i].slice(0, 1500), senal).then((r) => crearAudio(r.audio_base64))
        habla.audios[i].catch(() => { habla.audios[i] = null })
      }
      return habla.audios[i]
    }
    for (let i = desde; i < habla.frases.length && vigente(); i++) {
      habla.indice = i
      const audio = await pedir(i)
      pedir(i + 1) // mientras suena esta, se pide la siguiente
      if (!vigente()) return false
      ponerFase('hablando')
      await reproducir(audio)
      if (!vigente()) return false
    }
    if (!vigente()) return false
    conv.habla = null
    return true
  }

  // ---- grabación continua en espera ----
  // Un webm necesita su cabecera: no se recortan trozos. La grabación en espera se reinicia cada ~2 s
  // sin voz, y al abrir un turno ya trae el inicio de la frase.
  function empezarGrabador() {
    if (!conv || conv.silenciada || conv.videoSonando || conv.grabador) return
    const g = new MediaRecorder(conv.flujo, { mimeType: 'audio/webm;codecs=opus' })
    const trozos = []
    g.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data) }
    g.onstop = () => g.alParar?.(new Blob(trozos, { type: 'audio/webm' }))
    g.start()
    conv.grabador = g
    conv.inicioGrabacion = performance.now()
  }

  function detenerGrabador(alParar) {
    const g = conv?.grabador
    if (!g) return
    conv.grabador = null
    g.alParar = alParar ?? null
    if (g.state === 'recording') g.stop()
  }

  // ---- detección de voz ----
  function nivelRms() {
    conv.analizador.getFloatTimeDomainData(conv.muestras)
    let suma = 0
    for (const v of conv.muestras) suma += v * v
    return Math.sqrt(suma / conv.muestras.length)
  }

  function paso() {
    if (!conv) return
    const ahora = performance.now()
    const dt = Math.min(ahora - conv.ultimoPaso, 200)
    conv.ultimoPaso = ahora
    if (conv.silenciada || conv.videoSonando) { conv.msVoz = 0; return }
    const nivel = nivelRms()
    if (conv.calibrando) {
      conv.niveles.push(nivel)
      if (ahora - conv.inicio >= MS_CALIBRACION) {
        conv.niveles.sort((x, y) => x - y)
        const ruido = conv.niveles[Math.floor(conv.niveles.length * 0.9)] || 0
        conv.umbralBase = Math.max(UMBRAL_MINIMO, ruido * 3)
        conv.calibrando = false
      }
      return
    }
    // Mientras suena la app se exige más volumen, para que no se oiga a sí misma.
    const umbral = hayAudioSonando() ? Math.max(conv.umbralBase * 2.5, UMBRAL_HABLANDO_MINIMO) : conv.umbralBase
    const hayVoz = nivel > umbral
    if (hayVoz || conv.fase === 'pensando' || conv.fase === 'hablando') conv.ultimaActividad = ahora

    if (conv.fase === 'voz') {
      if (hayVoz) { conv.vozTotal += dt; conv.msSilencio = 0 } else conv.msSilencio += dt
      if (conv.msSilencio >= MS_SILENCIO_PARA_CERRAR || ahora - conv.inicioGrabacion >= MS_MAX_TURNO) cerrarTurno()
      return
    }
    conv.msVoz = hayVoz ? conv.msVoz + dt : 0
    const necesario = conv.fase === 'escuchando' ? MS_VOZ_PARA_ABRIR : MS_VOZ_PARA_INTERRUMPIR
    if (conv.msVoz >= necesario) {
      const cortoVoz = conv.fase !== 'escuchando'
      if (cortoVoz) cancelarTurnoEnCurso() // interrupción: la app se calla
      abrirTurno(cortoVoz)
    } else if (conv.msVoz === 0 && ahora - conv.inicioGrabacion > MS_PREVIO_MAX) {
      detenerGrabador(null)
      empezarGrabador()
    }
    if (conv.fase === 'escuchando' && ahora - conv.ultimaActividad > MS_SIN_VOZ_SILENCIAR) {
      silenciar()
      avisar('Micrófono silenciado por 2 minutos sin voz. Pulse «Activar micrófono» para seguir.')
    }
  }

  function abrirTurno(cortoVoz) {
    aviso = { texto: '', error: false }
    conv.vozTotal = conv.msVoz
    conv.msSilencio = 0
    conv.turnoCortoVoz = cortoVoz
    ponerFase('voz')
  }

  function cerrarTurno() {
    const enviarClip = conv.vozTotal >= MS_VOZ_MINIMA
    const miTurno = ++conv.turno
    const cortoVoz = conv.turnoCortoVoz
    conv.controlador = new AbortController()
    const mio = conv
    ponerFase(enviarClip ? 'pensando' : 'escuchando')
    conv.msVoz = 0
    detenerGrabador(enviarClip ? (blob) => {
      if (conv === mio && conv.turno === miTurno) correrTurno(mio, miTurno, (vigente, senal) => procesarClip(blob, cortoVoz, vigente, senal))
    } : null)
    empezarGrabador()
  }

  // Lo que la app decía o buscaba queda PENDIENTE: no se pierde.
  function cancelarTurnoEnCurso() {
    if (!conv) return
    if (conv.habla) {
      const h = conv.habla
      dialogo = interrumpirHablando(dialogo, { id: h.id, pregunta: h.pregunta, respuesta: h.respuesta, citas: h.citas, frases: h.frases, indice: h.indice })
      conv.habla = null
    } else if (conv.pensandoCon) {
      // /preguntas NO se aborta: termina en segundo plano y se guarda como pendiente.
      dialogo = interrumpirPensando(dialogo, conv.pensandoCon.id, conv.pensandoCon.pregunta)
    }
    conv.turno++
    conv.controlador.abort() // escuchar y hablar del turno; /preguntas usa otra señal
    if (audioActual) { audioActual.pause(); audioActual = null }
    publicar()
  }

  // Siempre vuelve a escuchar: nunca se queda en "Pensando…".
  async function correrTurno(mio, miTurno, tarea) {
    const vigente = () => conv === mio && conv.turno === miTurno
    try {
      await tarea(vigente, mio.controlador.signal)
    } catch (e) {
      if (vigente() && !esCancelada(e)) avisar(e.message, true)
    } finally {
      if (vigente()) {
        conv.ultimaActividad = performance.now()
        conv.msVoz = 0
        conv.habla = null
        conv.pensandoCon = null
        ponerFase('escuchando')
      }
    }
  }

  function blobABase64(blob) {
    return new Promise((resolver, rechazar) => {
      const lector = new FileReader()
      lector.onload = () => resolver(String(lector.result).split(',')[1])
      lector.onerror = () => rechazar(new Error('No se pudo leer la grabación'))
      lector.readAsDataURL(blob)
    })
  }

  async function procesarClip(blob, cortoVoz, vigente, senal) {
    const { texto } = await escuchar(await blobABase64(blob), senal)
    if (!vigente()) return
    const dicho = (texto || '').trim()
    if (!dicho && !cortoVoz) {
      if (!conv.avisoVacioDado) { // el aviso se da una vez seguida
        conv.avisoVacioDado = true
        await decir(TEXTO_NO_ENTENDI, vigente)
      }
      return
    }
    const decision = decidir(dialogo, dicho, { cortoVoz })
    dialogo = decision.estado
    if (decision.accion !== 'pregunta') avisar(dicho ? `Entendí: «${dicho}»` : '')
    switch (decision.accion) {
      case 'ignorar': return
      case 'pausa': return decir(FRASE_PAUSA, vigente)
      case 'sin_pendiente': return decir(FRASE_SIN_PENDIENTE, vigente)
      case 'olvidar': return decir(FRASE_OLVIDAR, vigente)
      case 'aun_pensando': return avisar('Todavía estoy buscando la respuesta anterior.')
      case 'retomar_directo': return retomar(false, vigente, senal)
      case 'retomar_con_intro': return retomar(true, vigente, senal)
    }
    conv.avisoVacioDado = false
    await responder(dicho, vigente, senal)
  }

  async function responder(pregunta, vigente, senal) {
    const mio = conv
    const id = ++contadorPreguntas
    mio.pensandoCon = { id, pregunta }
    const relleno = audioFijo(RELLENOS[rellenoSiguiente++ % RELLENOS.length], false)
    if (relleno) reproducir(relleno)
    const datos = await preguntar(pregunta, mio.controlPreguntas.signal)
    relleno?.pause()
    if (mio.pensandoCon?.id === id) mio.pensandoCon = null
    if (!datos || conv !== mio) return
    if (!vigente()) { // la interrumpieron mientras pensaba: queda pendiente, sin hablar encima
      dialogo = llegoRespuesta(dialogo, id, datos.respuesta, datos.citas ?? [])
      publicar()
      return
    }
    if (datos.respuesta.trim() === TEXTO_SIN_INFO) await decir(TEXTO_SIN_INFO, vigente)
    else {
      const audios = []
      audiosPorPendiente.set(id, audios)
      await hablarFrases({ id, pregunta, respuesta: datos.respuesta, citas: datos.citas ?? [], frases: partirFrases(datos.respuesta), indice: 0, audios }, 0, vigente, senal)
    }
    if (!vigente()) return
    const oferta = alTerminarRespuesta(dialogo)
    dialogo = oferta.estado
    if (oferta.ofrecer) await decir(FRASE_OFERTA, vigente)
  }

  async function retomar(conIntro, vigente, senal) {
    const p = dialogo.pendiente
    if (!p?.frases) return
    if (conIntro) await decir(FRASE_RETOMAR, vigente)
    if (!vigente()) return
    const habla = { ...p, audios: audiosPorPendiente.get(p.id) ?? [] }
    audiosPorPendiente.set(p.id, habla.audios)
    if (await hablarFrases(habla, p.indice, vigente, senal)) {
      dialogo = olvidar(dialogo) // lo pendiente ya se dijo completo
      publicar()
    }
  }

  // ---- video: sonando se confundiría con una pregunta ----
  function alReproducirVideo() {
    if (!conv) return
    cancelarTurnoEnCurso()
    conv.videoSonando = true
    detenerGrabador(null)
    conv.msVoz = 0
    conv.fase = 'escuchando'
    publicar()
  }
  function alPausarVideo() {
    if (!conv?.videoSonando) return
    conv.videoSonando = false
    conv.ultimaActividad = performance.now()
    empezarGrabador()
    publicar()
  }

  // ---- controles ----
  async function iniciar() {
    if (conv) return
    avisar('')
    let flujo, ctx
    try {
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('Este navegador no permite grabar audio.')
      flujo = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      ctx = new (window.AudioContext || window.webkitAudioContext)()
      if (ctx.state === 'suspended') await ctx.resume()
    } catch (e) {
      flujo?.getTracks().forEach((t) => t.stop())
      avisar(
        e.name === 'NotAllowedError' ? 'Permiso de micrófono denegado.'
          : e.name === 'NotFoundError' ? 'No se encontró un micrófono.' : e.message,
        true,
      )
      return
    }
    if (conv) { flujo.getTracks().forEach((t) => t.stop()); ctx.close(); return }
    const analizador = ctx.createAnalyser()
    analizador.fftSize = 1024
    ctx.createMediaStreamSource(flujo).connect(analizador)
    const ahora = performance.now()
    const video = obtenerVideo()
    conv = {
      flujo, ctx, analizador, video, muestras: new Float32Array(analizador.fftSize),
      fase: 'escuchando', silenciada: false, videoSonando: false,
      calibrando: true, niveles: [], inicio: ahora, umbralBase: UMBRAL_MINIMO,
      ultimoPaso: ahora, ultimaActividad: ahora, inicioGrabacion: ahora,
      msVoz: 0, msSilencio: 0, vozTotal: 0, turno: 0, controlador: new AbortController(),
      controlPreguntas: new AbortController(), grabador: null, avisoVacioDado: false,
      habla: null, pensandoCon: null, turnoCortoVoz: false, reloj: setInterval(paso, 50),
    }
    if (video) {
      video.pause() // la voz de la audiencia no debe tomarse como pregunta
      video.addEventListener('play', alReproducirVideo)
      video.addEventListener('pause', alPausarVideo)
      video.addEventListener('ended', alPausarVideo)
      conv.videoSonando = !video.paused
    }
    empezarGrabador()
    publicar()
  }

  function silenciar() {
    if (!conv || conv.silenciada) return
    conv.silenciada = true
    conv.flujo.getAudioTracks().forEach((t) => { t.enabled = false })
    detenerGrabador(null) // se descarta lo que hubiera grabado
    conv.msVoz = 0
    if (conv.fase === 'voz') conv.fase = 'escuchando'
    publicar()
  }

  function activar() {
    if (!conv?.silenciada) return
    conv.silenciada = false
    conv.flujo.getAudioTracks().forEach((t) => { t.enabled = true })
    conv.ultimaActividad = performance.now()
    aviso = { texto: '', error: false }
    empezarGrabador()
    publicar()
  }

  // Apaga pistas (indicador del navegador), AudioContext, grabación, peticiones y voz.
  function terminar() {
    if (audioActual) { audioActual.pause(); audioActual = null }
    dialogo = cambiarAudiencia(dialogo)
    audiosPorPendiente.clear()
    if (conv) {
      const c = conv
      conv = null
      clearInterval(c.reloj)
      c.controlador.abort()
      c.controlPreguntas.abort()
      if (c.grabador) { c.grabador.alParar = null; if (c.grabador.state === 'recording') c.grabador.stop() }
      c.flujo.getTracks().forEach((t) => t.stop())
      c.ctx.close().catch(() => {})
      if (c.video) {
        c.video.removeEventListener('play', alReproducirVideo)
        c.video.removeEventListener('pause', alPausarVideo)
        c.video.removeEventListener('ended', alPausarVideo)
      }
    }
    aviso = { texto: '', error: false }
    publicar()
  }

  function seguir() { // botón "Seguir" del aviso de pendiente
    const p = dialogo.pendiente
    if (!conv || conv.fase !== 'escuchando' || !p?.frases) return
    const miTurno = ++conv.turno
    conv.controlador = new AbortController()
    const mio = conv
    ponerFase('pensando')
    correrTurno(mio, miTurno, (vigente, senal) => retomar(true, vigente, senal))
  }

  function descartar() { dialogo = olvidar(dialogo); publicar() }
  const cortar = () => cancelarTurnoEnCurso() // p. ej. al cambiar de voz

  return { iniciar, silenciar, activar, terminar, seguir, descartar, cortar }
}
```

### `src/utilidades/useConversacionVoz.js`

```js
import { useEffect, useMemo, useRef, useState } from 'react'
import { escuchar, hablar } from '../api/cliente.js'
import { crearConversacion } from './conversacionVoz.js'

const VOCES = ['mia', 'lupe', 'andres']
const INICIAL = { activa: false, fase: null, silenciada: false, videoSonando: false, aviso: { texto: '', error: false }, pendiente: null }

// `preguntar(pregunta, senal)` es la del chat: pinta la pregunta y la respuesta y devuelve los datos (o null).
// Cambiar `id` (otra audiencia) o desmontar el componente apaga todo.
export default function useConversacionVoz({ id, preguntar }) {
  const [estado, setEstado] = useState(INICIAL)
  const [voz, setVoz] = useState(() => {
    try { const g = localStorage.getItem('voz'); return VOCES.includes(g) ? g : 'mia' } catch { return 'mia' }
  })
  const vozRef = useRef(voz)
  const preguntarRef = useRef(preguntar)
  useEffect(() => {
    vozRef.current = voz
    preguntarRef.current = preguntar
  })

  const conversacion = useMemo(
    () =>
      crearConversacion({
        hablar: (texto, senal) => hablar(texto, vozRef.current, senal),
        escuchar: (b64, senal) => escuchar(b64, senal),
        preguntar: (pregunta, senal) => preguntarRef.current(pregunta, senal),
        obtenerVideo: () => document.querySelector('video'),
        obtenerVoz: () => vozRef.current,
        alCambiar: setEstado,
      }),
    [id], // una conversación por audiencia
  )
  useEffect(() => () => conversacion.terminar(), [conversacion])
  useEffect(() => {
    window.addEventListener('pagehide', conversacion.terminar)
    return () => window.removeEventListener('pagehide', conversacion.terminar)
  }, [conversacion])

  function elegirVoz(nueva) {
    setVoz(nueva)
    vozRef.current = nueva
    conversacion.cortar()
    try { localStorage.setItem('voz', nueva) } catch { /* sin almacenamiento */ }
  }

  return { ...estado, voz, elegirVoz, iniciar: conversacion.iniciar, silenciar: conversacion.silenciar, activar: conversacion.activar, terminar: conversacion.terminar, seguir: conversacion.seguir, descartar: conversacion.descartar }
}
```

### `componentes/Chat.jsx`

Cuatro cambios: importar el hook, el `historial`, `preguntarPorVoz` y la barra.

```jsx
import useConversacionVoz from '../utilidades/useConversacionVoz.js'

// dentro de Chat():
const mensajesRef = useRef(mensajes)
useEffect(() => { mensajesRef.current = mensajes })

// Los últimos 4 turnos ya respondidos: el servidor los usa solo para entender la pregunta.
const historialReciente = () =>
  mensajesRef.current.filter((m) => m.datos).slice(-4).map((m) => ({ pregunta: m.pregunta, respuesta: m.datos.respuesta }))

// Para el modo voz: pinta la pregunta y la respuesta como en el chat escrito y devuelve los datos (o null).
async function preguntarPorVoz(pregunta, senal) {
  const marca = {}
  const cambiar = (nuevo) => setMensajes((previos) => previos.map((m) => (m.marca === marca ? { ...nuevo, marca } : m)))
  setMensajes((previos) => [...previos, { pregunta, marca }])
  try {
    const datos = await preguntar(id, pregunta, historialReciente(), senal)
    cambiar({ pregunta, datos })
    return datos
  } catch (error) {
    cambiar({ pregunta, error: error.codigo === 'CANCELADA' ? new Error('Se interrumpió esta pregunta.') : error })
    return null
  }
}
const voz = useConversacionVoz({ id, preguntar: preguntarPorVoz })

// en enviar() (modo texto), también con memoria:
poner({ pregunta, datos: await preguntar(id, pregunta, historialReciente()) })

// en el JSX, debajo de las sugeridas y encima del formulario:
<BarraVoz voz={voz} />
```

```jsx
// Un clic para conversar; "Silenciar" y "Terminar" una vez iniciada.
function BarraVoz({ voz }) {
  const estado = !voz.activa ? ''
    : voz.silenciada ? 'Micrófono silenciado'
      : voz.videoSonando ? 'Video sonando: píselo en pausa para hablar'
        : { escuchando: 'Escuchando…', voz: 'Te escucho…', pensando: 'Pensando…', hablando: 'Hablando…' }[voz.fase]
  return (
    <div className="barra-voz">
      <div className="barra-voz-botones">
        {!voz.activa && (
          <button type="button" className="boton" onClick={voz.iniciar}>🎤 Iniciar conversación</button>
        )}
        {voz.activa && (
          <>
            <button type="button" className="boton" onClick={voz.silenciada ? voz.activar : voz.silenciar}>
              {voz.silenciada ? 'Activar micrófono' : 'Silenciar micrófono'}
            </button>
            <button type="button" className="boton" onClick={voz.terminar}>Terminar</button>
          </>
        )}
        <label>
          Voz{' '}
          <select value={voz.voz} onChange={(e) => voz.elegirVoz(e.target.value)}>
            <option value="mia">Mia</option>
            <option value="lupe">Lupe</option>
            <option value="andres">Andrés</option>
          </select>
        </label>
        <strong aria-live="polite">{estado}</strong>
      </div>
      {voz.aviso.texto && <p className={voz.aviso.error ? 'aviso-error' : ''} role={voz.aviso.error ? 'alert' : undefined}>{voz.aviso.texto}</p>}
      {voz.pendiente && (
        <p className="voz-pendiente">
          Respuesta pendiente: {voz.pendiente.pregunta}{voz.pendiente.lista ? '' : ' (todavía buscándola)'}{' '}
          <button type="button" className="boton" onClick={voz.seguir}>Seguir</button>{' '}
          <button type="button" className="boton" onClick={voz.descartar}>Descartar</button>
        </p>
      )}
    </div>
  )
}
```

El estilo es el de sus clases (`boton`, `aviso-error`); agregue a `index.css` lo que quiera para `.barra-voz` y `.voz-pendiente` (en la prueba no hizo falta más).

**Probado** (copia de su front en el scratchpad, `npx vite build` compila; `oxlint` solo da avisos de estilo sobre refs): iniciar la conversación con un micrófono falso, interrumpir mientras habla ("Respuesta pendiente: …" visible), la orden "Espera un momento." (dice "Claro, te escucho."), "Seguir" ("Te decía que" + frase sin volver a pedir su audio), Terminar (pistas detenidas, aviso de pendiente borrado). **No probado en React**: silencio total, silenciar, errores y tiempos máximos, ni las demás órdenes (esos casos sí se probaron en la versión sin React y en las pruebas de las funciones puras).

## 5. Cosas que conviene saber

- Chrome exige un clic o tecla previos para reproducir audio: el botón de hablar ya cuenta como gesto.
- `getUserMedia` solo funciona en `https` o `localhost`.
- El modo es manos libres (detección de voz): no hay que mantener nada presionado ni usar la barra espaciadora.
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

Hay 600 llamadas de voz al día para todos, así que **no se pre-generan los rellenos al abrir cada audiencia**: el motor (sección 4) pide cada frase fija la primera vez que la necesita y la guarda por `voz|texto`; la voz elegida (Mia, Lupe o Andrés) se guarda en `localStorage` con `try/catch` y se envía en minúsculas en `hablar`. El selector ya viene en `BarraVoz`; cambiar de voz corta lo que suena.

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
