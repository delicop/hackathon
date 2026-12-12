"""Reglas de lo que se acepta al crear una audiencia o hacer una pregunta (rutas 1 y 7)."""
import re

MAXIMO_PREGUNTA = 500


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
