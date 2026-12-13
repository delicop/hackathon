"""Reconocer en el chat la orden de anotar algo y separar el texto de la persona.

Se hace con reglas, sin el modelo: la nota debe quedar con las palabras exactas de quien la
dicta. La orden tiene que abrir el mensaje; una pregunta que solo mencione el informe o las
notas ("¿qué dice el informe de la Fiscalía?") sigue siendo una pregunta.
"""
import re

PIDE_TEXTO = (
    "¿Qué quieres que anote? Dímelo en el mismo mensaje, por ejemplo: "
    "\"anota en el informe que hay que pedir copia del expediente\"."
)

_CORTESIA = (
    r"(?:(?:por favor|porfa(?:vor)?|oye|mira|hola|bueno|ok|okey|listo|vale|gracias|perfecto|"
    r"entonces|ahora|también|y)\b[\s,.:;!]*)*"
)
# "anota" ya es una orden por sí sola; "agrega" o "pon" solo si dicen dónde o "una nota".
_ANOTAR = r"(?:an[oó]ta(?:me|lo|r)?|an[oó]te(?:me|n|s)?|ap[uú]nta(?:me|r)?|ap[uú]nte(?:me|s)?|toma(?:r)? nota)"
_PONER = (
    r"(?:agr[eé]ga(?:me|r|lo)?|agr[eé]gue(?:me|s|n)?|a[ñn][aá]d[ea](?:me|s)?|a[ñn]adir|"
    r"col[oó]ca(?:me|r|lo)?|col[oó]que(?:me|s|n)?|p[oó]n(?:me|er|ga|gas|game|lo)?|"
    r"incl[uú]y[ea](?:me|s)?|incluir|escr[ií]b[ea](?:me|s)?|escribir|"
    r"gu[aá]rda(?:me|r)?|gu[aá]rde(?:me|s)?|d[eé]ja(?:me|r)?|d[eé]je(?:me|s)?|"
    r"reg[ií]stra(?:me|r)?|reg[ií]stre(?:me|s)?|haz(?:me)?|hacer|crea(?:r|me)?)"
)
_PIDE = (
    r"(?:(?:me )?(?:puedes|puede|podr[ií]as|podr[ií]a)|quiero(?: que)?|necesito(?: que)?|"
    r"quisiera(?: que)?)\s+(?:por favor\s+)?(?:me\s+)?"
)
_LUGAR = r"(?:(?:en|a|al|como)\s+(?:el\s+|la\s+|las\s+|mis\s+|los\s+)?(?:informe|reporte|notas?|apuntes)(?:\s+del?\s+(?:abogado|caso|informe))?)"
_NOTA = r"(?:(?:una|la|esta|otra)\s+(?:nota|anotaci[oó]n)|(?:esto|eso|lo siguiente)\b)"
_HASTA_EL_TEXTO = r"\s*(?:[,:;.\-–—]+\s*)?(?:(?:que|de que)\s+(?:diga|dice)\s*(?:[,:]\s*)?(?:que\b\s*)?|(?:de\s+)?que\b\s*|lo siguiente\b\s*)?[,:;\-–—\s]*"

ORDEN = re.compile(
    rf"^[\s¡]*{_CORTESIA}(?P<pregunta>¿\s*)?(?P<pide>{_PIDE})?{_CORTESIA}"
    rf"(?:(?P<anotar>{_ANOTAR})\b(?:\s+por favor\b)?,?(?:\s+{_NOTA})?(?:,?\s+{_LUGAR}\b)?(?:\s+{_NOTA})?"
    rf"|{_PONER}\b(?:\s+por favor\b)?,?\s+(?:{_NOTA}(?:\s+{_LUGAR}\b)?|{_LUGAR}\b(?:\s*,?\s+{_NOTA})?))"
    rf"(?:,?\s+por favor\b)?{_HASTA_EL_TEXTO}",
    re.IGNORECASE,
)


def separar_orden(mensaje):
    """None si el mensaje no es una orden de anotar; si lo es, el texto que sigue a la orden
    (vacío si no dice qué anotar), sin cambiarle nada más."""
    hallado = ORDEN.match(mensaje)
    if not hallado:
        return None
    # "¿Anota la secretaria...?" pregunta por alguien; "¿puedes anotar...?" sí es una orden.
    # Al dictar por voz se pierde el "¿", por eso también cuenta un "?" suelto al final.
    suelta = mensaje.rstrip().endswith("?") and "¿" not in mensaje
    if (hallado["pregunta"] or suelta) and not hallado["pide"]:
        return None
    texto = mensaje[hallado.end():].strip()
    if (hallado["pregunta"] or suelta) and texto.endswith("?") and "¿" not in texto:
        texto = texto[:-1].rstrip()  # cierra la pregunta de la orden, no la nota
    return texto if re.search(r"\w", texto) else ""


def confirmacion(texto):
    return f"Listo, quedó en las notas del informe: «{texto}»"
