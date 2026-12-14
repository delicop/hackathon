"use strict";

// ---------------------------------------------------------------
// Configuración: la URL base se puede cambiar con ?api=http://...
// ---------------------------------------------------------------
const URL_BASE_API = new URLSearchParams(location.search).get("api") || "http://localhost:8000";
const INTERVALO_ESTADO_MS = 5000;

// ---------------------------------------------------------------
// Llamadas a la API (no tocan la pantalla)
// ---------------------------------------------------------------
class ErrorApi extends Error {}

// Error por cancelación voluntaria (interrupción, terminar): no se muestra.
class ErrorAbortado extends ErrorApi {}

// opc.ms: tiempo máximo; opc.senal: AbortSignal para cancelar desde fuera.
async function pedirJson(metodo, ruta, cuerpo, opc = {}) {
  const opciones = { method: metodo };
  if (cuerpo !== undefined) {
    opciones.headers = { "Content-Type": "application/json" };
    opciones.body = JSON.stringify(cuerpo);
  }
  const control = new AbortController();
  let vencio = false;
  const reloj = opc.ms ? setTimeout(() => { vencio = true; control.abort(); }, opc.ms) : null;
  const cancelar = () => control.abort();
  if (opc.senal) {
    if (opc.senal.aborted) cancelar(); else opc.senal.addEventListener("abort", cancelar, { once: true });
  }
  opciones.signal = control.signal;
  try {
    let respuesta;
    try {
      respuesta = await fetch(URL_BASE_API + ruta, opciones);
    } catch (e) {
      if (vencio) throw new ErrorApi("La solicitud tardó más de " + Math.round(opc.ms / 1000) + " s y se canceló. Intente de nuevo.");
      if (control.signal.aborted) throw new ErrorAbortado("cancelada");
      throw new ErrorApi("Error de red al llamar " + metodo + " " + ruta + ": " + e.message);
    }
    let datos = null;
    try { datos = await respuesta.json(); } catch (e) {
      if (vencio) throw new ErrorApi("La solicitud tardó más de " + Math.round(opc.ms / 1000) + " s y se canceló. Intente de nuevo.");
      if (control.signal.aborted) throw new ErrorAbortado("cancelada");
    }
    if (!respuesta.ok) {
      if (respuesta.status === 429 && !(datos && datos.error)) {
        throw new ErrorApi("Hay demasiadas solicitudes seguidas. Espere unos segundos e intente de nuevo.");
      }
      if (respuesta.status === 429) throw new ErrorApi(datos.error.mensaje);
      const msg = datos && datos.error ? datos.error.mensaje : "respuesta sin formato de error";
      throw new ErrorApi("HTTP " + respuesta.status + " en " + metodo + " " + ruta + ": " + msg);
    }
    return datos;
  } finally {
    clearTimeout(reloj);
    if (opc.senal) opc.senal.removeEventListener("abort", cancelar);
  }
}

const listarAudiencias = () => pedirJson("GET", "/audiencias");
const obtenerAudiencia = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id));
const obtenerHechos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/hechos");
const obtenerTurnos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/turnos");
const MS_PREGUNTAR = 30000, MS_ESCUCHAR = 15000, MS_HABLAR = 10000;
const preguntarAudiencia = (id, pregunta, historial, senal) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/preguntas", { pregunta, historial }, { ms: MS_PREGUNTAR, senal });
const obtenerResumen = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/resumen");
const pedirVoz = (texto, senal) => pedirJson("POST", "/voz/hablar", { texto, voz: vozElegida() }, { ms: MS_HABLAR, senal });
const listarNotas = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/notas");
const crearNota = (id, cuerpo) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/notas", cuerpo);
const borrarNota = (id, notaId) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/notas/" + encodeURIComponent(notaId) + "/borrar");
const obtenerMomentos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/momentos");
const obtenerDiferencias = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/diferencias");
const pedirInforme = (id, firma) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/informe", firma ? { preparado_por: firma } : {});
const pedirEnlaceVivo = () => pedirJson("POST", "/voz/escuchar/enlace", undefined, { ms: MS_HABLAR }); // { url, formato, frecuencia, vence_en_seg }
const pedirTranscripcion = (audioBase64, senal) => pedirJson("POST", "/voz/escuchar", { audio_base64: audioBase64, formato: "webm" }, { ms: MS_ESCUCHAR, senal });
const obtenerEnfoque = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/enfoque");
const crearAudiencia = (cuerpo) => pedirJson("POST", "/audiencias", cuerpo);
const procesarAudiencia = (id) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/procesar");

// Sube un archivo al enlace firmado con exactamente los encabezados recibidos.
async function subirArchivo(enlace, archivo) {
  let respuesta;
  try {
    respuesta = await fetch(enlace.url, { method: enlace.metodo, headers: enlace.encabezados, body: archivo });
  } catch (e) {
    throw new ErrorApi("Error de red al subir " + archivo.name + ": " + e.message);
  }
  if (!respuesta.ok) {
    throw new ErrorApi("HTTP " + respuesta.status + " al subir " + archivo.name);
  }
}

// ---------------------------------------------------------------
// Pantalla (no llaman a la API directamente, salvo los manejadores)
// ---------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function mostrarError(texto) {
  const caja = $("mensaje-error");
  caja.textContent = texto || "";
  caja.hidden = !texto;
}

