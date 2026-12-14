"""Comparar textos citados contra el original, sin tildes, mayúsculas ni espacios de más."""
import re
import unicodedata

VALORACIONES = re.compile(r"\b(?:mentir\w*|mient[ae]\w*|mint\w*|fals[oa]s?|falsedad\w*|contradi\w*)")
# Preguntas que piden juzgar, aconsejar o predecir. El modelo también las marca.
PIDE_VALORACION = re.compile(
    r"\b(?:culpab\w*|inocen\w*|responsable\w*|mint\w*|mient[ae]\w*|mentir\w*|"
    r"credib\w*|deberia\w*|debe\w* hacer|que hago|que hacer|recomiend\w*|aconsej\w*|"
    r"conviene\w*|estrategia\w*|va\w* a ganar|ganara\w*|perdera\w*|condena\w*|absolv\w*|"
    r"quien tiene la razon|tiene razon)"
)
ENTRE_COMILLAS = re.compile(r'"[^"]*"')


def buscar_literal(citado, original, fuente="video"):
    """Posición (desde, hasta) de `citado` en `original`, o None si no está tal cual.

    Las palabras deben estar seguidas y en el mismo orden; no se aceptan palabras ni
    números cortados. En documentos se tolera la nota al pie pegada a la última palabra.
    """
    return next(buscar_todas(citado, preparar(original), fuente), None)


def preparar(original):
    """El original ya simplificado, para buscar muchas citas en él con `buscar_todas`."""
    return _simplificar(original)


def buscar_todas(citado, preparado, fuente="video"):
    """Como buscar_literal, pero da una por una todas las veces que aparece, en orden."""
    buscado = simplificar(citado)
    if not buscado:
        return
    donde, posiciones = preparado
    for hallado in re.finditer(_con_bordes(buscado, fuente), donde):
        yield posiciones[hallado.start()], posiciones[hallado.end() - 1] + 1


def usa_valoracion(texto):
    """Si dice mentira, falso, contradicción o derivadas fuera de comillas."""
    return bool(VALORACIONES.search(ENTRE_COMILLAS.sub("", simplificar(texto))))


def _con_bordes(buscado, fuente):
    """Patrón que encuentra `buscado` sin aceptar que corte una palabra o un número."""
    antes = r"(?<!\w)" if re.match(r"\w", buscado) else ""
    despues = r"(?!\w)" if re.search(r"\w$", buscado) else ""
    if fuente == "documento" and re.search(r"[^\W\d_]$", buscado):
        # En los PDF el número de una nota al pie queda pegado a la palabra: "guerra29".
        despues = r"(?=\d{1,3}(?!\w)|\W|$)"
    return antes + re.escape(buscado) + despues


def simplificar(texto):
    """Sin tildes, mayúsculas ni espacios de más, para comparar textos."""
    return _simplificar(texto)[0]


def _simplificar(texto):
    """También devuelve, por cada letra del resultado, su posición en el original."""
    letras, posiciones = [], []
    for i, original in enumerate(texto):
        for c in unicodedata.normalize("NFKD", original).lower():
            if unicodedata.combining(c) or unicodedata.category(c) == "Cf":
                continue
            c = " " if c.isspace() else '"' if c in "“”«»" else "'" if c in "‘’" else c
            if c == " " and (not letras or letras[-1] == " "):
                continue
            letras.append(c)
            posiciones.append(i)
    if letras and letras[-1] == " ":
        letras.pop(), posiciones.pop()
    return "".join(letras), posiciones


def sonido(palabra):
    """Clave aproximada de cómo suena una palabra en español (sin tildes ni mayúsculas)."""
    w = re.sub(r"[^a-zñ]", "", simplificar(palabra))
    for antes, despues in (("h", ""), ("ll", "y"), ("qu", "k"), ("c(?=[ei])", "s"), ("c", "k"),
                           ("z", "s"), ("v", "b"), ("y", "i"), ("w", "u")):
        w = re.sub(antes, despues, w)
    return re.sub(r"(.)\1+", r"\1", w)


def claves_de_sonido(texto):
    """Cómo suenan las palabras de un texto, y también cada par seguido, juntas ("Luz Eny")."""
    sonidos = [sonido(w) for w in re.findall(r"\w+", simplificar(texto))]
    return set(sonidos) | {a + b for a, b in zip(sonidos, sonidos[1:])}


def suena_en(nombre, claves, ignorar=()):
    """Si todas las palabras de `nombre` (de 3 letras o más, sin las de `ignorar`) suenan en
    `claves` (de claves_de_sonido): "Ruth Dari" suena en un texto que dice "Ruth Dary"."""
    buscadas = {sonido(w) for w in re.findall(r"\w+", simplificar(nombre))
                if len(w) > 2 and w not in ignorar}
    return bool(buscadas) and buscadas <= claves
