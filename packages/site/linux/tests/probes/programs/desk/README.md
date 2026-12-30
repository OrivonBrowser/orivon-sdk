# Desk programs used in a tab
Probes that use real programs in Orivon as a person does; each run leaves pictures to look at.
`terminal-tools.sh` builds dash, less, vim and htop with the released kit; `build-programs.sh` builds xterm, Mousepad,
swayimg, zathura, Calculator, Baobab and mpv by their recipes (BW_ROOT, SHIM and ORIVON_DEPS set as the recipes ask,
`ORIVON_DEPS/fork` a copy of the released library sets). `sheet.py out.png shot.png...` joins pictures.
`metadata.sh <work folder>` compares damaged picture metadata through gexiv2 with Linux, and `gimp-metadata.py <programs
folder> <out folder>` opens damaged pictures in GIMP. `run.sh <steps name> <program.wasm> <files folder>` runs one of `steps/`: foot takes `-- -f 'DejaVu Sans Mono:size=10'`,
xterm `-- -fa 'DejaVu Sans Mono' -fs 10`; its files are a folder with `usr/bin/sh` (dash) and the fonts.
`found/wheel.c` prints what the seat says of a wheel.
