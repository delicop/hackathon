"""Pruebas de logica/ sin AWS ni simulación."""
import os
import subprocess
import sys
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parent.parent / "src"
sys.path.insert(0, str(SRC))
from logica.validaciones import (
    MAXIMO_PREGUNTA,
    SolicitudInvalida,
    validar_audiencia,
    validar_pregunta,
)

MINIMA = {"titulo": "Prueba", "video": {"nombre": "tramo.mp4", "tipo": "video/mp4"}}


def test_llena_opcionales_y_limpia_espacios():
    assert validar_audiencia({**MINIMA, "titulo": "  Prueba "}) == {
        **MINIMA, "documentos": [], "desfase_seg": 0,
    }


def test_conserva_documentos_y_desfase():
    completa = {**MINIMA, "documentos": [{"nombre": "sentencia.pdf"}], "desfase_seg": 926}
    assert validar_audiencia(completa) == completa


@pytest.mark.parametrize(
    "cuerpo, mensaje",
    [
        ([], "El cuerpo debe ser un objeto JSON"),
        ({}, "Falta titulo"),
        ({**MINIMA, "video": {"nombre": "a/b.mp4", "tipo": "video/mp4"}},
         "video.nombre no es un nombre de archivo válido"),
        ({**MINIMA, "video": {"nombre": "a" * 201, "tipo": "video/mp4"}},
         "video.nombre no es un nombre de archivo válido"),
        ({**MINIMA, "documentos": [{}]}, "Falta documentos[].nombre"),
        ({**MINIMA, "desfase_seg": True}, "desfase_seg debe ser un entero mayor o igual a 0"),
    ],
)
def test_rechaza_con_mensaje(cuerpo, mensaje):
    with pytest.raises(SolicitudInvalida) as e:
        validar_audiencia(cuerpo)
    assert str(e.value) == mensaje


def test_pregunta():
    assert validar_pregunta({"pregunta": " ¿Qué dijo? "}) == "¿Qué dijo?"
    largo = "a" * MAXIMO_PREGUNTA
    assert validar_pregunta({"pregunta": largo}) == largo
    for malo in ({}, [], {"pregunta": " "}, {"pregunta": 3}, {"pregunta": largo + "a"}):
        with pytest.raises(SolicitudInvalida):
            validar_pregunta(malo)


def test_logica_no_importa_aws():
    """En un Python aparte, porque aquí otras pruebas ya pudieron cargar boto3."""
    modulos = [f"logica.{p.stem}" for p in (SRC / "logica").glob("*.py")]
    assert modulos
    codigo = (
        "import importlib, sys\n"
        "for m in sys.argv[1:]: importlib.import_module(m)\n"
        "print(*{'boto3', 'botocore', 'servicios'} & set(sys.modules))"
    )
    r = subprocess.run(
        [sys.executable, "-B", "-c", codigo, *modulos],
        env={**os.environ, "PYTHONPATH": str(SRC)},
        capture_output=True, text=True, check=True,
    )
    assert r.stdout.strip() == ""
