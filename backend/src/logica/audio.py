"""Preparar un clip grabado en el navegador para Transcribe Streaming, sin ffmpeg.

Transcribe Streaming acepta PCM, FLAC u Ogg/Opus, pero Chrome graba WebM/Opus. El audio Opus
es el mismo; solo cambia la caja. Aquí se sacan los paquetes Opus del WebM y se meten en Ogg,
y de un WAV se saca el PCM (mono, 16 bits).
"""
import io
import struct
import wave
from array import array

MAXIMO_SEGUNDOS = 30


class AudioInvalido(Exception):
    """El clip no se puede leer. Su mensaje se le puede mostrar a quien llama."""


def preparar(contenido, formato):
    """Devuelve (codificacion, hz, bytes) para Transcribe Streaming."""
    if formato == "wav":
        hz, pcm = pcm_de_wav(contenido)
        return "pcm", hz, pcm
    if formato == "webm":
        return "ogg-opus", 48000, ogg_de_webm(contenido)
    if formato == "ogg":
        if not contenido.startswith(b"OggS"):
            raise AudioInvalido("El audio no es Ogg")
        return "ogg-opus", 48000, contenido
    raise AudioInvalido("formato debe ser webm, ogg o wav")


# --- WAV ---------------------------------------------------------------------------------


def pcm_de_wav(contenido):
    """(hz, PCM mono de 16 bits, little endian)."""
    try:
        with wave.open(io.BytesIO(contenido)) as w:
            canales, ancho, hz = w.getnchannels(), w.getsampwidth(), w.getframerate()
            cuadros = w.readframes(w.getnframes())
    except (wave.Error, EOFError) as e:
        raise AudioInvalido(f"El WAV no se puede leer: {e}")
    if ancho != 2:
        raise AudioInvalido("El WAV debe ser PCM de 16 bits")
    if not 8000 <= hz <= 48000:
        raise AudioInvalido("El WAV debe tener entre 8000 y 48000 Hz")
    if len(cuadros) / (2 * canales * hz) > MAXIMO_SEGUNDOS + 1:
        raise AudioInvalido(f"El clip no puede pasar de {MAXIMO_SEGUNDOS} segundos")
    if canales == 1:
        return hz, cuadros
    muestras = array("h")
    muestras.frombytes(cuadros[: len(cuadros) - len(cuadros) % (2 * canales)])
    mono = array("h", (sum(muestras[i:i + canales]) // canales
                       for i in range(0, len(muestras), canales)))
    return hz, mono.tobytes()


# --- WebM -> Ogg -------------------------------------------------------------------------

EBML, SEGMENTO, PISTAS, PISTA, CLUSTER, GRUPO = (
    0x1A45DFA3, 0x18538067, 0x1654AE6B, 0xAE, 0x1F43B675, 0xA0)
NUMERO_PISTA, CODEC, CODEC_PRIVADO, AUDIO, CANALES = 0xD7, 0x86, 0x63A2, 0xE1, 0x9F
BLOQUE_SIMPLE, BLOQUE = 0xA3, 0xA1
# Se entra en estos (su tamaño puede ser "desconocido" si el navegador grabó en vivo).
CONTENEDORES = {SEGMENTO, PISTAS, PISTA, CLUSTER, GRUPO, AUDIO}


def _vint(datos, pos, es_id=False):
    """(valor, largo) de un entero de largo variable de EBML. Tamaño desconocido -> None."""
    if pos >= len(datos):
        raise AudioInvalido("El WebM está cortado")
    primero = datos[pos]
    largo = next((i + 1 for i in range(8) if primero & (0x80 >> i)), None)
    if largo is None or pos + largo > len(datos):
        raise AudioInvalido("El WebM está dañado")
    valor = int.from_bytes(datos[pos:pos + largo], "big")
    if es_id:
        return valor, largo
    valor &= (1 << (7 * largo)) - 1
    return (None if valor == (1 << (7 * largo)) - 1 else valor), largo


