#!/bin/bash
# tools/site.sh <folder of the website's repository>: puts the committed game into public/lab/sundown-slide/<build>, as plyuto.design serves it: its own fonts, its own address, nothing from another host
set -e; cd "$(dirname "$0")/.."; S=$1; B=$(sed -n 's/.*name="build" content="\([^"]*\)".*/\1/p' index.html); D=$S/public/lab/sundown-slide/$B; F=${INTER:-/tmp/inter/package}
rm -rf "$S"/public/lab/sundown-slide; mkdir -p "$D/assets/fonts"; git archive HEAD src assets | tar -x -C "$D"; rm -f "$D"/src/{dev,devhooks,report}.js "$D/assets/tex/sunset_ref.webp"
for n in latin latin-ext cyrillic greek; do cp "$F/files/inter-$n-wght-normal.woff2" "$D/assets/fonts/"; chmod 644 "$D/assets/fonts/inter-$n-wght-normal.woff2"; done; cp "$F/LICENSE" "$D/assets/fonts/LICENSE"
sed -i 's#https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5/files/#../assets/fonts/#g' "$D/src/ui.css"; sed -i "s#export const LINK='[^']*'.*#export const LINK='https://lab.plyuto.design/sundown-slide'; // the public address#" "$D/src/config.js"; sed -i "s#export const RECORDS=''.*#export const RECORDS='/api/sundown-slide';#" "$D/src/config.js"; sed -i "/import('.\/report.js')/d" "$D/src/boot.js"
python3 - "$D" <<'P'
import sys; from PIL import Image; d=sys.argv[1]; a=Image.open(d+'/assets/poster.webp').convert('RGB'); w,h=a.size; k=round(w*630/1200); y=round((h-k)*.45); a.crop((0,y,w,y+k)).resize((1200,630),Image.LANCZOS).save(d+'/cover.jpg',quality=90,optimize=True)
P
cp server/laps.js "$S/worker/laps.js"
! grep -rnE "cdn\.|claude\.ai|jsdelivr" "$D/src" || exit 1; echo "$B: $(find "$D" -type f | wc -l) files, $(du -sh "$D" | cut -f1)"; sed -i "s#^const build = .*#const build = '$B';#" "$S/src/pages/lab/sundown-slide.astro"
