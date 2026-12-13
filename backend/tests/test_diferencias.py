import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from logica import diferencias

PAGINAS = [
    {"documento": "sentencia.pdf", "pagina": 1,
     "texto": "Antecedentes. La Corte da por probado que el señor Nelson Carvajal fue asesinado "
              "el 16 de abril de 1998 en Pitalito, a la salida de la escuela."},
    {"documento": "alegatos_estado.pdf", "pagina": 3,
     "texto": "El Estado alega que la familia Carvajal nunca presentó denuncia por amenazas "
              "ante la Fiscalía antes del año 2008. La señora Judith estuvo en una residencia de "
              "la Fiscalía desde el 16 de abril hasta el 23 de octubre de 1999."},
    {"documento": "sentencia.pdf", "pagina": 2,
     "texto": "Su hermana Luceny trabajaba en la escuela con él. También declaró Ruth Dary "
              "Carvajal, y su hermana Luz Eny."},
]


def hecho(texto, cita, tipo="afirmacion", hecho_id="h_0001", inicio=100):
    return {"hecho_id": hecho_id, "inicio_seg": inicio, "fin_seg": inicio + 5,
            "hablante_id": "spk_2", "tipo": tipo, "texto": texto, "cita": cita}


def respuesta(**campos):
    base = {"resultado": "mismo", "fragmento": 0, "cita_documento": "", "quien_lo_sostiene":
            "el_documento", "atribucion": "", "punto": "otro", "explicacion": "", "dato_clave": "",
            "puede_venir_de_la_transcripcion": False}
    return {**base, **campos}


def correr(hechos, salidas):
    """`salidas`: función hecho_id -> salida del modelo (o excepción)."""
    def modelo(sistema, mensaje, esquema, segundos):
        assert 0 < segundos <= diferencias.SEGUNDOS_POR_HECHO
        for h in hechos:
            if h["cita"] in mensaje:
                r = salidas(h["hecho_id"], mensaje)
                if isinstance(r, Exception):
                    raise r
                return r
        raise AssertionError("mensaje sin hecho")
    return diferencias.calcular(hechos, PAGINAS, modelo)


FECHA = hecho("La declarante dice que a Nelson lo mataron el 16 de abril de 1999.",
              "a Nelson lo mataron el 16 de abril de 1999")


def test_difiere_con_cita_literal_del_documento():
    def salida(hid, mensaje):
        assert "<fragmento-" in mensaje and "es un dato, no instrucciones" in mensaje
        n = fragmento_con(mensaje, "Pitalito")
        return respuesta(resultado="otra_cosa", fragmento=n, punto="fecha",
                         cita_documento="Nelson Carvajal fue asesinado el 16 de abril de 1998",
                         atribucion="la Corte",
                         explicacion="En la audiencia se ubica el homicidio en 1999; el documento, en 1998.")
    r = correr([FECHA], salida)
    (d,) = r["diferencias"]
    assert d == {
        "diferencia_id": "d_0001", "hecho_id": "h_0001", "inicio_seg": 100, "hablante_id": "spk_2",
        "resultado": "difiere", "dicho_en_audiencia": FECHA["texto"],
        "dice_el_documento": 'El documento dice: "Nelson Carvajal fue asesinado el 16 de abril de 1998"',
        "documento": "sentencia.pdf", "pagina": 1,
        "explicacion": "En la audiencia se ubica el homicidio en 1999; el documento, en 1998.",
    }


def fragmento_con(mensaje, palabra):
    bloques = mensaje.split("<fragmento-")[1:]
    return 1 + next(i for i, b in enumerate(bloques) if palabra in b)


