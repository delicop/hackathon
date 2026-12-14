import json
import sys
import urllib.request
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "local"))
import entorno

entorno.iniciar(puerto_s3=0)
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
        "tipo": "material", "nota_agregada": None,
    })
    # El texto del PDF quedó guardado en S3 para las siguientes búsquedas.
    clave = f"indice/{audiencia_id}/sentencia.pdf.paginas.json"
    assert almacen.leer_json(clave) == ["Antecedentes del caso", "El informe confirma las amenazas"]
    # Nada en común con el material: ni siquiera se llama al modelo.
    monkeypatch.setattr(modelo, "pedir_json", None)
    assert llamar("POST", ruta, {"pregunta": "¿Y el helicóptero?"}) == (
        200, {"respuesta": chat.SIN_INFORMACION, "citas": [], "tipo": "sin_informacion", "nota_agregada": None}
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


def test_preguntar_sin_material(ruta_lista, monkeypatch):
    monkeypatch.setattr(modelo, "pedir_json", None)  # no debe llamarse
    assert llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿Qué dijo?"}) == (
        200, {"respuesta": chat.SIN_INFORMACION, "citas": [], "tipo": "sin_informacion", "nota_agregada": None}
    )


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



# --- Flujo en AWS: iniciar y procesar (Transcribe y el modelo, falsos) --------------

import entradas.iniciar
import entradas.procesar
from servicios import modelo_anthropic, transcriptor


def crudo_de_transcribe(*frases):
    """Forma real de Transcribe: una palabra por segundo, cada frase de un hablante."""
    items, t = [], 0.0
    for hablante, frase in frases:
        for palabra in frase.split():
            items.append({"type": "pronunciation", "start_time": f"{t:.2f}",
                          "end_time": f"{t + 0.8:.2f}", "speaker_label": hablante,
                          "alternatives": [{"confidence": "0.99", "content": palabra}]})
            t += 1
        items.append({"type": "punctuation", "alternatives": [{"confidence": "0.0", "content": "."}]})
        t += 2
    return {"jobName": "x", "status": "COMPLETED", "results": {"items": items}}


def aviso(audiencia_id, estado="COMPLETED"):
    return {"source": "aws.transcribe", "detail-type": "Transcribe Job State Change",
            "detail": {"TranscriptionJobName": audiencia_id, "TranscriptionJobStatus": estado}}


@pytest.fixture
def transcribiendo(solicitud, lanzados):
    creada = llamar("POST", "/audiencias", solicitud)[1]
    subir(creada["subida_video"], b"video")
    subir(creada["subida_documentos"][0], pdf_de_prueba("Sentencia sobre amenazas"))
    audiencia_id = creada["audiencia_id"]
    assert llamar("POST", f"/audiencias/{audiencia_id}/procesar")[0] == 202
    return audiencia_id


def test_iniciar_lanza_transcribe_y_si_falla_queda_en_error(transcribiendo, monkeypatch):
    pedidos = []
    monkeypatch.setattr(transcriptor, "iniciar", lambda *a: pedidos.append(a))
    entradas.iniciar.handler({"audiencia_id": transcribiendo})
    meta = repositorio.leer_meta(transcribiendo)
    assert pedidos == [(transcribiendo, meta["video_key"])]

    def falla(*a):
        raise RuntimeError("sin permiso")

    monkeypatch.setattr(transcriptor, "iniciar", falla)
    entradas.iniciar.handler({"audiencia_id": transcribiendo})
    meta = repositorio.leer_meta(transcribiendo)
    assert (meta["estado"], meta["mensaje_error"]) == ("error", "No se pudo iniciar la transcripción del video")


def test_si_no_se_puede_lanzar_el_proceso_queda_en_error(solicitud, monkeypatch):
    creada = llamar("POST", "/audiencias", solicitud)[1]
    subir(creada["subida_video"], b"video")

    def falla(audiencia_id):
        raise RuntimeError("lambda caída")

    monkeypatch.setattr(api, "lanzar_proceso", falla)
    ruta = f"/audiencias/{creada['audiencia_id']}"
    assert llamar("POST", ruta + "/procesar")[1]["error"]["codigo"] == "ERROR_INTERNO"
    detalle = llamar("GET", ruta)[1]
    assert (detalle["estado"], detalle["mensaje_error"]) == ("error", "No se pudo iniciar el procesamiento")


