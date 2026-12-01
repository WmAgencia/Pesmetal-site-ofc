#!/usr/bin/env bash
set -euo pipefail
if [ -f "src/app/conversas/page.tsx" ]; then A="."; elif [ -f "platform/apps/admin/src/app/conversas/page.tsx" ]; then A="platform/apps/admin"; else echo "Could not find PesMetal admin app" >&2; exit 2; fi
BASE="https://raw.githubusercontent.com/WmAgencia/Pesmetal-site-ofc/d57d7dff8961fc418669e793606d868ebc5ab226/migrations/guindasilva-conversas"
install -d "$A/src/components"
curl -fsSL "$BASE/ConversaInspector.tsx" -o "$A/src/components/ConversaInspector.tsx"
curl -fsSL "$BASE/conversas.page.tsx" -o "$A/src/app/conversas/page.tsx"
curl -fsSL "$BASE/orcamentos.page.tsx" -o "$A/src/app/orcamentos/page.tsx"
curl -fsSL "$BASE/globals.css" -o "$A/src/app/globals.css"
echo "Guindasilva conversation inspector overlay successfully applied"
