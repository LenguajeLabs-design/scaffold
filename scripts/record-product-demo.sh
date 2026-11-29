#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_dir="$(cd "${script_dir}/../.." && pwd)"
deliverable_dir="${project_dir}/deliverables/scaffold-product-demo"
steps_file="${deliverable_dir}/agentic-demo.steps.json"
recording_dir="${deliverable_dir}/agentic-take"
ffmpeg_bin="${FFMPEG_BIN:-$(command -v ffmpeg)}"

mkdir -p "${recording_dir}"

# Agentic Demo uses the local Agent Browser daemon. Keep the capture 16:9.
pnpm exec agent-browser set viewport 1920 1080
FFMPEG_BIN="${ffmpeg_bin}" pnpm exec agentic-demo record "${steps_file}" \
  --silent \
  --ffmpeg "${ffmpeg_bin}" \
  --out "${recording_dir}"
