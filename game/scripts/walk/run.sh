#!/bin/bash
# Builds the page, hosts it on this computer and walks a browser through it: scripts/walk/run.sh solo|together [port]
set -e
cd "$(dirname "$0")/../.."
which=${1:-solo}; port=${2:-8010}; tmp=$(mktemp -d)
export no_proxy=localhost,127.0.0.1,moto-mac.local NO_PROXY=localhost,127.0.0.1,moto-mac.local
npm run host-kit >/dev/null 2>&1
python3 dist/host/host.py --port "$port" --page dist/host/motox.html --rides "$tmp/rides" --home "$tmp/home" --bind 127.0.0.1 --idle 0 >"$tmp/host.log" 2>&1 &
host=$!
trap 'kill $host' EXIT
sleep 2
SHOTS=${SHOTS:-$tmp} PORT=$port timeout 180 node "scripts/walk/$which.cjs"
echo "Pictures: ${SHOTS:-$tmp}"
