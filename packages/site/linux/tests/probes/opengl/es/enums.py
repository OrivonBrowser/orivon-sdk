# enums.py <gl headers...>: every GLenum value of the headers, once, as a table for enums.c.
import re, sys

seen = {}
for path in sys.argv[1:]:
    for name, value in re.findall(r"^#define (GL_\w+)\s+(0x[0-9A-Fa-f]+)\s*$", open(path).read(), re.M):
        number = int(value, 16)
        if name.startswith("GL_ES_VERSION") or name.endswith(("_BIT", "_BITS_ALL", "_MASK_BITS")) or number > 0xffff or number < 0x0200:
            continue
        seen.setdefault(number, name)
for number, name in sorted(seen.items()):
    print('{%#06x, "%s"},' % (number, name))
