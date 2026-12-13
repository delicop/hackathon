"""Paso B2 con JSON escritos a mano en el formato real de Amazon Transcribe. Sin AWS."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from logica.normalizar import desde_whisper, normalizar, resumen


def palabra(inicio, fin, texto, hablante=None):
    item = {
        "type": "pronunciation", "start_time": f"{inicio:.2f}", "end_time": f"{fin:.2f}",
        "alternatives": [{"confidence": "0.98", "content": texto}],
    }
    if hablante:
        item["speaker_label"] = hablante
    return item


def signo(texto):
    return {"type": "punctuation", "alternatives": [{"confidence": "0.0", "content": texto}]}


def crudo(items, segmentos=None):
    resultados = {"transcripts": [{"transcript": "..."}], "items": items}
    if segmentos is not None:
        resultados["speaker_labels"] = {"speakers": 2, "segments": segmentos}
    return {"jobName": "aud_x", "accountId": "1", "status": "COMPLETED", "results": resultados}


def test_cambio_de_hablante_y_puntuacion():
    items = [
        palabra(0.4, 0.9, "Buenos", "spk_0"), palabra(0.9, 1.3, "días", "spk_0"), signo("."),
        palabra(1.5, 2.0, "¿Usted", "spk_0"), palabra(2.0, 2.6, "recibió", "spk_0"),
        palabra(2.6, 3.4, "amenazas", "spk_0"), signo("?"),
        palabra(4.1, 4.3, "Sí", "spk_1"), signo(","), palabra(4.4, 4.8, "señor", "spk_1"),
        signo("."),
    ]
    assert normalizar(crudo(items)) == [
        {"inicio_seg": 0, "fin_seg": 3, "hablante_id": "spk_0",
         "texto": "Buenos días. ¿Usted recibió amenazas?"},
        {"inicio_seg": 4, "fin_seg": 5, "hablante_id": "spk_1", "texto": "Sí, señor."},
    ]


def test_etiquetas_en_segmentos_formato_anterior():
    items = [palabra(0.0, 0.5, "Hola"), palabra(0.6, 1.0, "juez"), palabra(2.0, 2.5, "Siga")]
    segmentos = [
        {"start_time": "0.0", "end_time": "1.0", "speaker_label": "spk_1",
         "items": [{"start_time": "0.00", "end_time": "0.50", "speaker_label": "spk_1"},
                   {"start_time": "0.60", "end_time": "1.00", "speaker_label": "spk_1"}]},
        {"start_time": "2.0", "end_time": "2.5", "speaker_label": "spk_0",
         "items": [{"start_time": "2.00", "end_time": "2.50", "speaker_label": "spk_0"}]},
    ]
    turnos = normalizar(crudo(items, segmentos))
    assert [(t["hablante_id"], t["texto"]) for t in turnos] == [("spk_1", "Hola juez"), ("spk_0", "Siga")]


def test_mas_de_60_segundos_se_corta_en_la_siguiente_pausa():
    # Una palabra cada 2 s sin silencios largos; a los 70 s hay una pausa de 3 s.
    items = [palabra(t, t + 1.5, f"p{t}", "spk_0") for t in range(0, 70, 2)]
    items += [palabra(73, 74, "después", "spk_0"), palabra(74, 75, "sigue", "spk_0")]
    turnos = normalizar(crudo(items))
    assert [(t["inicio_seg"], t["fin_seg"]) for t in turnos] == [(0, 69), (73, 75)]


def test_tras_60_segundos_tambien_corta_al_cerrar_una_oracion():
    items = [palabra(t, t + 1.5, "dato", "spk_0") for t in range(0, 64, 2)]
    items += [signo("."), palabra(64, 65, "Otra", "spk_0")]
    assert [t["inicio_seg"] for t in normalizar(crudo(items))] == [0, 64]


def test_un_punto_antes_de_60_segundos_no_corta():
    items = [palabra(0, 1, "Uno", "spk_0"), signo("."), palabra(3, 4, "Dos", "spk_0")]
    assert len(normalizar(crudo(items))) == 1


def test_sin_pausas_hay_un_tope():
    items = [palabra(t, t + 1, "sin", "spk_0") for t in range(0, 200)]
    assert max(t["fin_seg"] - t["inicio_seg"] for t in normalizar(crudo(items))) <= 121


def test_sin_etiquetas_tiempos_crecientes_y_sin_turnos_vacios():
    items = [palabra(0.0, 0.4, "Sí"), signo("."), palabra(80.2, 80.4, "No")]
    turnos = normalizar(crudo(items))
    assert all(t["hablante_id"] is None and t["texto"] for t in turnos)
    assert [t["inicio_seg"] for t in turnos] == sorted(t["inicio_seg"] for t in turnos)
    assert turnos[0]["fin_seg"] == 1  # al menos un segundo


def test_puntuacion_al_comienzo_no_rompe():
    assert normalizar(crudo([signo("¿"), palabra(0, 1, "Hola", "spk_0")]))[0]["texto"] == "Hola"


def test_resumen_y_whisper():
    turnos = desde_whisper([
        {"inicio": 0.0, "fin": 3.84, "texto": "Gracias."},
        {"inicio": 5.06, "fin": 5.5, "texto": "Siga."},
    ])
    assert turnos == [
        {"inicio_seg": 0, "fin_seg": 3, "hablante_id": None, "texto": "Gracias."},
        {"inicio_seg": 5, "fin_seg": 6, "hablante_id": None, "texto": "Siga."},
    ]
    assert resumen(turnos) == {"duracion_seg": 6, "hablantes": []}
    con = [{**turnos[0], "hablante_id": "spk_1"}, {**turnos[1], "hablante_id": "spk_0"}]
    assert resumen(con)["hablantes"] == [
        {"hablante_id": "spk_1", "nombre": "Hablante 1"},
        {"hablante_id": "spk_0", "nombre": "Hablante 2"},
    ]