function formatoTiempo(segundos) {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = Math.floor(segundos % 60);
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

function crearElemento(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function pintarLista(audiencias, idActivo) {
  const ul = $("lista-audiencias");
  ul.replaceChildren();
  if (audiencias.length === 0) ul.append(crearElemento("li", "", "No hay audiencias."));
  for (const a of audiencias) {
    const li = crearElemento("li", "audiencia" + (a.audiencia_id === idActivo ? " activa" : ""));
    li.append(crearElemento("strong", "", a.titulo), crearElemento("div", "", "Estado: " + a.estado + " | " + a.creada_en));
    li.addEventListener("click", () => abrirAudiencia(a.audiencia_id));
    ul.append(li);
  }
}

function pintarEstado(audiencia) {
  $("detalle-vacio").hidden = true;
  $("detalle").hidden = false;
  $("detalle-titulo").textContent = audiencia.titulo;
  $("detalle-estado").textContent = audiencia.estado;
  const hayChat = audiencia.estado === "lista";
  $("chat-cuerpo").hidden = !hayChat;
  $("chat-aviso").hidden = hayChat;
  const caja = $("detalle-error");
  caja.textContent = audiencia.mensaje_error ? "Mensaje de error: " + audiencia.mensaje_error : "";
  caja.hidden = !audiencia.mensaje_error;
}

function pintarVideo(url) {
  $("video").src = url;
}

function pintarHechos(hechos, hablantes, desfase) {
  const ul = $("lista-hechos");
  ul.replaceChildren();
  if (hechos.length === 0) ul.append(crearElemento("li", "", "Sin hechos."));
  const elementos = [];
  for (const hecho of hechos) {
    const li = crearElemento("li", "hecho");
    elementos.push(li);
    let tiempo = formatoTiempo(hecho.inicio_seg);
    if (desfase > 0) tiempo += " (original " + formatoTiempo(hecho.inicio_seg + desfase) + ")";
    const encabezado = crearElemento("div");
    encabezado.append(
      crearElemento("span", "tiempo", tiempo), " ",
      crearElemento("strong", "", nombreHablante(hecho.hablante_id, hablantes)), " ",
      crearElemento("span", "tipo", hecho.tipo));
    li.append(encabezado, crearElemento("div", "", hecho.texto), crearElemento("span", "cita", "“" + hecho.cita + "”"));
    li.addEventListener("click", () => saltarA(hecho.inicio_seg));
    ul.append(li);
  }
  return elementos;
}

function pintarTurnos(turnos, hablantes) {
  const ul = $("lista-turnos");
  ul.replaceChildren();
  const elementos = [];
  for (const turno of turnos) {
    const li = crearElemento("li", "turno");
    const nombre = nombreHablante(turno.hablante_id, hablantes);
    li.append(crearElemento("span", "tiempo", formatoTiempo(turno.inicio_seg)), " ");
    if (nombre) li.append(crearElemento("strong", "", nombre), " ");
    li.append(crearElemento("span", "", turno.texto));
    li.addEventListener("click", () => saltarA(turno.inicio_seg));
    ul.append(li);
    elementos.push(li);
  }
  return elementos;
}

// Si hablante_id es null no se muestra nombre (no se adivina).
function nombreHablante(hablanteId, hablantes) {
  if (hablanteId === null || hablanteId === undefined) return "";
  const h = (hablantes || []).find((x) => x.hablante_id === hablanteId);
  return h ? h.nombre : hablanteId;
}

function pintarEnVivo(turno, hablantes, enSilencio) {
  $("en-vivo").classList.toggle("silencio", enSilencio);
  $("en-vivo-minuto").textContent = turno ? formatoTiempo(turno.inicio_seg) : "";
  $("en-vivo-hablante").textContent = turno ? nombreHablante(turno.hablante_id, hablantes) : "";
  $("en-vivo-texto").textContent = turno ? turno.texto : "";
}

function saltarA(segundos) {
  const video = $("video");
  video.currentTime = segundos;
  video.play().catch((e) => mostrarError("No se pudo reproducir el video: " + e.message));
}

function pintarPasos(pasos) {
  const ol = $("pasos-subida");
  ol.replaceChildren();
  for (const p of pasos) ol.append(crearElemento("li", "", p));
}

// ---------------------------------------------------------------
// Seguimiento del video (una función para buscar, una para seguir)
// ---------------------------------------------------------------
const PAUSA_MANUAL_MS = 5000;
// Los tiempos son enteros truncados: un hueco de hasta 1 s entre turnos no es silencio.
const TOLERANCIA_SILENCIO_SEG = 1;
const terminoHace = (turno, t) => t >= turno.fin_seg + TOLERANCIA_SILENCIO_SEG;

// Índice del último elemento con inicio_seg <= t (ordenados), o -1 si ninguno.
function buscarActual(items, t) {
  let bajo = 0, alto = items.length - 1, res = -1;
  while (bajo <= alto) {
    const medio = (bajo + alto) >> 1;
    if (items[medio].inicio_seg <= t) { res = medio; bajo = medio + 1; } else { alto = medio - 1; }
  }
  return res;
}

// Crea un seguidor: resalta el elemento actual de una lista, repinta solo
// cuando cambia la clave y pausa el seguimiento si la persona desplaza a mano.
// Solo mueve el scrollTop del contenedor (nunca la página entera).
function crearSeguidor(ul, items, elementos, clave, alCambiar) {
  const estado = { clave: null, indice: -1, pausadoHasta: 0, movimientoPropio: false };
  // Un scroll que no provocamos nosotros es manual (rueda, barra, tacto, teclado).
  ul.addEventListener("scroll", () => {
    if (estado.movimientoPropio) { estado.movimientoPropio = false; return; }
    estado.pausadoHasta = Date.now() + PAUSA_MANUAL_MS;
  }, { passive: true });
  function centrar(li) {
    if (ul.clientHeight === 0) return; // lista oculta: mide 0
    const objetivo = Math.max(0, Math.round(li.offsetTop - (ul.clientHeight - li.offsetHeight) / 2));
    if (objetivo === Math.round(ul.scrollTop)) return;
    estado.movimientoPropio = true;
    ul.scrollTop = objetivo;
  }
  return function actualizar(t) {
    const indice = buscarActual(items, t);
    const nueva = clave(indice, t);
    if (nueva === estado.clave) return;
    estado.clave = nueva;
    if (indice !== estado.indice) {
      if (estado.indice >= 0) elementos[estado.indice].classList.remove("actual");
      if (indice >= 0) elementos[indice].classList.add("actual");
      estado.indice = indice;
    }
    if (indice >= 0 && Date.now() >= estado.pausadoHasta) centrar(elementos[indice]);
    if (alCambiar) alCambiar(indice, t);
  };
}

let seguidores = [];

function actualizarSeguimiento() {
  const t = $("video").currentTime;
  for (const s of seguidores) s(t);
}

function limpiarSeguimiento() {
  seguidores = [];
  turnosActuales = [];
  $("lista-hechos").replaceChildren();
  $("lista-turnos").replaceChildren();
  $("estado-turnos").textContent = "";
  pintarEnVivo(null, [], true);
}

// ---------------------------------------------------------------
// Flujo: detalle con consulta cada 5 s
// ---------------------------------------------------------------
let idAbierto = null;
let temporizador = null;
let hechosCargados = false;

function detenerConsulta() {
  clearTimeout(temporizador);
  temporizador = null;
}

async function abrirAudiencia(id) {
  detenerConsulta();
  idAbierto = id;
  hechosCargados = false;
  $("video").removeAttribute("src");
  $("video").load();
  limpiarSeguimiento();
  limpiarChat();
  $("franja").open = false; // plegada para dejar sitio; se reabre con un clic
  $("chat-cuerpo").hidden = true;
  $("chat-aviso").hidden = false;
  mostrarError("");
  refrescarLista();
  await consultarEstado(id);
}

async function consultarEstado(id) {
  try {
    const audiencia = await obtenerAudiencia(id);
    if (id !== idAbierto) return; // el usuario cambió de audiencia
    pintarEstado(audiencia);
    if (audiencia.video_url && !$("video").getAttribute("src")) pintarVideo(audiencia.video_url);
    if (audiencia.estado === "lista" && !hechosCargados) {
      const datos = await obtenerHechos(id);
      if (id !== idAbierto) return;
      hechosCargados = true;
      const hablantes = audiencia.hablantes;
      const elementos = pintarHechos(datos.hechos, hablantes, audiencia.desfase_seg || 0);
      seguidores.push(crearSeguidor($("lista-hechos"), datos.hechos, elementos, (i) => i));
      cargarEnfoque(id);
      cargarResumen(id);
      cargarHerramientas(id);
      await cargarTurnos(id, hablantes);
      actualizarSeguimiento();
    }
    if (audiencia.estado === "lista" || audiencia.estado === "error") {
      refrescarLista();
      return;
    }
  } catch (e) {
    if (id !== idAbierto) return;
    mostrarError(e.message);
  }
  if (id === idAbierto) temporizador = setTimeout(() => consultarEstado(id), INTERVALO_ESTADO_MS);
}

// Área del caso y preguntas sugeridas; si falla se quedan las fijas.
async function cargarResumen(id) {
  try {
    const datos = await obtenerResumen(id);
    if (id !== idAbierto || !datos.resumen) return;
    const citas = datos.citas || [];
    const fuente = $("ficha-fuente");
    fuente.hidden = true;
    $("ficha-resumen").replaceChildren();
    pintarConMarcas($("ficha-resumen"), datos.resumen, citas, fuente);
    const ul = $("ficha-personas");
    ul.replaceChildren();
    for (const p of datos.personas || []) {
      const li = crearElemento("li");
      li.append(crearElemento("strong", "", p.nombre), " \u2013 " + p.papel);
      ul.append(li);
    }
    $("ficha").hidden = false;
  } catch (e) {
    // sin ficha
  }
}

async function cargarEnfoque(id) {
  const aviso = $("enfoque-estado");
  aviso.textContent = "Cargando preguntas sugeridas...";
  try {
    const datos = await obtenerEnfoque(id);
    if (id !== idAbierto) return;
    if (datos.area_nombre) { $("area-caso").textContent = datos.area_nombre; $("area-caso").hidden = false; }
    if (Array.isArray(datos.preguntas_sugeridas) && datos.preguntas_sugeridas.length > 0) pintarSugerencias(datos.preguntas_sugeridas);
  } catch (e) {
    // sin etiqueta ni botones nuevos
  }
  if (id === idAbierto) aviso.textContent = "";
}

// Si falla o viene vacío, los hechos siguen funcionando.
async function cargarTurnos(id, hablantes) {
  const aviso = $("estado-turnos");
  try {
    const datos = await obtenerTurnos(id);
    if (id !== idAbierto) return;
    const turnos = datos.turnos || [];
    if (turnos.length === 0) { aviso.textContent = "Sin transcripción"; return; }
    turnosActuales = turnos;
    const elementos = pintarTurnos(turnos, hablantes);
    const clave = (i, t) => i + (i >= 0 && terminoHace(turnos[i], t) ? "s" : "");
    seguidores.push(crearSeguidor($("lista-turnos"), turnos, elementos, clave, (i, t) => {
      pintarEnVivo(i >= 0 ? turnos[i] : null, hablantes, i < 0 || terminoHace(turnos[i], t));
    }));
  } catch (e) {
    if (id === idAbierto) aviso.textContent = "No se pudo cargar la transcripción: " + e.message;
  }
}

async function refrescarLista() {
  try {
    const datos = await listarAudiencias();
    pintarLista(datos.audiencias, idAbierto);
  } catch (e) {
    mostrarError(e.message);
  }
}

// ---------------------------------------------------------------
// Chat
// ---------------------------------------------------------------
const AVISO_SIN_VEREDICTO = "Esta aplicación no da veredictos, valoraciones ni consejos legales.";
const PREGUNTAS_SUGERIDAS = [
  "¿Qué se dijo sobre las amenazas?",
  "¿Quién presenció los hechos?",
  "¿Qué medidas de protección hubo?",
];
let generacionChat = 0;
let historialChat = []; // {pregunta, respuesta}; se envían los últimos 4
const MAX_HISTORIAL = 4; // cambia al cambiar de audiencia: descarta respuestas viejas

function limpiarChat() {
  generacionChat++;
  historialChat = [];
  terminarConversacion();
  limpiarHerramientas();
  $("ficha").hidden = true;
  $("ficha").open = false;
  $("voz-estado").textContent = "";
  $("chat-mensajes").replaceChildren();
  $("chat-estado").textContent = "";
  $("campo-pregunta").value = "";
  $("btn-preguntar").disabled = false;
  $("area-caso").hidden = true;
  $("area-caso").textContent = "";
  $("enfoque-estado").textContent = "";
  pintarSugerencias(PREGUNTAS_SUGERIDAS);
}

function agregarMensaje(clase, ...contenido) {
  const caja = $("chat-mensajes");
  const div = crearElemento("div", "mensaje " + clase);
  div.append(...contenido);
  caja.append(div);
  caja.scrollTop = caja.scrollHeight;
  return div;
}

function describirCita(cita) {
  if (cita.fuente === "video") return "Video " + formatoTiempo(cita.inicio_seg);
  let t = "Documento " + cita.documento;
  if (cita.pagina !== null && cita.pagina !== undefined) t += ", página " + cita.pagina;
  return t;
}

// Video: salta. Documento: muestra nombre, página y fragmento en la caja de fuente.
function activarCita(cita, cajaFuente) {
  if (cita.fuente === "video") { saltarA(cita.inicio_seg); return; }
  cajaFuente.replaceChildren(crearElemento("strong", "", describirCita(cita) + ": "), cita.texto);
  cajaFuente.hidden = false;
}

// Cada marca [n] con cita es un botón; sin cita queda como texto.
function pintarConMarcas(contenedor, textoPlano, citas, cajaFuente) {
  for (const trozo of textoPlano.split(/(\[\d+\])/)) {
    const m = /^\[(\d+)\]$/.exec(trozo);
    const cita = m && citas.find((c) => c.numero === Number(m[1]));
    if (cita) {
      const b = crearElemento("button", "marca", trozo);
      b.type = "button";
      b.addEventListener("click", () => activarCita(cita, cajaFuente));
      contenedor.append(b);
    } else {
      contenedor.append(trozo);
    }
  }
}

function pintarRespuesta(datos) {
  const citas = datos.citas || [];
  const fuente = crearElemento("div", "fuente");
  fuente.hidden = true;
  const texto = crearElemento("div");
  let cuerpo = datos.respuesta;
  // Aviso inicial discreto; el resto se trata igual.
  if (cuerpo.startsWith(AVISO_SIN_VEREDICTO)) {
    texto.append(crearElemento("div", "aviso", AVISO_SIN_VEREDICTO));
    cuerpo = cuerpo.slice(AVISO_SIN_VEREDICTO.length).trimStart();
  }
  pintarConMarcas(texto, cuerpo, citas, fuente);
  const lista = crearElemento("ul", "citas");
  for (const cita of citas) {
    const li = crearElemento("li");
    const b = crearElemento("button", "marca", "[" + cita.numero + "]");
    b.type = "button";
    b.addEventListener("click", () => activarCita(cita, fuente));
    li.append(b, " ", crearElemento("strong", "", describirCita(cita)), ": " + cita.texto);
    lista.append(li);
  }
  return agregarMensaje("respuesta", texto, lista, fuente);
}

// Devuelve la respuesta (o null si falló o cambió la audiencia).
async function enviarPregunta(pregunta, repetir, senal) {
  let respuestaFinal = null, notaGuardada = false;
  const id = idAbierto;
  const generacion = generacionChat;
  if (!repetir) agregarMensaje("pregunta", pregunta);
  $("btn-preguntar").disabled = true;
  $("chat-estado").textContent = "Buscando en la audiencia...";
  try {
    const datos = await preguntarAudiencia(id, pregunta, historialChat.slice(-MAX_HISTORIAL), senal);
    if (generacion !== generacionChat) return null;
    historialChat.push({ pregunta, respuesta: datos.respuesta });
    pintarRespuesta(datos);
    respuestaFinal = datos;
    if (datos.nota_agregada) { notaGuardada = true; await cargarNotas(id); }
  } catch (e) {
    if (generacion !== generacionChat || e instanceof ErrorAbortado) {
      if (generacion === generacionChat) { $("btn-preguntar").disabled = false; $("chat-estado").textContent = ""; }
      return null;
    }
    const reintentar = crearElemento("button", "", "Reintentar");
    reintentar.type = "button";
    const caja = agregarMensaje("error", e.message, " ", reintentar);
    reintentar.addEventListener("click", () => { caja.remove(); enviarPregunta(pregunta, true); });
  }
  if (generacion === generacionChat) {
    $("btn-preguntar").disabled = false;
    $("chat-estado").textContent = notaGuardada ? "Nota guardada" : "";
  }
  return respuestaFinal;
}

function manejarPregunta(evento) {
  evento.preventDefault();
  const pregunta = $("campo-pregunta").value.trim();
  if (!pregunta || $("btn-preguntar").disabled || !idAbierto) return;
  $("campo-pregunta").value = "";
  enviarPregunta(pregunta, false);
}

function pintarSugerencias(preguntas) {
  $("sugerencias").replaceChildren();
  for (const texto of preguntas) {
    const b = crearElemento("button", "", texto);
    b.type = "button";
    b.addEventListener("click", () => {
      if (idAbierto && !$("btn-preguntar").disabled) enviarPregunta(texto, false);
    });
    $("sugerencias").append(b);
  }
}

// ---------------------------------------------------------------
// Herramientas: notas, momentos, diferencias, informe
// ---------------------------------------------------------------
const NOMBRES_TIPO_MOMENTO = { sin_respuesta_directa: "Sin respuesta directa", pidio_repetir: "Pidió repetir" };
const NOMBRES_RESULTADO = { difiere: "El documento dice otra cosa", no_aparece: "No aparece en el documento" };
let turnosActuales = []; // para buscar dónde empieza la pregunta de cada momento

function botonMinuto(segundos, saltoSeg) {
  const b = crearElemento("button", "marca", formatoTiempo(segundos));
  b.type = "button";
  b.title = "Ir al video";
  b.addEventListener("click", () => saltarA(Math.max(0, saltoSeg === undefined ? segundos : (typeof saltoSeg === "function" ? saltoSeg() : saltoSeg))));
  return b;
}

function pintarNotas(notas, id) {
  const ul = $("lista-notas");
  ul.replaceChildren();
  $("resumen-notas").textContent = "Notas del abogado (" + notas.length + ")";
  if (notas.length === 0) ul.append(crearElemento("li", "", "Todavía no hay notas."));
  for (const n of notas) {
    const li = crearElemento("li", "nota-item");
    if (n.inicio_seg !== null && n.inicio_seg !== undefined) li.append(botonMinuto(n.inicio_seg), " ");
    li.append(crearElemento("span", "", n.texto), " ");
    const borrar = crearElemento("button", "", "Borrar");
    borrar.type = "button";
    borrar.addEventListener("click", async () => {
      borrar.disabled = true;
      try { await borrarNota(id, n.nota_id); await cargarNotas(id); }
      catch (e) { $("notas-estado").textContent = e.message; borrar.disabled = false; }
    });
    li.append(borrar);
    ul.append(li);
  }
}

async function cargarNotas(id) {
  try {
    const datos = await listarNotas(id);
    if (id !== idAbierto) return;
    pintarNotas(datos.notas || [], id);
    $("notas-estado").textContent = "";
  } catch (e) {
    if (id === idAbierto) $("notas-estado").textContent = e.message;
  }
}

async function manejarNota(evento) {
  evento.preventDefault();
  const id = idAbierto;
  const texto = $("campo-nota").value.trim();
  if (!texto || !id) return;
  const cuerpo = { texto };
  if ($("nota-con-minuto").checked) cuerpo.inicio_seg = Math.floor($("video").currentTime);
  $("btn-nota").disabled = true;
  try {
    await crearNota(id, cuerpo);
    $("campo-nota").value = "";
    await cargarNotas(id);
    $("notas-estado").textContent = "Nota guardada";
  } catch (e) {
    $("notas-estado").textContent = e.message;
  }
  $("btn-nota").disabled = false;
}

function pintarMomentos(momentos) {
  const ul = $("lista-momentos");
  ul.replaceChildren();
  $("resumen-momentos").textContent = "Momentos a revisar (" + momentos.length + ")";
  if (momentos.length === 0) ul.append(crearElemento("li", "", "No se encontraron momentos para revisar"));
  for (const m of momentos) {
    const li = crearElemento("li", "momento");
    li.append(botonMinuto(m.inicio_seg, () => inicioDePregunta(turnosActuales, m)), " ",
      crearElemento("strong", "", NOMBRES_TIPO_MOMENTO[m.tipo] || m.tipo));
    li.append(crearElemento("div", "", m.descripcion),
      crearElemento("div", "cita", "Pregunta: \u201C" + m.pregunta + "\u201D"),
      crearElemento("div", "cita", "Respuesta: \u201C" + m.respuesta + "\u201D"));
    ul.append(li);
  }
}

function pintarDiferencias(diferencias) {
  const ul = $("lista-diferencias");
  ul.replaceChildren();
  $("resumen-diferencias").textContent = "Diferencias a revisar (" + diferencias.length + ")";
  if (diferencias.length === 0) ul.append(crearElemento("li", "", "No hay diferencias para revisar."));
  for (const d of diferencias) {
    const li = crearElemento("li", "diferencia");
    li.append(botonMinuto(d.inicio_seg), " ", crearElemento("strong", "", NOMBRES_RESULTADO[d.resultado] || d.resultado));
    const donde = d.documento + (d.pagina !== null && d.pagina !== undefined ? ", página " + d.pagina : "");
    li.append(crearElemento("div", "", "En la audiencia: " + d.dicho_en_audiencia),
      crearElemento("div", "", "En el documento (" + donde + "): " + d.dice_el_documento),
      crearElemento("div", "cita", d.explicacion));
    ul.append(li);
  }
}

// Cada bloque falla por separado y no afecta a los demás.
async function cargarHerramientas(id) {
  for (const bloque of ["notas", "momentos", "diferencias"]) {
    $("estado-" + bloque).textContent = "";
    $("lista-" + bloque).replaceChildren();
  }
  cargarNotas(id);
  const tareas = [["momentos", obtenerMomentos, pintarMomentos, "momentos"], ["diferencias", obtenerDiferencias, pintarDiferencias, "diferencias"]];
  for (const [nombre, pedir, pintar, campo] of tareas) {
    pedir(id).then((d) => { if (id === idAbierto) pintar(d[campo] || []); })
      .catch((e) => { if (id === idAbierto) $("estado-" + nombre).textContent = e.message; });
  }
}

function limpiarHerramientas() {
  for (const nombre of ["notas", "momentos", "diferencias"]) {
    $("estado-" + nombre).textContent = "";
    $("lista-" + nombre).replaceChildren();
  }
  $("resumen-notas").textContent = "Notas del abogado";
  $("resumen-momentos").textContent = "Momentos a revisar";
  $("resumen-diferencias").textContent = "Diferencias a revisar";
  $("informe-estado").textContent = "";
  $("herramientas").querySelectorAll("details").forEach((d) => { d.open = false; });
}

// Se pide el enlace en cada clic (vence). Un <a> evita el bloqueo de ventanas emergentes.
async function descargarInforme() {
  const id = idAbierto;
  if (!id) return;
  $("btn-informe").disabled = true;
  $("informe-estado").textContent = "Preparando informe...";
  try {
    const datos = await pedirInforme(id, $("campo-firma").value.trim());
    const enlace = document.createElement("a");
    enlace.href = datos.url;
    enlace.download = datos.nombre || "informe.docx";
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    $("informe-estado").textContent = "Informe listo: " + (datos.nombre || "informe.docx");
  } catch (e) {
    $("informe-estado").textContent = e.message;
  }
  $("btn-informe").disabled = false;
}

// ---------------------------------------------------------------
// Conversación por voz: un clic, sin mantener nada presionado
// ---------------------------------------------------------------
const TEXTO_NO_ENTENDI = "No te escuché bien, ¿puedes repetir?";
const TEXTO_SIN_INFO = "No hay información sobre eso en el material de esta audiencia.";
const RELLENOS = [
  "Déjame revisar lo que dijo la testigo.",
  "Un momento, busco en la transcripción y en los documentos.",
  "Estoy comprobando las citas.",
];
const CLAVE_VOZ = "voz_elegida";
const MS_CALIBRACION = 700;       // ruido de fondo al empezar
const MS_VOZ_PARA_ABRIR = 250;    // voz sostenida para abrir un turno
const MS_VOZ_PARA_INTERRUMPIR = 350;
const MEDIR = new URLSearchParams(location.search).get("medir") === "1"; // medición en consola
const MS_PREVIO_PCM = 1500;       // audio guardado desde antes de detectar la voz (transcripción en vivo)
const MS_ESPERA_FINAL = 900;      // tras el último cuadro, lo máximo que se espera el resultado final
const MS_SIN_TEXTO_VIVO = 2000;   // sin texto en 2 s: se usa /voz/escuchar con el clip
const MS_VOZ_MINIMA = 300;        // nunca se envía un clip con menos voz
const MS_PREVIO_MAX = 2000;       // la grabación en espera se reinicia cada 2 s (conserva el inicio de la frase)
const MS_MAX_TURNO = 28000;       // el servidor acepta 30 s
const MS_SIN_VOZ_SILENCIAR = 120000;
const MS_INICIO_AUDIO = 10000;    // un audio que no arranca en 10 s se abandona
const MS_MAX_AUDIO = 120000;
const UMBRAL_MINIMO = 0.015, UMBRAL_HABLANDO_MINIMO = 0.03;
const audiosFijos = new Map(); // "voz|texto" -> Audio listo o Promise en curso (se generan solo al usarlos)
let rellenoSiguiente = 0;
let audioActual = null;
let conv = null; // la conversación activa (solo puede haber una)
let estadoDialogo = estadoInicial(); // pendiente y oferta (funciones puras en voz_logica.js)
const audiosPorPendiente = new Map(); // id del pendiente -> audios ya pedidos de sus frases
let contadorPreguntas = 0;

function vozElegida() { return $("sel-voz").value; }
function crearAudio(base64) { return new Audio("data:audio/mpeg;base64," + base64); }

// Hay un cupo diario de voz. Los audios fijos se guardan en memoria y en localStorage (por voz y texto),
// así una frase ya pedida no se vuelve a pedir ni al recargar la página.
const PREFIJO_CACHE = "vozcache|";
function leerCache(clave) { try { return localStorage.getItem(PREFIJO_CACHE + clave); } catch (e) { return null; } }
function guardarCache(clave, b64) { try { localStorage.setItem(PREFIJO_CACHE + clave, b64); } catch (e) { /* sin espacio */ } }

// Devuelve el Audio si ya está listo (o null y lo empieza a generar); con esperar=true espera.
function audioFijo(texto, esperar) {
  const clave = vozElegida() + "|" + texto;
  const guardado = audiosFijos.get(clave);
  if (guardado instanceof Audio) return esperar ? Promise.resolve(guardado) : guardado;
  let promesa = guardado;
  if (!promesa) {
    const enCache = leerCache(clave);
    if (enCache) {
      const au = crearAudio(enCache);
      audiosFijos.set(clave, au);
      return esperar ? Promise.resolve(au) : au;
    }
    promesa = pedirVoz(texto).then((r) => { guardarCache(clave, r.audio_base64); const au = crearAudio(r.audio_base64); audiosFijos.set(clave, au); return au; });
    promesa.catch(() => audiosFijos.delete(clave));
    audiosFijos.set(clave, promesa);
  }
  return esperar ? promesa : null;
}

// Al iniciar la conversación: las 6 respuestas de charla y los 3 rellenos, para que suenen de inmediato.
function precargarFijos() {
  for (const texto of [...FRASES_CHARLA, ...RELLENOS]) audioFijo(texto, false);
}

// ---- pantalla ----
function pintarEstadoVoz() {
  const el = $("voz-estado");
  let texto = "";
  if (conv) {
    if (conv.silenciada) texto = "Micrófono silenciado";
    else if (conv.videoSonando) texto = "Video sonando: píselo en pausa para hablar";
    else texto = { escuchando: "Escuchando…", voz: "Te escucho…", pensando: "Pensando…", hablando: "Hablando…" }[conv.fase];
  }
  el.textContent = texto;
  $("btn-voz").hidden = !!conv;
  $("btn-silenciar").hidden = !conv;
  $("btn-terminar").hidden = !conv;
  $("btn-silenciar").textContent = conv && conv.silenciada ? "Activar micrófono" : "Silenciar micrófono";
}

function avisoVoz(texto, esError) {
  const el = $("voz-aviso");
  el.textContent = texto || "";
  el.classList.toggle("error", !!esError);
}

function ponerFase(fase) {
  if (!conv) return;
  conv.fase = fase;
  pintarEstadoVoz();
}

// ---- audio ----
// Medición (solo con ?medir=1): tiempos del turno actual desde el fin de la voz.
function marcar(nombre) {
  if (MEDIR && conv && conv.medida && conv.medida[nombre] === undefined) conv.medida[nombre] = performance.now();
}
function informarMedida(m) {
  if (!MEDIR || !m) return;
  const rel = (x) => (x === undefined ? null : Math.round(x - m.finVoz));
  const r = { finDeVozACierre: rel(m.cierre), finDeVozATexto: rel(m.texto), finDeVozAPrimerSonido: rel(m.sonido), finDeVozARespuesta: rel(m.respuesta), fuenteTexto: m.fuente };
  (window.__medidas = window.__medidas || []).push(r);
  console.log("[medir]", JSON.stringify(r));
}

function hayAudioSonando() { return !!audioActual && !audioActual.paused && !audioActual.ended; }

// Resuelve al terminar, al cortarse, al fallar o al vencer el tiempo; nunca rechaza ni se queda colgada.
function reproducir(audio) {
  return new Promise((resolver) => {
    audioActual = audio;
    audio.currentTime = 0;
    const relojes = [];
    const eventos = ["ended", "pause", "error"];
    const fin = () => {
      relojes.forEach(clearTimeout);
      eventos.forEach((ev) => audio.removeEventListener(ev, fin));
      audio.removeEventListener("playing", arranco);
      if (audioActual === audio && audio.paused) audioActual = null;
      resolver();
    };
    const arranco = () => { clearTimeout(relojes[0]); marcar("sonido"); };
    eventos.forEach((ev) => audio.addEventListener(ev, fin));
    audio.addEventListener("playing", arranco);
    relojes.push(setTimeout(() => { audio.pause(); fin(); }, MS_INICIO_AUDIO)); // no arrancó
    relojes.push(setTimeout(() => { audio.pause(); fin(); }, MS_MAX_AUDIO));
    audio.play().catch(fin);
  });
}

function blobABase64(blob) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(",")[1]);
    lector.onerror = () => rechazar(new Error("No se pudo leer la grabación"));
    lector.readAsDataURL(blob);
  });
}

