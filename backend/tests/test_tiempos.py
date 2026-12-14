import pytest
from test_api import (  # noqa: F401 (monta el entorno)
    DIFERENCIA, aviso, crudo_de_transcribe, lanzados, llamar, ruta_lista, solicitud, transcribiendo,
)

import entradas.procesar
from logica import ficha, hechos, normalizar, tiempos
from logica.textos import buscar_literal
from servicios import almacen, modelo, reloj, repositorio


def turno(inicio, hablante, texto, paso=1.0):
    """Una palabra cada `paso` segundos, con decimales para ver el redondeo."""
    return {"inicio_seg": int(inicio), "hablante_id": hablante, "palabras": [
        [p, round(inicio + i * paso, 2), round(inicio + i * paso + 0.4, 2)]
        for i, p in enumerate(texto.split())]}


PALABRAS = [
    turno(100.7, "spk_2", "Sí, señor. Estuve desde el desde el 15 de Abríl de 1999, hasta octubre."),
    turno(120.2, "spk_1", "¿Y después? Y después me fui."),
    turno(126.9, "spk_2", "Me fui."),
]
INDICE = tiempos.indice(PALABRAS)


@pytest.mark.parametrize("cita, inicio, esperado", [
    ("Sí, señor", 100, (100, 103)),                    # 100,7 baja a 100; 102,1 sube a 103
    ("desde el 15 de abril", 100, (105, 111)),         # la contigua, no el "desde el" repetido
    ("DESDE EL DESDE", 100, (103, 107)),
    ("15 de abril de 1999", 100, (107, 113)),          # sin tilde ni la coma pegada
    ("hasta octubre.", 100, (112, 115)),
    ("y después", 120, (120, 122)),                    # se repite: la primera del turno
    ("y después", 122, (122, 124)),                    # ya estaba en la segunda: no se mueve
    ("después me", 120, (123, 125)),
    ("me fui", 120, (124, 126)),                       # cada turno, la suya
    ("me fui", 126, (126, 129)),
    ("me fui. Me", 120, (124, 128)),                   # una cita puede pasar al turno siguiente
    ("no está", 100, None),
    ("me fui", 100, None),                             # está, pero en otro turno
    ("abr", 100, None),                                # una palabra cortada no vale
])
def test_segundo_exacto_de_una_cita(cita, inicio, esperado):
    assert tiempos.ubicar(cita, inicio, INDICE) == esperado


def test_dos_turnos_en_el_mismo_segundo_se_distinguen_por_hablante():
    indice = tiempos.indice([turno(50.0, "spk_1", "no"), turno(50.5, "spk_2", "bueno no")])
    assert tiempos.ubicar("no", 50, indice, "spk_2") == (51, 52)
    assert tiempos.ubicar("no", 50, indice, "spk_1") == (50, 51)
    assert tiempos.ubicar("no", 50, indice, "spk_9") is None


def test_si_no_se_puede_ubicar_queda_como_estaba():
    h = {"hecho_id": "h_0001", "inicio_seg": 100, "fin_seg": 115, "hablante_id": "spk_2", "cita": "otra cosa"}
    assert tiempos.en_hechos([h], INDICE) == [h] and tiempos.en_hechos([h], None) == [h]
    doc = {"fuente": "documento", "inicio_seg": None, "texto": "me fui"}
    video = {"fuente": "video", "inicio_seg": 120, "texto": "me fui"}
    assert tiempos.en_citas([doc, video], INDICE) == [doc, {**video, "inicio_seg": 124}]


def test_las_palabras_dan_el_mismo_texto_que_los_turnos():
    turnos, palabras = normalizar.con_palabras(crudo_de_transcribe(
        ("spk_0", "¿Recibió usted amenazas?"), ("spk_1", "Sí recibí llamadas")))
    assert turnos == normalizar.normalizar(crudo_de_transcribe(
        ("spk_0", "¿Recibió usted amenazas?"), ("spk_1", "Sí recibí llamadas")))
    assert [" ".join(p[0] for p in t["palabras"]) for t in palabras] == [t["texto"] for t in turnos]
    assert all(set(t) == {"inicio_seg", "fin_seg", "hablante_id", "texto"} for t in turnos)


def test_hechos_exactos_sin_cambiar_cuales_se_consideran_repetidos():
    crudo = crudo_de_transcribe(("spk_1", " ".join(["bla"] * 20) + " salí de Pitalito en mayo " + " ".join(["bla"] * 20) + " volví a Pitalito en junio"))
    turnos, palabras = normalizar.con_palabras(crudo)

    def modelo_falso(*a):
        return {"hechos": [
            {"tipo": "hecho", "texto": "En junio regresó al pueblo con su hijo.", "cita": "volví a Pitalito en junio"},
            {"tipo": "hecho", "texto": "Dice que salió.", "cita": "salí de Pitalito en mayo"},
            {"tipo": "hecho", "texto": "Dice que salió", "cita": "de Pitalito en mayo bla bla"}]}

    r = hechos.extraer(turnos, modelo_falso, indice=tiempos.indice(palabras))
    assert [(h["hecho_id"], h["inicio_seg"], h["fin_seg"]) for h in r["hechos"]] == [
        ("h_0001", 20, 25), ("h_0002", 45, 50)]
    assert r["descartados"] == {"repetido del traslape": 1}  # aunque empiecen en otro segundo


