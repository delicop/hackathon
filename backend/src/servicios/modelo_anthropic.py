"""Modelo por la API directa de Anthropic, mientras Claude no esté habilitado en Bedrock.

La clave sale de ANTHROPIC_API_KEY (en local, desde backend/.env) o, en Lambda, del secreto
de Secrets Manager cuyo nombre va en SECRETO_ANTHROPIC. Nunca va en el código ni en el template.
"""
import json
import os
import threading

import anthropic
import boto3

from servicios import medicion

MODELO = os.environ.get("MODELO_ANTHROPIC", "claude-sonnet-5-5")
MAXIMO_TOKENS = 8000

_clave = {}  # se lee del secreto una vez por contenedor
_candado = threading.Lock()


def leer_clave():
    clave = os.environ.get("ANTHROPIC_API_KEY")
    if clave:
        return clave
    secreto = os.environ.get("SECRETO_ANTHROPIC")
    if not secreto:
        raise RuntimeError("Falta ANTHROPIC_API_KEY o SECRETO_ANTHROPIC (modo anthropic)")
    with _candado:
        if secreto not in _clave:
            cliente = boto3.client(
                "secretsmanager", region_name=os.environ.get("AWS_REGION", "us-east-1")
            )
            _clave[secreto] = cliente.get_secret_value(SecretId=secreto)["SecretString"].strip()
        return _clave[secreto]


def pedir_json(sistema, mensaje, esquema, segundos):
    """Igual que servicios/modelo.py: devuelve un diccionario con la forma de `esquema`.

    La salida se fuerza con `output_config.format` (JSON con esquema): en los modelos
    actuales de Claude, obligar a usar una herramienta con tool_choice da error 400.
    """
    clave = leer_clave()
    if segundos <= 1:
        raise TimeoutError("No queda tiempo para llamar al modelo")
    cliente = anthropic.Anthropic(api_key=clave, timeout=segundos, max_retries=0)
    try:
        r = cliente.messages.create(
            model=MODELO,
            max_tokens=MAXIMO_TOKENS,
            system=sistema,
            messages=[{"role": "user", "content": mensaje}],
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": esquema}},
        )
    except anthropic.APITimeoutError:
        medicion.anotar_sin_medir()
        raise TimeoutError(f"La API de Anthropic no respondió en {segundos:.0f} s") from None
    except anthropic.APIStatusError as e:
        raise RuntimeError(f"La API de Anthropic respondió {e.status_code}: {e.message[:300]}") from None
    except anthropic.APIConnectionError as e:
        raise RuntimeError(f"No se pudo conectar con la API de Anthropic: {e}") from None
    # Antes de revisar la salida: una respuesta que no sirve también se paga.
    medicion.anotar(r.model, r.usage.input_tokens, r.usage.output_tokens)
    if r.stop_reason != "end_turn":
        raise RuntimeError(f"La API de Anthropic no entregó el JSON pedido (stop_reason {r.stop_reason})")
    return json.loads(next(b.text for b in r.content if b.type == "text"))
