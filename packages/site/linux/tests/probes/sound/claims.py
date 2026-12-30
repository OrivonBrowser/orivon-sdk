#!/usr/bin/env python3
# claims.py <out.tsv> <headers folder> <result files...>: every call of the libraries' headers, every sample format, channel
# position, flag and server command, and every check a probe printed, with what came of it. A line is PASS or FAIL by the
# probe's "ok" lines (the last result file that has a claim wins), NOTRUN where no probe says anything of it.
import re, sys, pathlib
out, headers, results = sys.argv[1], pathlib.Path(sys.argv[2]), sys.argv[3:]
ran = {}
for name in results:
    for line in open(name, errors='replace'):
        m = re.match(r'(ok|not ok) (\S+)\s*(.*)', line.strip())
        if m: ran[m.group(2)] = ('PASS' if m.group(1) == 'ok' else 'FAIL', m.group(3)[:120], pathlib.Path(name).stem)
claims = []
def add(i, part, what): claims.append((i, part, what))
for h in ['pulse/context.h', 'pulse/stream.h', 'pulse/introspect.h', 'pulse/subscribe.h', 'pulse/scache.h', 'pulse/simple.h', 'alsa/pcm.h', 'alsa/mixer.h']:
    text = (headers / h).read_text()
    text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)
    for f in sorted(set(re.findall(r'\b((?:pa_(?:context|stream|simple)|snd_pcm|snd_mixer)_\w+)\s*\(', text))):
        add(f, h, 'call answers as on Linux')
sample = (headers / 'pulse/sample.h').read_text()
for f in re.findall(r'^\s*(PA_SAMPLE_[A-Z0-9_]+),', sample, re.M):
    if f != 'PA_SAMPLE_MAX' and 'INVALID' not in f: add(f, 'sample format', 'is heard at its level and pitch')
cm = (headers / 'pulse/channelmap.h').read_text()
for f in re.findall(r'^\s*(PA_CHANNEL_POSITION_[A-Z0-9_]+)\b', cm, re.M):
    if not f.endswith(('INVALID', 'MAX')): add(f, 'channel position', 'goes to its side')
for h, pre in [('pulse/def.h', 'PA_STREAM_'), ('pulse/def.h', 'PA_SUBSCRIPTION_MASK_')]:
    for f in re.findall(r'^\s*(' + pre + r'[A-Z0-9_]+)\s*=\s*0x', (headers / h).read_text(), re.M): add(f, 'flag', 'as a daemon treats it')
for f in ran:
    add(f, 'probe check', 'as the daemon answers')
seen, rows = set(), []
alias = {f'PA_STREAM_{k}': f'flag.{k}' for k in 'ADJUST_LATENCY EARLY_REQUESTS NOT_MONOTONIC AUTO_TIMING_UPDATE NO_REMAP_CHANNELS NO_REMIX_CHANNELS FIX_FORMAT FIX_RATE FIX_CHANNELS DONT_MOVE VARIABLE_RATE START_MUTED START_UNMUTED DONT_INHIBIT_AUTO_SUSPEND FAIL_ON_SUSPEND RELATIVE_VOLUME PASSTHROUGH'.split()}
for i, part, what in claims:
    if i in seen: continue
    seen.add(i)
    r = ran.get(i) or ran.get(alias.get(i, ''))
    state, note, where = r if r else ('NOTRUN', '', '')
    rows.append('\t'.join([i, part, what, where, state, note.replace('\t', ' '), 'Orivon' if r else '']))
pathlib.Path(out).write_text('id\tpart\twhat\tprobe\tstate\tevidence\twhere\n' + '\n'.join(rows) + '\n')
from collections import Counter
print(len(rows), dict(Counter(r.split('\t')[4] for r in rows)))
