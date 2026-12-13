import json
import sys
import urllib.request
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "local"))
import entorno

entorno.iniciar(puerto_s3=0)
import buscador_local
import simulador
from entradas import api
from logica import chat
from servicios import almacen, buscador, modelo, repositorio


def llamar(metodo, ruta, cuerpo=None):
    r = api.handler(
        {
            "rawPath": ruta,
            "requestContext": {"http": {"method": metodo}},
            "body": json.dumps(cuerpo) if cuerpo is not None else None,
        }
    )
    return r["statusCode"], json.loads(r["body"])


def subir(enlace, contenido):
    p = urllib.request.Request(
        enlace["url"], data=contenido, method=enlace["metodo"], headers=enlace["encabezados"]
    )
    assert urllib.request.urlopen(p).status == 200


@pytest.fixture
def solicitud():
    return {
        "titulo": "Prueba",
        "video": {"nombre": "tramo.mp4", "tipo": "video/mp4"},
        "documentos": [{"nombre": "sentencia.pdf"}],
        "desfase_seg": 926,
    }


@pytest.fixture
def lanzados(monkeypatch):
    ids = []
    monkeypatch.setattr(api, "lanzar_proceso", ids.append)
    return ids


def test_flujo_completo(solicitud, lanzados, monkeypatch):
    http, creada = llamar("POST", "/audiencias", solicitud)
    assert http == 201
    assert set(creada) == {"audiencia_id", "subida_video", "subida_documentos"}
    assert set(creada["subida_video"]) == {"url", "metodo", "encabezados"}
    assert set(creada["subida_documentos"][0]) == {"nombre", "url", "metodo", "encabezados"}
    ruta = f"/audiencias/{creada['audiencia_id']}"

    # Sin video no arranca; con video sí, y una sola vez.
    assert llamar("POST", ruta + "/procesar")[0] == 400
    subir(creada["subida_video"], b"video")
    subir(creada["subida_documentos"][0], b"pdf")
    esperado = {"audiencia_id": creada["audiencia_id"], "estado": "transcribiendo"}
    assert llamar("POST", ruta + "/procesar") == (202, esperado)
    assert llamar("POST", ruta + "/procesar") == (202, esperado)
    assert lanzados == [creada["audiencia_id"]]

    for recurso in ("/hechos", "/turnos"):
        http, error = llamar("GET", ruta + recurso)
        assert (http, error["error"]["codigo"]) == (409, "NO_LISTA")
    assert llamar("GET", ruta)[1]["totales"] is None

    monkeypatch.setattr(simulador, "duracion_video", lambda clave: 2062)
    simulador.recorrer(creada["audiencia_id"], pausa=0)

    http, detalle = llamar("GET", ruta)
    assert http == 200
    assert set(detalle) == {
        "audiencia_id", "titulo", "estado", "mensaje_error", "creada_en", "duracion_seg",
        "desfase_seg", "video_url", "hablantes", "documentos", "totales",
    }
    assert (detalle["estado"], detalle["duracion_seg"], detalle["desfase_seg"]) == ("lista", 2062, 926)
    assert detalle["totales"] == {"hechos": 24, "diferencias": 0}
    assert urllib.request.urlopen(detalle["video_url"]).read() == b"video"

    hechos = llamar("GET", ruta + "/hechos")[1]["hechos"]
    assert set(hechos[0]) == {
        "hecho_id", "inicio_seg", "fin_seg", "hablante_id", "tipo", "texto", "cita",
    }
    tiempos = [h["inicio_seg"] for h in hechos]
    assert tiempos == sorted(tiempos) and all(type(t) is int for t in tiempos)

    # Los turnos simulados coinciden con los hechos.
    http, r = llamar("GET", ruta + "/turnos")
    assert (http, set(r)) == (200, {"turnos"})
    comunes = ("inicio_seg", "fin_seg", "hablante_id")
    assert [[t[c] for c in comunes] for t in r["turnos"]] == [[h[c] for c in comunes] for h in hechos]
    assert all(t["texto"].startswith("[Simulado] ") for t in r["turnos"])

    # META y LISTA cuentan lo mismo.
    filas = llamar("GET", "/audiencias")[1]["audiencias"]
    fila = next(f for f in filas if f["audiencia_id"] == creada["audiencia_id"])
    assert set(fila) == {"audiencia_id", "titulo", "estado", "creada_en"}
    assert fila["estado"] == "lista"


