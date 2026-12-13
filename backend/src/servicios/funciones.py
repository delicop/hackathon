"""Invocar otra Lambda del proyecto sin esperar su respuesta."""
import json
import os

import boto3

cliente = boto3.client("lambda", region_name=os.environ.get("AWS_REGION", "us-east-1"))


def invocar_en_segundo_plano(nombre, datos):
    cliente.invoke(FunctionName=nombre, InvocationType="Event", Payload=json.dumps(datos).encode())