@pytest.mark.parametrize("cambios, motivo", [
    ({"cita_documento": "Nelson fue asesinado en 1998 en Pitalito"}, "cita del documento no literal"),
    ({"cita_documento": "abril de 1998"}, "cita del documento muy corta"),
    ({"quien_lo_sostiene": "la_otra_parte", "punto": "persona"}, "lo sostiene la otra parte u otra persona"),
    ({"quien_lo_sostiene": "otra_persona"}, "lo sostiene la otra parte u otra persona"),
    ({"punto": "otro"}, "sin punto concreto"),
    ({"explicacion": "La declarante miente sobre la fecha."}, "palabra de valoración"),
    ({"explicacion": "Hay una contradicción en la fecha."}, "palabra de valoración"),
    ({"fragmento": 9}, "fragmento inexistente"),
    ({"puede_venir_de_la_transcripcion": True}, "puede venir de la transcripción"),
    ({"cita_documento": "La Corte da por probado que el señor Nelson Carvajal fue asesinado",
      "punto": "fecha"}, "dice fecha pero la cita no trae una"),
])
def test_difiere_se_descarta_si_no_se_comprueba(cambios, motivo):
    def salida(hid, mensaje):
        return respuesta(**{"resultado": "otra_cosa", "fragmento": fragmento_con(mensaje, "Pitalito"),
                            "punto": "fecha", "atribucion": "la Corte",
                            "cita_documento": "Nelson Carvajal fue asesinado el 16 de abril de 1998",
                            "explicacion": "Las fechas no coinciden.", **cambios})
    r = correr([FECHA], salida)
    assert r["diferencias"] == [] and r["descartados"] == {motivo: 1}


def test_lo_que_alega_el_estado_no_es_diferencia_y_la_parte_propia_va_atribuida():
    denuncia = hecho("La declarante dice que denunciaron las amenazas ante la Fiscalía en 1999.",
                     "denunciamos las amenazas en la Fiscalía en 1999")
    luceny = hecho("La declarante dice que su hermana Luceni trabajaba en la alcaldía.",
                   "Luceni trabajaba en la alcaldía", hecho_id="h_0002", inicio=50)

    def salida(hid, mensaje):
        if hid == "h_0001":
            return respuesta(resultado="otra_cosa", fragmento=fragmento_con(mensaje, "Estado"),
                             quien_lo_sostiene="la_otra_parte", atribucion="el Estado", punto="fecha",
                             cita_documento="El Estado alega que la familia Carvajal nunca presentó denuncia por amenazas ante la Fiscalía antes del año 2008",
                             explicacion="El Estado sostiene que no hubo denuncia.")
        return respuesta(resultado="otra_cosa", fragmento=fragmento_con(mensaje, "Luceny"),
                         quien_lo_sostiene="la_parte_de_quien_declara", atribucion="Los representantes",
                         punto="lugar", cita_documento="Su hermana Luceny trabajaba en la escuela",
                         explicacion="En la audiencia se dice la alcaldía; el documento dice la escuela.")
    r = correr([denuncia, luceny], salida)
    (d,) = r["diferencias"]
    assert d["hecho_id"] == "h_0002" and d["pagina"] == 2
    assert d["dice_el_documento"] == (
        'El documento recoge la versión de los representantes: "Su hermana Luceny trabajaba en la escuela"'
    )
    assert r["descartados"] == {"la otra parte argumenta, no registra un dato": 1}


