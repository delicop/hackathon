"""Acceso a S3: enlaces firmados y archivos.

Para correr en local basta con definir AWS_ENDPOINT_URL: boto3 la lee solo.
"""
import json
import os
import secrets

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

BUCKET = os.environ["BUCKET"]
VENCE_SEG = 3600

s3 = boto3.client(
    "s3",
    region_name=os.environ.get("AWS_REGION", "us-east-1"),
    config=Config(
        signature_version="s3v4",
        s3={"addressing_style": os.environ.get("S3_ESTILO", "virtual")},
    ),
)


def enlace_subida(clave, tipo):
    """Quien suba debe enviar `tipo` como Content-Type: va incluido en la firma."""
    return _firmar("put_object", Key=clave, ContentType=tipo)


def enlace_lectura(clave):
    return _firmar("get_object", Key=clave)


def enlace_descarga(clave, nombre):
    """Como enlace_lectura, pero el navegador lo guarda con ese nombre."""
    return _firmar("get_object", Key=clave,
                   ResponseContentDisposition=f'attachment; filename="{nombre}"')


def _firmar(operacion, **parametros):
    return s3.generate_presigned_url(
        operacion, Params={"Bucket": BUCKET, **parametros}, ExpiresIn=VENCE_SEG
    )


def existe(clave):
    try:
        s3.head_object(Bucket=BUCKET, Key=clave)
    except ClientError as e:
        if e.response["Error"]["Code"] in ("404", "NoSuchKey", "NotFound"):
            return False
        raise
    return True


def descargar(clave, archivo):
    """Copia el objeto en `archivo`, ya abierto para escribir en binario."""
    s3.download_fileobj(BUCKET, clave, archivo)


def clave_documento(audiencia_id, nombre):
    return f"documentos/{audiencia_id}/{nombre}"


def clave_turnos(audiencia_id):
    return f"transcripciones/{audiencia_id}/turnos.json"


def clave_crudo(audiencia_id):
    """Donde Transcribe deja su salida."""
    return f"transcripciones/{audiencia_id}/crudo.json"


def clave_palabras(audiencia_id):
    """Las palabras con sus tiempos. Aparte de turnos.json: la ruta 9 no las necesita."""
    return f"transcripciones/{audiencia_id}/palabras.json"


def clave_copia(audiencia_id, cuando):
    return f"transcripciones/{audiencia_id}/copias/antes_de_tiempos_{cuando}.json"


def guardar_turnos(audiencia_id, turnos):
    """Guarda la transcripción completa, ordenada por tiempo."""
    guardar_json(clave_turnos(audiencia_id), sorted(turnos, key=lambda t: t["inicio_seg"]))


def leer_turnos(audiencia_id):
    """Lista vacía si la audiencia no tiene transcripción guardada."""
    return leer_json(clave_turnos(audiencia_id)) or []


def guardar_informe(audiencia_id, contenido):
    """Cada informe en su propia clave: dos personas a la vez no se pisan. Devuelve la clave."""
    clave = f"informes/{audiencia_id}/{secrets.token_hex(8)}.docx"
    s3.put_object(
        Bucket=BUCKET, Key=clave, Body=contenido,
        ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    return clave


def guardar_json(clave, datos):
    s3.put_object(
        Bucket=BUCKET,
        Key=clave,
        Body=json.dumps(datos, ensure_ascii=False).encode("utf-8"),
        ContentType="application/json",
    )


def leer_json(clave):
    """None si el objeto no existe; otros errores de S3 se propagan."""
    try:
        objeto = s3.get_object(Bucket=BUCKET, Key=clave)
    except s3.exceptions.NoSuchKey:
        return None
    return json.loads(objeto["Body"].read())
