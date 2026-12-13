"""S3 y DynamoDB simulados en memoria (moto). Debe importarse ANTES que `servicios`."""
import os
import sys
from pathlib import Path

from moto.server import ThreadedMotoServer

RAIZ = Path(__file__).resolve().parent.parent


def iniciar(puerto_s3=9000, host="127.0.0.1", direccion="localhost"):
    # Credenciales falsas a propósito: en local nunca se toca la cuenta real.
    for variable in ("AWS_PROFILE", "AWS_SESSION_TOKEN"):
        os.environ.pop(variable, None)
    os.environ.update(
        AWS_ACCESS_KEY_ID="local",
        AWS_SECRET_ACCESS_KEY="local",
        AWS_REGION="us-east-1",
        BUCKET="audiencias-datos-local",
        TABLA="audiencias",
        S3_ESTILO="path",
    )
    # Los topes diarios son para el enlace público; en local no estorban.
    for variable in ("LIMITE_PREGUNTAS", "LIMITE_PROCESAMIENTOS", "LIMITE_VOZ"):
        os.environ.setdefault(variable, "100000")
    servidor = ThreadedMotoServer(ip_address=host, port=puerto_s3, verbose=False)
    servidor.start()
    if puerto_s3 == 0:
        puerto_s3 = servidor.get_host_and_port()[1]
    os.environ["AWS_ENDPOINT_URL"] = f"http://{direccion}:{puerto_s3}"

    sys.path.insert(0, str(RAIZ / "src"))
    from servicios import almacen, repositorio

    almacen.s3.create_bucket(Bucket=almacen.BUCKET)
    almacen.s3.put_bucket_cors(
        Bucket=almacen.BUCKET,
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedMethods": ["GET", "PUT"],
                    "AllowedOrigins": ["*"],
                    "AllowedHeaders": ["*"],
                    "ExposeHeaders": ["ETag"],
                }
            ]
        },
    )
    repositorio.tabla.meta.client.create_table(
        TableName=repositorio.TABLA,
        BillingMode="PAY_PER_REQUEST",
        KeySchema=[
            {"AttributeName": "pk", "KeyType": "HASH"},
            {"AttributeName": "sk", "KeyType": "RANGE"},
        ],
        AttributeDefinitions=[
            {"AttributeName": "pk", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
        ],
    )
    return servidor
