"""Acceso a DynamoDB. Solo este archivo conoce `pk`, `sk` y cómo se guarda cada cosa.

Para correr en local basta con definir AWS_ENDPOINT_URL: boto3 la lee solo.
"""
import os

import boto3
from boto3.dynamodb.conditions import Key

TABLA = os.environ["TABLA"]

tabla = boto3.resource(
    "dynamodb", region_name=os.environ.get("AWS_REGION", "us-east-1")
).Table(TABLA)


def particion(audiencia_id):
    return f"AUD#{audiencia_id}"


def clave_meta(audiencia_id):
    return {"pk": particion(audiencia_id), "sk": "META"}


def clave_lista(meta):
    return {"pk": "LISTA", "sk": f"{meta['creada_en']}#{meta['audiencia_id']}"}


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


def leer_meta(audiencia_id):
    return tabla.get_item(Key=clave_meta(audiencia_id), ConsistentRead=True).get("Item")


def listar_audiencias():
    """Filas de LISTA, la más reciente primero."""
    return consultar("LISTA", descendente=True)


def crear_audiencia(meta):
    """Escribe META y su fila de LISTA juntas: el estado vive en las dos."""
    fila = {
        **clave_lista(meta),
        **{c: meta[c] for c in ("audiencia_id", "titulo", "estado", "creada_en")},
    }
    tabla.meta.client.transact_write_items(
        TransactItems=[
            {"Put": {"TableName": TABLA, "Item": {**clave_meta(meta["audiencia_id"]), **meta}}},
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
        "Key": clave_lista(meta),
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
    """Reemplaza los anteriores, como guardar_diferencias."""
    _reemplazar(audiencia_id, "HECHO#", {
        f"HECHO#{h['inicio_seg']:06d}#{h['hecho_id']}": h for h in hechos
    })


def _reemplazar(audiencia_id, prefijo, nuevas):
    """Deja bajo `prefijo` exactamente los elementos de `nuevas` ({sk: campos})."""
    pk = particion(audiencia_id)
    with tabla.batch_writer() as lote:
        # Un mismo lote no admite borrar y escribir la misma clave.
        for vieja in consultar(pk, prefijo):
            if vieja["sk"] not in nuevas:
                lote.delete_item(Key={"pk": pk, "sk": vieja["sk"]})
        for sk, campos in nuevas.items():
            lote.put_item(Item={"pk": pk, "sk": sk, **campos})


def leer_hechos(audiencia_id):
    """Salen ordenados por tiempo: `sk` lleva el segundo de inicio."""
    return consultar(particion(audiencia_id), "HECHO#")


def guardar_diferencias(audiencia_id, diferencias):
    """Reemplaza las anteriores: calcular de nuevo no debe dejar diferencias viejas."""
    _reemplazar(audiencia_id, "DIF#", {
        f"DIF#{d['inicio_seg']:06d}#{d['diferencia_id']}": d for d in diferencias
    })


def leer_diferencias(audiencia_id):
    """Ordenadas por tiempo, como los hechos."""
    return consultar(particion(audiencia_id), "DIF#")


def contar_totales(audiencia_id):
    return {
        "hechos": len(leer_hechos(audiencia_id)),
        "diferencias": len(consultar(particion(audiencia_id), "DIF#")),
    }


def guardar_hablantes(audiencia_id, hablantes, roles):
    """Solo en META. `roles` ({hablante_id: rol}) sirve para volver a extraer hechos."""
    tabla.update_item(
        Key=clave_meta(audiencia_id),
        UpdateExpression="SET #h = :h, #r = :r",  # "roles" es palabra reservada
        ExpressionAttributeNames={"#h": "hablantes", "#r": "roles"},
        ExpressionAttributeValues={":h": hablantes, ":r": roles},
    )


def guardar_ficha(audiencia_id, ficha):
    """Solo en META (ruta 11 y orientación del chat)."""
    tabla.update_item(
        Key=clave_meta(audiencia_id),
        UpdateExpression="SET ficha = :f",
        ExpressionAttributeValues={":f": ficha},
    )


def guardar_enfoque(audiencia_id, enfoque):
    """Solo en META: LISTA no lo necesita."""
    tabla.update_item(
        Key=clave_meta(audiencia_id),
        UpdateExpression="SET enfoque = :enfoque",
        ExpressionAttributeValues={":enfoque": enfoque},
    )
