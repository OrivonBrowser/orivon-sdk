#!/usr/bin/env python3
"""crate-licences.py <workspace> <package> <out file> (CARGO=, CARGO_HOME=, RUSTC= and TARGET= of the build): the Rust
crates a static library of that package holds, each with its licence, where its source is taken from, and every licence text it brings."""
import os, subprocess, sys
from pathlib import Path

workspace, package, out = sys.argv[1:4]
cargo = os.environ.get('CARGO', 'cargo')


def run(*args):
    return subprocess.check_output([cargo, *args, '--offline'], cwd=workspace, text=True)


tree = run('tree', '-p', package, '-e', 'normal,no-proc-macro', '--target', os.environ.get('TARGET', 'wasm32-wasip1'), '--prefix', 'none', '--format', '{p}|{l}')
home = Path(os.environ.get('CARGO_HOME', Path.home() / '.cargo'))
registry = list((home / 'registry' / 'src').iterdir())
checkouts = home / 'git' / 'checkouts'
# Rust's own standard library is in the archive too, and cargo tree does not list it.
rows, texts = ['std (with core and alloc) | MIT OR Apache-2.0 | https://github.com/wasix-org/rust'], {}
for line in sorted({one.replace(' (*)', '') for one in tree.split('\n') if one}):
    said, licence = line.split('|')
    name, version = said.split()[0], said.split()[1].lstrip('v')
    folder = next((r / f'{name}-{version}' for r in registry if (r / f'{name}-{version}').is_dir()), None)
    if '(git+' in said or 'https://' in said:
        where = said[said.index('(') + 1:].rstrip(')')
        # A crate from git lies in cargo's checkouts, under the start of its commit.
        commit = where.rsplit('#', 1)[-1][:7]
        folder = next(checkouts.glob(f'{name}-*/{commit}'), None)
    elif folder is None:
        where = 'the source archive of the library'
    else:
        where = f'https://crates.io/crates/{name}/{version}'
    rows.append(f"{name} {version} | {licence or 'see its licence file'} | {where}")
    for file in sorted(folder.iterdir()) if folder else []:
        if file.is_file() and file.name.upper().startswith(('LICENSE', 'LICENCE', 'COPYING', 'NOTICE', 'COPYRIGHT')):
            texts.setdefault(file.read_text(errors='replace'), []).append(f'{name} {version}: {file.name}')
Path(out).parent.mkdir(parents=True, exist_ok=True)
with open(out, 'w') as f:
    f.write(f'Rust crates linked into {package}: name and version | licence | source\n\n' + '\n'.join(rows) + '\n')
    for text, who in texts.items():
        f.write('\n' + '=' * 70 + '\n' + '\n'.join(who) + '\n' + '-' * 70 + '\n' + text.rstrip('\n') + '\n')
print(f'{out}: {len(rows)} crates, {len(texts)} licence texts')
