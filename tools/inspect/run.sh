#!/bin/bash
# Plain studio-light views of the cabin. tools/inspect/run.sh <outdir> [clay] [steps.json] [WxH]   -> <outdir>/*.png + <outdir>/sheet.jpg
O=$(realpath -m "$1"); T=$(mktemp -d); cd "$(dirname "$0")/../.."; mkdir -p "$O"; rm -f "$O"/*.png; cp -r src assets index.html tools $T/; ST=$(realpath "${3:-tools/inspect/steps.json}"); cp "$ST" $T/steps.json; cd $T; python3 tools/inspect/patch.py; [ "$2" = clay ] && sed -i "s/globalThis.LL_CLAY ? '1.0' : '0.0'/'1.0'/" src/cockpit.js
WH=${4:-1200x750}; python3 tools/ad.py steps.json "$O" --w ${WH%x*} --h ${WH#*x} --only cockpit --frames 2 2>&1 | grep -v -i agent | tail -12; montage "$O"/*.png -tile 2x -geometry 700x438+4+4 -quality 86 "$O"/sheet.jpg; rm -rf $T
