// The int to float conversions of GLSL 1.20 that libGL writes into a shader (libs/patches/gl4es/0041): the C of that
// patch, built for this computer and given shaders.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const patch = join(__dirname, '../../libs/patches/gl4es/0041-glsl-conversions.patch')
const has = (tool: string): boolean => spawnSync(tool, ['--version']).status === 0

describe.skipIf(!has('gcc') || !has('patch'))('the GLSL 1.20 front end of libGL', () => {
  let dir = ''
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'glsl-convert-'))
    execFileSync('patch', ['-s', '-p1', '-d', dir], { input: readFileSync(patch) })
    writeFileSync(join(dir, 'main.c'), `#include <stdlib.h>
#include <unistd.h>
#include "glsl_front.h"
int main (void) {
  static char in[65536];
  ssize_t n = read (0, in, sizeof in - 1);
  in[n < 0 ? 0 : n] = 0;
  char *plain = glsl_preprocess (in, 120), *typed = plain ? glsl_convert (plain) : NULL;
  fputs (typed ? typed : plain ? plain : "unread", stdout);
  return 0;
}
`)
    const gl = join(dir, 'src/gl')
    execFileSync('gcc', ['-O1', '-D_GNU_SOURCE', `-I${gl}`, join(dir, 'main.c'), join(gl, 'glsl_pp.c'), join(gl, 'glsl_convert.c'), '-o', join(dir, 'front')])
  }, 60000)
  afterAll(() => { if (dir !== '') rmSync(dir, { recursive: true, force: true }) })

  const front = (source: string): string => execFileSync(join(dir, 'front'), { input: source, encoding: 'utf8' }).replace(/[ \t]+/g, ' ')

  it.each([
    ['float x = 1;', 'float x = float(1);'],
    ['float x; void f() { x = x * 2; }', 'x = x * float(2);'],
    ['ivec3 i; vec3 v = i;', 'vec3 v = vec3(i);'],
    ['float a = pow(2, 3);', 'pow(float(2), float(3))'],
    ['float x; bool b = x > 0;', 'x > float(0)'],
    ['float g(float a) { return a; } float x = g(3);', 'g(float(3))'],
    ['struct s { float a; int n; }; s t = s(1, 2);', 's(float(1), 2)'],
    ['float a[2] = float[2](1, 2);', 'float[2](float(1), float(2))'],
    ['uniform float u; float x = u > 1.0 ? 1 : 0.5;', '? float(1) : 0.5']
  ])('writes the conversion in %s', (source, converted) => {
    expect(front(source)).toContain(converted)
  })

  it.each([
    'int i = 2; int j = i * 3;',
    'float a[3]; void f() { for (int i = 0; i < 3; i++) a[i] = 1.0; }',
    'vec4 v = vec4(1, 0, 0, 1);',
    'bvec2 b = lessThan(ivec2(1, 2), ivec2(3, 4));',
    'int f(int a) { return a; } int k = f(1);'
  ])('leaves %s as it is', (source) => {
    expect(front(source)).not.toContain('float(')
  })

  it('decides conditions and expands macros as desktop GLSL does', () => {
    const out = front('#define N 3\n#define SQ(x) ((x) * (x))\n#ifdef GL_ES\nES\n#elif __VERSION__ >= 120 && N > 2\nfloat y = SQ(N);\n#endif\n')
    expect(out).not.toContain('ES')
    expect(out).toContain('float y = float(')
  })
})
