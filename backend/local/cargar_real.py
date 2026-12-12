"""Carga en la API local el tramo real con los hechos escritos a mano y su transcripción.

Demostración: aún no los extrae el modelo (paso B3). Con la API encendida, desde backend/:
  uv run --no-project --python 3.12 --with boto3 python local/cargar_real.py ../material
"""
import json
import os
import sys
import unicodedata
import urllib.request
from pathlib import Path

API = os.environ.get("API", "http://localhost:8000")
os.environ.update(
    AWS_ACCESS_KEY_ID="local", AWS_SECRET_ACCESS_KEY="local", AWS_REGION="us-east-1",
    AWS_ENDPOINT_URL=os.environ.get("S3_LOCAL", "http://localhost:9000"),
    BUCKET="audiencias-datos-local", TABLA="audiencias", S3_ESTILO="path",
)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from servicios import almacen, repositorio

PDFS = ["seriec_352_esp.pdf", "alefest.pdf", "alefrep.pdf"]


def simple(texto):
    sin_tildes = unicodedata.normalize("NFD", texto.lower())
    return " ".join("".join(c for c in sin_tildes if not unicodedata.combining(c)).split())


def ubicar(borrador, segmentos):
    """El tiempo sale de la transcripción. Si una cita no existe en ella, falla."""
    texto, limites = "", []
    for s in segmentos:
        texto += simple(s["texto"]) + " "
        limites.append((len(texto), s))
    hechos = []
    for tipo, resumen, cita in borrador:
        desde = texto.find(simple(cita))
        if desde < 0 or len(cita) > 200:
            raise SystemExit(f"Cita no encontrada o muy larga: {cita}")
        hasta = desde + len(simple(cita)) - 1
        tramo = [next(s for fin, s in limites if p < fin) for p in (desde, hasta)]
        hechos.append(
            {"inicio_seg": int(tramo[0]["inicio"]), "fin_seg": int(tramo[1]["fin"]),
             "hablante_id": "spk_0", "tipo": tipo, "texto": resumen, "cita": cita}
        )
    hechos.sort(key=lambda h: h["inicio_seg"])
    return [{"hecho_id": f"h_{i:04d}", **h} for i, h in enumerate(hechos, 1)]


def a_turnos(segmentos):
    """Whisper no separa hablantes: `hablante_id` queda en null.

    Cada turno dura al menos 1 segundo, aunque empiece y termine en el mismo.
    """
    return [
        {"inicio_seg": int(s["inicio"]), "fin_seg": max(int(s["fin"]), int(s["inicio"]) + 1),
         "hablante_id": None, "texto": s["texto"]}
        for s in segmentos
    ]


def subir(enlace, archivo):
    urllib.request.urlopen(urllib.request.Request(
        enlace["url"], data=archivo.read_bytes(), method="PUT", headers=enlace["encabezados"]))


material = Path(sys.argv[1])
segmentos = json.loads((material / "whisper.json").read_text())
hechos = ubicar(json.loads((material / "hechos_borrador.json").read_text()), segmentos)
turnos = a_turnos(segmentos)
solicitud = {
    "titulo": "Caso Carvajal Carvajal vs. Colombia - Judith Carvajal",
    "video": {"nombre": "tramo.mp4", "tipo": "video/mp4"},
    "documentos": [{"nombre": n} for n in PDFS],
    "desfase_seg": 926,
}
creada = json.load(urllib.request.urlopen(urllib.request.Request(
    API + "/audiencias", data=json.dumps(solicitud).encode(), method="POST")))
subir(creada["subida_video"], material / "tramo.mp4")
for enlace in creada["subida_documentos"]:
    subir(enlace, material / enlace["nombre"])
almacen.guardar_turnos(creada["audiencia_id"], turnos)
repositorio.guardar_hechos(creada["audiencia_id"], hechos)
repositorio.cambiar_estado(
    repositorio.leer_meta(creada["audiencia_id"]), "lista", duracion_seg=2062,
    hablantes=[{"hablante_id": "spk_0", "nombre": "Judith Carvajal (declarante)"}],
)
print(creada["audiencia_id"], len(hechos), "hechos,", len(turnos), "turnos")
