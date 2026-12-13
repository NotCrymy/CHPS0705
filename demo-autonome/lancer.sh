#!/usr/bin/env sh
# Démo autonome Kapture (macOS / Linux) : sh lancer.sh
# Lance le serveur (Node.js) et ouvre le navigateur sur http://localhost:5050
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js est introuvable. Installe-le depuis https://nodejs.org (version 18 ou plus)."
  exit 1
fi
exec node serveur.js --ouvrir "$@"
