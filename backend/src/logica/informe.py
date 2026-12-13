"""Informe en Word de una audiencia (ruta 16). Solo da forma a lo que ya está guardado."""
import io
import re

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from logica import precios

NO_MEDIDO = "no medido"
AVISO = (
    "El resumen, los hechos, las diferencias y los momentos de este informe los generó una "
    "inteligencia artificial a partir de una transcripción automática. Puede tener errores: "
    "verifique cada punto contra el video y los documentos antes de usarlo."
)
TIPOS = {"hecho": "Hecho", "afirmacion": "Afirmación", "admision": "Admisión"}
RESULTADOS = {"difiere": "Difiere", "no_aparece": "No aparece en los documentos"}
MOMENTOS = {"sin_respuesta_directa": "Sin respuesta directa", "pidio_repetir": "Pidió repetir"}
AZUL, GRIS = RGBColor(0x1F, 0x3A, 0x5F), RGBColor(0x59, 0x59, 0x59)


def armar(meta, hechos, diferencias, notas, preparado_por, fecha):
    """Devuelve los bytes del .docx. `fecha`: texto ya escrito para mostrar."""
    nombres = {h["hablante_id"]: h["nombre"] for h in meta.get("hablantes") or []}

    def quien(hablante_id):
        return nombres.get(hablante_id) or "Hablante sin identificar"

    doc = _documento()
    doc.add_heading("Informe de audiencia", 0)
    _parrafo(doc, meta["titulo"], negrita=True, tam=14)
    if preparado_por:
        _parrafo(doc, f"Preparado por: {preparado_por}")
    _parrafo(doc, f"Fecha del informe: {fecha}")
    _aviso(doc, AVISO)
    minutos = "Los minutos son los del video subido."
    if meta.get("desfase_seg"):
        minutos += (f" Ese video es un recorte que empieza en {hora(meta['desfase_seg'])} "
                    "de la grabación original.")
    _parrafo(doc, minutos, gris=True)

    _resumen(doc, meta.get("ficha"))
    _personas(doc, meta.get("ficha"))

    doc.add_heading(f"Hechos ({len(hechos)})", 1)
    if hechos:
        _parrafo(doc, "Cada minuto es el comienzo de la intervención donde está la cita.", gris=True)
        tabla = _tabla(doc, ("Minuto", "Hablante", "Hecho y cita"), (2.0, 4.0, 10.5))
        for h in hechos:
            celdas = tabla.add_row().cells
            _en_celda(celdas[0], hora(h["inicio_seg"]))
            _en_celda(celdas[1], quien(h["hablante_id"]))
            _en_celda(celdas[2], f"{TIPOS.get(h['tipo'], h['tipo'])}. {h['texto']}",
                      cita=h["cita"])
        _anchos(tabla, (2.0, 4.0, 10.5))
    else:
        _parrafo(doc, "No se encontraron hechos.")

    doc.add_heading(f"Diferencias a revisar ({len(diferencias)})", 1)
    if not meta.get("documentos"):
        _parrafo(doc, "La audiencia no tiene documentos para comparar.")
    elif not diferencias:
        _parrafo(doc, "Sin diferencias encontradas.")
    for d in diferencias:
        _parrafo(doc, f"{hora(d['inicio_seg'])} · {quien(d['hablante_id'])} · "
                      f"{RESULTADOS.get(d['resultado'], d['resultado'])}", negrita=True, junto=True)
        _parrafo(doc, f"En la audiencia: {d['dicho_en_audiencia']}", junto=True)
        _parrafo(doc, d["dice_el_documento"], junto=True)
        if d["resultado"] == "difiere":
            pagina = f", página {d['pagina']}" if d.get("pagina") is not None else ""
            _parrafo(doc, f"Documento: {d['documento']}{pagina}", junto=True)
        _parrafo(doc, d["explicacion"])

    momentos = meta.get("momentos")
    doc.add_heading("Momentos a revisar" + (f" ({len(momentos)})" if momentos else ""), 1)
    if momentos is None:
        _parrafo(doc, "No se calcularon para esta audiencia.")
    elif not momentos:
        _parrafo(doc, "No se encontraron momentos para revisar.")
    else:
        _parrafo(doc, "Describen lo que quedó en la transcripción. No interpretan la intención, "
                      "las emociones ni la credibilidad de nadie.", gris=True)
    for m in momentos or []:
        _parrafo(doc, f"{hora(m['inicio_seg'])} · {quien(m['hablante_id'])} · "
                      f"{MOMENTOS.get(m['tipo'], m['tipo'])}", negrita=True, junto=True)
        _parrafo(doc, m["descripcion"], junto=True)
        _parrafo(doc, f"Pregunta: «{m['pregunta']}»", cursiva=True, junto=True)
        _parrafo(doc, f"Respuesta: «{m['respuesta']}»", cursiva=True)

    doc.add_heading("Notas del abogado", 1)
    _parrafo(doc, "Escritas por el usuario, no comprobadas por el sistema.", gris=True)
    if not notas:
        _parrafo(doc, "Sin notas.")
    for n in notas:
        minuto = f"{hora(n['inicio_seg'])} · " if n.get("inicio_seg") is not None else ""
        _parrafo(doc, f"{minuto}{n['texto']}", estilo="List Bullet")

    _ficha_tecnica(doc, meta)
    salida = io.BytesIO()
    doc.save(salida)
    return salida.getvalue()


