#!/usr/bin/env bash
# Dispatch the existing collector if the public feed is approaching one hour old.
set -euo pipefail
repo=Fenlanddavid/peterborough-weather
now=$(date +%s)
feed="https://fenlanddavid.github.io/peterborough-weather/data/forecast/widget.json"
issued=$(curl --fail --silent --show-error --max-time 15 "$feed?check=$now" |
  jq -er 'select(.schema == 1 and .location.name == "Peterborough") | .generatedAt / 1000 | floor') || issued=0
if (( issued > 0 && issued <= now && now - issued < 2700 )); then
  exit 0
fi
runs=$(gh run list -R "$repo" --workflow site.yml --branch main --limit 15 --json status,event)
if jq -e 'any(.[]; .event != "push" and .status != "completed")' <<< "$runs" >/dev/null; then
  exit 0
fi
gh workflow run site.yml -R "$repo" --ref main
