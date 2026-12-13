import io
import urllib.request

import pytest
from docx import Document
from test_api import (  # noqa: F401 (monta el entorno)
    DIFERENCIA, FICHA, aviso, crudo_de_transcribe, lanzados, llamar, ruta_lista, solicitud, transcribiendo,
)

import entradas.procesar
from logica import informe, momentos, precios
from servicios import almacen, medicion, modelo, repositorio

ROLES = {"spk_1": "representacion_estado", "spk_2": "declarante"}


def turno(inicio, hablante, texto):
    return {"inicio_seg": inicio, "fin_seg": inicio + 5, "hablante_id": hablante, "texto": texto}


TURNOS = [
    turno(0, "spk_1", "¿Usted cree que fueron las mismas personas?"),
    turno(6, "spk_2", "No, no contesto. Ya dije lo que dije."),
    turno(12, "spk_2", "Y no voy a decir más."),
    turno(20, "spk_1", "¿En qué año salió del país?"),
    turno(26, "spk_2", "Perdón, ¿me repite la pregunta?"),
    turno(90, "spk_1", "Muchas gracias por venir."),
]
NO_CONTESTA = {"tipo": "sin_respuesta_directa", "linea_pregunta": 1, "linea_respuesta": 2,
               "pregunta": "¿Usted cree que fueron las mismas personas?", "respuesta": "No, no contesto.",
               "descripcion": "Se le preguntó si fueron las mismas personas; respondió que no contesta."}
REPITE = {"tipo": "pidio_repetir", "linea_pregunta": 4, "linea_respuesta": 5,
          "pregunta": "¿En qué año salió del país?", "respuesta": "¿me repite la pregunta?",
          "descripcion": "Pidió que le repitieran la pregunta."}


def correr(propuestos, contesta=False):
    revisiones = []

    def modelo_falso(sistema, mensaje, esquema, segundos):
        if "contesta" in esquema["properties"]:
            revisiones.append(mensaje)
            if isinstance(contesta, Exception):
                raise contesta
            return {"contesta": contesta}
        assert "1. [0 s] spk_1 (representación del Estado): ¿Usted cree" in mensaje
        return {"momentos": propuestos}

    return momentos.calcular(TURNOS, modelo_falso, ROLES), revisiones


def test_momentos_comprobados_en_orden():
    r, revisiones = correr([REPITE, NO_CONTESTA])
    assert r == {"descartados": {}, "momentos": [
        {"momento_id": "m_0001", "tipo": "sin_respuesta_directa", "inicio_seg": 6, "hablante_id": "spk_2",
         "pregunta": NO_CONTESTA["pregunta"], "respuesta": "No, no contesto.",
         "descripcion": NO_CONTESTA["descripcion"]},
        {"momento_id": "m_0002", "tipo": "pidio_repetir", "inicio_seg": 26, "hablante_id": "spk_2",
         "pregunta": REPITE["pregunta"], "respuesta": "¿me repite la pregunta?",
         "descripcion": REPITE["descripcion"]}]}
    # La segunda lectura ve la respuesta completa, aunque siga en otra línea.
    assert len(revisiones) == 1 and "Y no voy a decir más" in revisiones[0] and "año" not in revisiones[0]


@pytest.mark.parametrize("cambios, motivo", [
    ({"respuesta": "No quiero contestar eso"}, "cita no literal"),
    ({"pregunta": "¿Fueron las mismas personas?"}, "cita no literal"),
    ({"linea_respuesta": 6, "respuesta": "Muchas gracias por venir"}, "pregunta y respuesta lejanas"),
    ({"linea_pregunta": 2, "linea_respuesta": 1}, "líneas fuera de orden"),
    ({"linea_pregunta": 2, "linea_respuesta": 3}, "mismo hablante"),
    ({"linea_pregunta": 3, "linea_respuesta": 4}, "no responde quien declara"),
    ({"tipo": "pidio_repetir"}, "no se ve que pida repetir"),
    ({"tipo": "nervios"}, "sin forma"),
    ({"descripcion": "Evadió la pregunta."}, "la descripción interpreta"),
    ({"descripcion": "Parece que miente."}, "la descripción interpreta"),
    ({"descripcion": "Se le notó nerviosa."}, "la descripción interpreta"),
])
def test_momentos_que_no_se_comprueban(cambios, motivo):
    assert correr([{**NO_CONTESTA, **cambios}])[0] == {"momentos": [], "descartados": {motivo: 1}}


def test_si_la_segunda_lectura_no_confirma_se_descarta():
    for contesta in (True, TimeoutError("lento")):
        assert correr([NO_CONTESTA], contesta)[0] == {"momentos": [], "descartados": {"sí contesta": 1}}


