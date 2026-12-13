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

async function pedirJson(metodo, ruta, cuerpo) {
  const opciones = { method: metodo };
  if (cuerpo !== undefined) {
    opciones.headers = { "Content-Type": "application/json" };
    opciones.body = JSON.stringify(cuerpo);
  }
  let respuesta;
  try {
    respuesta = await fetch(URL_BASE_API + ruta, opciones);
  } catch (e) {
    throw new ErrorApi("Error de red al llamar " + metodo + " " + ruta + ": " + e.message);
  }
  let datos = null;
  try { datos = await respuesta.json(); } catch (e) { /* sin JSON */ }
  if (!respuesta.ok) {
    if (respuesta.status === 429 && !(datos && datos.error)) {
      throw new ErrorApi("Hay demasiadas solicitudes seguidas. Espere unos segundos e intente de nuevo.");
    }
    if (respuesta.status === 429) throw new ErrorApi(datos.error.mensaje);
    const msg = datos && datos.error ? datos.error.mensaje : "respuesta sin formato de error";
    throw new ErrorApi("HTTP " + respuesta.status + " en " + metodo + " " + ruta + ": " + msg);
  }
  return datos;
}

const listarAudiencias = () => pedirJson("GET", "/audiencias");
const obtenerAudiencia = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id));
const obtenerHechos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/hechos");
const obtenerTurnos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/turnos");
const preguntarAudiencia = (id, pregunta, historial) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/preguntas", { pregunta, historial });
const obtenerResumen = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/resumen");
const pedirVoz = (texto) => pedirJson("POST", "/voz/hablar", { texto, voz: vozElegida() });
const listarNotas = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/notas");
const crearNota = (id, cuerpo) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/notas", cuerpo);
const borrarNota = (id, notaId) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/notas/" + encodeURIComponent(notaId) + "/borrar");
const obtenerMomentos = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/momentos");
const obtenerDiferencias = (id) => pedirJson("GET", "/audiencias/" + encodeURIComponent(id) + "/diferencias");
const pedirInforme = (id, firma) => pedirJson("POST", "/audiencias/" + encodeURIComponent(id) + "/informe", firma ? { preparado_por: firma } : {});
const pedirTranscripcion = (audioBase64) => pedirJson("POST", "/voz/escuchar", { audio_base64: audioBase64, formato: "webm" });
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
  detenerVoz();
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
  if (cita.fuente === "video") { detenerVoz(); saltarA(cita.inicio_seg); return; }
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
async function enviarPregunta(pregunta, repetir) {
  let respuestaFinal = null, notaGuardada = false;
  const id = idAbierto;
  const generacion = generacionChat;
  if (!repetir) agregarMensaje("pregunta", pregunta);
  $("btn-preguntar").disabled = true;
  $("chat-estado").textContent = "Buscando en la audiencia...";
  try {
    const datos = await preguntarAudiencia(id, pregunta, historialChat.slice(-MAX_HISTORIAL));
    if (generacion !== generacionChat) return null;
    historialChat.push({ pregunta, respuesta: datos.respuesta });
    pintarRespuesta(datos);
    respuestaFinal = datos;
    if (datos.nota_agregada) { notaGuardada = true; await cargarNotas(id); }
  } catch (e) {
    if (generacion !== generacionChat) return null;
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
const SEGUNDOS_PREVIOS_MOMENTO = 8; // para oír la pregunta antes de la respuesta

function botonMinuto(segundos, saltoSeg) {
  const b = crearElemento("button", "marca", formatoTiempo(segundos));
  b.type = "button";
  b.title = "Ir al video";
  b.addEventListener("click", () => saltarA(Math.max(0, saltoSeg === undefined ? segundos : saltoSeg)));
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
    li.append(botonMinuto(m.inicio_seg, m.inicio_seg - SEGUNDOS_PREVIOS_MOMENTO), " ",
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
// Conversación por voz (mantener para hablar)
// ---------------------------------------------------------------
const MAX_GRABACION_MS = 28000;
const TEXTO_NO_ENTENDI = "No te escuché bien, ¿puedes repetir?";
const TEXTO_SIN_INFO = "No hay información sobre eso en el material de esta audiencia.";
const RELLENOS = [
  "Déjame revisar lo que dijo la testigo.",
  "Un momento, busco en la transcripción y en los documentos.",
  "Estoy comprobando las citas.",
];
const audiosFijos = new Map(); // "voz|texto" -> Audio listo o Promise en curso
const CLAVE_VOZ = "voz_elegida";
function vozElegida() { return $("sel-voz").value; }
let vozGen = 0;       // sube al cortar: las reproducciones viejas se descartan
let audioActual = null;
let rellenoSiguiente = 0;
let grabador = null, flujoMic = null, trozos = [], temporizadorMax = null;
let quiereGrabar = false;

function estadoVoz(texto, esError) {
  const el = $("voz-estado");
  el.textContent = texto;
  el.classList.toggle("error", !!esError);
}

function crearAudio(base64) { return new Audio("data:audio/mpeg;base64," + base64); }

// Los audios fijos se generan solo cuando se necesitan (hay un cupo diario de voz).
// Devuelve el Audio si ya está listo (o null y lo empieza a generar); con esperar=true espera.
function audioFijo(texto, esperar) {
  const clave = vozElegida() + "|" + texto;
  const guardado = audiosFijos.get(clave);
  if (guardado instanceof Audio) return esperar ? Promise.resolve(guardado) : guardado;
  let promesa = guardado;
  if (!promesa) {
    promesa = pedirVoz(texto).then((r) => { const au = crearAudio(r.audio_base64); audiosFijos.set(clave, au); return au; });
    promesa.catch(() => audiosFijos.delete(clave));
    audiosFijos.set(clave, promesa);
  }
  return esperar ? promesa : null;
}

function detenerVoz() {
  vozGen++;
  if (audioActual) { audioActual.pause(); audioActual = null; }
}

// Resuelve al terminar o al cortarse; nunca rechaza.
function reproducir(audio) {
  return new Promise((resolver) => {
    audioActual = audio;
    audio.currentTime = 0;
    const fin = () => { audio.removeEventListener("ended", fin); audio.removeEventListener("pause", fin); audio.removeEventListener("error", fin); resolver(); };
    audio.addEventListener("ended", fin);
    audio.addEventListener("pause", fin);
    audio.addEventListener("error", fin);
    audio.play().catch(fin);
  });
}

function partirFrases(texto) {
  return texto.replace(/\[\d+\]/g, "").split(/(?<=[.!?:;])\s+/).map((f) => f.trim()).filter((f) => f.length > 1);
}

// Pide la voz de la frase i+1 mientras suena la i.
async function hablarRespuesta(texto, gen) {
  const frases = partirFrases(texto);
  if (frases.length === 0) return;
  let siguiente = pedirVoz(frases[0].slice(0, 1500));
  for (let i = 0; i < frases.length && gen === vozGen; i++) {
    let audio;
    try { audio = crearAudio((await siguiente).audio_base64); } catch (e) { estadoVoz("No se pudo generar la voz: " + e.message, true); return; }
    if (i + 1 < frases.length) { siguiente = pedirVoz(frases[i + 1].slice(0, 1500)); siguiente.catch(() => {}); }
    if (gen !== vozGen) return;
    estadoVoz("Hablando…");
    await reproducir(audio);
  }
}

function blobABase64(blob) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(",")[1]);
    lector.onerror = () => rechazar(new Error("No se pudo leer la grabación"));
    lector.readAsDataURL(blob);
  });
}

