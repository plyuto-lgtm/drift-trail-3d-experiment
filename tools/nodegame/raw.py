# raw.py <root> <out dir>: the landscape maps as plain RGBA for run.mjs, and the sizes of all pictures
import sys, os, json, glob
from PIL import Image
root, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); sizes = {}; tex = {}
for f in glob.glob(root + '/assets/**/*.*', recursive=True):
    if not f.endswith(('.webp', '.jpg', '.png')): continue
    n = os.path.basename(f); im = Image.open(f); tex[n] = im.size
    if n in ('height.webp', 'shadow.webp', 'aux.jpg', 'maskA.jpg', 'maskB.jpg', 'roadmap.webp', 'strip.webp', 'kinds.webp'): sizes[n] = im.size; open(out + '/' + n, 'wb').write(im.convert('RGBA').tobytes())
json.dump(sizes, open(out + '/sizes.json', 'w')); json.dump(tex, open(out + '/tex.json', 'w'))