// ---- transcripción en vivo (ruta 17): el texto está casi listo cuando la persona termina ----
const CODIGO_WORKLET = "class Captura extends AudioWorkletProcessor{process(e){const c=e[0]&&e[0][0];if(c)this.port.postMessage(c.slice(0));return true;}}registerProcessor('captura-pcm',Captura);";
const BYTES_CUADRO = 3200; // 100 ms de PCM 16 bits mono a 16 kHz

async function prepararCapturaPcm(ctx, fuente) {
  try {
    await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([CODIGO_WORKLET], { type: "text/javascript" })));
    const nodo = new AudioWorkletNode(ctx, "captura-pcm");
    const mudo = ctx.createGain();
    mudo.gain.value = 0; // el nodo necesita salida para que el navegador lo procese; no se oye
    fuente.connect(nodo); nodo.connect(mudo); mudo.connect(ctx.destination);
    const remuestrear = crearRemuestreador(ctx.sampleRate);
    nodo.port.onmessage = (ev) => alLlegarPcm(aBytes(aInt16(remuestrear(ev.data))));
    return nodo;
  } catch (e) {
    return null; // sin AudioWorklet: solo /voz/escuchar
  }
}

function concatenar(trozos) {
  const total = trozos.reduce((s, t) => s + t.length, 0);
  const r = new Uint8Array(total);
  let pos = 0;
  for (const t of trozos) { r.set(t, pos); pos += t.length; }
  return r;
}