async function iniciarGrabacion() {
  if (quiereGrabar || !idAbierto) return;
  quiereGrabar = true;
  detenerVoz(); // barge-in
  try {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error("Este navegador no permite grabar audio.");
    if (!flujoMic) flujoMic = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    quiereGrabar = false;
    estadoVoz(e.name === "NotAllowedError" ? "Permiso de micrófono denegado." : e.name === "NotFoundError" ? "No se encontró un micrófono." : e.message, true);
    return;
  }
  audioFijo(RELLENOS[rellenoSiguiente % RELLENOS.length], false); // se genera mientras habla
  if (!quiereGrabar) return; // soltó antes de que empezara
  trozos = [];
  grabador = new MediaRecorder(flujoMic, { mimeType: "audio/webm;codecs=opus" });
  grabador.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data); };
  const este = grabador;
  grabador.onstop = () => procesarGrabacion(new Blob(trozos, { type: "audio/webm" }), este);
  grabador.start();
  $("btn-voz").classList.add("grabando");
  estadoVoz("Escuchando…");
  temporizadorMax = setTimeout(terminarGrabacion, MAX_GRABACION_MS);
}

function terminarGrabacion() {
  quiereGrabar = false;
  clearTimeout(temporizadorMax);
  $("btn-voz").classList.remove("grabando");
  if (grabador && grabador.state === "recording") grabador.stop();
}

