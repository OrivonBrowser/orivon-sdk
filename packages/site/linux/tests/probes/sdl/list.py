import re,glob,sys,os
def funcs(inc):
    out={}
    for h in sorted(glob.glob(inc+'/*.h')):
        b=os.path.basename(h)
        if b.startswith(('SDL_test','SDL_opengl','SDL_egl','SDL_vulkan_','begin_','close_','SDL_oldnames','SDL_config','SDL_platform_defines','SDL_revision','SDL_main_impl')): continue
        s=open(h,errors='replace').read()
        for m in re.finditer(r'extern\s+(?:DECLSPEC|SDL_DECLSPEC|IMG_DECLSPEC|MIX_DECLSPEC|TTF_DECLSPEC)\s[^;()]*?SDLCALL\s+(\w+)\s*\(',s,re.S):
            out[m.group(1)]=b
    return out
P=os.environ['ORIVON_PREFIX']  # from `orivon-sdk linux env`
for name,inc in [('sdl2',P+'/include/SDL2'),('sdl3',P+'/include/SDL3')]:
    f=funcs(inc)
    open(f'/tmp/sdl/fn-{name}.tsv','w').write(''.join(f'{k}\t{v}\n' for k,v in f.items()))
    print(name,len(f))
