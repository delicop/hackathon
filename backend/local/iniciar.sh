#!/usr/bin/env bash
# Levanta el backend simulado. No usa la cuenta de AWS.
set -euo pipefail
cd "$(dirname "$0")/.."
exec uv run --no-project --python 3.12 --with-requirements requirements-dev.txt python local/servidor.py