@pytest.mark.parametrize(
    "cambio",
    [
        {"titulo": " "},
        {"video": None},
        {"video": {"nombre": "../x.mp4", "tipo": "video/mp4"}},
        {"video": {"nombre": "x.txt", "tipo": "text/plain"}},
        {"documentos": "a.pdf"},
        {"documentos": [{"nombre": "a.pdf"}, {"nombre": "a.pdf"}]},
        {"desfase_seg": -1},
        {"desfase_seg": "926"},
    ],
)
def test_solicitud_invalida(solicitud, cambio):
    http, r = llamar("POST", "/audiencias", {**solicitud, **cambio})
    assert (http, r["error"]["codigo"]) == (400, "SOLICITUD_INVALIDA")


def test_no_encontrada():
    for ruta in ("/audiencias/nada", "/audiencias/nada/hechos", "/audiencias/nada/turnos", "/otra"):
        http, r = llamar("GET", ruta)
        assert (http, r["error"]["codigo"]) == (404, "NO_ENCONTRADA")


def test_archivo_que_no_es_video(solicitud, lanzados):
    creada = llamar("POST", "/audiencias", solicitud)[1]
    subir(creada["subida_video"], b"esto no es un video")
    ruta = f"/audiencias/{creada['audiencia_id']}"
    llamar("POST", ruta + "/procesar")
    simulador.recorrer(creada["audiencia_id"], pausa=0)
    detalle = llamar("GET", ruta)[1]
    assert detalle["estado"] == "error"
    assert "no es un video" in detalle["mensaje_error"]


@pytest.fixture
def ruta_lista(solicitud):
    """Audiencia en estado `lista`, sin hechos ni turnos guardados."""
    audiencia_id = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    repositorio.cambiar_estado(repositorio.leer_meta(audiencia_id), "lista")
    return f"/audiencias/{audiencia_id}"


def test_turnos_forma_y_orden(ruta_lista):
    primero = {"inicio_seg": 3, "fin_seg": 9, "hablante_id": None, "texto": "Sí, señor."}
    segundo = {"inicio_seg": 312, "fin_seg": 326, "hablante_id": "spk_1", "texto": "yo fui"}
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    almacen.guardar_turnos(audiencia_id, [{**segundo, "interno": 1}, primero])
    assert llamar("GET", ruta_lista + "/turnos") == (200, {"turnos": [primero, segundo]})


def test_lista_sin_archivo_de_turnos(ruta_lista):
    assert llamar("GET", ruta_lista + "/turnos") == (200, {"turnos": []})


def test_otros_errores_de_s3_no_se_ocultan(ruta_lista, monkeypatch):
    monkeypatch.setattr(almacen, "BUCKET", "no-existe")
    http, r = llamar("GET", ruta_lista + "/turnos")
    assert (http, r["error"]["codigo"]) == (500, "ERROR_INTERNO")


# --- Chat -----------------------------------------------------------------


def pdf_de_prueba(*paginas):
    """PDF mínimo, sin tabla de referencias: pdfium la reconstruye."""
    n = len(paginas)
    hijos = " ".join(f"{10 + i} 0 R" for i in range(n))
    objetos = [
        "1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj",
        f"2 0 obj <</Type/Pages/Count {n}/Kids[{hijos}]>> endobj",
        "3 0 obj <</Type/Font/Subtype/Type1/BaseFont/Helvetica>> endobj",
    ]
    for i, texto in enumerate(paginas):
        dibujo = f"BT /F1 12 Tf 50 700 Td ({texto}) Tj ET"
        objetos += [
            f"{10 + i} 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]"
            f"/Resources<</Font<</F1 3 0 R>>>>/Contents {50 + i} 0 R>> endobj",
            f"{50 + i} 0 obj <</Length {len(dibujo)}>> stream\n{dibujo}\nendstream endobj",
        ]
    return ("%PDF-1.4\n" + "\n".join(objetos) + "\ntrailer <</Root 1 0 R>>").encode()