def test_procesar_deja_la_audiencia_lista(transcribiendo, monkeypatch):
    almacen.guardar_json(almacen.clave_crudo(transcribiendo), crudo_de_transcribe(
        ("spk_0", "¿Recibió usted amenazas?"),
        ("spk_1", "Sí recibí llamadas después del entierro"),
    ))

    def modelo_falso(sistema, mensaje, esquema, segundos):
        if "hechos" in esquema["properties"]:
            return {"hechos": [{"tipo": "hecho", "texto": "La declarante dice que recibió llamadas.",
                                "cita": "recibí llamadas después del entierro"}]}
        return {"area": "penal", "area_nombre": "Penal", "preguntas": ["¿Qué amenazas hubo?"]}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    entradas.procesar.handler(aviso(transcribiendo))
    entradas.procesar.handler(aviso(transcribiendo))  # el aviso repetido no hace nada

    ruta = f"/audiencias/{transcribiendo}"
    detalle = llamar("GET", ruta)[1]
    assert (detalle["estado"], detalle["duracion_seg"]) == ("lista", 10)
    assert [h["hablante_id"] for h in detalle["hablantes"]] == ["spk_0", "spk_1"]
    assert detalle["totales"] == {"hechos": 1, "diferencias": 0}
    (hecho,) = llamar("GET", ruta + "/hechos")[1]["hechos"]
    assert (hecho["inicio_seg"], hecho["hablante_id"]) == (6, "spk_1")  # la cita empieza en la segunda palabra
    assert [t["hablante_id"] for t in llamar("GET", ruta + "/turnos")[1]["turnos"]] == ["spk_0", "spk_1"]
    assert llamar("GET", ruta + "/enfoque")[1]["area"] == "penal"
    clave = f"indice/{transcribiendo}/sentencia.pdf.paginas.json"
    assert almacen.leer_json(clave) == ["Sentencia sobre amenazas"]


def test_procesar_con_transcribe_fallido_o_falla_interna(transcribiendo, monkeypatch, solicitud, lanzados):
    monkeypatch.setattr(transcriptor, "motivo_de_falla", lambda a: "formato no soportado")
    entradas.procesar.handler(aviso(transcribiendo, "FAILED"))
    meta = repositorio.leer_meta(transcribiendo)
    assert meta["estado"] == "error" and "video con audio" in meta["mensaje_error"]

    otra = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    repositorio.cambiar_estado(repositorio.leer_meta(otra), "transcribiendo")
    entradas.procesar.handler(aviso(otra))  # no hay crudo.json
    assert repositorio.leer_meta(otra)["mensaje_error"] == "Falló el procesamiento de la audiencia"

    entradas.procesar.handler(aviso("carvajal-tramo-1"))  # trabajos ajenos se ignoran


def test_modelo_elige_proveedor_y_lee_la_clave_del_secreto(monkeypatch):
    import boto3

    boto3.client("secretsmanager", region_name="us-east-1").create_secret(
        Name="prueba/clave", SecretString="sk-del-secreto\n"
    )
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setenv("SECRETO_ANTHROPIC", "prueba/clave")
    assert modelo_anthropic.leer_clave() == "sk-del-secreto"

    usados = []
    monkeypatch.setattr(modelo_anthropic, "pedir_json", lambda *a: usados.append("anthropic"))
    monkeypatch.setattr(modelo, "_pedir_bedrock", lambda *a: usados.append("bedrock"))
    for proveedor in ("anthropic", "bedrock"):
        monkeypatch.setenv("MODELO_PROVEEDOR", proveedor)
        modelo.pedir_json("s", "m", {}, 10)
    assert usados == ["anthropic", "bedrock"]
    monkeypatch.setenv("MODELO_PROVEEDOR", "otro")
    with pytest.raises(RuntimeError, match="bedrock o anthropic"):
        modelo.pedir_json("s", "m", {}, 10)


