# Sourced by the window judges of this folder, from beside them: what makes a run under Weston a failure.
# empty_screen <file>: a picture of Weston before any program, taken once its own shell stopped drawing.
empty_screen () {
  local i; for i in $(seq 15); do
    sleep 1; snap "$1.again"
    [ -s "$1" ] && cmp -s "$1" "$1.again" && drew /dev/null "$1" 0 2> /dev/null && break
    mv -f "$1.again" "$1" 2> /dev/null
  done
  rm -f "$1.again"; [ -s "$1" ] || { echo "FAIL: Weston gave no picture"; return 1; }
}
# snap <file>: the screen now, or no file at all, so that an older picture never stands for this one.
snap () {
  local at; at=$(mktemp -d); rm -f "$1"
  (cd "$at" && timeout -k 5 10 weston-screenshooter > log 2>&1); mv "$at"/wayland-screenshot-*.png "$1" 2> /dev/null; rm -rf "$at"
}
# drew <empty.png or /dev/null> <picture.png> <colours>: the picture differs from the empty screen in more pixels than the
# panel's clock takes, and has at least <colours> colours where it differs. With /dev/null it only needs two colours.
drew () {
  python3 -I - "$@" <<'END'
import struct, sys, zlib
def load(path):
    data = open(path, 'rb').read(); at = 8; body = b''
    while at < len(data):
        size, = struct.unpack('>I', data[at:at + 4]); kind = data[at + 4:at + 8]; part = data[at + 8:at + 8 + size]; at += 12 + size
        if kind == b'IHDR': width, height, depth, colour = struct.unpack('>IIBB', part[:10])
        elif kind == b'IDAT': body += part
    n = {0: 1, 2: 3, 4: 2, 6: 4}[colour]; raw = zlib.decompress(body); stride = width * n; prior = bytearray(stride); pixels = []
    for y in range(height):
        kind = raw[y * (stride + 1)]; row = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for x in range(stride):
            a = row[x - n] if x >= n else 0; b = prior[x]; c = prior[x - n] if x >= n else 0
            if kind == 1: row[x] = (row[x] + a) & 255
            elif kind == 2: row[x] = (row[x] + b) & 255
            elif kind == 3: row[x] = (row[x] + (a + b) // 2) & 255
            elif kind == 4:
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                row[x] = (row[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        prior = row; pixels += [bytes(row[x:x + n]) for x in range(0, stride, n)]
    return pixels
empty, shot, colours = sys.argv[1], sys.argv[2], int(sys.argv[3])
new = load(shot)
if empty == '/dev/null':
    sys.exit(0 if len(set(new)) > 1 else 1)
old = load(empty); changed = [p for p, q in zip(new, old) if p != q]
if len(changed) < 5000 or len(set(changed)) < colours:
    print('drawn: %d pixels changed in %d colours' % (len(changed), len(set(changed))), file=sys.stderr); sys.exit(1)
END
}
