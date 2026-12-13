"""Calcula y guarda las diferencias (ruta 6) de una audiencia que ya está en AWS, sin volver a
transcribir: usa los hechos de DynamoDB y el texto de los PDF guardado en S3.

    uv run --no-project --python 3.12 --with-requirements requirements-dev.txt \
        python local/diferencias_aws.py aud_xxx [--guardar] [--detalle] [--lambda]

Usa el perfil hackathon2 (o AWS_PROFILE) y la clave del secreto de Secrets Manager. Sin
--guardar solo muestra lo que saldría. Con --lambda lo hace (y guarda) la Lambda de procesar.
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

from logica import diferencias  # noqa: E402
from servicios import buscador, modelo, repositorio  # noqa: E402


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    audiencia_id, guardar = sys.argv[1], "--guardar" in sys.argv
    if "--lambda" in sys.argv:  # lo calcula y guarda la Lambda de procesar, en AWS
        import boto3

        inicio = time.monotonic()
        r = boto3.client("lambda", config=boto3.session.Config(read_timeout=900)).invoke(
            FunctionName="audiencias-procesar-transcripcion",
            Payload=json.dumps({"recalcular_diferencias": audiencia_id}).encode(),
        )
        print(json.loads(r["Payload"].read()), f"en {time.monotonic() - inicio:.0f} s")
        return
    meta = repositorio.leer_meta(audiencia_id)
    if not meta or meta["estado"] != "lista":
        raise SystemExit(f"{audiencia_id} no existe o no está lista")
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
    if guardar:
        repositorio.guardar_diferencias(audiencia_id, r["diferencias"])
        print("Guardadas en DynamoDB.")


if __name__ == "__main__":
    main()
