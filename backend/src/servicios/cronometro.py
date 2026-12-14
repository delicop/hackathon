"""Segundos por etapa de una solicitud, en una línea de los logs: "Tiempos chat: modelo=2.41 ..."."""
import threading
import time
from contextlib import contextmanager

_etapas = []  # una Lambda atiende una solicitud a la vez
_candado = threading.Lock()


def empezar():
    with _candado:
        _etapas.clear()


@contextmanager
def etapa(nombre):
    inicio = time.monotonic()
    try:
        yield
    finally:
        with _candado:
            _etapas.append(f"{nombre}={time.monotonic() - inicio:.2f}")


def mostrar(que):
    with _candado:
        print(f"Tiempos {que}: {' '.join(_etapas)}")
        _etapas.clear()
