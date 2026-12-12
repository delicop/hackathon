"""Bedrock con un cliente falso de botocore, y `claude` con un comando falso."""
import json
import sys
from pathlib import Path

import boto3
import pytest
from botocore.exceptions import ReadTimeoutError
from botocore.stub import Stubber

RAIZ = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RAIZ / "src"), str(RAIZ / "local")]
import modelo_local
from servicios import modelo

ESQUEMA = {"type": "object", "properties": {"a": {"type": "integer"}}}


@pytest.fixture
def bedrock(monkeypatch):
    """Stubber comprueba que la petición y la respuesta tengan la forma real de la API."""
    cliente = boto3.client(
        "bedrock-runtime", region_name="us-east-1",
        aws_access_key_id="local", aws_secret_access_key="local",
    )
    monkeypatch.setenv("MODELO_TEXTO", "modelo-de-prueba")
    monkeypatch.setattr(modelo, "_cliente", lambda segundos: cliente)
    with Stubber(cliente) as falso:
        yield falso


def respuesta(contenido, motivo="tool_use"):
    return {
        "output": {"message": {"role": "assistant", "content": contenido}},
        "stopReason": motivo,
        "usage": {"inputTokens": 1, "outputTokens": 1, "totalTokens": 2},
        "metrics": {"latencyMs": 1},
    }


USO = {"toolUse": {"toolUseId": "t1", "name": "entregar", "input": {"a": 1}}}


def test_bedrock_devuelve_el_json(bedrock):
    herramienta = {
        "name": "entregar", "description": "Entrega la respuesta final.",
        "inputSchema": {"json": ESQUEMA},
    }
    bedrock.add_response(
        "converse",
        respuesta([{"text": "Listo"}, USO]),
        {
            "modelId": "modelo-de-prueba",
            "system": [{"text": "reglas"}],
            "messages": [{"role": "user", "content": [{"text": "datos"}]}],
            "inferenceConfig": {"maxTokens": modelo.MAXIMO_TOKENS},
            "toolConfig": {
                "tools": [{"toolSpec": herramienta}],
                "toolChoice": {"tool": {"name": "entregar"}},
            },
        },
    )
    assert modelo.pedir_json("reglas", "datos", ESQUEMA, 20) == {"a": 1}


@pytest.mark.parametrize(
    "r", [respuesta([{"text": "hola"}], "end_turn"), respuesta([USO], "max_tokens")]
)
def test_bedrock_sin_json_completo_falla(bedrock, r):
    bedrock.add_response("converse", r)
    with pytest.raises(RuntimeError):
        modelo.pedir_json("reglas", "datos", ESQUEMA, 20)


def test_bedrock_lento_es_timeout(bedrock, monkeypatch):
    class Lento:
        def converse(self, **_):
            raise ReadTimeoutError(endpoint_url="x")

    monkeypatch.setattr(modelo, "_cliente", lambda segundos: Lento())
    with pytest.raises(TimeoutError):
        modelo.pedir_json("reglas", "datos", ESQUEMA, 20)


def test_bedrock_sin_configurar(monkeypatch):
    monkeypatch.delenv("MODELO_TEXTO", raising=False)
    with pytest.raises(RuntimeError, match="MODELO_TEXTO"):
        modelo.pedir_json("reglas", "datos", ESQUEMA, 20)


def claude_falso(tmp_path, monkeypatch, cuerpo):
    comando = tmp_path / "claude"
    comando.write_text(f"#!{sys.executable}\nimport json, os, sys, time\n{cuerpo}")
    comando.chmod(0o755)
    monkeypatch.setenv("PATH", str(tmp_path))


def test_claude_recibe_los_datos_por_stdin_en_carpeta_vacia(tmp_path, monkeypatch):
    claude_falso(
        tmp_path, monkeypatch,
        "print(json.dumps({'structured_output': {'stdin': sys.stdin.read(),"
        " 'args': sys.argv[1:], 'carpeta': os.listdir(),"
        " 'aws': [k for k in os.environ if k.startswith('AWS_')]}}))",
    )
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "local")
    dato = "¿pregunta? $(touch x); `ls` ñ"
    r = modelo_local.pedir_json("reglas", dato, ESQUEMA, 20)
    assert (r["stdin"], r["carpeta"], r["aws"]) == (dato, [], [])
    assert not any("pregunta" in a for a in r["args"])
    assert r["args"][r["args"].index("--tools") + 1] == ""
    assert json.loads(r["args"][r["args"].index("--json-schema") + 1]) == ESQUEMA


@pytest.mark.parametrize(
    "cuerpo, error",
    [
        ("print(json.dumps({'is_error': True, 'result': 'sin sesión'})); sys.exit(1)",
         "sin sesión"),
        ("print('basura')", "falló"),
    ],
)
def test_claude_que_falla_explica_por_que(tmp_path, monkeypatch, cuerpo, error):
    claude_falso(tmp_path, monkeypatch, cuerpo)
    with pytest.raises(RuntimeError, match=error):
        modelo_local.pedir_json("reglas", "datos", ESQUEMA, 20)


def test_claude_lento_es_timeout(tmp_path, monkeypatch):
    claude_falso(tmp_path, monkeypatch, "time.sleep(30)")
    with pytest.raises(TimeoutError):
        modelo_local.pedir_json("reglas", "datos", ESQUEMA, 0.5)


def test_sin_claude_instalado(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", str(tmp_path))
    with pytest.raises(RuntimeError, match="No se encontró el comando `claude`"):
        modelo_local.pedir_json("reglas", "datos", ESQUEMA, 20)
