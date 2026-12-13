"""Extrae los hechos del tramo real con el modelo configurado y los guarda en hechos_auto.json.

Desde backend/ (lee backend/.env, igual que iniciar.sh):
  uv run --no-project --python 3.12 --with-requirements requirements-dev.txt \\
      python local/extraer_hechos.py ../material
Luego: local/cargar_real.py ../material --hechos auto
"""
import json
import os
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(RAIZ / "src"), str(RAIZ / "local")]
# servicios/ exige estas variables al importarse; aquí no se usa S3 ni DynamoDB.
os.environ.setdefault("BUCKET", "sin-uso")
os.environ.setdefault("TABLA", "sin-uso")

import servidor  # noqa: E402
from logica import hechos  # noqa: E402
from logica.normalizar import desde_whisper  # noqa: E402
from servicios import modelo  # noqa: E402


def leer_env(ruta):
    """Como iniciar.sh: lo de la terminal manda y una línea `CLAVE=` vacía no pisa nada."""
    if not ruta.exists():
        return
    for linea in ruta.read_text().splitlines():
        nombre, igual, valor = linea.strip().partition("=")
        valor = valor.strip().strip("'\"")
        if igual and valor and not nombre.startswith("#"):
            os.environ.setdefault(nombre.strip(), valor)


if __name__ == "__main__":
    material = Path(sys.argv[1] if len(sys.argv) > 1 else RAIZ.parent / "material")
    leer_env(RAIZ / ".env")
    print("Modelo:", servidor.conectar_modelo(os.environ.get("MODELO_LOCAL", "claude-cli")))
    turnos = desde_whisper(json.loads((material / "whisper.json").read_text()))
    inicio = time.monotonic()
    r = hechos.extraer(turnos, modelo.pedir_json)
    salida = material / "hechos_auto.json"
    salida.write_text(json.dumps(r["hechos"], ensure_ascii=False, indent=1) + "\n")
    print(f"{len(r['hechos'])} hechos de {r['bloques']} bloques en {time.monotonic() - inicio:.0f} s")
    print("Descartados:", r["descartados"] or "ninguno")
    print("Guardados en", salida)
