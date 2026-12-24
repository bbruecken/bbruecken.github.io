#!/bin/bash
# Double-click to host MotoX for the computers on this network.
cd "$(dirname "$0")" || exit 1
# The game file, next to this one. Change the name here if yours differs.
PAGE="motox.html"
if ! command -v python3 >/dev/null; then
  echo "python3 is missing. Run:  xcode-select --install"
  read -r -p "Press Return to close."
  exit 1
fi
# Keeps the computer awake while it is hosting.
keep=""
command -v caffeinate >/dev/null && keep="caffeinate -i"
page=()
if [ -f "$PAGE" ]; then
  page=(--page "$PAGE")
else
  echo "No $PAGE here; looking for another copy of the game."
fi
# (macOS has bash 3.2, where an empty list needs this spelling.)
$keep python3 host.py --open ${page[@]+"${page[@]}"} "$@"
status=$?
[ $status -ne 0 ] && [ $status -ne 130 ] && read -r -p "Hosting stopped with an error. Press Return to close."
