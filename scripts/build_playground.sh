#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
output_dir="${repo_root}/out/playground/site"
mkdir -p "${output_dir}"

"${TES_EMXX:-em++}" \
  -std=c++20 -O2 -DNDEBUG \
  -I"${repo_root}/engine/include" \
  "${repo_root}/engine/src/version.cpp" \
  "${repo_root}/engine/src/matching_engine.cpp" \
  "${repo_root}/engine/src/market_data.cpp" \
  "${repo_root}/engine/wasm/bridge.cpp" \
  --bind -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,node \
  -o "${output_dir}/tes-engine.js"

cp "${repo_root}/web/playground/index.html" \
   "${repo_root}/web/playground/styles.css" \
   "${repo_root}/web/playground/app.js" \
   "${repo_root}/web/playground/core.js" \
   "${repo_root}/web/playground/package.json" \
   "${repo_root}/web/playground/favicon.svg" \
   "${output_dir}/"

node --test "${repo_root}/web/playground/core.test.mjs"
echo "[TES] Browser playground built at ${output_dir}"
