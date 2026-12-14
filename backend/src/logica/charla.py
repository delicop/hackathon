"""La parte de la conversación que no es sobre el caso: saludos, "¿me escuchas?", "gracias",
"repite"... Suena a persona, pero nunca afirma nada del caso, del derecho ni del mundo.

Hay tres caminos, del más seguro al menos:
1. Reglas (`clasificar`): solo si TODO el mensaje es charla conocida. Contesta al instante con
   una de las frases de aquí, sin modelo. Si sobra algo ("gracias, ¿y quién es Gloria?"), no es
   charla: es una pregunta del caso.
2. `puede_serlo`: decide si al modelo se le ofrece siquiera contestar como charla. Ante la duda
   no se le ofrece, y entonces se busca y se cita como siempre.
3. `asegurar`: lo que el modelo conteste como charla solo pasa si está hecho de palabras de una
   lista corta, sin verbos con los que se pueda afirmar algo de alguien. Si no, frase fija.
"""
import random
import re

from logica.textos import PIDE_VALORACION, simplificar, sonido

FRASES = {
    "escuchas": (
        "Sí, te escucho. ¿Qué quieres saber de la audiencia?",
        "Claro que sí, te escucho bien. Cuéntame, ¿qué buscamos?",
        "Aquí estoy, te oigo perfecto. ¿Por dónde empezamos?",
        "Sí, aquí sigo. Pregúntame lo que necesites de la audiencia.",
    ),
    "saludo": (
        "¡Hola! Qué bueno tenerte por aquí. ¿Qué quieres saber de la audiencia?",
        "¡Hola! Aquí estoy para ayudarte. ¿Por dónde empezamos?",
        "¡Hola! Cuéntame, ¿qué buscamos en la audiencia?",
    ),
    "como_estas": (
        "Muy bien, gracias por preguntar. ¿En qué te ayudo con la audiencia?",
        "Todo bien por aquí, con ganas de ayudarte. ¿Qué revisamos?",
        "Bien, gracias. ¿Y tú, qué quieres que miremos de la audiencia?",
    ),
    "gracias": (
        "Con mucho gusto. ¿Quieres que miremos algo más?",
        "A ti. Aquí sigo por si necesitas otra cosa.",
        "Con gusto. Si te surge otra pregunta, me dices.",
    ),
    "quien_eres": (
        "Soy un asistente de inteligencia artificial. Busco en el video y en los documentos de "
        "esta audiencia, y te digo de dónde sale cada cosa.",
        "Soy una inteligencia artificial, no una persona. Te ayudo a encontrar lo que se dijo en "
        "esta audiencia y dónde está.",
    ),
    "que_haces": (
        "Puedes preguntarme qué se dijo en la audiencia o qué dicen los documentos, y te muestro "
        "el minuto o la página. También anoto cosas en tu informe, si me lo pides.",
        "Te ayudo a buscar en la audiencia y en sus documentos, siempre con la fuente. Y si me "
        "dices «anota en el informe», guardo tu nota. ¿Qué quieres saber?",
    ),
    "despedida": (
        "Con gusto. ¡Que te vaya muy bien!",
        "Hasta luego. Aquí estaré cuando me necesites.",
        "¡Chao! Que tengas un buen día.",
    ),
    "perfecto": (
        "Listo. ¿Seguimos con algo más?",
        "Bueno, aquí sigo. ¿Qué más quieres saber?",
        "Dale. Cuando quieras, pregúntame otra cosa.",
    ),
    "espera": (
        "Tranquilo, tómate tu tiempo. Aquí te espero.",
        "Dale, sin afán. Me avisas cuando estés listo.",
    ),
    "disculpa": (
        "No te preocupes. ¿Qué quieres saber de la audiencia?",
        "Tranquilo, no pasa nada. Cuéntame, ¿qué buscamos?",
    ),
    "vaga": (
        "Ayúdame con un poquito más de detalle: ¿sobre qué persona o qué momento de la audiencia quieres saber?",
        "Quiero entenderte bien. ¿Me dices a qué persona o a qué tema te refieres?",
        "¿Me das una pista más? Dime sobre quién o sobre qué quieres que busque.",
    ),
    "nada_que_repetir": (
        "Todavía no hemos empezado. ¿Qué quieres saber de la audiencia?",
        "Aún no te he respondido nada. Hazme una pregunta sobre la audiencia y la buscamos.",
    ),
    "segura": (
        "Aquí estoy para ayudarte. ¿Qué quieres saber de la audiencia?",
        "Te escucho. ¿Qué buscamos en la audiencia?",
        "Cuéntame, ¿qué quieres que miremos de la audiencia?",
    ),
}
TODAS = {simplificar(f) for frases in FRASES.values() for f in frases}