# --- Ruta 6: diferencias ---------------------------------------------------------------

from logica import diferencias as logica_diferencias

DIFERENCIA = {
    "diferencia_id": "d_0001", "hecho_id": "h_0007", "inicio_seg": 312, "hablante_id": "spk_1",
    "resultado": "difiere", "dicho_en_audiencia": "Presentó la denuncia el mismo día.",
    "dice_el_documento": 'El documento dice: "la denuncia se presentó días después"',
    "documento": "sentencia.pdf", "pagina": 14, "explicacion": "Las fechas de la denuncia no coinciden.",
}


def test_diferencias_forma_orden_y_totales(ruta_lista, solicitud):
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    segunda = {**DIFERENCIA, "diferencia_id": "d_0002", "inicio_seg": 5, "resultado": "no_aparece",
               "pagina": None}
    repositorio.guardar_diferencias(audiencia_id, [DIFERENCIA, segunda])
    assert llamar("GET", ruta_lista + "/diferencias") == (200, {"diferencias": [segunda, DIFERENCIA]})
    assert llamar("GET", ruta_lista)[1]["totales"] == {"hechos": 0, "diferencias": 2}
    # Calcular de nuevo reemplaza, no acumula.
    repositorio.guardar_diferencias(audiencia_id, [DIFERENCIA])
    assert llamar("GET", ruta_lista + "/diferencias")[1]["diferencias"] == [DIFERENCIA]
    repositorio.guardar_diferencias(audiencia_id, [])
    assert llamar("GET", ruta_lista + "/diferencias") == (200, {"diferencias": []})

    assert llamar("GET", "/audiencias/nada/diferencias")[0] == 404
    sin_procesar = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    http, r = llamar("GET", f"/audiencias/{sin_procesar}/diferencias")
    assert (http, r["error"]["codigo"]) == (409, "NO_LISTA")


def test_procesar_calcula_diferencias_y_si_fallan_igual_queda_lista(transcribiendo, monkeypatch, solicitud, lanzados):
    almacen.guardar_json(almacen.clave_crudo(transcribiendo), crudo_de_transcribe(
        ("spk_0", "¿Cuándo lo amenazaron?"),
        ("spk_1", "Las amenazas empezaron en mayo de 2001"),
    ))

    def modelo_falso(sistema, mensaje, esquema, segundos):
        propiedades = esquema["properties"]
        if "hechos" in propiedades:
            return {"hechos": [{"tipo": "afirmacion", "texto": "La declarante dice que las amenazas empezaron en mayo de 2001.",
                                "cita": "Las amenazas empezaron en mayo de 2001"}]}
        if "resultado" in propiedades:
            assert "Sentencia sobre amenazas" in mensaje
            return {"resultado": "no_lo_menciona", "fragmento": 0, "cita_documento": "",
                    "quien_lo_sostiene": "el_documento", "atribucion": "", "punto": "otro",
                    "explicacion": "", "dato_clave": "mayo de 2001"}
        return {"area": "penal", "area_nombre": "Penal", "preguntas": ["¿Qué amenazas hubo?"]}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    entradas.procesar.handler(aviso(transcribiendo))
    ruta = f"/audiencias/{transcribiendo}"
    detalle = llamar("GET", ruta)[1]
    assert (detalle["estado"], detalle["totales"]) == ("lista", {"hechos": 1, "diferencias": 1})
    (d,) = llamar("GET", ruta + "/diferencias")[1]["diferencias"]
    assert (d["resultado"], d["hecho_id"], d["documento"], d["pagina"]) == (
        "no_aparece", "h_0001", "sentencia.pdf", None)

    # Si el cálculo de diferencias se cae, la audiencia igual queda lista y sin diferencias.
    otra = llamar("POST", "/audiencias", solicitud)[1]
    subir(otra["subida_video"], b"video")
    subir(otra["subida_documentos"][0], pdf_de_prueba("Sentencia sobre amenazas"))
    otra = otra["audiencia_id"]
    assert llamar("POST", f"/audiencias/{otra}/procesar")[0] == 202
    almacen.guardar_json(almacen.clave_crudo(otra), crudo_de_transcribe(("spk_1", "Las amenazas empezaron en mayo de 2001")))

    def se_cae(*a, **k):
        raise ValueError("falla inesperada")

    monkeypatch.setattr(logica_diferencias, "calcular", se_cae)
    entradas.procesar.handler(aviso(otra))
    detalle = llamar("GET", f"/audiencias/{otra}")[1]
    assert (detalle["estado"], detalle["totales"]["diferencias"]) == ("lista", 0)
    assert llamar("GET", f"/audiencias/{otra}/diferencias") == (200, {"diferencias": []})


