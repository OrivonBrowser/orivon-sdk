#!/usr/bin/env python3
"""Lists what the lifecycle of a program in a tab is held to: the specs' test names, the rows of the documentation's
tables about windows, keys, files and programs, and the situations of LIFE below. Prints tab-separated lines."""
import pathlib, re

here = pathlib.Path(__file__).resolve().parent
linux = here.parents[2]
docs = linux.parents[2] / 'docs'

LIFE = """first visit;second visit;offline;a new version of the site while a tab is open;installed site against a local address
permission fs asked, refused, taken back while running;permission network asked, refused, taken back;microphone asked, refused, taken back
WebGPU asked, refused, taken back;clipboard asked, refused, taken back;notifications asked, refused, taken back
reload;back and forward;back-forward cache;duplicate tab;tab closed while saving;tab moved to another window;split view;tab asleep or discarded
browser closed and reopened with the session restored;crash of the tab;crash of the graphics process;crash of the browser
private window;find in page;zoom;print;full screen;developer tools open;beforeunload with unsaved work;display in an iframe
two sites with programs at once;10 tabs;a program using 3 GB;a program that loops for ever;a program that prints a million lines
a program that ends at once;a program that exits with 1;a program that aborts;a damaged program file;a missing program file
slow server;server that ends in the middle;gzip only program;packs
CPU and memory at rest;Workers and memory back after twenty closed tabs""".replace('\n', ';').split(';')

def rows():
    for spec in sorted((linux / 'tests/orivon').glob('e2e-*.test.ts')):
        for name in re.findall(r"\bit(?:\.\w+)?\((?:\[[^\]]*\]\)\()?\s*['`]([^'`]+)['`]", spec.read_text()):
            yield 'spec:' + spec.name[4:-8], name
    for row in (docs / 'site-linux-differences.md').read_text().splitlines():
        cells = [c.strip() for c in row.strip().strip('|').split('|')]
        if row.startswith('|') and len(cells) == 4 and cells[0] in ('Windows', 'Keys and pointer', 'Clipboard and files', 'Programs and processes'):
            for column, text in zip(('works', 'differs', 'does not run'), cells[1:]):
                for part in re.split(r'[;,] (?![^(]*\))', text):
                    yield 'docs:%s:%s' % (cells[0], column), part
    for one in LIFE:
        yield 'life', one

for number, (part, what) in enumerate(rows(), 1):
    print('L%03d\t%s\t%s' % (number, part, what))
