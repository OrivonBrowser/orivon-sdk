# gen-claims.py <folder of *.out> [extra.tsv] : claims.tsv from the probes' `ok`/`not ok` lines, plus hand rows.
import pathlib, re, sys
text = {'pc': 'the .pc file of this module links every function of its library',
        'alone': 'this library named alone, as a Linux Makefile does, links every function Linux exports',
        'l': 'the -l line of this library, as on Linux, builds a program', 'w': 'this widget class is made, sized and shown as on Linux'}
probe = {'pc': 'link.sh', 'alone': 'alone.sh', 'l': 'documented.sh', 'w': 'gen-widgets.py'}
print('id\tpart\twhat it must do\tprobe\tresult\tevidence\twhere')
for out in sorted(pathlib.Path(sys.argv[1]).glob('*.out')):
    for line in out.read_text().splitlines():
        m = re.match(r'(ok|not ok) (\S+)(.*)', line)
        if not m: continue
        ok, cid, rest = m.groups()
        kind = 'core' if cid.startswith('core-') else cid.split('-')[0]
        where = 'Orivon' if kind == 'w' else 'unit'
        res = 'PASS' if ok == 'ok' else 'FAIL'
        print(f'{cid}\t{kind}\t{text.get(kind, "")}\t{probe.get(kind, "")}\t{res}\t{rest.strip()[:160]}\t{where}')
for extra in sys.argv[2:]:
    sys.stdout.write(pathlib.Path(extra).read_text())