def paquetes_de_webm(datos):
    """(OpusHead o None, canales, [paquetes Opus]) de la pista Opus del WebM."""
    if not datos.startswith(b"\x1a\x45\xdf\xa3"):
        raise AudioInvalido("El audio no es WebM")
    pistas, pista, paquetes, pos = {}, {}, [], 0
    while pos < len(datos):
        ident, n = _vint(datos, pos, es_id=True)
        tam, m = _vint(datos, pos + n)
        inicio = pos + n + m
        if ident in CONTENEDORES:
            if ident == PISTA:
                pista = {}
            pos = inicio
            continue
        if tam is None:
            raise AudioInvalido("El WebM tiene un elemento de tamaño desconocido")
        cuerpo = datos[inicio:inicio + tam]
        if ident == NUMERO_PISTA:
            pista["numero"] = int.from_bytes(cuerpo, "big")
            pistas[pista["numero"]] = pista
        elif ident == CODEC:
            pista["codec"] = cuerpo.decode("ascii", "replace")
        elif ident == CODEC_PRIVADO:
            pista["privado"] = cuerpo
        elif ident == CANALES:
            pista["canales"] = int.from_bytes(cuerpo, "big")
        elif ident in (BLOQUE_SIMPLE, BLOQUE):
            numero, k = _vint(cuerpo, 0)
            if pistas.get(numero, {}).get("codec") == "A_OPUS":
                if cuerpo[k + 2] & 0x06:
                    raise AudioInvalido("El WebM usa bloques agrupados (lacing)")
                paquetes.append(cuerpo[k + 3:])
        pos = inicio + tam
    opus = next((p for p in pistas.values() if p.get("codec") == "A_OPUS"), None)
    if opus is None:
        raise AudioInvalido("El WebM no trae audio Opus")
    return opus.get("privado"), opus.get("canales", 1), paquetes


def muestras_opus(paquete):
    """Muestras a 48 kHz de un paquete Opus, según su primer byte (RFC 6716, 3.1)."""
    if not paquete:
        return 0
    config, cuenta = paquete[0] >> 3, paquete[0] & 3
    if config < 12:
        ms = (10, 20, 40, 60)[config % 4]
    elif config < 16:
        ms = (10, 20)[config % 2]
    else:
        ms = (2.5, 5, 10, 20)[config % 4]
    cuadros = 1 if cuenta == 0 else 2 if cuenta in (1, 2) else (paquete[1] & 0x3F if len(paquete) > 1 else 0)
    return int(cuadros * ms * 48)


def ogg_de_webm(datos):
    cabecera, canales, paquetes = paquetes_de_webm(datos)
    if not paquetes:
        raise AudioInvalido("El clip no trae audio")
    if sum(muestras_opus(p) for p in paquetes) / 48000 > MAXIMO_SEGUNDOS + 1:
        raise AudioInvalido(f"El clip no puede pasar de {MAXIMO_SEGUNDOS} segundos")
    if not cabecera or not cabecera.startswith(b"OpusHead"):
        cabecera = b"OpusHead" + struct.pack("<BBHIhB", 1, canales, 312, 48000, 0, 0)
    vendedor = b"audiencias"
    etiquetas = b"OpusTags" + struct.pack("<I", len(vendedor)) + vendedor + struct.pack("<I", 0)
    serie, salida, posicion = 0x41554449, [], 0
    salida.append(_pagina(cabecera, 0, serie, 0, 0x02))
    salida.append(_pagina(etiquetas, 0, serie, 1, 0x00))
    for i, p in enumerate(paquetes):
        posicion += muestras_opus(p)
        salida.append(_pagina(p, posicion, serie, i + 2, 0x04 if i == len(paquetes) - 1 else 0))
    return b"".join(salida)


def _pagina(paquete, granulo, serie, secuencia, tipo):
    """Una página Ogg con un solo paquete (paquetes de hasta 255*255 bytes)."""
    segmentos = [255] * (len(paquete) // 255) + [len(paquete) % 255]
    if len(segmentos) > 255:
        raise AudioInvalido("Un paquete de audio es demasiado grande")
    cabeza = struct.pack("<4sBBqIIIB", b"OggS", 0, tipo, granulo, serie, secuencia, 0,
                         len(segmentos)) + bytes(segmentos)
    pagina = cabeza + paquete
    return pagina[:22] + struct.pack("<I", _crc_ogg(pagina)) + pagina[26:]


def _tabla_crc():
    tabla = []
    for i in range(256):
        r = i << 24
        for _ in range(8):
            r = ((r << 1) ^ 0x04C11DB7) if r & 0x80000000 else r << 1
        tabla.append(r & 0xFFFFFFFF)
    return tabla


_CRC = _tabla_crc()


def _crc_ogg(datos):
    crc = 0
    for b in datos:
        crc = ((crc << 8) & 0xFFFFFFFF) ^ _CRC[((crc >> 24) & 0xFF) ^ b]
    return crc
