"""Reemplaza Bedrock por la API de Anthropic. La clave sale solo de ANTHROPIC_API_KEY."""
import json
import os

import anthropic

MODELO = os.environ.get("MODELO_ANTHROPIC", "claude-sonnet-5-5")
MAXIMO_TOKENS = 8000


def pedir_json(sistema, mensaje, esquema, segundos):
    """Igual que servicios/modelo.py: devuelve un diccionario con la forma de `esquema`.

    La salida se fuerza con `output_config.format` (JSON con esquema): en los modelos
    actuales de Claude, obligar a usar una herramienta con tool_choice da error 400.
    """
    clave = os.environ.get("ANTHROPIC_API_KEY")
    if not clave:
        raise RuntimeError("Falta la variable ANTHROPIC_API_KEY (modo anthropic)")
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
        raise TimeoutError(f"La API de Anthropic no respondió en {segundos:.0f} s") from None
    except anthropic.APIStatusError as e:
        raise RuntimeError(f"La API de Anthropic respondió {e.status_code}: {e.message[:300]}") from None
    except anthropic.APIConnectionError as e:
        raise RuntimeError(f"No se pudo conectar con la API de Anthropic: {e}") from None
    if r.stop_reason != "end_turn":
        raise RuntimeError(f"La API de Anthropic no entregó el JSON pedido (stop_reason {r.stop_reason})")
    return json.loads(next(b.text for b in r.content if b.type == "text"))
