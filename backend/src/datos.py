"""Acceso a S3 y DynamoDB. Lo usan todas las Lambdas.

Para correr en local basta con definir AWS_ENDPOINT_URL: boto3 la lee solo.
"""
import os

import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config

REGION = os.environ.get("AWS_REGION", "us-east-1")
BUCKET = os.environ["BUCKET"]
TABLA = os.environ["TABLA"]
VENCE_SEG = 3600

s3 = boto3.client(
    "s3",
    region_name=REGION,
    config=Config(
        signature_version="s3v4",
        s3={"addressing_style": os.environ.get("S3_ESTILO", "virtual")},
    ),
)
tabla = boto3.resource("dynamodb", region_name=REGION).Table(TABLA)


def clave_meta(audiencia_id):
    return {"pk": f"AUD#{audiencia_id}", "sk": "META"}


def leer_meta(audiencia_id):
    return tabla.get_item(Key=clave_meta(audiencia_id), ConsistentRead=True).get("Item")


def consultar(pk, prefijo="", descendente=False):
    """Devuelve todos los elementos de una partición, ordenados por sk."""
    condicion = Key("pk").eq(pk)
    if prefijo:
        condicion &= Key("sk").begins_with(prefijo)
    args = {"KeyConditionExpression": condicion, "ScanIndexForward": not descendente}
    items = []
    while True:
        pagina = tabla.query(**args)
        items += pagina["Items"]
        if "LastEvaluatedKey" not in pagina:
            return items
        args["ExclusiveStartKey"] = pagina["LastEvaluatedKey"]


def crear_audiencia(meta):
    """Escribe META y su fila de LISTA juntas: el estado vive en las dos."""
    audiencia_id = meta["audiencia_id"]
    fila = {
        "pk": "LISTA",
        "sk": f"{meta['creada_en']}#{audiencia_id}",
        **{c: meta[c] for c in ("audiencia_id", "titulo", "estado", "creada_en")},
    }
    tabla.meta.client.transact_write_items(
        TransactItems=[
            {"Put": {"TableName": TABLA, "Item": {**clave_meta(audiencia_id), **meta}}},
            {"Put": {"TableName": TABLA, "Item": fila}},
        ]
    )


def cambiar_estado(meta, nuevo, desde=None, **campos):
    """Cambia el estado en META y LISTA a la vez, más otros campos de META.

    Con `desde`, solo cambia si el estado guardado es ese. Devuelve si cambió.
    """
    cambios = {"estado": nuevo, **campos}
    en_meta = {
        "TableName": TABLA,
        "Key": clave_meta(meta["audiencia_id"]),
        "UpdateExpression": "SET " + ", ".join(f"#{c} = :{c}" for c in cambios),
        "ExpressionAttributeNames": {f"#{c}": c for c in cambios},
        "ExpressionAttributeValues": {f":{c}": v for c, v in cambios.items()},
    }
    if desde:
        en_meta["ConditionExpression"] = "#estado = :desde"
        en_meta["ExpressionAttributeValues"][":desde"] = desde
    en_lista = {
        "TableName": TABLA,
        "Key": {"pk": "LISTA", "sk": f"{meta['creada_en']}#{meta['audiencia_id']}"},
        "UpdateExpression": "SET #estado = :estado",
        "ExpressionAttributeNames": {"#estado": "estado"},
        "ExpressionAttributeValues": {":estado": nuevo},
    }
    cliente = tabla.meta.client
    try:
        cliente.transact_write_items(
            TransactItems=[{"Update": en_meta}, {"Update": en_lista}]
        )
    except cliente.exceptions.TransactionCanceledException as e:
        razones = [r.get("Code") for r in e.response.get("CancellationReasons", [])]
        if desde and "ConditionalCheckFailed" in razones:
            return False
        raise
    return True


def guardar_hechos(audiencia_id, hechos):
    with tabla.batch_writer() as lote:
        for h in hechos:
            lote.put_item(
                Item={
                    "pk": f"AUD#{audiencia_id}",
                    "sk": f"HECHO#{h['inicio_seg']:06d}#{h['hecho_id']}",
                    **h,
                }
            )
