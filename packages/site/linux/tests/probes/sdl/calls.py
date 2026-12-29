#!/usr/bin/env python3
"""gen.py <2|3> <include dir> <out.c>: a program that calls every public function of one SDL once, with real
handles where one can be made and zeroed room elsewhere, and prints what each call returned and the error it left."""
import json, re, subprocess, sys, tempfile, os

ver, inc, out = sys.argv[1], sys.argv[2], sys.argv[3]
head = f'#include <SDL{ver}/SDL.h>\n#include <SDL{ver}/SDL_vulkan.h>\n'
with tempfile.TemporaryDirectory() as tmp:
    src = os.path.join(tmp, 't.c')
    open(src, 'w').write(head)
    ast = json.loads(subprocess.run(['clang', '-I', inc, '-I', os.path.join(inc, f'SDL{ver}'), '-Xclang',
                                     '-ast-dump=json', '-fsyntax-only', src], capture_output=True, check=True).stdout)

funcs, seen = [], set()
for node in ast['inner']:
    name = node.get('name', '')
    if node.get('kind') != 'FunctionDecl' or not name.startswith('SDL_') or name in seen:
        continue
    if any(n.get('kind') == 'CompoundStmt' for n in node.get('inner', [])):
        continue  # an inline function of a header: part of the program, not of the library
    seen.add(name)
    params = [p['type'].get('qualType') for p in node.get('inner', []) if p.get('kind') == 'ParmVarDecl']
    ret = node['type']['qualType'].split('(')[0].strip()
    funcs.append((name, ret, params, node.get('variadic', False)))

# Calls that block, end the program, are asked of a person, or are given no function to call later from another thread.
# Each has a probe or a test program of its own.
SKIP = re.compile(r'SDL_(main$|AddTimer|AddEventWatch|CreateThread|WaitEvent|WaitSemaphore|WaitCondition|SemWait$|CondWait$|WaitThread|WaitProcess|WaitFor|WaitAndAcquire'
                  r'|RunApp|EnterAppMainCallbacks|abort|TriggerBreakpoint|ReportAssertion|exit|_exit|ShowMessageBox'
                  r'|ShowSimpleMessageBox|UIKitRunApp|WinRTRunApp|GDKRunApp|RegisterApp|UnregisterApp|AssertBreakpoint|SemWaitTimeout)')
HANDLES = {
    'SDL_Window': ('SDL_CreateWindow("calls", 64, 48, 0)' if ver == '3' else 'SDL_CreateWindow("calls", 0, 0, 64, 48, 0)'),
    'SDL_Renderer': ('SDL_CreateRenderer(win(), "software")' if ver == '3' else 'SDL_CreateRenderer(win(), -1, SDL_RENDERER_SOFTWARE)'),
    'SDL_Surface': ('SDL_CreateSurface(8, 8, SDL_PIXELFORMAT_ARGB8888)' if ver == '3' else 'SDL_CreateRGBSurfaceWithFormat(0, 8, 8, 32, SDL_PIXELFORMAT_ARGB8888)'),
    'SDL_Texture': 'SDL_CreateTexture(ren(), SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_TARGET, 8, 8)',
}
if ver == '3':
    HANDLES.update({
        'SDL_Mutex': 'SDL_CreateMutex()', 'SDL_Semaphore': 'SDL_CreateSemaphore(1)', 'SDL_Condition': 'SDL_CreateCondition()',
        'SDL_RWLock': 'SDL_CreateRWLock()', 'SDL_Palette': 'SDL_CreatePalette(4)',
        'SDL_IOStream': 'SDL_IOFromDynamicMem()', 'SDL_Cursor': 'SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_DEFAULT)',
        'SDL_AudioStream': 'SDL_CreateAudioStream(&spec, &spec)', 'SDL_AsyncIOQueue': 'SDL_CreateAsyncIOQueue()',
        'SDL_Environment': 'SDL_CreateEnvironment(true)', 'SDL_GPUDevice': 'SDL_CreateGPUDevice(SDL_GPU_SHADERFORMAT_SPIRV, false, NULL)',
    })
else:
    HANDLES.update({'SDL_mutex': 'SDL_CreateMutex()', 'SDL_sem': 'SDL_CreateSemaphore(1)', 'SDL_cond': 'SDL_CreateCond()',
                    'SDL_RWops': 'SDL_RWFromMem(room(), 4096)', 'SDL_Palette': 'SDL_AllocPalette(4)',
                    'SDL_Cursor': 'SDL_CreateSystemCursor(SDL_SYSTEM_CURSOR_ARROW)',
                    'SDL_AudioStream': 'SDL_NewAudioStream(AUDIO_S16, 1, 8000, AUDIO_S16, 1, 8000)',
                    'SDL_PixelFormat': 'SDL_AllocFormat(SDL_PIXELFORMAT_ARGB8888)'})
SHORT = {'SDL_Window': 'win', 'SDL_Renderer': 'ren'}
def getter(t): return SHORT.get(t, 'h_' + t)

def base(t):
    t = re.sub(r'\b(const|struct|volatile|restrict)\b|__attribute__\(\(.*?\)\)', ' ', t)
    return ' '.join(t.replace('*', ' * ').split())

