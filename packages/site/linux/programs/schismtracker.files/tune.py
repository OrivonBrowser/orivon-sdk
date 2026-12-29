# Writes a small ProTracker module for the player to open: one square-wave sample and one pattern of a scale.
import struct, sys

wave = bytes([64] * 32 + [192] * 32)
sample = struct.pack('>22sHBBHH', b'square', len(wave) // 2, 0, 48, 0, len(wave) // 2)
empty = struct.pack('>22sHBBHH', b'', 0, 0, 0, 0, 1)
periods = [428, 381, 339, 320, 285, 254, 226, 214]
pattern = bytearray(1024)
for i, period in enumerate(periods * 2):
    row = i * 4
    pattern[row * 16:row * 16 + 4] = bytes([period >> 8, period & 255, 0x10, 0])
out = struct.pack('>20s', b'orivon scale') + sample + empty * 30 + bytes([1, 127]) + bytes(128) + b'M.K.' + bytes(pattern) + wave
open(sys.argv[1], 'wb').write(out)