function alLlegarPcm(bytes) {
  if (!conv || conv.silenciada || conv.videoSonando) return;
  conv.anillo.push(bytes);
  conv.bytesAnillo += bytes.length;
  while (conv.bytesAnillo - conv.anillo[0].length >= MS_PREVIO_PCM * 32) conv.bytesAnillo -= conv.anillo.shift().length; // 32 bytes por ms
  if (conv.stream && !conv.stream.cerrado) encolarPcm(conv.stream, bytes);
}

function encolarPcm(s, bytes) {
  s.buf = concatenar([s.buf, bytes]);
  while (s.buf.length >= BYTES_CUADRO) {
    enviarCuadro(s, s.buf.slice(0, BYTES_CUADRO));
    s.buf = s.buf.slice(BYTES_CUADRO);
  }
}

function enviarCuadro(s, pcm) {
  const m = codificarAudio(pcm);
  if (s.abierto) s.ws.send(m); else s.cola.push(m);
}

// Abre la transcripción en vivo al detectar la voz y le manda primero el audio guardado desde antes.
function abrirStream() {
  if (!conv.worklet) return null;
  const s = { ws: null, abierto: false, cola: [], buf: new Uint8Array(0), cerrado: false, error: false, acum: crearAcumulador(), fin: null, alTerminar: null };
  encolarPcm(s, concatenar(conv.anillo));
  pedirEnlaceVivo().then((enlace) => {
    if (s.error) return;
    const ws = new WebSocket(enlace.url);
    ws.binaryType = "arraybuffer";
    s.ws = ws;
    ws.onopen = () => { if (s.error) { ws.close(); return; } s.abierto = true; for (const m of s.cola) ws.send(m); s.cola = []; };
    ws.onmessage = (ev) => {
      let r;
      try { r = interpretarMensaje(decodificarMensaje(new Uint8Array(ev.data))); } catch (e) { s.error = true; return; }
      if (!r) return;
      if (r.error) { s.error = true; if (s.alTerminar) s.alTerminar(); return; }
      s.acum.agregar(r);
      if (!s.cerrado) $("voz-parcial").textContent = "«" + s.acum.texto() + "»";
      else if (!r.parcial && s.alTerminar) s.alTerminar(); // llegó el resultado final tras el último cuadro
    };
    ws.onerror = () => { s.error = true; if (s.alTerminar) s.alTerminar(); };
    ws.onclose = () => { s.abierto = false; if (s.alTerminar) s.alTerminar(); };
  }).catch(() => { s.error = true; if (s.alTerminar) s.alTerminar(); });
  return s;
}

