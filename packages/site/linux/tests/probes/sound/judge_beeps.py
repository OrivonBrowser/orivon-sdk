# judge_beeps.py <recording.wav> <program output>: each beep's start against the first, less the program's own, and its length.
import sys, wave, array, re
w = wave.open(sys.argv[1]); ch = w.getnchannels(); rate = w.getframerate()
x = array.array('h', w.readframes(w.getnframes()))[0::ch]
starts, lengths, i = [], [], 0
while i < len(x):
    if abs(x[i]) > 500:
        j, last = i, i
        while j < len(x) and j - last < rate // 20:
            if abs(x[j]) > 500: last = j
            j += 1
        starts.append(i / rate); lengths.append((last - i) / rate); i = j
    i += 1
began = [float(m) for m in re.findall(r'# beep \d began ([\d.]+)', open(sys.argv[2], errors='replace').read())]
print('# starts', ['%.3f' % (s - starts[0]) for s in starts] if starts else [], 'program', began, 'lengths', ['%.3f' % l for l in lengths])
late = [(s - starts[0]) - (b - began[0]) for s, b in zip(starts, began)]
ok = len(starts) == 4 and all(abs(l) < 0.08 for l in late) and all(0.09 < l < 0.12 for l in lengths)
print(('ok' if ok else 'not ok') + ' beeps.heard_in_time', '' if ok else 'late by %s, lengths %s' % (['%.3f' % l for l in late], ['%.3f' % l for l in lengths]))