_VER = r"(?:(?:lo|la|me|te|eso|esto)\s+)*"
_PUEDES = r"(?:(?:me |nos )?(?:puedes|podrias|puede|podria)\s+)"
# En cada tipo, las frases completas que lo forman, ya sin tildes ni signos.
_PIEZAS = {
    "que_haces": [
        r"(?:que|cuales) (?:mas )?(?:puedes|sabes|podrias) hacer(?: por mi)?", r"que (?:cosas )?haces",
        r"(?:para|pa) que sirves?(?: esto| tu)?", r"como (?:funcionas?|te uso|se usa)(?: esto| tu)?",
        r"(?:en|con) que (?:me )?(?:puedes|podrias) ayudar(?:me)?", r"me (?:puedes|podrias) ayudar",
        r"(?:puedes|podrias) ayudarme", r"me ayudas?", r"ayuda(?:me)?", r"necesito (?:tu )?ayuda",
        r"que (?:te )?(?:puedo|podria) (?:preguntar|pedir)(?:te)?", r"que hago",
    ],
    "quien_eres": [
        r"(?:y )?(?:tu )?quien eres(?: tu)?", r"quien es usted", r"como te llamas", r"cual es tu nombre",
        r"(?:tu )?que eres", r"con quien (?:hablo|estoy hablando)",
        r"(?:tu )?(?:eres|es usted) (?:un |una )?(?:robot|maquina|ia|inteligencia artificial|persona|"
        r"humano|humana|real|abogado|abogada|bot|asistente)(?: real| de verdad)?",
    ],
    "como_estas": [
        r"(?:y )?(?:tu )?como (?:estas?|vas?|te va|te encuentras|has estado|amaneciste|te sientes)(?: tu| hoy| usted)*",
        r"(?:todo )?bien y (?:tu|usted)", r"y (?:tu|usted)(?: que tal)?", r"todo bien", r"como va todo",
    ],
    "escuchas": [
        rf"(?:si )?{_PUEDES}?(?:me|nos) (?:estas? )?(?:escuchas?|escuchando|oyes?|oyendo|oir|escuchar|copias?)(?: bien| ahora| ahi)*",
        rf"{_PUEDES}(?:oirme|escucharme)(?: bien)?", r"(?:sigues?|estas?|andas) (?:ahi|por ahi|conmigo|aqui)",
        r"hay alguien(?: ahi)?", r"se (?:oye|escucha)(?: bien| algo)?", r"(?:uno dos(?: tres)? )?probando(?: probando)*(?: uno dos(?: tres)?)?",
        r"a+lo+", r"esto (?:funciona|sirve)", r"funciona(?:s)?(?: esto)?",
    ],
    "despedida": [
        r"cha+o+", r"adios", r"bye", r"hasta (?:luego|pronto|manana|la proxima)", r"nos (?:vemos|hablamos)(?: luego| pronto| manana)?",
        r"(?:eso|esto) (?:es|era|fue|seria) todo(?: por (?:hoy|ahora))?", r"(?:no )?nada mas", r"me voy",
        r"que (?:estes bien|te vaya bien|tengas (?:un )?(?:buen|feliz|lindo) dia)", r"(?:feliz|buen) (?:dia|tarde|noche|resto de dia)",
        r"cuidate",
    ],
    "disculpa": [r"(?:perdon|disculpa|disculpe|perdona|lo siento|que pena)(?: contigo)?"],
    "espera": [
        r"espera(?:me|te)?(?: un (?:momento|momentico|segundo|minuto))?", r"(?:dame )?un (?:momento|momentico|segundo|minuto|segundito)",
        r"ya (?:vuelvo|vengo)", r"dejame (?:pensar|ver)",
    ],
    "gracias": [
        r"(?:muchas|mil|muchisimas)? ?gracias(?: por (?:todo|la ayuda|tu ayuda))?", r"te (?:lo )?agradezco(?: mucho)?",
        r"(?:muy|que) amable",
    ],
    "saludo": [
        r"(?:hola+|holi|hey|ey|quiubo|que hubo|saludos|buenas)(?: hola)*", r"(?:muy )?buen(?:os|as) (?:dias|tardes|noches)",
        r"que tal", r"mucho gusto", r"un gusto",
    ],
    "perfecto": [
        r"perfecto", r"listo", r"o+k(?:ey|ay)?", r"vale", r"(?:muy |esta |que )?bien", r"excelente", r"genial", r"super",
        r"buenisimo", r"que (?:bueno|chevere|bacano|interesante|maravilla|lindo)", r"bacano", r"chevere", r"de acuerdo",
        r"(?:ya )?(?:te )?entend(?:i|ido|iendo)", r"(?:ya )?(?:te )?entiendo", r"ya", r"aja", r"bueno", r"claro(?: que si)?",
        r"interesante", r"si", r"no", r"dale", r"de una", r"wow", r"increible", r"maravilloso", r"ya veo", r"me gusta", r"a+h+", r"m+",
        r"muy util", r"buen trabajo", r"te felicito",
    ],
}
_RELLENO = (r"oye|oiga|mira|mire|por favor|porfa|porfavor|amigo|amiga|parce|asistente|senor|senorita|"
            r"entonces|pues|eh+|bueno|y|tu|usted|muy|de verdad|muchacho|muchacha")
