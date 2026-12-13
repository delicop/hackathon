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


# --- Elección del modelo en el servidor local -------------------------------

import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from servicios import modelo_anthropic
import modelo_bedrock
import servidor


@pytest.fixture
def modelo_intacto(monkeypatch):
    """Lo que conectar_modelo cambia vuelve a su lugar al terminar."""
    monkeypatch.setattr(modelo, "pedir_json", modelo.pedir_json)
    monkeypatch.setattr(modelo, "sesion", modelo.sesion)
    monkeypatch.delenv("MODELO_TEXTO", raising=False)


def test_por_defecto_es_claude_cli(modelo_intacto):
    assert "claude -p" in servidor.conectar_modelo("claude-cli")
    assert modelo.pedir_json is modelo_local.pedir_json


def test_bedrock_usa_el_perfil_real_sin_moto(modelo_intacto, tmp_path, monkeypatch):
    perfiles = tmp_path / "credentials"
    perfiles.write_text("[real]\naws_access_key_id = CLAVE_REAL\naws_secret_access_key = x\n")
    monkeypatch.setenv("AWS_SHARED_CREDENTIALS_FILE", str(perfiles))
    monkeypatch.setenv("AWS_CONFIG_FILE", str(tmp_path / "config"))
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "local")  # lo que pone entorno.py
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "local")
    monkeypatch.setenv("AWS_ENDPOINT_URL", "http://localhost:9000")
    original = modelo.pedir_json

    assert modelo_bedrock.conectar("real") == "us.amazon.nova-pro-v1:0"
    cliente = modelo._cliente(20)
    assert cliente.meta.endpoint_url == "https://bedrock-runtime.us-east-1.amazonaws.com"
    assert modelo.sesion.get_credentials().access_key == "CLAVE_REAL"
    assert modelo.pedir_json is original  # la lógica de modelo.py no cambia
    # S3 y DynamoDB siguen en moto: la sesión por defecto no se tocó.
    assert boto3.client("s3", region_name="us-east-1").meta.endpoint_url == "http://localhost:9000"


def test_bedrock_respeta_modelo_texto(modelo_intacto, monkeypatch):
    monkeypatch.setenv("MODELO_TEXTO", "us.amazon.nova-lite-v1:0")
    assert "nova-lite" in servidor.conectar_modelo("bedrock")


def test_anthropic_exige_la_clave_al_arrancar(modelo_intacto, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(SystemExit, match="ANTHROPIC_API_KEY"):
        servidor.conectar_modelo("anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-falsa")
    assert "claude-sonnet-5-5" in servidor.conectar_modelo("anthropic")
    assert modelo.pedir_json is modelo_anthropic.pedir_json


def test_modelo_desconocido(modelo_intacto):
    with pytest.raises(SystemExit, match="claude-cli, bedrock o anthropic"):
        servidor.conectar_modelo("gpt")


@pytest.fixture
def api_falsa(monkeypatch):
    """Servidor HTTP local que imita /v1/messages. Guarda lo que recibe."""
    estado = {"respuesta": None, "http": 200, "pausa": 0, "pedidos": []}

    class Atender(BaseHTTPRequestHandler):
        def do_POST(self):
            cuerpo = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            estado["pedidos"].append({"cuerpo": cuerpo, "clave": self.headers.get("Authorization")})
            import time

            time.sleep(estado["pausa"])
            salida = json.dumps(estado["respuesta"]).encode()
            self.send_response(estado["http"])
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(salida)))
            self.end_headers()
            self.wfile.write(salida)

        def log_message(self, *_):
            pass

    http = ThreadingHTTPServer(("127.0.0.1", 0), Atender)
    threading.Thread(target=http.serve_forever, daemon=True).start()
    monkeypatch.setenv("ANTHROPIC_BASE_URL", f"http://127.0.0.1:{http.server_port}")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-falsa")
    yield estado
    http.shutdown()


def mensaje_anthropic(texto, motivo="end_turn"):
    return {
        "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-sonnet-5-5",
        "content": [{"type": "text", "text": texto}], "stop_reason": motivo,
        "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1},
    }


def test_anthropic_devuelve_el_json(api_falsa):
    api_falsa["respuesta"] = mensaje_anthropic('{"a": 1}')
    assert modelo_anthropic.pedir_json("reglas", "datos", ESQUEMA, 20) == {"a": 1}
    (pedido,) = api_falsa["pedidos"]
    assert pedido["clave"] == "Bearer sk-falsa"
    assert pedido["cuerpo"]["model"] == "claude-sonnet-5-5"
    assert pedido["cuerpo"]["system"] == "reglas"
    assert pedido["cuerpo"]["messages"] == [{"role": "user", "content": "datos"}]
    formato = pedido["cuerpo"]["output_config"]["format"]
    assert formato == {"type": "json_schema", "schema": ESQUEMA}


@pytest.mark.parametrize(
    "http, respuesta, error",
    [
        (200, mensaje_anthropic('{"a"', "max_tokens"), "max_tokens"),
        (200, mensaje_anthropic("", "refusal"), "refusal"),
        (401, {"type": "error", "error": {"type": "authentication_error", "message": "clave mala"}},
         "401"),
    ],
)
def test_anthropic_que_falla_explica_por_que(api_falsa, http, respuesta, error):
    api_falsa["http"], api_falsa["respuesta"] = http, respuesta
    with pytest.raises(RuntimeError, match=error):
        modelo_anthropic.pedir_json("reglas", "datos", ESQUEMA, 20)
    assert len(api_falsa["pedidos"]) == 1  # sin reintentos escondidos


def test_anthropic_lento_es_timeout(api_falsa):
    api_falsa["respuesta"], api_falsa["pausa"] = mensaje_anthropic("{}"), 3
    with pytest.raises(TimeoutError):
        modelo_anthropic.pedir_json("reglas", "datos", ESQUEMA, 1.5)


def test_anthropic_sin_clave(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="ANTHROPIC_API_KEY"):
        modelo_anthropic.pedir_json("reglas", "datos", ESQUEMA, 20)


def test_quita_los_cierres_que_el_modelo_pega_al_final(monkeypatch):
    sucia = {"hablantes": [{"cita": "Mi nombre es Judith.}", "nombre": "Judith"}], "n": 3,
             "b": 'prestar su testimonio."', "c": 'dijo "sigan investigando"', "d": "{a}", "e": 'fin."}'}
    monkeypatch.setenv("MODELO_PROVEEDOR", "anthropic")
    monkeypatch.setattr(modelo_anthropic, "pedir_json", lambda *a: sucia)
    assert modelo.pedir_json("s", "m", {}, 10) == {
        "hablantes": [{"cita": "Mi nombre es Judith.", "nombre": "Judith"}], "n": 3,
        "b": "prestar su testimonio.", "c": 'dijo "sigan investigando"', "d": "{a}", "e": "fin."}
