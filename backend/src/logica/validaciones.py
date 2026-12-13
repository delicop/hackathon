"""Reglas de lo que se acepta del cliente."""
import base64
import binascii
import re

MAXIMO_PREGUNTA = 500
MAXIMO_TURNOS = 4
MAXIMO_RESPUESTA_HISTORIAL = 4000  # más largo se rechaza; luego se recorta para el modelo
MAXIMO_TEXTO_VOZ = 1500
MAXIMO_AUDIO_BYTES = 3 * 1024 * 1024  # 30 s de WAV a 16 kHz son ~1 MB; Lambda acepta 6 MB
MAXIMO_NOTA = 1000
MAXIMO_SEGUNDO = 1_000_000
MAXIMO_PREPARADO_POR = 100
VOCES = ("mia", "lupe", "andres")  # la primera es la voz por defecto
FORMATOS_AUDIO = ("webm", "ogg", "wav")


class SolicitudInvalida(Exception):
    """Lo que mandó el cliente no sirve. El mensaje se le muestra tal cual."""


def validar_audiencia(cuerpo):
    """Revisa la solicitud y devuelve sus datos limpios, con los opcionales llenos."""
    if not isinstance(cuerpo, dict):
        raise SolicitudInvalida("El cuerpo debe ser un objeto JSON")
    titulo = texto_obligatorio(cuerpo, "titulo", "titulo")
    video = cuerpo.get("video")
    nombre_video = nombre_archivo(video, "video.nombre")
    tipo_video = texto_obligatorio(video, "tipo", "video.tipo")
    if not tipo_video.startswith("video/"):
        raise SolicitudInvalida("video.tipo debe empezar por video/")

    documentos = cuerpo.get("documentos", [])
    if not isinstance(documentos, list):
        raise SolicitudInvalida("documentos debe ser una lista")
    nombres = [nombre_archivo(d, "documentos[].nombre") for d in documentos]
    if len(set(nombres)) != len(nombres):
        raise SolicitudInvalida("Hay documentos con el mismo nombre")

    desfase = cuerpo.get("desfase_seg", 0)
    if type(desfase) is not int or desfase < 0:
        raise SolicitudInvalida("desfase_seg debe ser un entero mayor o igual a 0")

    return {
        "titulo": titulo,
        "video": {"nombre": nombre_video, "tipo": tipo_video},
        "documentos": [{"nombre": n} for n in nombres],
        "desfase_seg": desfase,
    }


def validar_pregunta(cuerpo):
    pregunta = texto_obligatorio(cuerpo, "pregunta", "pregunta")
    if len(pregunta) > MAXIMO_PREGUNTA:
        raise SolicitudInvalida(f"pregunta no puede pasar de {MAXIMO_PREGUNTA} caracteres")
    return pregunta


def texto_obligatorio(objeto, campo, donde):
    valor = objeto.get(campo) if isinstance(objeto, dict) else None
    if not isinstance(valor, str) or not valor.strip():
        raise SolicitudInvalida(f"Falta {donde}")
    return valor.strip()


def nombre_archivo(objeto, donde):
    nombre = texto_obligatorio(objeto, "nombre", donde)
    if len(nombre) > 200 or re.search(r"[/\\\x00-\x1f]", nombre):
        raise SolicitudInvalida(f"{donde} no es un nombre de archivo válido")
    return nombre


def validar_historial(cuerpo):
    """Lista opcional de {pregunta, respuesta}; se quedan los últimos 4 turnos."""
    historial = cuerpo.get("historial") if isinstance(cuerpo, dict) else None
    if historial is None:
        return []
    if not isinstance(historial, list):
        raise SolicitudInvalida("historial debe ser una lista")
    limpio = []
    for turno in historial[-MAXIMO_TURNOS:]:
        if not isinstance(turno, dict):
            raise SolicitudInvalida("Cada turno del historial debe ser un objeto")
        pregunta, respuesta = turno.get("pregunta"), turno.get("respuesta", "")
        if not isinstance(pregunta, str) or not pregunta.strip() or len(pregunta) > MAXIMO_PREGUNTA:
            raise SolicitudInvalida(
                f"historial[].pregunta es obligatoria y no puede pasar de {MAXIMO_PREGUNTA} caracteres"
            )
        if not isinstance(respuesta, str) or len(respuesta) > MAXIMO_RESPUESTA_HISTORIAL:
            raise SolicitudInvalida(
                f"historial[].respuesta debe ser texto de hasta {MAXIMO_RESPUESTA_HISTORIAL} caracteres"
            )
        limpio.append({"pregunta": pregunta.strip(), "respuesta": respuesta.strip()})
    return limpio


def validar_texto_voz(cuerpo):
    texto = texto_obligatorio(cuerpo, "texto", "texto")
    if len(texto) > MAXIMO_TEXTO_VOZ:
        raise SolicitudInvalida(f"texto no puede pasar de {MAXIMO_TEXTO_VOZ} caracteres")
    return texto


def validar_voz(cuerpo):
    voz = cuerpo.get("voz")
    if voz is None:
        return VOCES[0]
    if voz not in VOCES:
        raise SolicitudInvalida(f"voz debe ser una de: {', '.join(VOCES)}")
    return voz


def validar_nota(cuerpo):
    """Devuelve (texto, inicio_seg o None)."""
    texto = texto_obligatorio(cuerpo, "texto", "texto")
    if len(texto) > MAXIMO_NOTA:
        raise SolicitudInvalida(f"texto no puede pasar de {MAXIMO_NOTA} caracteres")
    inicio = cuerpo.get("inicio_seg")
    if inicio is not None and (type(inicio) is not int or not 0 <= inicio <= MAXIMO_SEGUNDO):
        raise SolicitudInvalida("inicio_seg debe ser un entero mayor o igual a 0")
    return texto, inicio


def validar_preparado_por(cuerpo):
    """Texto limpio o None. El cuerpo y el campo son opcionales."""
    if not isinstance(cuerpo, dict):
        raise SolicitudInvalida("El cuerpo debe ser un objeto JSON")
    nombre = cuerpo.get("preparado_por")
    if nombre is None:
        return None
    if not isinstance(nombre, str) or len(nombre.strip()) > MAXIMO_PREPARADO_POR:
        raise SolicitudInvalida(
            f"preparado_por debe ser texto de hasta {MAXIMO_PREPARADO_POR} caracteres"
        )
    return " ".join(nombre.split()) or None


def validar_audio(cuerpo):
    """Devuelve (bytes, formato)."""
    formato = texto_obligatorio(cuerpo, "formato", "formato").lower()
    if formato not in FORMATOS_AUDIO:
        raise SolicitudInvalida(f"formato debe ser uno de: {', '.join(FORMATOS_AUDIO)}")
    codificado = texto_obligatorio(cuerpo, "audio_base64", "audio_base64")
    if len(codificado) > MAXIMO_AUDIO_BYTES * 4 // 3 + 4:
        raise SolicitudInvalida("El audio es demasiado grande: máximo 30 segundos")
    try:
        audio = base64.b64decode(codificado, validate=True)
    except (binascii.Error, ValueError):
        raise SolicitudInvalida("audio_base64 no es base64 válido")
    if not audio:
        raise SolicitudInvalida("El audio está vacío")
    return audio, formato