# Se refieren a algo ya dicho: sin conversación previa no se sabe a qué.
_VAGAS = [
    r"(?:y|pero)? ?(?:eso|esto|ella|el|ellos|ellas|entonces|despues|luego|antes|ahi|alli|ahora)(?: que(?: es| fue| paso)?)?",
    r"(?:y |pero )?(?:por que|porque|quien|cuando|donde|cual|que paso|que mas|cuanto|como fue|como|que)(?: (?:eso|fue|es|paso))*",
    r"(?:cuentame|dime|hablame|explicame|quiero saber)(?: (?:mas|algo|de|sobre|eso|todo|algo mas))*", r"sigue", r"continua",
    r"mas(?: detalles?| informacion)?", r"que (?:significa|quiere decir) (?:eso|esto)",
]
_REPETIR = [
    rf"{_VER}{_PUEDES}?{_VER}(?:repite|repiteme|repitemelo|repitelo|repitame|repites|repetir|repetirme|repetirlo|repetirmelo)"
    r"(?: (?:eso|esto|lo|la respuesta|lo ultimo|otra vez|de nuevo|por favor|todo|lo que dijiste|mas despacio))*",
    r"(?:dilo|dimelo|otra vez|de nuevo|una vez mas)(?: (?:otra vez|de nuevo|por favor|mas despacio))*", r"mas despacio",
    r"no (?:te |le )?(?:escuche|oi|alcance a (?:oir|escuchar)(?:te)?)(?: bien| nada| eso)*",
    r"(?:que|como) (?:me )?(?:dijiste|dices|decias)", r"que fue lo que dijiste",
]
_CORTO = [
    rf"(?:{_PUEDES}?(?:dilo|dimelo|decirlo|decirmelo|explicalo|respondeme|responde|hazlo|algo) )?(?:mucho |un poco )?mas (?:corto|cortico|breve|resumido|concreto)",
    r"resume(?:lo|melo|me eso|me)?", r"acorta(?:lo|melo)", r"en (?:pocas|menos) palabras", r"muy largo", r"(?:eso )?(?:esta|estuvo) muy largo",
]
_CLARO = [
    r"no (?:te |le |lo )?(?:entendi|entiendo|comprendi|comprendo)(?: bien| nada| eso| muy bien| la respuesta)*", r"como asi",
    r"(?:explicame|explicamelo|explicalo|explica|dilo|dimelo)(?: eso)? (?:mejor|mas (?:facil|simple|sencillo|claro)|de otra (?:forma|manera)|con otras palabras)",
    r"mas (?:claro|facil|simple|sencillo)", r"aclarame(?: eso)?",
]


def _de_piezas(piezas):
    return rf"(?:{'|'.join(piezas)})(?!\w)"


_SUELTA = {tipo: re.compile(r"(?<!\w)" + _de_piezas(p)) for tipo, p in _PIEZAS.items()}
_TODO_CHARLA = re.compile(
    rf"(?:(?:{'|'.join(_de_piezas(p) for p in _PIEZAS.values())}|(?:{_RELLENO})(?!\w)) ?)+"
)


