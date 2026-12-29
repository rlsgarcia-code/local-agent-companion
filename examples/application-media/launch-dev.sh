#!/bin/bash
# Use private state, separate from the installed desktop and the managed service.
set -euo pipefail
cd "$(dirname "$0")"
BASE="$(pwd -P)"
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export COMPANION_ENGINE_BUNDLE="$BASE/engine-dist"
export COMPANION_MEDIA_DEV=1
unset YOUTUBE_API_KEY OPENAI_API_KEY NODE_OPTIONS NODE_PATH ELECTRON_RUN_AS_NODE
PROFILE="$BASE/test-profile"
export COMPANION_DEV_ENGINE_STATE_DIRECTORY="$PROFILE/engine"
export COMPANION_MEDIA_DESCRIPTOR="$PROFILE/desktop/interface-broker.json"
umask 077
if [[ ! -f "$BASE/engine-dist/manifest.json" || ! -d "$BASE/Electron.app" ]]; then
  echo "Use vm.sh na raiz do pacote de desenvolvimento." >&2
  exit 1
fi
if [[ -L "$PROFILE" || -L "$PROFILE/engine" || -L "$PROFILE/desktop" ]]; then
  echo "Perfil de desenvolvimento inválido." >&2
  exit 1
fi
if [[ "${1:-}" == "desktop" ]]; then
  if (( ${#PROFILE} >= 56 )); then echo "Extraia em uma pasta curta, por exemplo ~/VM."; exit 1; fi
  mkdir -p "$PROFILE/desktop" "$PROFILE/engine"
  chmod 700 "$PROFILE" "$PROFILE/desktop" "$PROFILE/engine"
  mkdir "$PROFILE/running" || { echo "Confira se o desktop de teste já está aberto."; exit 1; }
  trap 'rmdir "$PROFILE/running"' EXIT
  "$COMPANION_ENGINE_BUNDLE/node" "$COMPANION_ENGINE_BUNDLE/service.cjs" "$PROFILE/engine" &
  motor=$!
  trap 'kill -TERM "$motor" 2>/dev/null || true; wait "$motor" || true; rmdir "$PROFILE/running"' EXIT
  for i in {1..240}; do
    kill -0 "$motor" || exit 1
    [[ -f "$PROFILE/engine/runtime.json" && -S "$PROFILE/engine/agent.sock" ]] && break
    sleep 0.1
  done
  [[ -S "$PROFILE/engine/agent.sock" ]] || { echo engine_unavailable >&2; exit 1; }
  "$BASE/Electron.app/Contents/MacOS/Electron" "$BASE/desktop" --user-data-dir="$PROFILE/desktop"
else
  if [[ "${2:-}" != "link" ]]; then
    [[ -f "$COMPANION_MEDIA_DESCRIPTOR" && -S "$PROFILE/engine/agent.sock" ]] || { echo desktop_unavailable >&2; exit 1; }
  fi
  exec "$COMPANION_ENGINE_BUNDLE/node" "$BASE/editor/build/client.js" "$@"
fi