// Manda el cuadro final y devuelve una promesa con el último texto (o "" si no hay: se usa el clip).
function finalizarStream(s, usar) {
  s.cerrado = true;
  if (!usar) { cerrarWs(s); return Promise.resolve(""); }
  if (!s.abierto || s.error) { const t = s.acum.texto(); const sirve = s.abierto && !s.error; s.error = true; cerrarWs(s); return Promise.resolve(sirve ? t : ""); }
  if (s.buf.length) { enviarCuadro(s, s.buf); s.buf = new Uint8Array(0); }
  enviarCuadro(s, new Uint8Array(0)); // cuadro final
  return new Promise((resolver) => {
    const listo = () => { clearTimeout(reloj); s.alTerminar = null; const t = s.error ? "" : s.acum.texto(); cerrarWs(s); resolver(t); };
    const reloj = setTimeout(listo, MS_ESPERA_FINAL);
    s.alTerminar = listo;
  });
}

function cerrarWs(s) { try { if (s.ws && s.ws.readyState <= 1) s.ws.close(); } catch (e) { /* ya cerrado */ } }

function cancelarStream() {
  if (conv && conv.stream) { conv.stream.error = true; conv.stream.cerrado = true; cerrarWs(conv.stream); conv.stream = null; }
  $("voz-parcial").textContent = "";
}

