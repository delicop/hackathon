// Conversación por voz sin teclas: un clic, detección de voz, interrupciones y respuesta pendiente.
// No depende de React: el hook useConversacion.js la conecta a la pantalla.
import {
  FRASE_OFERTA,
  FRASE_OLVIDAR,
  FRASE_PAUSA,
  FRASE_RETOMAR,
  FRASE_SIN_INFO,
  FRASE_SIN_PENDIENTE,
  MS_RELLENO,
  alTerminarRespuesta,
  cambiarAudiencia,
  decidir,
  estadoInicial,
  interrumpirHablando,
  interrumpirPensando,
  llegoRespuesta,
  olvidar,
  partirFrases,
  respuestaCharla,
  tipoSinPendiente,
} from './logica.js'

const TEXTO_NO_ENTENDI = 'No le escuché bien, ¿puede repetir?'
const RELLENOS = [
  'Permítame revisar lo que se dijo.',
  'Un momento, busco en la transcripción y en los documentos.',
  'Estoy comprobando las citas.',
]
const TIPO_AUDIO = 'audio/webm;codecs=opus' // el que recibe el servidor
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

// hablar(texto, voz, senal) -> { audio_base64 }; escuchar(base64, senal) -> { texto };
// obtenerVideo() -> <video> | null; alCambiar(estado) avisa a la pantalla.
export function crearConversacion({ hablar, escuchar, obtenerVideo, alCambiar }) {
  // Lo que cambia entre una pintada y otra: la voz elegida y `preguntar(pregunta, senal)`, que
  // pinta la pregunta y la respuesta en el chat y devuelve los datos, o null si falló.
  let actual = { voz: 'mia', preguntar: null }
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
      pendiente: dialogo.pendiente && {
        pregunta: dialogo.pendiente.pregunta,
        lista: !!dialogo.pendiente.frases,
      },
    })
  const avisar = (texto, error = false) => {
    aviso = { texto, error }
    publicar()
  }
  const ponerFase = (fase) => {
    if (conv) {
      conv.fase = fase
      publicar()
    }
  }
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
      relojes.push(
        setTimeout(() => {
          audio.pause()
          fin()
        }, MS_INICIO_AUDIO),
      ) // no arrancó
      relojes.push(
        setTimeout(() => {
          audio.pause()
          fin()
        }, MS_MAX_AUDIO),
      )
      audio.play().catch(fin)
    })
  }

  // Las frases fijas se piden una sola vez por voz (hay un cupo diario de llamadas de voz).
  function audioFijo(texto, esperar) {
    const clave = `${actual.voz}|${texto}`
    const guardado = audiosFijos.get(clave)
    if (guardado instanceof Audio) return esperar ? Promise.resolve(guardado) : guardado
    let promesa = guardado
    if (!promesa) {
      promesa = hablar(texto, actual.voz).then((r) => {
        const a = crearAudio(r.audio_base64)
        audiosFijos.set(clave, a)
        return a
      })
      promesa.catch(() => audiosFijos.delete(clave))
      audiosFijos.set(clave, promesa)
    }
    return esperar ? promesa : null
  }

  async function decir(texto, vigente) {
    const a = await audioFijo(texto, true).catch(() => null)
    if (a && vigente()) {
      ponerFase('hablando')
      await reproducir(a)
    }
  }

  // Dice las frases desde `desde`; true si las dijo todas. Si lo cortan, habla.indice queda en la frase cortada.
  async function hablarFrases(habla, desde, vigente, senal) {
    conv.habla = habla
    const pedir = (i) => {
      if (i >= habla.frases.length) return null
      if (!habla.audios[i]) {
        habla.audios[i] = hablar(habla.frases[i].slice(0, 1500), actual.voz, senal).then((r) =>
          crearAudio(r.audio_base64),
        )
        habla.audios[i].catch(() => {
          habla.audios[i] = null
        })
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
    const g = new MediaRecorder(conv.flujo, { mimeType: TIPO_AUDIO })
    const trozos = []
    g.ondataavailable = (ev) => {
      if (ev.data.size) trozos.push(ev.data)
    }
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
    if (conv.silenciada || conv.videoSonando) {
      conv.msVoz = 0
      return
    }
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
    const umbral = hayAudioSonando()
      ? Math.max(conv.umbralBase * 2.5, UMBRAL_HABLANDO_MINIMO)
      : conv.umbralBase
    const hayVoz = nivel > umbral
    if (hayVoz || conv.fase === 'pensando' || conv.fase === 'hablando') conv.ultimaActividad = ahora

    if (conv.fase === 'voz') {
      if (hayVoz) {
        conv.vozTotal += dt
        conv.msSilencio = 0
      } else conv.msSilencio += dt
      if (
        conv.msSilencio >= MS_SILENCIO_PARA_CERRAR ||
        ahora - conv.inicioGrabacion >= MS_MAX_TURNO
      )
        cerrarTurno()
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
      avisar('Micrófono silenciado por 2 minutos sin voz. Pulse “Activar” para seguir.')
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
    detenerGrabador(
      enviarClip
        ? (blob) => {
            if (conv === mio && conv.turno === miTurno)
              correrTurno(mio, miTurno, (vigente, senal) =>
                procesarClip(blob, cortoVoz, vigente, senal),
              )
          }
        : null,
    )
    empezarGrabador()
  }

  // Lo que la app decía o buscaba queda PENDIENTE: no se pierde.
  function cancelarTurnoEnCurso() {
    if (!conv) return
    if (conv.habla) {
      const h = conv.habla
      if (!tipoSinPendiente(h.tipo))
        dialogo = interrumpirHablando(dialogo, {
          id: h.id,
          pregunta: h.pregunta,
          respuesta: h.respuesta,
          citas: h.citas,
          frases: h.frases,
          indice: h.indice,
        })
      conv.habla = null
    } else if (conv.pensandoCon) {
      // /preguntas NO se aborta: termina en segundo plano y se guarda como pendiente.
      dialogo = interrumpirPensando(dialogo, conv.pensandoCon.id, conv.pensandoCon.pregunta)
    }
    conv.turno++
    conv.controlador.abort() // escuchar y hablar del turno; /preguntas usa otra señal
    if (audioActual) {
      audioActual.pause()
      audioActual = null
    }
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
      if (!conv.avisoVacioDado) {
        // el aviso se da una vez seguida
        conv.avisoVacioDado = true
        await decir(TEXTO_NO_ENTENDI, vigente)
      }
      return
    }
    const decision = decidir(dialogo, dicho, { cortoVoz })
    dialogo = decision.estado
    if (decision.accion !== 'pregunta') avisar(dicho ? `Entendí: “${dicho}”` : '')
    switch (decision.accion) {
      case 'ignorar':
        return
      case 'pausa':
        return decir(FRASE_PAUSA, vigente)
      case 'sin_pendiente':
        return decir(FRASE_SIN_PENDIENTE, vigente)
      case 'olvidar':
        return decir(FRASE_OLVIDAR, vigente)
      case 'aun_pensando':
        return avisar('Todavía estoy buscando la respuesta anterior.')
      case 'retomar_directo':
        return retomar(false, vigente, senal)
      case 'retomar_con_intro':
        return retomar(true, vigente, senal)
    }
    conv.avisoVacioDado = false
    // Un saludo se contesta aquí, sin gastar una pregunta del cupo diario.
    const charla = respuestaCharla(dicho)
    if (charla) {
      avisar(`Entendí: “${dicho}”`)
      return decir(charla, vigente)
    }
    await responder(dicho, vigente, senal)
  }

  async function responder(pregunta, vigente, senal) {
    const mio = conv
    const id = ++contadorPreguntas
    mio.pensandoCon = { id, pregunta }
    // Si la respuesta tarda, se dice algo corto mientras llega.
    let relleno = null
    const texto = RELLENOS[rellenoSiguiente++ % RELLENOS.length]
    const reloj = setTimeout(() => {
      relleno = vigente() ? audioFijo(texto, false) : null
      if (relleno) reproducir(relleno)
    }, MS_RELLENO)
    const datos = await actual.preguntar(pregunta, mio.controlPreguntas.signal)
    clearTimeout(reloj)
    relleno?.pause()
    if (mio.pensandoCon?.id === id) mio.pensandoCon = null
    if (!datos || conv !== mio) return
    if (!vigente()) {
      // la interrumpieron mientras pensaba: queda pendiente, sin hablar encima
      dialogo = llegoRespuesta(dialogo, id, datos.respuesta, datos.citas, datos.tipo)
      publicar()
      return
    }
    if (datos.tipo === 'sin_informacion') await decir(FRASE_SIN_INFO, vigente)
    else {
      const audios = []
      audiosPorPendiente.set(id, audios)
      await hablarFrases(
        {
          id,
          pregunta,
          tipo: datos.tipo,
          respuesta: datos.respuesta,
          citas: datos.citas,
          frases: partirFrases(datos.respuesta),
          indice: 0,
          audios,
        },
        0,
        vigente,
        senal,
      )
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
      dialogo = olvidar() // lo pendiente ya se dijo completo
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
      if (!navigator.mediaDevices || !window.MediaRecorder?.isTypeSupported(TIPO_AUDIO))
        throw new Error('Este navegador no permite grabar audio.')
      flujo = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      ctx = new window.AudioContext()
      if (ctx.state === 'suspended') await ctx.resume()
    } catch (e) {
      flujo?.getTracks().forEach((t) => t.stop())
      avisar(
        e.name === 'NotAllowedError'
          ? 'Permiso de micrófono denegado.'
          : e.name === 'NotFoundError'
            ? 'No se encontró un micrófono.'
            : e.message,
        true,
      )
      return
    }
    if (conv) {
      flujo.getTracks().forEach((t) => t.stop())
      ctx.close()
      return
    }
    const analizador = ctx.createAnalyser()
    analizador.fftSize = 1024
    ctx.createMediaStreamSource(flujo).connect(analizador)
    const ahora = performance.now()
    const video = obtenerVideo()
    conv = {
      flujo,
      ctx,
      analizador,
      video,
      muestras: new Float32Array(analizador.fftSize),
      fase: 'escuchando',
      silenciada: false,
      videoSonando: false,
      calibrando: true,
      niveles: [],
      inicio: ahora,
      umbralBase: UMBRAL_MINIMO,
      ultimoPaso: ahora,
      ultimaActividad: ahora,
      inicioGrabacion: ahora,
      msVoz: 0,
      msSilencio: 0,
      vozTotal: 0,
      turno: 0,
      controlador: new AbortController(),
      controlPreguntas: new AbortController(),
      grabador: null,
      avisoVacioDado: false,
      habla: null,
      pensandoCon: null,
      turnoCortoVoz: false,
      reloj: setInterval(paso, 50),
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
    conv.flujo.getAudioTracks().forEach((t) => {
      t.enabled = false
    })
    detenerGrabador(null) // se descarta lo que hubiera grabado
    conv.msVoz = 0
    if (conv.fase === 'voz') conv.fase = 'escuchando'
    publicar()
  }

  function activar() {
    if (!conv?.silenciada) return
    conv.silenciada = false
    conv.flujo.getAudioTracks().forEach((t) => {
      t.enabled = true
    })
    conv.ultimaActividad = performance.now()
    aviso = { texto: '', error: false }
    empezarGrabador()
    publicar()
  }

  // Apaga pistas (indicador del navegador), AudioContext, grabación, peticiones y voz.
  function terminar() {
    if (audioActual) {
      audioActual.pause()
      audioActual = null
    }
    dialogo = cambiarAudiencia(dialogo)
    audiosPorPendiente.clear()
    if (conv) {
      const c = conv
      conv = null
      clearInterval(c.reloj)
      c.controlador.abort()
      c.controlPreguntas.abort()
      if (c.grabador) {
        c.grabador.alParar = null
        if (c.grabador.state === 'recording') c.grabador.stop()
      }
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

  function seguir() {
    // botón "Seguir" del aviso de pendiente
    const p = dialogo.pendiente
    if (!conv || conv.fase !== 'escuchando' || !p?.frases) return
    const miTurno = ++conv.turno
    conv.controlador = new AbortController()
    const mio = conv
    ponerFase('pensando')
    correrTurno(mio, miTurno, (vigente, senal) => retomar(true, vigente, senal))
  }

  function descartar() {
    dialogo = olvidar()
    publicar()
  }
  const actualizar = (nuevo) => {
    actual = nuevo
  }

  return { iniciar, silenciar, activar, terminar, seguir, descartar, actualizar }
}
