"""Acceso al modelo de texto.

MODELO_PROVEEDOR elige: "bedrock" (por defecto; el modelo va en MODELO_TEXTO) o "anthropic"
(API directa, servicios/modelo_anthropic.py). Quien llama no sabe cuál es.
"""
import os

import boto3
from botocore.config import Config
from botocore.exceptions import ConnectTimeoutError, ReadTimeoutError

from servicios import cronometro, medicion

CONEXION_SEG = 2
MAXIMO_TOKENS = 4096
HERRAMIENTA = "entregar"

# De dónde salen las credenciales. En Lambda, las del rol; local/ la cambia por un perfil.
sesion = boto3.Session()


def pedir_json(sistema, mensaje, esquema, segundos):
    """Pide una respuesta con la forma de `esquema` y la devuelve como diccionario.

    No reintenta. Lanza TimeoutError si no alcanza a responder en `segundos`.
    """
    proveedor = os.environ.get("MODELO_PROVEEDOR", "bedrock")
    with cronometro.etapa("modelo"):
        if proveedor == "anthropic":
            from servicios import modelo_anthropic

            salida = modelo_anthropic.pedir_json(sistema, mensaje, esquema, segundos)
        elif proveedor == "bedrock":
            salida = _pedir_bedrock(sistema, mensaje, esquema, segundos)
        else:
            raise RuntimeError(f"MODELO_PROVEEDOR={proveedor!r} no existe: usa bedrock o anthropic")
    return sin_cierres_sobrantes(salida)


def sin_cierres_sobrantes(valor):
    """Quita el `}` o la `"` que el modelo a veces pega al final de los textos del JSON.

    Pasa de vez en cuando y en todos los textos de la misma salida: "Mi nombre es Judith.}".
    Sin esto, ninguna cita coincide con el original y se descartan todas. Solo se quita lo que
    no tiene su pareja dentro del mismo texto.
    """
    if isinstance(valor, dict):
        return {c: sin_cierres_sobrantes(v) for c, v in valor.items()}
    if isinstance(valor, list):
        return [sin_cierres_sobrantes(v) for v in valor]
    if not isinstance(valor, str):
        return valor
    while True:
        texto = valor.rstrip()
        suelta = (texto.endswith("}") and texto.count("}") > texto.count("{")) or (
            texto.endswith('"') and texto.count('"') % 2 == 1
        )
        if not suelta:
            return valor
        valor = texto[:-1]


def _pedir_bedrock(sistema, mensaje, esquema, segundos):
    modelo = os.environ.get("MODELO_TEXTO")
    if not modelo:
        raise RuntimeError("Falta la variable MODELO_TEXTO")
    if segundos <= CONEXION_SEG:
        raise TimeoutError("No queda tiempo para llamar al modelo")
    try:
        r = _cliente(segundos).converse(
            modelId=modelo,
            system=[{"text": sistema}],
            messages=[{"role": "user", "content": [{"text": mensaje}]}],
            inferenceConfig={"maxTokens": MAXIMO_TOKENS},
            # Obligar a usar una herramienta hace que la salida siga el esquema.
            toolConfig={
                "tools": [
                    {
                        "toolSpec": {
                            "name": HERRAMIENTA,
                            "description": "Entrega la respuesta final.",
                            "inputSchema": {"json": esquema},
                        }
                    }
                ],
                "toolChoice": {"tool": {"name": HERRAMIENTA}},
            },
        )
    except (ConnectTimeoutError, ReadTimeoutError) as e:
        medicion.anotar_sin_medir()
        raise TimeoutError(f"El modelo no respondió en {segundos:.0f} s") from e
    uso = r.get("usage") or {}
    medicion.anotar(modelo, uso.get("inputTokens", 0), uso.get("outputTokens", 0))
    for bloque in r["output"]["message"]["content"]:
        if "toolUse" in bloque and r["stopReason"] != "max_tokens":
            return bloque["toolUse"]["input"]
    raise RuntimeError(f"El modelo no entregó el JSON pedido (stopReason {r['stopReason']})")


def _cliente(segundos):
    """Uno por llamada: el tiempo máximo solo se puede fijar al crearlo."""
    return sesion.client(
        "bedrock-runtime",
        region_name=os.environ.get("AWS_REGION", "us-east-1"),
        config=Config(
            connect_timeout=CONEXION_SEG,
            read_timeout=segundos - CONEXION_SEG,
            retries={"total_max_attempts": 1},
        ),
    )
