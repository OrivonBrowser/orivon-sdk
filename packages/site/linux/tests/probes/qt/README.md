# Qt probes: what a person does

`run.sh [name]` builds each folder here and runs it in Orivon with each of its steps files; the program must say the lines
of the `.expected` file beside them.

| Folder | What it asks |
|---|---|
| `typing` | Characters outside the US layout arrive in the order typed, from an input method and from the keys of other layouts |
| `dark` | The browser turning dark and light while a program runs reaches its windows |
| `dialog` | Qt's own file dialog lists a folder of 300 files (the times are printed) |
| `places` | Completing "/" in the file dialog gives what a listing of "/" holds; back and forward return (`found/root-listing.c` shows the listing of "/" alone) |
| `updates` | A part of a widget asked to be drawn again is drawn, and is that part |
