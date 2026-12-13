"""API local. Desde backend/:  ./local/iniciar.sh

Traduce cada petición HTTP al evento que API Gateway le entrega a la Lambda.
"""
import json
import os
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import entorno

HOST = os.environ.get("HOST_LOCAL", "127.0.0.1")  # 0.0.0.0 para abrirlo a la red
DIRECCION = os.environ.get("DIRECCION", "localhost")  # la IP de este PC si se abre
PUERTO = int(os.environ.get("PUERTO", "8000"))
PUERTO_S3 = int(os.environ.get("PUERTO_S3", "9000"))
MODELO_LOCAL = os.environ.get("MODELO_LOCAL", "claude-cli")  # claude-cli, bedrock o anthropic


class Puente(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def atender(self):
        largo = int(self.headers.get("Content-Length") or 0)
        cuerpo = self.rfile.read(largo).decode("utf-8", "replace")
        if self.command == "OPTIONS":
            r = {"statusCode": 204, "headers": {}, "body": ""}
        else:
            r = api.handler(
                {
                    "rawPath": urlsplit(self.path).path,
                    "requestContext": {"http": {"method": self.command}},
                    "body": cuerpo,
                    "isBase64Encoded": False,
                }
            )
        salida = r["body"].encode("utf-8")
        self.send_response(r["statusCode"])
        for nombre, valor in r["headers"].items():
            self.send_header(nombre, valor)
        # En AWS estos encabezados los pone API Gateway.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if r["statusCode"] != 204:
            self.send_header("Content-Length", str(len(salida)))
        self.end_headers()
        self.wfile.write(salida)

    do_GET = do_POST = do_PUT = do_OPTIONS = atender


def conectar_modelo(nombre):
    """Elige qué responde en lugar de Bedrock y devuelve su descripción."""
    from servicios import modelo

    if nombre == "claude-cli":
        import modelo_local

        modelo.pedir_json = modelo_local.pedir_json
        return "claude -p, modelo sonnet (tu sesión de Claude Code)"
    if nombre == "bedrock":
        import modelo_bedrock

        identificador = modelo_bedrock.conectar()
        return f"Bedrock real: {identificador}, perfil {modelo_bedrock.PERFIL} (gasta créditos)"
    if nombre == "anthropic":
        import modelo_anthropic

        if not os.environ.get("ANTHROPIC_API_KEY"):
            raise SystemExit("MODELO_LOCAL=anthropic necesita la variable ANTHROPIC_API_KEY")
        modelo.pedir_json = modelo_anthropic.pedir_json
        return f"API de Anthropic: {modelo_anthropic.MODELO}"
    raise SystemExit(f"MODELO_LOCAL={nombre!r} no existe: usa claude-cli, bedrock o anthropic")


def codificador_h264():
    """libx264 si este ffmpeg lo trae; si no, libopenh264 (el de Fedora)."""
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True, check=True
    )
    return "libx264" if " libx264 " in r.stdout else "libopenh264"


def sembrar():
    """Deja lista una audiencia con un video de 5 minutos que muestra los segundos."""
    with tempfile.TemporaryDirectory() as carpeta:
        video = Path(carpeta) / "prueba.mp4"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
             "testsrc=size=640x360:rate=5:duration=300", "-c:v", codificador_h264(),
             "-b:v", "200k", "-g", "5", "-pix_fmt", "yuv420p",
             "-movflags", "+faststart", str(video)],
            check=True,
        )
        contenido = video.read_bytes()
    r = api.crear(
        {
            "body": json.dumps(
                {
                    "titulo": "Audiencia de prueba (datos simulados)",
                    "video": {"nombre": "prueba.mp4", "tipo": "video/mp4"},
                }
            )
        }
    )
    audiencia_id = json.loads(r["body"])["audiencia_id"]
    meta = repositorio.leer_meta(audiencia_id)
    almacen.s3.put_object(
        Bucket=almacen.BUCKET, Key=meta["video_key"], Body=contenido, ContentType="video/mp4"
    )
    simulador.recorrer(audiencia_id, pausa=0)
    return audiencia_id


if __name__ == "__main__":
    # Cada aviso sale al momento, aunque la consola sea un archivo o una tubería.
    sys.stdout.reconfigure(line_buffering=True)
    entorno.iniciar(PUERTO_S3, HOST, DIRECCION)
    descripcion = conectar_modelo(MODELO_LOCAL)
    import buscador_local
    import simulador
    from entradas import api
    from servicios import almacen, buscador, repositorio

    api.lanzar_proceso = simulador.lanzar
    buscador.buscar = buscador_local.buscar
    buscador.primeras_paginas = buscador_local.primeras_paginas
    audiencia = sembrar()
    print(f"API local:          http://{DIRECCION}:{PUERTO}")
    print(f"Audiencia de prueba: {audiencia}")
    print(f"Modelo del chat:     {descripcion}")
    print("Todo vive en memoria: al cerrar (Ctrl+C) se borra.")
    try:
        ThreadingHTTPServer((HOST, PUERTO), Puente).serve_forever()
    except KeyboardInterrupt:
        pass
