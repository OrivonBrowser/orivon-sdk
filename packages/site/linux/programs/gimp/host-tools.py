# host-tools.py <build.ninja>: GIMP draws its icons with a tool its build compiles and links with the program's libraries, which
# a cross build cannot run. That one target is compiled with this machine's compiler and libraries.
import re
import sys

path = sys.argv[1]
text = open(path).read()
target = 'gimp-data/tools/colorsvg2png'
rule = """rule ORIVON_HOSTCC
 command = env -i PATH=/usr/bin:/bin sh -c 'cc -O2 -o "$$0" "$$1" $$(pkg-config --cflags --libs glib-2.0 gio-2.0 librsvg-2.0) -lm' $out $in

"""
if 'rule ORIVON_HOSTCC' not in text:
    block = re.compile(r'^build %s: c_LINKER(?:_FOR_BUILD)? [^\n]*\n(?: [^\n]*\n)*' % re.escape(target), re.M)
    if not block.search(text):
        sys.exit('host-tools: no link of ' + target)
    text = block.sub(lambda m: rule + 'build %s: ORIVON_HOSTCC ../src/%s.c\n' % (target, target), text, count=1)
    open(path, 'w').write(text)
