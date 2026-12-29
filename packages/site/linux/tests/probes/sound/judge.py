#!/usr/bin/env python3
# judge.py <plan> <recording.raw (s16le stereo 48000)> [seconds]: each segment heard, the level of every tone in the left
# and the right ear and what is left once those tones are taken away (noise, clicks). One line a segment.
import sys, numpy as np
RATE = 48000
plan = [tuple(map(int, l.split())) for l in open(sys.argv[1]) if l.strip()]
seconds = float(sys.argv[3]) if len(sys.argv) > 3 else 0.4
a = np.fromfile(sys.argv[2], dtype='<i2').reshape(-1, 2).astype(float) / 32768
loud = np.abs(a).max(axis=1) > 0.004
# Runs of sound separated by at least 100 ms of silence.
idx = np.flatnonzero(loud)
runs = []
if len(idx):
    breaks = np.flatnonzero(np.diff(idx) > RATE // 10)
    starts = np.r_[idx[0], idx[breaks + 1]]
    ends = np.r_[idx[breaks], idx[-1]]
    runs = [(s, e) for s, e in zip(starts, ends) if e - s > RATE // 20]
print(f'heard {len(runs)} segments of {len(plan)}')
for n, spec in enumerate(plan):
    if n >= len(runs): print(f'seg{n} {spec} missing'); continue
    s, e = runs[n]
    part = a[s + 600:e - 600]
    t = np.arange(len(part)) / RATE
    ch = spec[2]
    freqs = [400 + 250 * c for c in range(ch)]
    # Fit every tone (below the output's Nyquist and the stream's) at once.
    freqs = [f for f in freqs if f < min(spec[1], RATE) / 2]
    basis = np.stack([fn(2 * np.pi * f * t) for f in freqs for fn in (np.sin, np.cos)], axis=1)
    coef = np.linalg.lstsq(basis, part, rcond=None)[0]
    amp = np.hypot(coef[0::2], coef[1::2])
    resid = part - basis @ coef
    jump = np.abs(np.diff(resid, axis=0)).max() if len(resid) > 1 else 0
    cells = ' '.join(f'{f}:{l:.3f}/{r:.3f}' for f, (l, r) in zip(freqs, amp))
    print(f'seg{n} {spec} len {(e - s) / RATE:.3f} resid {np.sqrt((resid ** 2).mean()):.4f} jump {jump:.3f} {cells}')