// ---- grabación continua en espera ----
// Un webm necesita su cabecera, así que no se recortan trozos: la grabación en espera se
// reinicia cada ~2 s mientras no haya voz, y al abrir un turno ya trae el inicio de la frase.
function empezarGrabador() {
  if (!conv || conv.silenciada || conv.videoSonando || conv.grabador) return;
  const g = new MediaRecorder(conv.flujo, { mimeType: "audio/webm;codecs=opus" });
  const trozos = [];
  g.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data); };
  g.onstop = () => { if (g.alParar) g.alParar(new Blob(trozos, { type: "audio/webm" })); };
  g.start();
  conv.grabador = g;
  conv.inicioGrabacion = performance.now();
}

function detenerGrabador(alParar) {
  if (!conv || !conv.grabador) return;
  const g = conv.grabador;
  conv.grabador = null;
  g.alParar = alParar || null;
  if (g.state === "recording") g.stop();
}

function reiniciarGrabador() { detenerGrabador(null); empezarGrabador(); }

// ---- detección de voz ----
function nivelRms() {
  conv.analizador.getFloatTimeDomainData(conv.muestras);
  let suma = 0;
  for (const v of conv.muestras) suma += v * v;
  return Math.sqrt(suma / conv.muestras.length);
}

function pasoDeteccion() {
  if (!conv) return;
  const ahora = performance.now();
  const dt = Math.min(ahora - conv.ultimoPaso, 200);
  conv.ultimoPaso = ahora;
  if (conv.silenciada || conv.videoSonando) { conv.msVoz = 0; return; }
  const nivel = nivelRms();
  if (conv.calibrando) {
    conv.niveles.push(nivel);
    if (ahora - conv.inicio >= MS_CALIBRACION) {
      conv.niveles.sort((x, y) => x - y);
      const ruido = conv.niveles[Math.floor(conv.niveles.length * 0.9)] || 0;
      conv.umbralBase = Math.max(UMBRAL_MINIMO, ruido * 3);
      conv.calibrando = false;
    }
    return;
  }
  // Mientras suena la app se exige más volumen, para no oírse a sí misma.
  const umbral = hayAudioSonando() ? Math.max(conv.umbralBase * 2.5, UMBRAL_HABLANDO_MINIMO) : conv.umbralBase;
  const hayVoz = nivel > umbral;
  if (hayVoz || conv.fase === "pensando" || conv.fase === "hablando") conv.ultimaActividad = ahora;

  if (conv.fase === "voz") {
    if (hayVoz) { conv.vozTotal += dt; conv.msSilencio = 0; conv.ultimaVozTs = ahora; } else conv.msSilencio += dt;
    const s = conv.stream;
    const textoVivo = s && !s.error ? s.acum.texto() : "";
    const necesario = silencioNecesario(textoVivo, { tieneTexto: !!textoVivo });
    if (conv.msSilencio >= necesario || ahora - conv.inicioGrabacion >= MS_MAX_TURNO) cerrarTurno();
    return;
  }
  conv.msVoz = hayVoz ? conv.msVoz + dt : 0;
  const necesarioVoz = conv.fase === "escuchando" ? MS_VOZ_PARA_ABRIR : MS_VOZ_PARA_INTERRUMPIR;
  if (conv.msVoz >= necesarioVoz) {
    const cortoVoz = conv.fase !== "escuchando";
    if (cortoVoz) cancelarTurnoEnCurso(); // interrupción: la app se calla
    abrirTurno(cortoVoz);
  } else if (conv.msVoz === 0 && ahora - conv.inicioGrabacion > MS_PREVIO_MAX) {
    reiniciarGrabador();
  }
  if (conv.fase === "escuchando" && ahora - conv.ultimaActividad > MS_SIN_VOZ_SILENCIAR) {
    silenciar();
    avisoVoz("Micrófono silenciado por 2 minutos sin voz. Pulse «Activar micrófono» para seguir.", false);
  }
}

function abrirTurno(cortoVoz) {
  avisoVoz("");
  conv.vozTotal = conv.msVoz;
  conv.msSilencio = 0;
  conv.turnoCortoVoz = cortoVoz;
  conv.ultimaVozTs = performance.now();
  ponerFase("voz");
  conv.stream = abrirStream(); // transcripción en vivo (null si no hay AudioWorklet)
}

function cerrarTurno() {
  const enviarClip = conv.vozTotal >= MS_VOZ_MINIMA;
  const miTurno = ++conv.turno;
  const cortoVoz = conv.turnoCortoVoz;
  conv.controlador = new AbortController();
  const mio = conv;
  const medida = MEDIR ? { finVoz: conv.ultimaVozTs, cierre: performance.now() } : null;
  conv.medida = medida;
  const vivo = conv.stream ? finalizarStream(conv.stream, enviarClip) : null;
  conv.stream = null;
  $("voz-parcial").textContent = "";
  if (enviarClip) ponerFase("pensando"); else ponerFase("escuchando");
  conv.msVoz = 0;
  detenerGrabador(enviarClip ? (blob) => {
    if (conv === mio && conv.turno === miTurno) correrTurno(mio, miTurno, async (vigente, senal) => {
      try { await procesarClip(blob, cortoVoz, vigente, senal, vivo, medida); } finally { informarMedida(medida); }
    });
  } : null);
  empezarGrabador();
}

// Corta lo que la app estuviera haciendo. Lo que decía o buscaba queda PENDIENTE (no se pierde).
function cancelarTurnoEnCurso() {
  if (!conv) return;
  cancelarStream();
  if (conv.habla && conv.habla.sinPendiente) {
    conv.habla = null; // charla: nunca queda pendiente
  } else if (conv.habla) {
    const h = conv.habla;
    estadoDialogo = interrumpirHablando(estadoDialogo, { id: h.id, pregunta: h.pregunta, respuesta: h.respuesta, citas: h.citas, frases: h.frases, indice: h.indice });
    conv.habla = null;
  } else if (conv.pensandoCon) {
    // La petición NO se aborta: termina en segundo plano y se guarda como pendiente.
    estadoDialogo = interrumpirPensando(estadoDialogo, conv.pensandoCon.id, conv.pensandoCon.pregunta);
  }
  conv.turno++;
  conv.controlador.abort(); // escuchar/hablar del turno; /preguntas usa otra señal
  if (audioActual) { audioActual.pause(); audioActual = null; }
  pintarPendiente();
}

// Ejecuta un turno; siempre vuelve a escuchar y nunca se queda en "Pensando…".
async function correrTurno(mio, miTurno, tarea) {
  const vigente = () => conv === mio && conv.turno === miTurno;
  try {
    await tarea(vigente, mio.controlador.signal);
  } catch (e) {
    if (vigente() && !(e instanceof ErrorAbortado)) avisoVoz(e.message, true);
  } finally {
    if (vigente()) { conv.ultimaActividad = performance.now(); conv.msVoz = 0; conv.habla = null; conv.pensandoCon = null; ponerFase("escuchando"); }
  }
}

