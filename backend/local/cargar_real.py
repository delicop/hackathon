"""Carga en la API local el tramo real, su transcripción y sus hechos.

Con la API encendida, desde backend/:
  uv run --no-project --python 3.12 --with boto3 python local/cargar_real.py ../material
Con --hechos auto usa los que generó local/extraer_hechos.py (material/hechos_auto.json)
en vez de los escritos a mano (material/hechos_borrador.json).
"""
import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path

API = os.environ.get("API", "http://localhost:8000")
os.environ.update(
    AWS_ACCESS_KEY_ID="local", AWS_SECRET_ACCESS_KEY="local", AWS_REGION="us-east-1",
    AWS_ENDPOINT_URL=os.environ.get("S3_LOCAL", "http://localhost:9000"),
    BUCKET="audiencias-datos-local", TABLA="audiencias", S3_ESTILO="path",
)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from logica.normalizar import desde_whisper
from logica.textos import simplificar
from servicios import almacen, repositorio

PDFS = ["seriec_352_esp.pdf", "alefest.pdf", "alefrep.pdf"]


def ubicar(borrador, segmentos):
    """El tiempo sale de la transcripción. Si una cita no existe en ella, falla."""
    texto, limites = "", []
    for s in segmentos:
        texto += simplificar(s["texto"]) + " "
        limites.append((len(texto), s))
    hechos = []
    for tipo, resumen, cita in borrador:
        desde = texto.find(simplificar(cita))
        if desde < 0 or len(cita) > 200:
            raise SystemExit(f"Cita no encontrada o muy larga: {cita}")
        hasta = desde + len(simplificar(cita)) - 1
        tramo = [next(s for fin, s in limites if p < fin) for p in (desde, hasta)]
        hechos.append(
            {"inicio_seg": int(tramo[0]["inicio"]), "fin_seg": int(tramo[1]["fin"]),
             "hablante_id": "spk_0", "tipo": tipo, "texto": resumen, "cita": cita}
        )
    hechos.sort(key=lambda h: h["inicio_seg"])
    return [{"hecho_id": f"h_{i:04d}", **h} for i, h in enumerate(hechos, 1)]


def subir(enlace, archivo):
    urllib.request.urlopen(urllib.request.Request(
        enlace["url"], data=archivo.read_bytes(), method="PUT", headers=enlace["encabezados"]))


opciones = argparse.ArgumentParser()
opciones.add_argument("material", type=Path)
opciones.add_argument("--hechos", choices=["borrador", "auto"], default="borrador")
args = opciones.parse_args()
material = args.material
segmentos = json.loads((material / "whisper.json").read_text())
if args.hechos == "auto":
    hechos = json.loads((material / "hechos_auto.json").read_text())
else:
    hechos = ubicar(json.loads((material / "hechos_borrador.json").read_text()), segmentos)
turnos = desde_whisper(segmentos)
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