def hora(segundos):
    s = int(segundos)
    return f"{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}"


def duracion(segundos):
    s = int(segundos)
    return f"{s // 60} min {s % 60} s" if s >= 60 else f"{s} s"


def _resumen(doc, ficha):
    doc.add_heading("Resumen", 1)
    if not ficha or not ficha.get("resumen"):
        _parrafo(doc, "No hay resumen para esta audiencia.")
        return
    _parrafo(doc, ficha["resumen"])
    _parrafo(doc, "Fuentes del resumen", negrita=True, junto=True)
    for c in ficha["citas"]:
        if c["fuente"] == "video":
            origen = f"Video, {hora(c['inicio_seg'])}"
        else:
            pagina = f", página {c['pagina']}" if c.get("pagina") is not None else ""
            origen = f"{c['documento']}{pagina}"
        _parrafo(doc, f"[{c['numero']}] {origen}: «{c['texto']}»", tam=9, apretado=True)


def _personas(doc, ficha):
    doc.add_heading("Personas", 1)
    personas = (ficha or {}).get("personas")
    if not personas:
        _parrafo(doc, "No hay lista de personas para esta audiencia.")
        return
    _parrafo(doc, "Los nombres se escriben como los oyó la transcripción automática.", gris=True)
    tabla = _tabla(doc, ("Nombre", "Papel"), (6.0, 10.5))
    for p in personas:
        celdas = tabla.add_row().cells
        _en_celda(celdas[0], p["nombre"])
        _en_celda(celdas[1], p["papel"])
    _anchos(tabla, (6.0, 10.5))


def datos_tecnicos(meta):
    """[(dato, valor)] de la ficha técnica. Lo que no se midió dice "no medido"."""
    m = meta.get("medicion") or {}
    transcripcion = precios.costo_transcripcion(meta.get("duracion_seg"))
    modelo = precios.costo_modelo(m)
    sin_medir = int(m.get("sin_medir") or 0)
    tokens = f" (sin las llamadas que no respondieron: {sin_medir})" if sin_medir else ""

    def medido(valor, como):
        return NO_MEDIDO if valor is None else como(valor)

    def usd(valor):
        return f"{valor:.2f} USD"

    return [
        ("Modelo de IA", ", ".join(m.get("modelos") or []) or NO_MEDIDO),
        ("Transcripción", "Amazon Transcribe (automática)"),
        ("Audiencia creada", meta["creada_en"].replace("T", " ").replace("Z", " UTC")),
        ("Duración del video", medido(meta.get("duracion_seg"), duracion)),
        ("Tiempo de proceso, con la transcripción", medido(m.get("total_seg"), duracion)),
        ("Tiempo de análisis con IA", medido(m.get("analisis_seg"), duracion)),
        ("Tokens de entrada", medido(m.get("tokens_entrada"), lambda v: _miles(v) + tokens)),
        ("Tokens de salida", medido(m.get("tokens_salida"), lambda v: _miles(v) + tokens)),
        ("Costo estimado de la transcripción", medido(transcripcion, usd)),
        ("Costo estimado del modelo de IA", medido(modelo, usd)),
        ("Costo estimado total", NO_MEDIDO if None in (transcripcion, modelo)
         else usd(transcripcion + modelo)),
    ]


def _ficha_tecnica(doc, meta):
    doc.add_heading("Ficha técnica", 1)
    tabla = _tabla(doc, ("Dato", "Valor"), (7.5, 9.0))
    for dato, valor in datos_tecnicos(meta):
        celdas = tabla.add_row().cells
        _en_celda(celdas[0], dato)
        _en_celda(celdas[1], valor)
    _anchos(tabla, (7.5, 9.0))
    doc.add_paragraph().paragraph_format.space_after = Pt(0)
    _parrafo(doc, f"Costos estimados con precios de lista revisados el {precios.FECHA}; la "
                  "transcripción se estima por la duración del video. Miden el procesamiento "
                  "inicial: no incluyen las preguntas del chat, la voz ni otros servicios.", gris=True)


def _miles(n):
    return f"{int(n):,}".replace(",", ".")


