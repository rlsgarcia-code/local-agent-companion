#!/bin/zsh
set -eu
cd -- "${0:A:h}"
unset ELECTRON_RUN_AS_NODE NODE_OPTIONS NODE_PATH
export PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
exec ./engine-dist/node scripts/launch-creation-preview.mjs
