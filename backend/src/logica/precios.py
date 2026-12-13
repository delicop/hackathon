"""Precios de lista para el costo estimado del informe. Único lugar donde se cambian."""

FECHA = "3 de noviembre de 2026"  # última revisión de la tabla
# Modelo -> USD por millón de tokens (entrada, salida), API directa de Anthropic.
MODELOS = {"claude-sonnet-5-5": (2.00, 10.00)}
TRANSCRIBE_MINUTO = 0.024  # USD, Amazon Transcribe estándar por lotes, us-east-1


def costo_transcripcion(duracion_seg):
    return int(duracion_seg) / 60 * TRANSCRIBE_MINUTO if duracion_seg else None


def costo_modelo(medicion):
    """USD, o None si no se midió o el precio del modelo no está en la tabla."""
    modelos = (medicion or {}).get("modelos") or []
    if len(modelos) != 1 or modelos[0] not in MODELOS:
        return None
    entrada, salida = MODELOS[modelos[0]]
    return (int(medicion["tokens_entrada"]) * entrada + int(medicion["tokens_salida"]) * salida) / 1e6
