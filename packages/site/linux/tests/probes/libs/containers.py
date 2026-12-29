# containers.py <img folder>: the formats ImageMagick does not write, made round the pictures that are there: a Windows
# animated cursor, a QuickTime image, an Apple icon and a Windows cursor.
import struct, sys
d = sys.argv[1]
read = lambda n: open(f'{d}/{n}', 'rb').read()
def write(n, b): open(f'{d}/{n}', 'wb').write(b)
def chunk(tag, body): return tag + struct.pack('<I', len(body)) + body + b'\0' * (len(body) & 1)
ico = read('a.ico')
cur = ico[:2] + struct.pack('<H', 2) + ico[4:10] + struct.pack('<HH', 1, 2) + ico[14:]
write('a.cur', cur)
anih = struct.pack('<9I', 36, 2, 2, 0, 0, 0, 0, 10, 1)
body = b'ACON' + chunk(b'anih', anih) + chunk(b'LIST', b'fram' + chunk(b'icon', cur) + chunk(b'icon', cur))
write('a.ani', chunk(b'RIFF', body))
png = read('a.png')
write('a.qtif', struct.pack('>I', len(png) + 8) + b'idat' + png)
# is32: 16x16, each channel run-length packed (two runs of 128), and s8mk its alpha.
packed = b''.join(bytes([0xfd, v, 0xfd, v]) for v in (200, 100, 50))
def element(tag, body): return tag + struct.pack('>I', len(body) + 8) + body
items = element(b'is32', packed) + element(b's8mk', b'\xff' * 256)
write('a.icns', element(b'icns', items))
for name, magic, body in (('p1.pbm', b'P1\n4 2\n', b'0 1 0 1\n1 0 1 0\n'), ('p2.pgm', b'P2\n2 2\n255\n', b'0 85\n170 255\n'),
                          ('p5.pgm', b'P5\n2 2\n255\n', bytes([0, 85, 170, 255])), ('p3.ppm', b'P3\n2 1\n255\n', b'255 0 0 0 255 0\n')):
    write(name, magic + body)
