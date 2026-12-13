"""Cuánto modelo se usó: los proveedores anotan cada llamada y `procesar` guarda la cuenta.

Una Lambda atiende un evento a la vez, así que basta un contador por contenedor que se pone en
cero al empezar. Lo protege un candado porque las llamadas salen de varios hilos.
"""
import threading

_candado = threading.Lock()
_cuenta = {}


def empezar():
    with _candado:
        _cuenta.clear()
        _cuenta.update(modelos=set(), llamadas=0, sin_medir=0, tokens_entrada=0, tokens_salida=0)


def anotar(modelo, entrada, salida):
    with _candado:
        _cuenta["modelos"].add(modelo)
        _cuenta["llamadas"] += 1
        _cuenta["tokens_entrada"] += entrada
        _cuenta["tokens_salida"] += salida


def anotar_sin_medir():
    """Una llamada que no alcanzó a responder: gastó algo, pero no se sabe cuánto."""
    with _candado:
        _cuenta["sin_medir"] += 1


def leer():
    with _candado:
        return {**_cuenta, "modelos": sorted(_cuenta["modelos"])}


empezar()