def test_recalcular_diferencias_sin_transcribir(ruta_lista, monkeypatch):
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    monkeypatch.setattr(logica_diferencias, "calcular",
                        lambda h, p, m, **k: {"diferencias": [DIFERENCIA], "revisados": 3, "descartados": {}})
    r = entradas.procesar.handler({"recalcular_diferencias": audiencia_id})
    assert r == {"diferencias": {"total": 1, "revisados": 3, "descartados": {}}}
    assert llamar("GET", ruta_lista + "/diferencias")[1]["diferencias"] == [DIFERENCIA]
    assert "error" in entradas.procesar.handler({"recalcular_diferencias": "nada"})


def test_procesar_pone_nombres_y_los_hechos_ven_el_rol(transcribiendo, monkeypatch):
    almacen.guardar_json(almacen.clave_crudo(transcribiendo), crudo_de_transcribe(
        ("spk_0", "Llamamos a declarar a Judith Carvajal"),
        ("spk_1", "Recibí llamadas después del entierro"),
    ))
    mensajes_de_hechos = []

    def modelo_falso(sistema, mensaje, esquema, segundos):
        propiedades = esquema["properties"]
        if "hablantes" in propiedades:
            return {"hablantes": [
                {"hablante_id": "spk_0", "nombre": "", "rol": "presidencia", "cita": "Llamamos a declarar"},
                {"hablante_id": "spk_1", "nombre": "Judith Carvajal", "rol": "declarante",
                 "cita": "a declarar a Judith Carvajal"},
            ]}
        if "hechos" in propiedades:
            mensajes_de_hechos.append(mensaje)
            return {"hechos": []}
        if "resultado" in propiedades:
            raise AssertionError("sin hechos no hay diferencias que revisar")
        return {"area": "penal", "area_nombre": "Penal", "preguntas": ["¿Qué pasó?"]}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    entradas.procesar.handler(aviso(transcribiendo))
    detalle = llamar("GET", f"/audiencias/{transcribiendo}")[1]
    assert detalle["estado"] == "lista"
    assert detalle["hablantes"] == [{"hablante_id": "spk_0", "nombre": "Presidencia"},
                                    {"hablante_id": "spk_1", "nombre": "Judith Carvajal (declarante)"}]
    assert "spk_1 (declarante): Recibí" in mensajes_de_hechos[0]

    # Recalcular sin transcribir: si falla el modelo de hablantes, quedan los nombres guardados
    # y los hechos se extraen con los roles guardados.
    def falla_hablantes(sistema, mensaje, esquema, segundos):
        if "hablantes" in esquema["properties"]:
            raise TimeoutError("lento")
        return modelo_falso(sistema, mensaje, esquema, segundos)

    monkeypatch.setattr(modelo, "pedir_json", falla_hablantes)
    r = entradas.procesar.handler({"recalcular": transcribiendo, "pasos": ["hablantes", "hechos"]})
    assert "spk_1 (declarante): Recibí" in mensajes_de_hechos[-1]
    assert r["hechos"] == {"total": 0, "descartados": {}}
    assert r["hablantes"][1]["nombre"] == "Judith Carvajal (declarante)"
    assert "error" in entradas.procesar.handler({"recalcular": transcribiendo, "pasos": ["otro"]})


# --- Rutas 11, 12, 13 y chat con historial ---------------------------------------------

