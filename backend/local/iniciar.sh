#!/usr/bin/env bash
# Levanta el backend simulado. S3 y DynamoDB viven en memoria; nunca tocan la cuenta real.
# El chat usa MODELO_LOCAL: claude-cli (por defecto), bedrock (PERFIL_BEDROCK, MODELO_TEXTO)
# o anthropic (ANTHROPIC_API_KEY, MODELO_ANTHROPIC). Ver .env.example.
set -euo pipefail
cd "$(dirname "$0")/.."
# backend/.env es opcional. Lo que ya venga en la terminal manda sobre el archivo.
if [ -f .env ]; then
    antes=$(export -p)
    set -a
    # shellcheck disable=SC1091
    . ./.env
    set +a
    eval "$antes"
    echo "Cargado backend/.env"
fi
echo "Modelo del chat: ${MODELO_LOCAL:-claude-cli}"
if [ -n "${ANTHROPIC_API_KEY:-}" ]; then echo "Clave de Anthropic: sí"; else echo "Clave de Anthropic: no"; fi
exec uv run --no-project --python 3.12 --with-requirements requirements-dev.txt python local/servidor.py
