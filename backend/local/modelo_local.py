"""Reemplaza Bedrock por el comando `claude -p` (Claude Code, con la sesión ya iniciada)."""
import json
import os
import shutil
import subprocess
import tempfile


def pedir_json(sistema, mensaje, esquema, segundos):
    """Igual que servicios/modelo.py. `mensaje` va por stdin, nunca en la línea de comandos."""
    claude = shutil.which("claude")
    if not claude:
        raise RuntimeError("No se encontró el comando `claude`: instala Claude Code e inicia sesión")
    orden = [
        claude, "-p", "--model", "sonnet", "--effort", "low",
        "--tools", "", "--strict-mcp-config", "--setting-sources", "",
        "--disable-slash-commands", "--no-session-persistence",
        "--output-format", "json", "--json-schema", json.dumps(esquema),
        "--system-prompt", sistema,
    ]
    # Sin las credenciales falsas que entorno.py pone para S3 y DynamoDB.
    ambiente = {k: v for k, v in os.environ.items() if not k.startswith("AWS_")}
    with tempfile.TemporaryDirectory() as vacia:
        try:
            r = subprocess.run(
                orden, input=mensaje, cwd=vacia, env=ambiente, timeout=max(segundos, 0),
                capture_output=True, text=True, encoding="utf-8",
            )
        except subprocess.TimeoutExpired:
            # Sin encadenar: el error original arrastra toda la orden a la consola.
            raise TimeoutError(f"`claude` no respondió en {segundos:.0f} s") from None
    try:
        salida = json.loads(r.stdout)
    except ValueError:
        salida = {}
    if r.returncode or salida.get("is_error") or "structured_output" not in salida:
        detalle = salida.get("result") or r.stderr.strip() or "sin detalle"
        raise RuntimeError(f"`claude` falló (código {r.returncode}): {str(detalle)[:300]}")
    return salida["structured_output"]