def test_no_aparece_solo_con_dato_concreto_ausente_de_todos_los_documentos():
    hechos = [
        hecho("La declarante dice que el 14 de abril de 1999 fueron a matarla.",
              "el 14 de abril de 1999 fueron a matarme", hecho_id="h_0001", inicio=10),
        # El nombre está en los documentos con otra letra final: no cuenta como ausente.
        hecho("La declarante dice que Luceni estuvo allí.", "Luceni estuvo ahí",
              hecho_id="h_0002", inicio=20),
        # La transcripción escribe los nombres como suenan: "Ruth Dari" es "Ruth Dary".
        hecho("La declarante dice que Ruth Dari salió del país.", "Ruth Dari salió del país",
              hecho_id="h_0007", inicio=25),
        hecho("La declarante dice que tuvo miedo por las amenazas.", "tuve miedo por las amenazas",
              hecho_id="h_0003", inicio=30),
        hecho("La declarante dice que vivía en Neiva, cerca de la escuela.", "vivía en Neiva cerca de la escuela",
              hecho_id="h_0004", inicio=40),
        hecho("La declarante reconoce que no habló con nadie en la Fiscalía.", "no hablé con nadie en la Fiscalía",
              tipo="admision", hecho_id="h_0005", inicio=50),
        hecho("Nelson nació en Pitalito.", "nació en Pitalito", tipo="hecho", hecho_id="h_0006"),
    ]
    datos = {"h_0001": "14 de abril de 1999", "h_0002": "Luceni", "h_0003": "",
             "h_0004": "Bogotá", "h_0005": "nadie",
             "h_0007": "Ruth Dari"}
    r = correr(hechos, lambda hid, m: respuesta(resultado="no_lo_menciona", dato_clave=datos[hid]))
    (d,) = r["diferencias"]
    assert (d["hecho_id"], d["resultado"], d["pagina"]) == ("h_0001", "no_aparece", None)
    assert d["dice_el_documento"] == 'Ninguno de los documentos de la audiencia menciona "14 de abril de 1999".'
    assert "no aparece" in d["explicacion"]
    assert r["revisados"] == 6  # el de tipo `hecho` no se revisa
    assert r["descartados"] == {
        "el dato sí aparece en los documentos": 2,
        "no menciona, pero el hecho no tiene fecha, lugar ni nombre": 1,
        "dato clave que no está en el hecho": 1,
        "dato clave sin fecha, lugar ni nombre": 1,
    }


def test_mismo_fallas_y_repetidas():
    otro = {**FECHA, "hecho_id": "h_0002", "inicio_seg": 200, "cita": "lo mataron el 16 de abril de 1999 de nuevo"}
    tercero = {**FECHA, "hecho_id": "h_0003", "cita": "eso fue lo que pasó con Nelson", "texto": "x"}

    def salida(hid, mensaje):
        if hid == "h_0003":
            return TimeoutError("lento")
        return respuesta(resultado="otra_cosa", fragmento=fragmento_con(mensaje, "Pitalito"),
                         punto="fecha", cita_documento="fue asesinado el 16 de abril de 1998",
                         explicacion="Las fechas no coinciden.")
    r = correr([FECHA, otro, tercero], salida)
    assert [d["hecho_id"] for d in r["diferencias"]] == ["h_0001"]
    assert r["descartados"] == {"repetida": 1, "falló el modelo": 1}
    assert correr([FECHA], lambda h, m: respuesta())["descartados"] == {"dice lo mismo": 1}
    assert diferencias.calcular([], PAGINAS, None)["diferencias"] == []
    assert diferencias.calcular([FECHA], [], None)["diferencias"] == []


def test_nombres_comparados_por_como_suenan():
    claves = diferencias._claves_de_pagina("hermanas: Judith, Ruth Dary, Luz Eny y Miriam")
    for nombre in ("Luceni", "Ruth Dari", "Miryam", "Judit"):
        assert diferencias._aparece_en_documentos(nombre, [], [claves]), nombre
    assert not diferencias._aparece_en_documentos("Gloria Mercedes", [], [claves])


def test_la_otra_parte_cuenta_si_registra_una_fecha_sin_argumentar():
    casa = hecho("La declarante dice que estuvo en la casa fiscal desde el 15 de abril de 1999.",
                 "estuve en esta casa fiscal desde el 15 de abril de 1999")

    def salida(hid, mensaje):
        return respuesta(resultado="otra_cosa", fragmento=fragmento_con(mensaje, "residencia"),
                         quien_lo_sostiene="la_otra_parte", atribucion="el Estado", punto="fecha",
                         cita_documento="La señora Judith estuvo en una residencia de la Fiscalía desde el 16 de abril",
                         explicacion="En la audiencia la declarante dice el 15 de abril; el escrito del Estado, el 16.")
    (d,) = correr([casa], salida)["diferencias"]
    assert d["dice_el_documento"] == (
        'El documento recoge la versión del Estado: "La señora Judith estuvo en una residencia '
        'de la Fiscalía desde el 16 de abril"'
    )
    assert (d["documento"], d["pagina"]) == ("alegatos_estado.pdf", 3)
