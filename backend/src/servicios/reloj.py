"""El índice de tiempos por palabra de una audiencia (logica/tiempos.py), desde S3."""
from logica import tiempos
from servicios import almacen

_en_memoria = {}  # audiencia_id -> índice; las palabras de una audiencia no cambian
MAXIMO_EN_MEMORIA = 8


def de(audiencia_id):
    """None si la audiencia no tiene palabras guardadas o no se pueden leer: las citas quedan
    con el inicio de su turno, que es mejor que no responder."""
    if audiencia_id in _en_memoria:
        return _en_memoria[audiencia_id]
    try:
        palabras = almacen.leer_json(almacen.clave_palabras(audiencia_id))
        if not palabras:
            return None
        indice = tiempos.indice(palabras)
    except Exception as e:
        print(f"Reloj: no se pudieron leer las palabras de {audiencia_id}: {e!r}")
        return None
    if len(_en_memoria) >= MAXIMO_EN_MEMORIA:
        _en_memoria.clear()
    _en_memoria[audiencia_id] = indice
    return indice
