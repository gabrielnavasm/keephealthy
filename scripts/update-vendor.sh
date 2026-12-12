#!/usr/bin/env bash
# Regera vendor/anthropic-sdk.js a partir do SDK oficial (@anthropic-ai/sdk).
# O app não tem etapa de build: este script só é usado para atualizar o SDK.
# Uso: scripts/update-vendor.sh [versão]   (padrão: a fixada abaixo)
set -euo pipefail
VERSION="${1:-1.20.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
cd "$TMP"
npm init -y >/dev/null
npm install --no-audit --no-fund "@anthropic-ai/sdk@$VERSION" esbuild@0.28.2 >/dev/null
echo 'export { default as Anthropic } from "@anthropic-ai/sdk";' > entry.js
npx esbuild entry.js --bundle --format=esm --platform=browser --minify --legal-comments=eof \
  --outfile="$ROOT/vendor/anthropic-sdk.js"
echo "SDK $VERSION -> vendor/anthropic-sdk.js. Lembre de trocar a versão do cache em sw.js."
rm -rf "$TMP"