# --- Forma del documento -------------------------------------------------------------


def _documento():
    doc = Document()
    seccion = doc.sections[0]
    seccion.page_width, seccion.page_height = Cm(21.59), Cm(27.94)  # carta
    seccion.left_margin = seccion.right_margin = Cm(2.5)
    seccion.top_margin = seccion.bottom_margin = Cm(2.2)
    doc.styles["Normal"].font.name = "Calibri"
    doc.styles["Normal"].font.size = Pt(10.5)
    doc.styles["Normal"].paragraph_format.space_after = Pt(6)
    for nombre, tam in (("Title", 22), ("Heading 1", 14)):
        estilo = doc.styles[nombre]
        estilo.font.name, estilo.font.size, estilo.font.color.rgb = "Calibri", Pt(tam), AZUL
        fuentes = estilo.element.rPr.rFonts
        for atributo in list(fuentes.attrib):
            if "Theme" in atributo:  # si no, la fuente del tema le gana a Calibri
                del fuentes.attrib[atributo]
    pie = seccion.footer.paragraphs[0]
    _escribir(pie, "Generado con IA. Verifique cada punto contra la fuente. Página ", tam=8, gris=True)
    _numero_de_pagina(pie)
    return doc


def _limpio(texto):
    """Sin caracteres de control: un .docx que los traiga no abre."""
    return re.sub(r"[^\t\n\x20-퟿-�\U00010000-\U0010ffff]", "", str(texto))


def _escribir(parrafo, texto, negrita=False, cursiva=False, tam=None, gris=False):
    tramo = parrafo.add_run(_limpio(texto))
    tramo.bold, tramo.italic = negrita or None, cursiva or None
    if tam:
        tramo.font.size = Pt(tam)
    if gris:
        tramo.font.color.rgb = GRIS
    return tramo


def _parrafo(doc, texto, junto=False, apretado=False, estilo=None, **forma):
    """`apretado`: con poco espacio después. `junto`: además, en la misma página que el siguiente."""
    parrafo = doc.add_paragraph(style=estilo)
    _escribir(parrafo, texto, **forma)
    if junto or apretado:
        parrafo.paragraph_format.space_after = Pt(2)
    if junto:
        parrafo.paragraph_format.keep_with_next = True
    return parrafo


def _aviso(doc, texto):
    tabla = doc.add_table(rows=1, cols=1, style="Table Grid")
    tabla.alignment = WD_TABLE_ALIGNMENT.CENTER
    celda = tabla.rows[0].cells[0]
    _en_celda(celda, texto, negrita=True)
    _fondo(celda, "FFF4CE")
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def _tabla(doc, titulos, anchos):
    tabla = doc.add_table(rows=1, cols=len(titulos), style="Table Grid")
    tabla.alignment, tabla.autofit = WD_TABLE_ALIGNMENT.CENTER, False
    for columna, ancho in zip(tabla.columns, anchos):
        columna.width = Cm(ancho)
    for celda, titulo in zip(tabla.rows[0].cells, titulos):
        _en_celda(celda, titulo, negrita=True)
        _fondo(celda, "DCE6F1")
    repetir = OxmlElement("w:tblHeader")
    repetir.set(qn("w:val"), "true")
    tabla.rows[0]._tr.get_or_add_trPr().append(repetir)
    return tabla


def _anchos(tabla, anchos):
    for fila in tabla.rows:
        no_partir = OxmlElement("w:cantSplit")
        fila._tr.get_or_add_trPr().insert(0, no_partir)
        for celda, ancho in zip(fila.cells, anchos):
            celda.width = Cm(ancho)


def _en_celda(celda, texto, cita=None, negrita=False):
    parrafo = celda.paragraphs[0]
    parrafo.paragraph_format.space_after = Pt(2)
    _escribir(parrafo, texto, negrita=negrita, tam=9.5)
    if cita:
        otro = celda.add_paragraph()
        otro.paragraph_format.space_after = Pt(2)
        _escribir(otro, f"«{cita}»", cursiva=True, tam=9, gris=True)


def _fondo(celda, color):
    sombra = OxmlElement("w:shd")
    for atributo, valor in (("val", "clear"), ("color", "auto"), ("fill", color)):
        sombra.set(qn(f"w:{atributo}"), valor)
    celda._tc.get_or_add_tcPr().append(sombra)


def _numero_de_pagina(parrafo):
    tramo = _escribir(parrafo, "", tam=8, gris=True)
    for tipo, texto in (("begin", None), (None, "PAGE"), ("end", None)):
        if tipo:
            parte = OxmlElement("w:fldChar")
            parte.set(qn("w:fldCharType"), tipo)
        else:
            parte = OxmlElement("w:instrText")
            parte.text = texto
        tramo._r.append(parte)