def test_procesar_guarda_momentos_y_medicion(transcribiendo, monkeypatch):  # noqa: F811
    almacen.guardar_json(almacen.clave_crudo(transcribiendo), crudo_de_transcribe(
        ("spk_0", "Quiénes fueron los autores"), ("spk_1", "No contesto eso")))

    def modelo_falso(sistema, mensaje, esquema, segundos):
        medicion.anotar("claude-sonnet-5-5", 1000, 100)
        if "momentos" in esquema["properties"]:
            return {"momentos": [{"tipo": "sin_respuesta_directa", "linea_pregunta": 1, "linea_respuesta": 2,
                                  "pregunta": "Quiénes fueron los autores", "respuesta": "No contesto eso",
                                  "descripcion": "Se le preguntó por los autores; respondió que no contesta."}]}
        if "contesta" in esquema["properties"]:
            return {"contesta": False}
        if "hechos" in esquema["properties"]:
            return {"hechos": []}
        raise RuntimeError("los demás pasos fallan y no bloquean")

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    entradas.procesar.handler(aviso(transcribiendo))
    ruta = f"/audiencias/{transcribiendo}"
    http, r = llamar("GET", ruta + "/momentos")
    assert http == 200 and r["momentos"][0]["momento_id"] == "m_0001"
    m = repositorio.leer_meta(transcribiendo)["medicion"]
    assert m["modelos"] == ["claude-sonnet-5-5"] and m["tokens_entrada"] == 1000 * m["llamadas"]
    assert m["llamadas"] >= 3 and m["total_seg"] >= 0


def test_momentos_sin_calcular_es_lista_vacia(ruta_lista):  # noqa: F811
    assert llamar("GET", ruta_lista + "/momentos") == (200, {"momentos": []})


# --- Informe ---------------------------------------------------------------------------


def texto_del(contenido):
    doc = Document(io.BytesIO(contenido))
    tablas = [[c.text for c in f.cells] for t in doc.tables for f in t.rows]
    return "\n".join(p.text for p in doc.paragraphs), tablas


def test_informe_se_descarga_con_todo_y_las_notas_aparte(ruta_lista):  # noqa: F811
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    repositorio.guardar_hablantes(audiencia_id, [{"hablante_id": "spk_1", "nombre": "Judith (declarante)"}], {})
    repositorio.guardar_hechos(audiencia_id, [
        {"hecho_id": "h_0001", "inicio_seg": 3725, "fin_seg": 3730, "hablante_id": "spk_1",
         "tipo": "afirmacion", "texto": "Dice que denunció.", "cita": "yo denuncié"}])
    repositorio.guardar_diferencias(audiencia_id, [DIFERENCIA])
    repositorio.guardar_ficha(audiencia_id, FICHA)
    repositorio.guardar_momentos(audiencia_id, [{"momento_id": "m_0001", **correr([NO_CONTESTA])[0]["momentos"][0]}])
    llamar("POST", ruta_lista + "/notas", {"texto": "Pedir copia\x00\x0b <b>", "inicio_seg": 985})

    http, r = llamar("POST", ruta_lista + "/informe", {"preparado_por": " Ana  Pérez "})
    assert http == 200 and r["nombre"] == "informe.docx"
    respuesta = urllib.request.urlopen(r["url"])
    assert 'filename="informe.docx"' in respuesta.headers["Content-Disposition"]
    texto, tablas = texto_del(respuesta.read())
    assert "Preparado por: Ana Pérez" in texto
    assert any("inteligencia artificial" in f[0] for f in tablas)
    assert ["01:02:05", "Judith (declarante)", "Afirmación. Dice que denunció.\n«yo denuncié»"] in tablas
    assert "Documento: sentencia.pdf, página 14" in texto
    assert "No interpretan" in texto and "«No, no contesto.»" in texto
    antes, despues = texto.split("Notas del abogado")
    assert "Pedir copia" not in antes and "no comprobadas por el sistema" in despues
    assert "00:16:25 · Pedir copia <b>" in despues
    assert ["Modelo de IA", "no medido"] in tablas and ["Costo estimado total", "no medido"] in tablas


def test_informe_vacio_y_rechazos(ruta_lista, solicitud):  # noqa: F811
    http, r = llamar("POST", ruta_lista + "/informe")  # sin cuerpo
    texto, _ = texto_del(urllib.request.urlopen(r["url"]).read())
    assert http == 200 and "Preparado por" not in texto and "No se calcularon" in texto
    for malo in ({"preparado_por": "x" * 101}, {"preparado_por": 3}, []):
        assert llamar("POST", ruta_lista + "/informe", malo)[0] == 400
    sin_procesar = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    assert llamar("POST", f"/audiencias/{sin_procesar}/informe", {})[0] == 409


def test_ficha_tecnica_calcula_el_costo_solo_si_se_midio():
    meta = {"creada_en": "2026-12-13T05:42:01Z", "duracion_seg": 600, "medicion": {
        "modelos": ["claude-sonnet-5-5"], "tokens_entrada": 1_000_000, "tokens_salida": 100_000,
        "sin_medir": 1, "analisis_seg": 59, "total_seg": 300}}
    datos = dict(informe.datos_tecnicos(meta))
    assert datos["Costo estimado total"] == "3.24 USD"  # 0.24 de audio + 2 de entrada + 1 de salida
    assert datos["Tokens de entrada"] == "1.000.000 (sin las llamadas que no respondieron: 1)"
    assert datos["Tiempo de proceso, con la transcripción"] == "5 min 0 s"
    meta["medicion"]["modelos"] = ["modelo-sin-precio"]
    assert dict(informe.datos_tecnicos(meta))["Costo estimado del modelo de IA"] == "no medido"
    assert precios.costo_modelo(None) is None


def test_la_medicion_suma_desde_varias_llamadas():
    medicion.empezar()
    medicion.anotar("a", 10, 1)
    medicion.anotar("a", 5, 2)
    medicion.anotar_sin_medir()
    assert medicion.leer() == {"modelos": ["a"], "llamadas": 2, "sin_medir": 1,
                               "tokens_entrada": 15, "tokens_salida": 3}
    medicion.empezar()
    assert medicion.leer()["tokens_entrada"] == 0
