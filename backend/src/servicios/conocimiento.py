"""Knowledge Base de Bedrock (paso B6), con S3 Vectors como almacén.

Los fragmentos se escriben ya cortados en s3://BUCKET/kb/{audiencia_id}/..., cada uno con su
.metadata.json (audiencia_id, fuente, inicio_seg o documento y página), y la KB los indexa sin
volver a cortarlos. Si KB_ID no está definido (local, pruebas), `configurada()` es False.
"""
import json
import os
import time

import boto3

from logica.chat import linea_de_turno
from servicios import almacen

BLOQUE_SEG = 120
ESPERA_SEG = 240
CONSULTA_SEG = 1.5  # entre consultas del estado del trabajo de indexado
MAXIMO_CONSULTA = 1000  # letras de la pregunta que acepta Retrieve

_region = os.environ.get("AWS_REGION", "us-east-1")
_agente = None
_runtime = None


def configurada():
    return bool(os.environ.get("KB_ID")) and bool(os.environ.get("KB_ORIGEN"))


def _clientes():
    global _agente, _runtime
    if _agente is None:
        _agente = boto3.client("bedrock-agent", region_name=_region)
        _runtime = boto3.client("bedrock-agent-runtime", region_name=_region)
    return _agente, _runtime


def prefijo(audiencia_id):
    return f"kb/{audiencia_id}/"


def archivos(audiencia_id, turnos, paginas):
    """[(clave, texto, metadatos)] de los fragmentos de una audiencia (sin tocar S3)."""
    bloques = {}
    for t in sorted(turnos, key=lambda t: t["inicio_seg"]):
        bloques.setdefault(t["inicio_seg"] // BLOQUE_SEG, []).append(t)
    salida = []
    for b in bloques.values():
        inicio = int(b[0]["inicio_seg"])
        salida.append((
            f"{prefijo(audiencia_id)}video/{inicio:06d}.txt",
            "\n".join(linea_de_turno(t) for t in b),
            {"audiencia_id": audiencia_id, "fuente": "video", "inicio_seg": inicio},
        ))
    for p in paginas:
        if not p["texto"].strip():
            continue
        salida.append((
            f"{prefijo(audiencia_id)}documentos/{p['documento']}/{int(p['pagina']):04d}.txt",
            p["texto"],
            {"audiencia_id": audiencia_id, "fuente": "documento", "documento": p["documento"],
             "pagina": int(p["pagina"])},
        ))
    return salida


def publicar(audiencia_id, turnos, paginas):
    """Escribe los fragmentos y sus metadatos en S3. Devuelve cuántos fragmentos son."""
    lista = archivos(audiencia_id, turnos, paginas)
    for clave, texto, metadatos in lista:
        almacen.s3.put_object(Bucket=almacen.BUCKET, Key=clave, Body=texto.encode("utf-8"),
                              ContentType="text/plain; charset=utf-8")
        almacen.s3.put_object(
            Bucket=almacen.BUCKET, Key=f"{clave}.metadata.json",
            Body=json.dumps({"metadataAttributes": metadatos}, ensure_ascii=False).encode("utf-8"),
            ContentType="application/json",
        )
    return len(lista)


def sincronizar(segundos=ESPERA_SEG):
    """Lanza el indexado y espera a que termine, como mucho `segundos`.

    Solo puede correr un indexado a la vez por origen: si hay otro, espera a que termine y
    lanza el suyo. Devuelve el estado final (COMPLETE, FAILED...) o "SIN_TERMINAR".
    """
    agente, _ = _clientes()
    kb, origen = os.environ["KB_ID"], os.environ["KB_ORIGEN"]
    vence = time.monotonic() + segundos
    trabajo = None
    while trabajo is None:
        try:
            trabajo = agente.start_ingestion_job(knowledgeBaseId=kb, dataSourceId=origen)[
                "ingestionJob"]["ingestionJobId"]
        except agente.exceptions.ConflictException:
            if time.monotonic() > vence:
                return "SIN_TERMINAR"
            time.sleep(CONSULTA_SEG * 2)
    while True:
        estado = agente.get_ingestion_job(
            knowledgeBaseId=kb, dataSourceId=origen, ingestionJobId=trabajo
        )["ingestionJob"]
        if estado["status"] in ("COMPLETE", "FAILED", "STOPPED"):
            if estado["status"] != "COMPLETE":
                print(f"Indexado {trabajo}: {estado['status']} {estado.get('failureReasons')}")
            return estado["status"]
        if time.monotonic() > vence:
            return "SIN_TERMINAR"
        time.sleep(CONSULTA_SEG)


def buscar(audiencia_id, texto, fuente, cuantos):
    """Fragmentos {fuente, inicio_seg, texto, documento, pagina} de una audiencia y una fuente."""
    _, runtime = _clientes()
    filtro = {"andAll": [
        {"equals": {"key": "audiencia_id", "value": audiencia_id}},
        {"equals": {"key": "fuente", "value": fuente}},
    ]}
    r = runtime.retrieve(
        knowledgeBaseId=os.environ["KB_ID"],
        retrievalQuery={"text": texto[:MAXIMO_CONSULTA]},
        retrievalConfiguration={"vectorSearchConfiguration": {
            "numberOfResults": cuantos, "filter": filtro,
        }},
    )
    fragmentos = []
    for resultado in r.get("retrievalResults", []):
        m = resultado.get("metadata") or {}
        es_video = m.get("fuente") == "video"
        fragmentos.append({
            "fuente": "video" if es_video else "documento",
            "inicio_seg": int(float(m["inicio_seg"])) if es_video else None,
            "texto": resultado["content"]["text"],
            "documento": None if es_video else m.get("documento"),
            "pagina": None if es_video else int(float(m["pagina"])),
        })
    return fragmentos
