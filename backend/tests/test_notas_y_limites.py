from concurrent.futures import ThreadPoolExecutor

import pytest
from test_api import llamar, ruta_lista, solicitud, subir  # noqa: F401 (monta el entorno)

from entradas import api
from logica import notas
from servicios import buscador, limites, modelo, repositorio, voz


@pytest.mark.parametrize("mensaje, texto", [
    ("Anota en el informe que hay que pedir copia del expediente.", "hay que pedir copia del expediente."),
    ("coloca en el informe: Revisar  el minuto 12", "Revisar  el minuto 12"),
    ("Por favor, agrega una nota que diga que falta el acta", "falta el acta"),
    ("¿Puedes anotar en el informe que el Estado dio otra fecha?", "el Estado dio otra fecha"),
    ("Puedes anotar en el informe que el Estado dio otra fecha?", "el Estado dio otra fecha"),
    ("pon en las notas que ¿quién firmó el acta?", "¿quién firmó el acta?"),
    ("Anota que la testigo miente", "la testigo miente"),  # fiel, aunque sea una valoración
    ("Anota eso en el informe", ""),
    ("Anota en el informe", ""),
])
def test_orden_de_anotar_deja_el_texto_tal_cual(mensaje, texto):
    assert notas.separar_orden(mensaje) == texto


@pytest.mark.parametrize("mensaje", [
    "¿Qué dice el informe de la Fiscalía?", "¿Hay notas sobre las amenazas?",
    "¿Quién anotó las placas de la moto?", "¿Anota la secretaria los nombres?",
    "Anota la secretaria los nombres?", "¿Qué se anota en el informe?",
    "Agrega más detalle sobre las amenazas", "Haz un resumen", "Ponme en contexto",
    "¿Puede el Estado incluir en el informe esa prueba?",
    "La testigo dijo: anota en el informe que X", "Deja claro quién la amenazó",
])
def test_una_pregunta_normal_no_es_una_orden(mensaje):
    assert notas.separar_orden(mensaje) is None


def test_notas_crear_listar_y_borrar(ruta_lista):  # noqa: F811
    ruta = ruta_lista + "/notas"
    assert llamar("GET", ruta) == (200, {"notas": []})
    http, primera = llamar("POST", ruta, {"texto": " Pedir copia. ", "inicio_seg": 985})
    assert http == 201 and set(primera) == {"nota_id", "texto", "inicio_seg", "creada_en"}
    assert (primera["nota_id"], primera["texto"], primera["inicio_seg"]) == ("n_0001", "Pedir copia.", 985)
    segunda = llamar("POST", ruta, {"texto": "Otra"})[1]
    assert (segunda["nota_id"], segunda["inicio_seg"]) == ("n_0002", None)
    assert llamar("GET", ruta)[1]["notas"] == [primera, segunda]
    assert llamar("POST", ruta + "/n_0002/borrar") == (200, {"nota_id": "n_0002"})
    assert llamar("POST", ruta + "/n_0002/borrar")[0] == 404
    assert llamar("POST", ruta, {"texto": "Tercera"})[1]["nota_id"] == "n_0003"  # no se reutiliza
    for mala in ({}, {"texto": " "}, {"texto": "x" * 1001}, {"texto": "x", "inicio_seg": -1},
                 {"texto": "x", "inicio_seg": True}, {"texto": "x", "inicio_seg": 1.5}):
        assert llamar("POST", ruta, mala)[0] == 400
    assert llamar("GET", "/audiencias/nada/notas")[0] == 404
    assert llamar("POST", "/audiencias/nada/notas", {"texto": "x"})[0] == 404


def test_chat_anota_sin_modelo_y_solo_por_orden_de_la_pregunta(ruta_lista, monkeypatch):  # noqa: F811
    monkeypatch.setattr(modelo, "pedir_json", None)  # no debe llamarse
    ruta = ruta_lista + "/preguntas"
    http, r = llamar("POST", ruta, {"pregunta": "Anota en el informe que falta el acta."})
    assert http == 200 and r["citas"] == [] and "falta el acta." in r["respuesta"]
    assert llamar("GET", ruta_lista + "/notas")[1]["notas"] == [r["nota_agregada"]]
    r = llamar("POST", ruta, {"pregunta": "Anota en el informe"})[1]
    assert r == {"respuesta": notas.PIDE_TEXTO, "citas": [], "tipo": "charla", "nota_agregada": None}

    # En el historial no crea nada, y lo anotado tampoco llega al modelo como contexto.
    vistos = []
    monkeypatch.setattr(modelo, "pedir_json", lambda s, m, e, t: vistos.append(m) or {"pregunta": "¿Y?"})
    monkeypatch.setattr(buscador, "buscar", lambda a, p: [])
    r = llamar("POST", ruta, {"pregunta": "¿Qué dice el informe?", "historial": [
        {"pregunta": "Anota en el informe que SECRETO", "respuesta": "Listo: SECRETO"},
        {"pregunta": "¿Quién declaró?", "respuesta": "La hermana."}]})[1]
    assert r["nota_agregada"] is None
    assert len(vistos) == 1 and "SECRETO" not in vistos[0] and "La hermana." in vistos[0]
    assert len(llamar("GET", ruta_lista + "/notas")[1]["notas"]) == 1


def test_el_tope_es_exacto_aunque_lleguen_muchas_a_la_vez(monkeypatch):
    monkeypatch.setitem(limites.TOPES, "prueba", ("LIMITE_PRUEBA", 5))

    def intentar(_):
        try:
            limites.gastar("prueba")
            return True
        except limites.LimiteDeUso:
            return False

    with ThreadPoolExecutor(8) as grupo:
        assert sum(grupo.map(intentar, range(20))) == 5


def test_al_pasar_el_tope_responde_429_sin_gastar(ruta_lista, solicitud, monkeypatch):  # noqa: F811
    for variable in ("LIMITE_PREGUNTAS", "LIMITE_PROCESAMIENTOS", "LIMITE_VOZ"):
        monkeypatch.setenv(variable, "0")
    monkeypatch.setattr(modelo, "pedir_json", None)
    monkeypatch.setattr(voz, "hablar", None)
    monkeypatch.setattr(api, "lanzar_proceso", None)
    creada = llamar("POST", "/audiencias", solicitud)[1]
    subir(creada["subida_video"], b"video")
    ruta = f"/audiencias/{creada['audiencia_id']}"
    for http, r in (llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿Qué dijo?"}),
                    llamar("POST", "/voz/hablar", {"texto": "Hola"}),
                    llamar("POST", ruta + "/procesar")):
        assert (http, r["error"]["codigo"]) == (429, "LIMITE_DE_USO")
    assert llamar("GET", ruta)[1]["estado"] == "creada"  # mañana se puede volver a intentar
    # Anotar no llama al modelo: no gasta ni se bloquea.
    assert llamar("POST", ruta_lista + "/preguntas", {"pregunta": "Anota que falta el acta"})[0] == 200


def test_con_historial_se_cuenta_una_sola_pregunta(ruta_lista, monkeypatch):  # noqa: F811
    gastos = []
    monkeypatch.setattr(limites, "gastar", gastos.append)
    monkeypatch.setattr(modelo, "pedir_json", lambda *a: {"pregunta": "¿Quién?"})
    monkeypatch.setattr(buscador, "buscar", lambda a, p: [])
    llamar("POST", ruta_lista + "/preguntas",
           {"pregunta": "¿Y?", "historial": [{"pregunta": "¿Quién declaró?", "respuesta": "x"}]})
    assert gastos == ["preguntas"]