async function procesarGrabacion(blob) {
  grabador = null;
  const id = idAbierto, generacion = generacionChat;
  let gen = 0;
  try {
    estadoVoz("Pensando…");
    const { texto } = await pedirTranscripcion(await blobABase64(blob));
    if (generacion !== generacionChat) return;
    gen = ++vozGen;
    const pregunta = (texto || "").trim();
    if (!pregunta) {
      estadoVoz("No se entendió nada. Intente de nuevo.");
      const a = await audioFijo(TEXTO_NO_ENTENDI, true).catch(() => null);
      if (a) { estadoVoz("Hablando…"); await reproducir(a); }
      return;
    }
    // Relleno en paralelo a la pregunta
    const relleno = audioFijo(RELLENOS[rellenoSiguiente++ % RELLENOS.length], false);
    if (relleno) reproducir(relleno);
    estadoVoz("Pensando…");
    const datos = await enviarPregunta(pregunta, false);
    if (relleno) relleno.pause();
    if (!datos || gen !== vozGen || generacion !== generacionChat) return;
    const fijo = datos.respuesta.trim() === TEXTO_SIN_INFO ? await audioFijo(TEXTO_SIN_INFO, true).catch(() => null) : null;
    if (fijo) { estadoVoz("Hablando…"); await reproducir(fijo); }
    else await hablarRespuesta(datos.respuesta, gen);
  } catch (e) {
    estadoVoz(e.message, true);
    return;
  }
  if (gen === vozGen && !quiereGrabar && !$("voz-estado").classList.contains("error")) estadoVoz("");
}

function iniciarSelectorVoz() {
  try { const g = localStorage.getItem(CLAVE_VOZ); if (g && ["mia", "lupe", "andres"].includes(g)) $("sel-voz").value = g; } catch (e) { /* sin almacenamiento */ }
  $("sel-voz").addEventListener("change", () => {
    detenerVoz();
    try { localStorage.setItem(CLAVE_VOZ, $("sel-voz").value); } catch (e) { /* sin almacenamiento */ }
  });
}

function activarBotonVoz() {
  const b = $("btn-voz");
  b.addEventListener("pointerdown", (ev) => { ev.preventDefault(); iniciarGrabacion(); });
  for (const tipo of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(tipo, terminarGrabacion);
  const esCampo = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
  document.addEventListener("keydown", (ev) => {
    if (ev.code !== "Space" || ev.repeat || esCampo(ev.target) || $("chat-cuerpo").hidden) return;
    ev.preventDefault();
    iniciarGrabacion();
  });
  document.addEventListener("keyup", (ev) => { if (ev.code === "Space" && quiereGrabar) { ev.preventDefault(); terminarGrabacion(); } });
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