def test_el_bloque_de_la_ficha_se_elige_por_el_texto():
    turnos = [{"inicio_seg": 80, "fin_seg": 91, "hablante_id": "a", "texto": "al final lo mataron"},
              {"inicio_seg": 90, "fin_seg": 95, "hablante_id": "b", "texto": "Gracias, señora."}]
    cita = {"fuente": "video", "inicio_seg": 90, "texto": "lo mataron"}
    (f,) = ficha.fragmentos_de_apoyo({"citas": [cita]}, turnos, [])
    assert f["inicio_seg"] == 80 and buscar_literal("lo mataron", f["texto"])


def test_recolocar_lo_guardado_sin_modelo(transcribiendo, monkeypatch):  # noqa: F811
    monkeypatch.setattr(modelo, "pedir_json", None)
    crudo = crudo_de_transcribe(("spk_0", "¿Qué pasó entonces?"),
                                ("spk_1", "Bueno pues mire usted recibí amenazas en mayo"))
    almacen.guardar_json(almacen.clave_crudo(transcribiendo), crudo)
    almacen.guardar_turnos(transcribiendo, normalizar.normalizar(crudo))
    repositorio.cambiar_estado(repositorio.leer_meta(transcribiendo), "lista")
    h = {"hecho_id": "h_0001", "inicio_seg": 5, "fin_seg": 12, "hablante_id": "spk_1", "tipo": "hecho",
         "texto": "Recibió amenazas.", "cita": "recibí amenazas en mayo"}
    perdido = {**h, "hecho_id": "h_0002", "cita": "esto no está"}
    d = {**DIFERENCIA, "hecho_id": "h_0001", "inicio_seg": 5}
    cita = {"numero": 1, "fuente": "video", "inicio_seg": 5, "texto": "amenazas en mayo", "documento": None, "pagina": None}
    repositorio.guardar_hechos(transcribiendo, [h, perdido])
    repositorio.guardar_diferencias(transcribiendo, [d])
    repositorio.guardar_ficha(transcribiendo, {"resumen": "x [1].", "personas": [], "citas": [cita]})
    repositorio.guardar_momentos(transcribiendo, [{
        "momento_id": "m_0001", "tipo": "pidio_repetir", "inicio_seg": 5, "hablante_id": "spk_1",
        "pregunta": "¿Qué pasó", "respuesta": "mire usted", "descripcion": "x"}])

    evento = {"recalcular": transcribiendo, "pasos": ["tiempos"]}
    r = entradas.procesar.handler(evento)["tiempos"]
    assert (r["hechos"], r["hechos_sin_ubicar"]) == (2, ["h_0002"])
    assert almacen.leer_json(r["copia"])["hechos"] == [h, perdido]
    ruta = f"/audiencias/{transcribiendo}"

    def estado():
        return [llamar("GET", ruta + x)[1] for x in ("/hechos", "/diferencias", "/resumen", "/momentos")]

    primero = estado()
    assert primero[0]["hechos"] == [perdido, {**h, "inicio_seg": 9, "fin_seg": 13}]
    assert primero[1]["diferencias"] == [{**d, "inicio_seg": 9}]
    assert primero[2]["citas"] == [{**cita, "inicio_seg": 10}]
    assert primero[3]["momentos"][0]["inicio_seg"] == 7
    entradas.procesar.handler(evento)
    assert estado() == primero  # repetirlo no mueve nada

    almacen.guardar_turnos(transcribiendo, [])
    assert "error" in entradas.procesar.handler(evento)["tiempos"]
    assert estado() == primero


def test_el_chat_da_el_segundo_exacto(ruta_lista, monkeypatch):  # noqa: F811
    audiencia_id = ruta_lista.rsplit("/", 1)[1]
    turnos, palabras = normalizar.con_palabras(crudo_de_transcribe(
        ("spk_1", "Bueno pues mire usted recibí amenazas en mayo")))
    almacen.guardar_turnos(audiencia_id, turnos)
    monkeypatch.setattr(modelo, "pedir_json", lambda *a: {
        "suficiente": True, "tipo_pregunta": "informativa", "respuesta": "Recibió amenazas [1].",
        "citas": [{"numero": 1, "fragmento": 1, "texto": "recibí amenazas en mayo"}], "falta": ""})

    def segundo():
        return llamar("POST", ruta_lista + "/preguntas", {"pregunta": "¿Hubo amenazas?"})[1]["citas"][0]["inicio_seg"]

    assert segundo() == 0  # sin palabras guardadas, el inicio del turno
    almacen.guardar_json(almacen.clave_palabras(audiencia_id), palabras)
    assert reloj.de(audiencia_id) and segundo() == 4
