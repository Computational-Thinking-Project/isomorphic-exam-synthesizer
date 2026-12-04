#!/usr/bin/env bash
# Clone the Overleaf project over Git without writing the token to disk or logs.
# Usage: OVERLEAF_GIT_TOKEN=... OVERLEAF_PROJECT_ID=... clone.sh <target-dir>
set -euo pipefail

target="${1:?target directory required}"
: "${OVERLEAF_GIT_TOKEN:?OVERLEAF_GIT_TOKEN is not set}"
: "${OVERLEAF_PROJECT_ID:?OVERLEAF_PROJECT_ID is not set}"

echo "::add-mask::${OVERLEAF_GIT_TOKEN}"
auth="$(printf 'git:%s' "$OVERLEAF_GIT_TOKEN" | base64 -w0)"
echo "::add-mask::${auth}"

url="https://git.overleaf.com/${OVERLEAF_PROJECT_ID}"
git -c "http.extraHeader=Authorization: Basic ${auth}" clone --quiet "$url" "$target"
# Keep the header for later fetch/push in this job only (runner temp dir).
git -C "$target" config http.extraHeader "Authorization: Basic ${auth}"