// Dice una frase fija (se pide una sola vez por voz y se reutiliza).
async function decir(texto, vigente) {
  const a = await audioFijo(texto, true).catch(() => null);
  if (a && vigente()) { ponerFase("hablando"); await reproducir(a); }
}

// Dice las frases desde `desde`; devuelve true si las dijo todas. Si lo cortan, `habla.indice`
// queda en la frase cortada. Reutiliza los audios ya pedidos (habla.audios).
async function hablarFrases(habla, desde, vigente, senal) {
  conv.habla = habla;
  const pedir = (i) => {
    if (i >= habla.frases.length) return null;
    if (!habla.audios[i]) {
      habla.audios[i] = pedirVoz(habla.frases[i].slice(0, 1500), senal).then((r) => crearAudio(r.audio_base64));
      habla.audios[i].catch(() => { habla.audios[i] = null; });
    }
    return habla.audios[i];
  };
  for (let i = desde; i < habla.frases.length && vigente(); i++) {
    habla.indice = i;
    const audio = await pedir(i);
    pedir(i + 1); // mientras suena esta, se pide la siguiente
    if (!vigente()) return false;
    ponerFase("hablando");
    await reproducir(audio);
    if (!vigente()) return false;
  }
  if (!vigente()) return false;
  conv.habla = null;
  return true;
}

function nuevaHabla(id, pregunta, respuesta, citas) {
  const audios = audiosPorPendiente.get(id) || [];
  audiosPorPendiente.set(id, audios);
  return { id, pregunta, respuesta, citas, frases: partirFrases(respuesta), indice: 0, audios };
}

async function retomarPendiente(conIntro, vigente, senal) {
  const p = estadoDialogo.pendiente;
  if (!p || !p.frases) return;
  if (conIntro) await decir(FRASE_RETOMAR, vigente);
  if (!vigente()) return;
  const habla = { ...p, audios: audiosPorPendiente.get(p.id) || [] };
  audiosPorPendiente.set(p.id, habla.audios);
  if (await hablarFrases(habla, p.indice, vigente, senal)) {
    estadoDialogo = olvidar(estadoDialogo); // lo pendiente ya se dijo completo
    pintarPendiente();
  }
}

async function procesarClip(blob, cortoVoz, vigente, senal, vivo, medida) {
  let dicho = vivo ? (await vivo).trim() : "";
  let fuente = "vivo";
  if (!dicho) { // sin transcripción en vivo (o sin texto): se usa el clip completo, como antes
    fuente = "clip";
    const { texto } = await pedirTranscripcion(await blobABase64(blob), senal);
    dicho = (texto || "").trim();
  }
  if (medida) { medida.texto = performance.now(); medida.fuente = fuente; }
  if (!vigente()) return;
  if (!dicho && !cortoVoz) {
    if (!conv.avisoVacioDado) { // el aviso se da una vez seguida, no en cada ruido
      conv.avisoVacioDado = true;
      await decir(TEXTO_NO_ENTENDI, vigente);
    }
    return;
  }
  const decision = decidir(estadoDialogo, dicho, { cortoVoz });
  estadoDialogo = decision.estado;
  if (decision.accion !== "pregunta") {
    if (dicho) avisoVoz("Entendí: «" + dicho + "»");
    pintarPendiente();
  }
  switch (decision.accion) {
    case "ignorar": return;
    case "pausa": await decir(FRASE_PAUSA, vigente); return;
    case "sin_pendiente": await decir(FRASE_SIN_PENDIENTE, vigente); return;
    case "olvidar": await decir(FRASE_OLVIDAR, vigente); return;
    case "aun_pensando": avisoVoz("Todavía estoy buscando la respuesta anterior."); return;
    case "retomar_directo": await retomarPendiente(false, vigente, senal); return;
    case "retomar_con_intro": await retomarPendiente(true, vigente, senal); return;
  }
  conv.avisoVacioDado = false;
  const charla = respuestaCharla(dicho);
  if (charla) { await responderCharla(dicho, charla, vigente); return; }
  await responderPregunta(dicho, vigente, senal);
}

// Charla frecuente ("¿me escuchas?", "hola", "gracias"): se responde aquí, sin ir al chat ni al historial,
// con una frase fija cuyo audio ya está guardado.
async function responderCharla(pregunta, respuesta, vigente) {
  agregarMensaje("pregunta", pregunta);
  agregarMensaje("respuesta", crearElemento("div", "", respuesta));
  if (conv && conv.medida) conv.medida.respuesta = performance.now();
  await decir(respuesta, vigente);
}

async function responderPregunta(pregunta, vigente, senal) {
  const mio = conv;
  const id = ++contadorPreguntas;
  const idAudiencia = idAbierto;
  mio.pensandoCon = { id, pregunta };
  // El relleno ("Déjame revisar…") solo suena si la respuesta tarda más de ~700 ms.
  let relleno = null, llego = false;
  const espera = esperaRelleno(pregunta);
  const reloj = espera === null ? null : setTimeout(() => {
    if (llego || !vigente()) return;
    relleno = audioFijo(RELLENOS[rellenoSiguiente++ % RELLENOS.length], false);
    if (relleno) reproducir(relleno);
  }, espera);
  const datos = await enviarPregunta(pregunta, false, mio.controlPreguntas.signal);
  llego = true;
  clearTimeout(reloj);
  if (mio.medida) mio.medida.respuesta = performance.now();
  if (relleno) relleno.pause();
  if (mio.pensandoCon && mio.pensandoCon.id === id) mio.pensandoCon = null;
  if (!datos || conv !== mio || idAudiencia !== idAbierto) return;
  const sinPendiente = tipoSinPendiente(datos.tipo); // charla o nota (tipo es opcional hasta que se despliegue)
  if (!vigente()) { // la interrumpieron mientras pensaba: queda pendiente, sin hablar encima
    estadoDialogo = llegoRespuesta(estadoDialogo, id, datos.respuesta, datos.citas || [], datos.tipo);
    pintarPendiente();
    return;
  }
  if (datos.tipo === "sin_informacion" || datos.respuesta.trim() === TEXTO_SIN_INFO) await decir(FRASE_SIN_INFO_VOZ, vigente); // en pantalla va el texto fijo
  else {
    const habla = nuevaHabla(id, pregunta, datos.respuesta, datos.citas || []);
    habla.sinPendiente = sinPendiente;
    await hablarFrases(habla, 0, vigente, senal);
  }
  if (!vigente() || sinPendiente) return; // una charla no dispara la oferta de retomar
  const oferta = alTerminarRespuesta(estadoDialogo);
  estadoDialogo = oferta.estado;
  if (oferta.ofrecer) await decir(FRASE_OFERTA, vigente);
}

// ---- aviso de pendiente ----
function pintarPendiente() {
  const p = estadoDialogo.pendiente;
  $("pendiente").hidden = !p;
  if (p) $("pendiente-texto").textContent = "Respuesta pendiente: " + p.pregunta + (p.frases ? "" : " (todavía buscándola)");
}

function seguirPendiente() {
  const p = estadoDialogo.pendiente;
  if (!conv || conv.fase !== "escuchando" || !p || !p.frases) return;
  const miTurno = ++conv.turno;
  conv.controlador = new AbortController();
  const mio = conv;
  ponerFase("pensando");
  correrTurno(mio, miTurno, (vigente, senal) => retomarPendiente(true, vigente, senal));
}

function descartarPendiente() {
  estadoDialogo = olvidar(estadoDialogo);
  pintarPendiente();
}