def test_preguntar(solicitud, monkeypatch):
    creada = llamar("POST", "/audiencias", solicitud)[1]
    audiencia_id = creada["audiencia_id"]
    subir(
        creada["subida_documentos"][0],
        pdf_de_prueba("Antecedentes del caso", "El informe confirma las amenazas"),
    )
    almacen.guardar_turnos(audiencia_id, [
        {"inicio_seg": 5, "fin_seg": 9, "hablante_id": None, "texto": "Buenos días a todos."},
        {"inicio_seg": 12, "fin_seg": 20, "hablante_id": None, "texto": "Recibí amenazas en mayo."},
    ])
    repositorio.cambiar_estado(repositorio.leer_meta(audiencia_id), "lista")

    def modelo_falso(sistema, mensaje, esquema, segundos):
        assert 0 < segundos < 25
        return {
            "suficiente": True,
            "respuesta": "La declarante dice que fue en mayo [1]. El documento lo confirma [2].",
            "citas": [
                {"numero": 1, "fragmento": 1, "texto": "recibi amenazas en mayo"},
                {"numero": 2, "fragmento": 2, "texto": "confirma las amenazas"},
            ],
        }

    monkeypatch.setattr(buscador, "buscar", buscador_local.buscar)
    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    ruta = f"/audiencias/{audiencia_id}/preguntas"
    assert llamar("POST", ruta, {"pregunta": "¿Hubo amenazas?"}) == (200, {
        "respuesta": "La declarante dice que fue en mayo [1]. El documento lo confirma [2].",
        "citas": [
            {"numero": 1, "fuente": "video", "inicio_seg": 12,
             "texto": "Recibí amenazas en mayo", "documento": None, "pagina": None},
            {"numero": 2, "fuente": "documento", "inicio_seg": None,
             "texto": "confirma las amenazas", "documento": "sentencia.pdf", "pagina": 2},
        ],
    })
    # Nada en común con el material: ni siquiera se llama al modelo.
    monkeypatch.setattr(modelo, "pedir_json", None)
    assert llamar("POST", ruta, {"pregunta": "¿Y el helicóptero?"}) == (
        200, {"respuesta": chat.SIN_INFORMACION, "citas": []}
    )


def test_preguntar_rechaza(solicitud, ruta_lista):
    pregunta = {"pregunta": "¿Qué dijo?"}
    http, r = llamar("POST", "/audiencias/nada/preguntas", pregunta)
    assert (http, r["error"]["codigo"]) == (404, "NO_ENCONTRADA")
    sin_procesar = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    http, r = llamar("POST", f"/audiencias/{sin_procesar}/preguntas", pregunta)
    assert (http, r["error"]["codigo"]) == (409, "NO_LISTA")
    http, r = llamar("POST", ruta_lista + "/preguntas", {"pregunta": "  "})
    assert (http, r["error"]["codigo"]) == (400, "SOLICITUD_INVALIDA")


def test_preguntar_sin_knowledge_base(ruta_lista, capsys):
    http, r = llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿Qué dijo?"})
    assert (http, r["error"]["codigo"]) == (500, "ERROR_INTERNO")
    assert "Falta configurar la Knowledge Base" in capsys.readouterr().out


# --- Enfoque (ruta 10) --------------------------------------------------------


def test_enfoque_se_calcula_una_vez_y_se_guarda(ruta_lista, monkeypatch):
    llamadas = []

    def modelo_falso(sistema, mensaje, esquema, segundos):
        llamadas.append(mensaje)
        return {"area": "penal", "area_nombre": "Penal",
                "preguntas": ["¿Qué pasó?", "¿Quién declaró?", "¿Dónde ocurrió?", "¿Cuándo?"]}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    monkeypatch.setattr(buscador, "primeras_paginas", lambda audiencia_id: [])
    esperado = {"area": "penal", "area_nombre": "Penal",
                "preguntas_sugeridas": ["¿Qué pasó?", "¿Quién declaró?", "¿Dónde ocurrió?", "¿Cuándo?"]}
    assert llamar("GET", ruta_lista + "/enfoque") == (200, esperado)
    assert llamar("GET", ruta_lista + "/enfoque") == (200, esperado)
    assert len(llamadas) == 1
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    assert repositorio.leer_meta(audiencia_id)["enfoque"] == esperado


def test_enfoque_rechaza(solicitud):
    http, r = llamar("GET", "/audiencias/nada/enfoque")
    assert (http, r["error"]["codigo"]) == (404, "NO_ENCONTRADA")
    sin_procesar = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    http, r = llamar("GET", f"/audiencias/{sin_procesar}/enfoque")
    assert (http, r["error"]["codigo"]) == (409, "NO_LISTA")
