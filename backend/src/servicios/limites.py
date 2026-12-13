"""Topes diarios de uso: el enlace es público y cada llamada gasta dinero real.

Un contador por día y tipo en DynamoDB. Sube con una sola escritura condicionada, así que dos
llamadas a la vez no pueden pasarse del tope. El día es el de Colombia (UTC-5).
"""
import os
from datetime import datetime, timedelta, timezone

from servicios import repositorio

COLOMBIA = timezone(timedelta(hours=-5))
# tipo -> (variable del template, valor si no está definida)
TOPES = {
    "preguntas": ("LIMITE_PREGUNTAS", 300),
    "procesamientos": ("LIMITE_PROCESAMIENTOS", 10),
    "voz": ("LIMITE_VOZ", 600),
}


class LimiteDeUso(Exception):
    """Ya se gastó el cupo de hoy."""


def gastar(tipo):
    """Cuenta un uso o lanza LimiteDeUso. Si DynamoDB falla, el error se propaga: sin poder
    contar no se gasta."""
    variable, por_defecto = TOPES[tipo]
    tope = int(os.environ.get(variable, por_defecto))
    hoy = datetime.now(COLOMBIA).strftime("%Y-%m-%d")
    if tope <= 0 or not repositorio.sumar_uso(hoy, tipo, tope):
        raise LimiteDeUso(f"Se alcanzó el límite de uso de hoy ({tipo}). Vuelve a intentarlo mañana.")