def arg(t, k, name):
    if 'va_list' in t or '__gnuc_va_list' in t:
        return None
    if '(*)' in t or '(*' in t or t.endswith('Callback') or t.endswith('Function') or re.search(r'SDL_(ThreadFunction|EventFilter|TimerCallback|FunctionPointer)', t):
        return '0'
    b = base(t)
    if b == 'char *' and 'const' in t:
        return '"x"'
    if b.endswith('*'):
        inner = b[:-1].strip()
        if inner in HANDLES:
            return getter(inner) + '()'
        return 'room()'
    if '[' in t:
        return 'room()'
    if re.fullmatch(r'(unsigned |signed )?(char|short|int|long|long long|float|double|size_t|bool|_Bool)|unsigned|U?[Ss]int(8|16|32|64)|uint(8|16|32|64)_t|SDL_bool|wchar_t', b):
        return '0'
    return f'({t.replace("const ", "")}){{0}}'

body = []
ORDER = lambda f: (2 if re.match(r'SDL_(Quit|QuitSubSystem|VideoQuit|AudioQuit)$', f[0]) else 1 if re.search(r'Destroy|Close|Free|Release|Unload|Delete|Remove', f[0]) else 0, f[0])
done_names = []
for name, ret, params, variadic in sorted(funcs, key=ORDER):
    if SKIP.match(name):
        continue
    args = [arg(t, i, name) for i, t in enumerate(params)]
    if params == ['void']:
        args = []
    if any(a is None for a in args):
        continue
    call = f'{name}({", ".join(args)}{(", " if args else "") + chr(34) + "x" + chr(34) if variadic and not args else ""})'
    r = base(ret)
    if r == 'void':
        stmt, show = f'{call};', 'v'
    elif r.endswith('*') or 'Function' in ret or '(*' in ret:
        stmt, show = f'const void *r = (const void *){call};', 'p'
    elif r in ('float', 'double'):
        stmt, show = f'double r = {call};', 'f'
    elif r != 'SDL_GUID' and r != 'SDL_JoystickGUID' and re.fullmatch(r'(unsigned |signed )?(char|short|int|long|long long)|unsigned|size_t|bool|_Bool|U?[Ss]int(8|16|32|64)|u?int(8|16|32|64)_t|SDL_bool|wchar_t|SDL_[A-Za-z0-9]*(ID|Flags|Format|Type|Mode|Code|Mod|Keycode|Scancode|Result|Status|State|Theme|Orientation|Policy|Buttons|Sandbox|Colorspace)', r):
        stmt, show = f'long long r = (long long){call};', 'i'
    else:
        stmt, show = f'{ret.replace("const ", "")} r = {call}; (void)r;', 's'
    printed = {'v': 'printf("CHK %s - e=%s\\n", N, SDL_GetError());',
               's': 'printf("CHK %s struct e=%s\\n", N, SDL_GetError());',
               'p': 'printf("CHK %s %s e=%s\\n", N, r ? "ptr" : "null", SDL_GetError());',
               'i': 'printf("CHK %s %lld e=%s\\n", N, r, SDL_GetError());',
               'f': 'printf("CHK %s %g e=%s\\n", N, r, SDL_GetError());'}[show].replace('N, ', f'"{name}", ')
    forget = ''
    if re.search(r'Destroy|Close|Free|Release', name):
        forget = ''.join(f' c_{base(t)[:-1].strip()} = 0;' for t in params if base(t).endswith('*') and base(t)[:-1].strip() in HANDLES)
    done_names.append(name)
    body.append(f'static void t_{name}(void) {{ {"SDL_ClearError(); " if name not in ("SDL_GetError",) else ""}{stmt} {printed}{forget} }}')

c = [head, '#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n']
c.append('static char heap[4096] __attribute__((aligned(16)));\nstatic void *room(void) { memset(heap, 0, sizeof heap); return heap; }\n')
if ver == '3':
    c.append('static SDL_AudioSpec spec = { SDL_AUDIO_S16, 1, 8000 };\n')
for t in HANDLES:
    c.append(f'static {t} *c_{t};\n')
for t, make in HANDLES.items():
    c.append(f'static {t} *{getter(t)}(void);\n')
for t, make in HANDLES.items():
    c.append(f'static {t} *{getter(t)}(void) {{ if (!c_{t}) {{ c_{t} = {make}; SDL_ClearError(); }} return c_{t}; }}\n')
c += [b + '\n' for b in body]
c.append('static const struct { const char *name; void (*run)(void); } all[] = {\n' + ''.join(f'  {{"{n}", t_{n}}},\n' for n in done_names) + '};\n')
c.append('''int main(int argc, char **argv) {
  setenv("SDL_ASSERT", "always_ignore", 1); /* no terminal to ask at: both sides go on */
  int from = argc > 1 ? atoi(argv[1]) : 0, n = (int)(sizeof all / sizeof *all);
  setvbuf(stdout, NULL, _IOLBF, 0);
  if (INIT_FAILS) { printf("init: %s\\n", SDL_GetError()); return 1; }
  char skip[2048] = ""; if (argc > 2) snprintf(skip, sizeof skip, ",%s,", argv[2]);\n  for (int i = from; i < n; i++) { char key[16]; snprintf(key, sizeof key, ",%d,", i); if (strstr(skip, key)) continue; printf("DO %d %s\\n", i, all[i].name); fflush(stdout); all[i].run(); fflush(stdout); }
  printf("END %d\\n", n);
  return 0;
}
''')
text = ''.join(c)
init = 'SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO | SDL_INIT_EVENTS | '
text = text.replace('INIT_FAILS', init + 'SDL_INIT_GAMECONTROLLER) != 0' if ver == '2' else '!' + init + 'SDL_INIT_GAMEPAD)')
open(out, 'w').write(text)
print(len(funcs), 'declared,', len(done_names), 'called, skipped:', ' '.join(sorted(n for n, *_ in funcs if n not in done_names)))