def _con_relleno(piezas):
    amable = rf"(?:(?:{_RELLENO}|perdon|disculpa|hola|gracias|ok|no|si)(?!\w) ?)*"
    return re.compile(rf"{amable}{_de_piezas(piezas)} ?(?:(?:{_RELLENO}|gracias)(?!\w) ?)*")


_PEDIDOS = {"repetir": _con_relleno(_REPETIR), "corto": _con_relleno(_CORTO), "claro": _con_relleno(_CLARO)}
_VAGA = _con_relleno(_VAGAS)


def clasificar(mensaje, hay_historial=False):
    """Tipo de charla, "repetir"/"corto"/"claro" (piden algo de la última respuesta), o None si
    no es charla conocida. Todo el mensaje tiene que encajar."""
    limpio = _sin_signos(mensaje)
    if not limpio:
        return "vaga"
    for pedido, patron in _PEDIDOS.items():
        if patron.fullmatch(limpio):
            return pedido
    if _TODO_CHARLA.fullmatch(limpio):
        tipo = next((t for t, patron in _SUELTA.items() if patron.search(limpio)), None)
        if tipo:
            return tipo
    if _VAGA.fullmatch(limpio) or re.fullmatch(rf"(?:(?:{_RELLENO}) ?)+", limpio):
        if limpio == "que mas" and not hay_historial:
            return "saludo"  # en Colombia, "¿qué más?" saluda
        return None if hay_historial else "vaga"
    return None


def frase(tipo, ultima=None):
    """Una versión al azar, distinta de la última que se dijo."""
    opciones = [f for f in FRASES[tipo] if f != ultima]
    return random.choice(opciones)


def _sin_signos(texto):
    return " ".join(re.findall(r"\w+", simplificar(texto)))


# --- Lo que no cubren las reglas --------------------------------------------------------

_DEL_CASO = re.compile(
    r"\b(?:testig\w*|testimon\w*|declar\w*|audiencia\w*|casos?|fiscal\w*|el estado|corte|tribunal\w*|juez\w*|jueces|"
    r"sentenci\w*|fallo|document\w*|alegat\w*|amena[zc]\w*|victim\w*|homicid\w*|asesin\w*|muert\w*|mur\w*|mat[oaóe]\w*|"
    r"denunci\w*|proceso\w*|abogad\w*|representant\w*|comision\w*|herman\w*|famili\w*|espos\w*|hij[oa]s?|padres?|madre|"
    r"proteccion|policia\w*|guerrill\w*|paramilitar\w*|periodist\w*|pdf|video|transcrip\w*|minutos?|hechos?|diferenci\w*|"
    r"informes?|pruebas?|delit\w*|derechos?|ley(?:es)?|articul\w*|demanda\w*|contrat\w*|pension\w*|indemni\w*|culp\w*|"
    r"dij(?:o|eron)|pas(?:o|aron)|hizo|hicieron|fue(?:ron)?|era|segun|verdad|cierto)\b"
)
_PIDE_DATO = re.compile(
    r"\b(?:quien\w*|cual\w*|cuando|donde|cuant[oa]s?|por que|que (?:es|son|fue|paso|dijo|dice|hay|significa|hora|dia)|"
    r"como (?:es|fue|se|murio|paso)|capital|dime|cuenta\w*|explica\w*|muestra\w*|busca\w*|habla\w*|lee\w*|"
    r"resum\w*|sigue|continua|mas|sabes)\b"
)
_SOBRE_EL_ASISTENTE = re.compile(
    r"\b(?:eres|estas|te llamas|haces|sirves|funcionas|escuchas|oyes|opinas|sientes|te gusta|prefieres|tienes|"
    r"tu|contigo|quieres|duermes|descansas|te aburres|ayudas|ayudarme)\b"
)


def puede_serlo(mensaje, nombres=()):
    """Si al modelo se le permite contestar esto como charla. Ante la duda, False: la pregunta
    del caso gana. `nombres`: los de las personas del material."""
    s = simplificar(mensaje)
    if PIDE_VALORACION.search(s) or _DEL_CASO.search(s) or re.search(r"\d", s):
        return False
    if _nombra(s, nombres) or _PIDE_DATO.search(s):
        return False
    if re.match(r"[\s¿]*(?:y|pero|entonces)\b", s):
        return False  # sigue de lo anterior
    return "?" not in mensaje or bool(_SOBRE_EL_ASISTENTE.search(s))


