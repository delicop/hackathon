"""Rehace pasos de una audiencia que ya está en AWS sin volver a transcribir: hablantes,
hechos y diferencias, en ese orden (usa los turnos de S3, los hechos de DynamoDB y el texto
de los PDF guardado en S3).

    uv run --no-project --python 3.12 --with-requirements requirements-dev.txt \
        python local/recalcular_aws.py aud_xxx [pasos...] [--guardar] [--detalle] [--lambda]

pasos: hablantes, hechos, indexar, diferencias, ficha, momentos, tiempos (por defecto,
diferencias). `tiempos` solo pone el segundo exacto en lo ya guardado, sin llamar al modelo, y
antes deja una copia en S3. Usa el perfil hackathon2 (o AWS_PROFILE) y la clave del secreto de
Secrets Manager. Sin --guardar solo muestra lo que saldría (solo hablantes y diferencias). Con
--lambda lo hace y lo guarda la Lambda de procesar.
"""
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("AWS_PROFILE", "hackathon2")
os.environ.setdefault("AWS_REGION", "us-east-1")
os.environ.setdefault("BUCKET", "audiencias-datos-172155959111")
os.environ.setdefault("TABLA", "audiencias")
os.environ.setdefault("MODELO_PROVEEDOR", "anthropic")
os.environ.setdefault("SECRETO_ANTHROPIC", "hackathon/anthropic-api-key")
os.environ.pop("ANTHROPIC_API_KEY", None)  # siempre la del secreto, como en Lambda
for nombre in ("AWS_ENDPOINT_URL", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
    os.environ.pop(nombre, None)
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from logica import diferencias, hablantes, normalizar  # noqa: E402
from servicios import almacen, buscador, modelo, repositorio  # noqa: E402


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    audiencia_id = sys.argv[1]
    pasos = [p for p in sys.argv[2:] if not p.startswith("--")] or ["diferencias"]
    if "--lambda" in sys.argv:
        import boto3
        from botocore.config import Config

        inicio = time.monotonic()
        r = boto3.client("lambda", config=Config(read_timeout=900)).invoke(
            FunctionName="audiencias-procesar-transcripcion",
            Payload=json.dumps({"recalcular": audiencia_id, "pasos": pasos}).encode(),
        )
        print(json.dumps(json.loads(r["Payload"].read()), ensure_ascii=False, indent=1))
        print(f"en {time.monotonic() - inicio:.0f} s")
        return
    meta = repositorio.leer_meta(audiencia_id)
    if not meta or meta["estado"] != "lista":
        raise SystemExit(f"{audiencia_id} no existe o no está lista")
    if "hablantes" in pasos:
        turnos = almacen.leer_turnos(audiencia_id)
        r = hablantes.identificar(turnos, normalizar.resumen(turnos)["hablantes"], modelo.pedir_json)
        print(json.dumps(r, ensure_ascii=False, indent=1))
    if "diferencias" in pasos:
        mostrar_diferencias(audiencia_id)


def mostrar_diferencias(audiencia_id):
    hechos = repositorio.leer_hechos(audiencia_id)
    paginas = buscador.todas_las_paginas(audiencia_id)
    print(f"{len(hechos)} hechos, {len(paginas)} páginas de documentos", flush=True)
    inicio = time.monotonic()
    if "--detalle" in sys.argv:  # muestra cada propuesta del modelo que no fue "mismo"
        original = diferencias.comprobar

        def comprobar(salida, hecho, *resto):
            resultado = original(salida, hecho, *resto)
            if salida.get("resultado") != "mismo":
                print(f"-- {hecho['hecho_id']} {hecho['inicio_seg']}s {hecho['cita']!r}\n   "
                      f"{json.dumps(salida, ensure_ascii=False)}\n   => {resultado[1] or 'GUARDADA'}")
            return resultado

        diferencias.comprobar = comprobar
    r = diferencias.calcular(hechos, paginas, modelo.pedir_json)
    print(f"{len(r['diferencias'])} diferencias de {r['revisados']} hechos revisados "
          f"en {time.monotonic() - inicio:.0f} s; descartadas {r['descartados']}")
    citas = {h["hecho_id"]: h["cita"] for h in hechos}
    for d in r["diferencias"]:
        print(json.dumps({**d, "cita_del_hecho": citas[d["hecho_id"]]}, ensure_ascii=False, indent=1))
    if "--guardar" in sys.argv:
        repositorio.guardar_diferencias(audiencia_id, r["diferencias"])
        print("Guardadas en DynamoDB.")


if __name__ == "__main__":
    main()