import base64
import io
import wave

from servicios import voz

FICHA = {
    "resumen": "Declara la hermana [1].",
    "personas": [{"nombre": "Judith Carvajal", "papel": "declarante"}],
    "citas": [{"numero": 1, "fuente": "video", "inicio_seg": 12, "texto": "Recibí amenazas en mayo",
               "documento": None, "pagina": None}],
}


def test_resumen_vacio_y_guardado(ruta_lista, solicitud):
    assert llamar("GET", ruta_lista + "/resumen") == (200, {"resumen": "", "personas": [], "citas": []})
    repositorio.guardar_ficha(ruta_lista.rsplit("/", 1)[1], FICHA)
    assert llamar("GET", ruta_lista + "/resumen") == (200, FICHA)
    sin_procesar = llamar("POST", "/audiencias", solicitud)[1]["audiencia_id"]
    assert llamar("GET", f"/audiencias/{sin_procesar}/resumen")[1]["error"]["codigo"] == "NO_LISTA"


def test_hablar_devuelve_mp3_en_base64(monkeypatch):
    leidos = []
    monkeypatch.setattr(voz, "hablar", lambda texto, voz: leidos.append((texto, voz)) or b"ID3mp3")
    assert llamar("POST", "/voz/hablar", {"texto": "Hola [1]."}) == (
        200, {"audio_base64": base64.b64encode(b"ID3mp3").decode(), "formato": "mp3"})
    assert llamar("POST", "/voz/hablar", {"texto": "Hola", "voz": "andres"})[0] == 200
    assert leidos == [("Hola [1].", "mia"), ("Hola", "andres")]
    for mala in ("Mia", "pedro", 3, ["mia"]):
        http, r = llamar("POST", "/voz/hablar", {"texto": "Hola", "voz": mala})
        assert (http, r["error"]["codigo"]) == (400, "SOLICITUD_INVALIDA")
    assert llamar("POST", "/voz/hablar", {"texto": "x" * 1501})[0] == 400
    assert voz.limpiar_para_leer('Dice “sigan investigando” [1][2].  Fin [3]') == "Dice sigan investigando. Fin"