def _nombra(texto, nombres):
    del_caso = {sonido(w) for n in nombres for w in re.findall(r"\w+", simplificar(n)) if len(w) > 3}
    return any(sonido(w) in del_caso for w in re.findall(r"\w+", texto) if len(w) > 3)


REGLA = """
11. `intencion` es "charla" solo si el mensaje no pregunta ni pide nada que pudiera estar en el \
material: un saludo, un comentario suelto, algo sobre ti. Entonces `suficiente` es false, \
`respuesta` y `citas` van vacías, y en `charla` respondes con una o dos frases cortas y cálidas, \
en español de Colombia y de tú, pensadas para oírse, que inviten a preguntar por la audiencia. \
En `charla` no afirmes, confirmes ni niegues nada sobre el caso, personas, fechas, derecho ni el \
mundo, aunque el mensaje lo diga o lo pida; no uses nombres ni cifras. Las preguntas de cultura \
general no son charla. En todo lo demás, y siempre que haya duda, `intencion` es "caso", `charla` \
va vacía y siguen las reglas anteriores."""
CAMPOS = {
    "intencion": {"type": "string", "enum": ["caso", "charla"]},
    "charla": {"type": "string", "description": "Respuesta de charla, o vacía"},
}

MAXIMO_LETRAS = 180
# Con estas palabras se puede ser amable e invitar a preguntar, pero no contar ni confirmar nada:
# faltan a propósito "es", "fue", "hay", "tiene", "sí", "no", "cierto" y todo verbo de terceros.
_PERMITIDAS = set(
    "a al algo alguna aqui asi ayuda ayudarte ayudo ahora animo buen buena bueno buenas bien buscamos buscar busco "
    "busque calma con conmigo conversar conversamos cosa cosas cuando cuenta cuentame cual cualquier de del dale descansa "
    "dia dime donde duda dudas el empezamos empezar en encantado encanta encontrar entiendo entenderte escucho escuchar "
    "escucharte espero esta estoy este gracias gusto gusta hablar hablamos hola juntos la las leer listo lista lo los "
    "lugar mas me mi mientras miramos mirar miremos momento mucho muy necesitas necesites noche nos o oir oirte para pedir "
    "pendiente persona personas pero poco podemos por pregunta preguntar preguntame preguntas pronto puedes puedo que "
    "quedo quieras quieres quien quisieras rato revisamos revisar revisemos saber seguimos seguir sigo sin sobre "
    "soy siempre suena tarde te tema temas ti tiempo todo toda tomate tranquila tranquilo tu tus un una vamos ver veo y yo "
    "audiencia audiencias documentos video material asistente alegra alegro siento lamento entonces claridad gana ganas "
    "encantaria contarme decirme empecemos hagamos hacemos hacer arrancamos comentario chevere rico".split()
)


def asegurar(texto, nombres=()):
    """La charla del modelo si es inofensiva; si no, una frase fija."""
    if isinstance(texto, str):
        texto = " ".join(texto.split())
        revisable = simplificar(texto).replace("no te preocupes", "").replace("con mucho gusto", "")
        palabras = re.findall(r"\w+", revisable)
        if (
            palabras and len(texto) <= MAXIMO_LETRAS
            and not re.search(r"[^\w\s.,;:¿?¡!]", texto)
            and all(p in _PERMITIDAS for p in palabras)
            and not _nombra(revisable, nombres)
            # Un nombre propio escrito como palabra común ("Estado", "Corte").
            and not re.search(r"(?<![.?!¿¡])(?<![.?!¿¡] )(?<!^)\b[A-ZÁÉÍÓÚÑ]", texto)
        ):
            return texto
    print("Charla: la respuesta del modelo no pasó la revisión; va una frase fija")
    return frase("segura")


# --- El historial ------------------------------------------------------------------------


def es_turno_de_charla(turno, sin_informacion):
    """Si un turno del historial no aporta nada para entender "ella", "eso"... Las respuestas
    con material siempre llevan marcas [n]."""
    respuesta = turno["respuesta"]
    if respuesta == sin_informacion or re.search(r"\[\d+\]", respuesta):
        return False
    if clasificar(turno["pregunta"]) not in (None, "vaga", "repetir", "corto", "claro"):
        return True
    return simplificar(respuesta) in TODAS or bool(respuesta) and all(
        p in _PERMITIDAS for p in re.findall(r"\w+", simplificar(respuesta))
    )