// ---- controles ----
async function iniciarConversacion() {
  if (conv || !idAbierto) return;
  avisoVoz("");
  let flujo, ctx;
  try {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("Este navegador no permite grabar audio.");
    flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") await ctx.resume();
  } catch (e) {
    if (flujo) flujo.getTracks().forEach((t) => t.stop());
    avisoVoz(e.name === "NotAllowedError" ? "Permiso de micrófono denegado." : e.name === "NotFoundError" ? "No se encontró un micrófono." : e.message, true);
    return;
  }
  if (conv) { flujo.getTracks().forEach((t) => t.stop()); ctx.close(); return; }
  const analizador = ctx.createAnalyser();
  analizador.fftSize = 1024;
  const fuente = ctx.createMediaStreamSource(flujo);
  fuente.connect(analizador);
  const worklet = await prepararCapturaPcm(ctx, fuente);
  if (conv) { flujo.getTracks().forEach((t) => t.stop()); ctx.close(); return; }
  const ahora = performance.now();
  conv = {
    flujo, ctx, analizador, muestras: new Float32Array(analizador.fftSize),
    fase: "escuchando", silenciada: false, videoSonando: false,
    calibrando: true, niveles: [], inicio: ahora, umbralBase: UMBRAL_MINIMO,
    ultimoPaso: ahora, ultimaActividad: ahora, inicioGrabacion: ahora,
    msVoz: 0, msSilencio: 0, vozTotal: 0, turno: 0, controlador: new AbortController(),
    grabador: null, avisoVacioDado: false, controlPreguntas: new AbortController(),
    habla: null, pensandoCon: null, turnoCortoVoz: false,
    worklet, anillo: [], bytesAnillo: 0, stream: null, medida: null, ultimaVozTs: ahora,
  };
  conv.reloj = setInterval(pasoDeteccion, 50);
  $("video").pause(); // la voz de la audiencia no debe tomarse como pregunta
  conv.videoSonando = !$("video").paused;
  empezarGrabador();
  pintarEstadoVoz();
  obtenerAudiencia(idAbierto).catch(() => {}); // llamada ligera para despertar el servidor
  precargarFijos();
}

function silenciar() {
  if (!conv || conv.silenciada) return;
  conv.silenciada = true;
  conv.flujo.getAudioTracks().forEach((t) => { t.enabled = false; });
  cancelarStream();
  detenerGrabador(null); // se descarta lo que hubiera grabado
  conv.msVoz = 0;
  if (conv.fase === "voz") conv.fase = "escuchando";
  pintarEstadoVoz();
}

function activarMicrofono() {
  if (!conv || !conv.silenciada) return;
  conv.silenciada = false;
  conv.flujo.getAudioTracks().forEach((t) => { t.enabled = true; });
  conv.ultimaActividad = performance.now();
  avisoVoz("");
  empezarGrabador();
  pintarEstadoVoz();
}

// Apaga todo: pistas (indicador del navegador), AudioContext, grabación, peticiones y voz.
function terminarConversacion() {
  if (audioActual) { audioActual.pause(); audioActual = null; }
  if (!conv) return;
  const c = conv;
  conv = null;
  clearInterval(c.reloj);
  c.controlador.abort();
  c.controlPreguntas.abort();
  if (c.stream) { c.stream.error = true; try { c.stream.ws && c.stream.ws.close(); } catch (e) { /* ya cerrado */ } }
  if (c.worklet) { try { c.worklet.port.onmessage = null; c.worklet.disconnect(); } catch (e) { /* ya desconectado */ } }
  $("voz-parcial").textContent = "";
  estadoDialogo = cambiarAudiencia(estadoDialogo);
  audiosPorPendiente.clear();
  pintarPendiente();
  if (c.grabador) { c.grabador.alParar = null; if (c.grabador.state === "recording") c.grabador.stop(); }
  c.flujo.getTracks().forEach((t) => t.stop());
  c.ctx.close().catch(() => {});
  pintarEstadoVoz();
  avisoVoz("");
}

// El video sonando se confundiría con una pregunta: se deja de escuchar mientras suena.
function alReproducirVideo() {
  if (!conv) return;
  cancelarTurnoEnCurso();
  conv.videoSonando = true;
  cancelarStream();
  detenerGrabador(null);
  conv.msVoz = 0;
  if (conv.fase !== "escuchando") conv.fase = "escuchando";
  pintarEstadoVoz();
}

function alPausarVideo() {
  if (!conv || !conv.videoSonando) return;
  conv.videoSonando = false;
  conv.ultimaActividad = performance.now();
  empezarGrabador();
  pintarEstadoVoz();
}

function iniciarSelectorVoz() {
  try { const g = localStorage.getItem(CLAVE_VOZ); if (g && ["mia", "lupe", "andres"].includes(g)) $("sel-voz").value = g; } catch (e) { /* sin almacenamiento */ }
  $("sel-voz").addEventListener("change", () => {
    cancelarTurnoEnCurso();
    try { localStorage.setItem(CLAVE_VOZ, $("sel-voz").value); } catch (e) { /* sin almacenamiento */ }
  });
}

function activarBotonVoz() {
  $("btn-voz").addEventListener("click", iniciarConversacion);
  $("btn-silenciar").addEventListener("click", () => (conv && conv.silenciada ? activarMicrofono() : silenciar()));
  $("btn-terminar").addEventListener("click", terminarConversacion);
  $("btn-seguir").addEventListener("click", seguirPendiente);
  $("btn-descartar").addEventListener("click", descartarPendiente);
  $("video").addEventListener("play", alReproducirVideo);
  $("video").addEventListener("pause", alPausarVideo);
  $("video").addEventListener("ended", alPausarVideo);
  window.addEventListener("pagehide", terminarConversacion);
}

// ---------------------------------------------------------------
// Flujo: subir
// ---------------------------------------------------------------
async function manejarSubida(evento) {
  evento.preventDefault();
  const video = $("campo-video").files[0];
  const pdfs = Array.from($("campo-pdfs").files);
  const desfase = parseInt($("campo-desfase").value, 10);
  const cuerpo = {
    titulo: $("campo-titulo").value,
    video: { nombre: video.name, tipo: video.type || "video/mp4" },
    documentos: pdfs.map((p) => ({ nombre: p.name })),
  };
  if (!Number.isNaN(desfase)) cuerpo.desfase_seg = desfase;

  const pasos = [];
  const anotar = (texto) => { pasos.push(texto); pintarPasos(pasos); };
  const ultimo = (texto) => { pasos[pasos.length - 1] = texto; pintarPasos(pasos); };

  $("btn-subir").disabled = true;
  mostrarError("");
  try {
    anotar("Creando audiencia...");
    const creada = await crearAudiencia(cuerpo);
    ultimo("Audiencia creada: " + creada.audiencia_id);

    anotar("Subiendo video " + video.name + "...");
    await subirArchivo(creada.subida_video, video);
    ultimo("Video subido");

    for (const enlace of creada.subida_documentos || []) {
      const archivo = pdfs.find((p) => p.name === enlace.nombre);
      anotar("Subiendo PDF " + enlace.nombre + "...");
      await subirArchivo(enlace, archivo);
      ultimo("PDF subido: " + enlace.nombre);
    }

    anotar("Pidiendo procesar...");
    const proc = await procesarAudiencia(creada.audiencia_id);
    ultimo("Procesando, estado: " + proc.estado);
    await abrirAudiencia(creada.audiencia_id);
  } catch (e) {
    mostrarError(e.message);
    anotar("Falló el paso anterior.");
  } finally {
    $("btn-subir").disabled = false;
  }
}

// ---------------------------------------------------------------
// Arranque
// ---------------------------------------------------------------
$("api-base").textContent = URL_BASE_API;
for (const ev of ["timeupdate", "seeked", "loadedmetadata"]) $("video").addEventListener(ev, actualizarSeguimiento);
$("btn-refrescar").addEventListener("click", refrescarLista);
$("form-subir").addEventListener("submit", manejarSubida);
$("form-chat").addEventListener("submit", manejarPregunta);
pintarSugerencias(PREGUNTAS_SUGERIDAS);
activarBotonVoz();
iniciarSelectorVoz();
$("form-nota").addEventListener("submit", manejarNota);
$("btn-informe").addEventListener("click", descargarInforme);
$("ejemplo-nota").addEventListener("click", () => {
  if (idAbierto && !$("btn-preguntar").disabled) enviarPregunta("Anota en el informe que debo pedir copia del expediente", false);
});
refrescarLista();
