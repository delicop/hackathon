"""Usa el Bedrock real desde el servidor local, mientras S3 y DynamoDB siguen simulados.

entorno.py deja credenciales falsas y AWS_ENDPOINT_URL apuntando a moto. Aquí se arma una
sesión aparte, con un perfil real y sin ese endpoint, solo para servicios/modelo.py.
"""
import os

import boto3
import botocore.session

from servicios import modelo

PERFIL = os.environ.get("PERFIL_BEDROCK", "hackathon2")
MODELO = "us.amazon.nova-pro-v1:0"


def conectar(perfil=PERFIL):
    """Devuelve el identificador del modelo que se usará."""
    base = botocore.session.Session(profile=perfil)  # con perfil explícito no lee AWS_ACCESS_KEY_ID
    base.set_config_variable("ignore_configured_endpoint_urls", True)  # ni AWS_ENDPOINT_URL
    modelo.sesion = boto3.Session(botocore_session=base, region_name="us-east-1")
    os.environ.setdefault("MODELO_TEXTO", MODELO)
    return os.environ["MODELO_TEXTO"]