def test_escuchar_prepara_el_audio_y_devuelve_texto(monkeypatch):
    recibidos = []
    monkeypatch.setattr(voz, "escuchar", lambda c, hz, a: recibidos.append((c, hz, len(a))) or "¿Hubo amenazas?")
    salida = io.BytesIO()
    with wave.open(salida, "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(16000), w.writeframes(b"\0\0" * 16000)
    clip = base64.b64encode(salida.getvalue()).decode()
    assert llamar("POST", "/voz/escuchar", {"audio_base64": clip, "formato": "wav"}) == (
        200, {"texto": "¿Hubo amenazas?"})
    assert recibidos == [("pcm", 16000, 32000)]
    http, r = llamar("POST", "/voz/escuchar", {"audio_base64": clip, "formato": "webm"})
    assert (http, r["error"]["codigo"]) == (400, "SOLICITUD_INVALIDA") and "WebM" in r["error"]["mensaje"]


def test_preguntar_con_historial_reescribe_y_busca_con_la_pregunta_sola(ruta_lista, monkeypatch):
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    almacen.guardar_turnos(audiencia_id, [
        {"inicio_seg": 12, "fin_seg": 20, "hablante_id": "spk_1", "texto": "Recibí amenazas en mayo"},
        {"inicio_seg": 300, "fin_seg": 310, "hablante_id": "spk_1", "texto": "Gloria estaba con mi mamá"},
    ])
    repositorio.guardar_ficha(audiencia_id, FICHA)
    buscadas, mensajes = [], []
    original = buscador.buscar
    monkeypatch.setattr(buscador, "buscar", lambda a, p: buscadas.append(p) or original(a, p))

    def modelo_falso(sistema, mensaje, esquema, segundos):
        mensajes.append(mensaje)
        if list(esquema["properties"]) == ["pregunta"]:
            assert "¿Hubo amenazas?" in mensaje and "Declara la hermana" in mensaje and "[1]" not in mensaje
            return {"pregunta": "¿Con quién estaba Gloria?"}
        assert "No es fuente; no se cita" in mensaje and "tal como la hizo la persona: ¿Y con quién estaba?" in mensaje
        return {"suficiente": True, "tipo_pregunta": "informativa", "respuesta": "Estaba con su mamá [1].",
                "citas": [{"numero": 1, "fragmento": 1, "texto": "Gloria estaba con mi mamá"}], "falta": ""}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    http, r = llamar("POST", ruta_lista + "/preguntas", {
        "pregunta": "¿Y con quién estaba?",
        "historial": [{"pregunta": "¿Hubo amenazas?", "respuesta": "Sí, en mayo [1]."}],
    })
    assert (http, r["citas"][0]["inicio_seg"]) == (200, 300)
    assert buscadas == ["¿Con quién estaba Gloria?"]
    assert llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿Y?", "historial": "malo"})[0] == 400


def test_preguntar_por_el_panorama_usa_los_fragmentos_de_la_ficha(ruta_lista, monkeypatch):
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    almacen.guardar_turnos(audiencia_id, [
        {"inicio_seg": 12, "fin_seg": 20, "hablante_id": "spk_1", "texto": "Recibí amenazas en mayo"}])
    repositorio.guardar_ficha(audiencia_id, FICHA)

    def modelo_falso(sistema, mensaje, esquema, segundos):
        assert "Recibí amenazas en mayo" in mensaje  # sin palabras en común con la pregunta
        return {"suficiente": True, "tipo_pregunta": "informativa", "respuesta": "Hubo amenazas en mayo [1].",
                "citas": [{"numero": 1, "fragmento": 1, "texto": "Recibí amenazas en mayo"}], "falta": ""}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    http, r = llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿De qué trata esta audiencia?"})
    assert (http, r["citas"][0]["inicio_seg"]) == (200, 12)


def test_recalcular_ficha_sin_transcribir(ruta_lista, monkeypatch):
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    almacen.guardar_turnos(audiencia_id, [
        {"inicio_seg": 12, "fin_seg": 20, "hablante_id": "spk_1", "texto": "Recibí amenazas en mayo"}])

    def modelo_falso(sistema, mensaje, esquema, segundos):
        if "personas" in esquema["properties"]:
            return {"personas": []}
        return {"suficiente": True, "tipo_pregunta": "informativa", "respuesta": "Hubo amenazas [1].",
                "citas": [{"numero": 1, "fragmento": 1, "texto": "Recibí amenazas en mayo"}], "falta": ""}

    monkeypatch.setattr(modelo, "pedir_json", modelo_falso)
    r = entradas.procesar.handler({"recalcular": audiencia_id, "pasos": ["ficha"]})
    assert r["ficha"]["resumen"] == "Hubo amenazas [1]."
    assert llamar("GET", ruta_lista + "/resumen")[1]["citas"][0]["inicio_seg"] == 12


def test_enlace_para_escuchar_en_vivo(monkeypatch):
    from urllib.parse import parse_qs, urlsplit

    http, r = llamar("POST", "/voz/escuchar/enlace")
    assert http == 200 and (r["formato"], r["frecuencia"], r["vence_en_seg"]) == ("pcm", 16000, 60)
    partes = urlsplit(r["url"])
    assert (partes.scheme, partes.netloc, partes.path) == (
        "wss", "transcribestreaming.us-east-1.amazonaws.com:8443", "/stream-transcription-websocket")
    q = {c: v[0] for c, v in parse_qs(partes.query).items()}
    assert (q["language-code"], q["media-encoding"], q["sample-rate"], q["X-Amz-Expires"]) == (
        "es-US", "pcm", "16000", "60")
    assert q["X-Amz-Credential"].endswith("/us-east-1/transcribe/aws4_request") and q["X-Amz-Signature"]
    assert "local" in q["X-Amz-Credential"] and "SecretAccessKey" not in r["url"]
    monkeypatch.setenv("LIMITE_VOZ", "0")
    assert llamar("POST", "/voz/escuchar/enlace")[0] == 429
