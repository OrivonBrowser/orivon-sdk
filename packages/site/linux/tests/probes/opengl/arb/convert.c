// The converter of assembly programs, given what a program may write and what it may not: run.sh runs each under the address
// sanitizer. One case a run; its number is the argument.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "arbconverter.h"
static int go(const char *name, const char *text, int vertex) {
  char *msg = NULL; int at = 0; char *r = gl4es_convertARB(text, vertex, &msg, &at);
  printf("%s: %s\n", name, r ? "converted" : msg ? msg : "refused"); if (r && getenv("SHOW")) puts(r); free(r); free(msg); return !r; }
int main(int argc, char **argv) {
  static char big[1 << 20]; char *p;
  int only = argc > 1 ? atoi(argv[1]) : -1;
#define T(n) if (only < 0 || only == n)
  T(0) go("light", "!!ARBvp1.0\nPARAM a = state.light[0].diffuse;\nPARAM b = state.light[7].spot.direction;\nPARAM c = state.light[1].attenuation;\nPARAM h = state.light[2].half;\nMOV result.position, a;\nADD result.color, b, c;\nEND\n", 1);
  T(1) go("lightprod", "!!ARBvp1.0\nPARAM a = state.lightprod[0].diffuse;\nPARAM c = state.lightprod[1].back.specular;\nPARAM s = state.lightmodel.front.scenecolor;\nPARAM m = state.material.shininess;\nPARAM n = state.material.back.ambient;\nMOV result.position, a;\nADD result.color, c, s;\nEND\n", 1);
  T(2) go("matrix", "!!ARBvp1.0\nPARAM a[4] = { state.matrix.mvp };\nPARAM b[4] = { state.matrix.texture[1].inverse };\nPARAM c[4] = { state.matrix.modelview[0].invtrans };\nPARAM d[4] = { state.matrix.program[3].transpose };\nPARAM e = state.matrix.projection.row[2];\nMOV result.position, a[0];\nADD result.color, b[1], c[2];\nEND\n", 1);
  T(3) { p = big + sprintf(big, "!!ARBvp1.0\n"); for (int i = 0; i < 300; i++) p += sprintf(p, "TEMP t%d;\n", i); for (int i = 0; i < 600; i++) p += sprintf(p, "MOV t%d, vertex.position;\n", i % 300); sprintf(p, "MOV result.position, t1;\nEND\n"); go("many", big, 1); }
  T(4) { p = big + sprintf(big, "!!ARBvp1.0\nPARAM big[200] = {"); for (int i = 0; i < 200; i++) p += sprintf(p, "%s{%d, 1, 2, 3}", i ? "," : "", i); sprintf(p, "};\nMOV result.position, big[3];\nEND\n"); go("array", big, 1); }
  T(5) go("env", "!!ARBfp1.0\nPARAM e[4] = { program.env[0..3] };\nPARAM l[3] = { program.local[1..3] };\nMOV result.color, e[1];\nEND\n", 0);
  T(6) go("texture 15", "!!ARBfp1.0\nTEMP t;\nTEX t, fragment.texcoord[0], texture[15], 2D;\nMOV result.color, t;\nEND\n", 0);
  T(7) go("texture 16", "!!ARBfp1.0\nTEMP t;\nTEX t, fragment.texcoord[0], texture[16], 2D;\nMOV result.color, t;\nEND\n", 0);
  T(8) go("range", "!!ARBfp1.0\nPARAM e[4] = { program.env[0..4294967295] };\nMOV result.color, e[1];\nEND\n", 0);
  T(9) go("range", "!!ARBfp1.0\nPARAM e[4] = { program.env[0..2147483647] };\nMOV result.color, e[1];\nEND\n", 0);
  T(10) go("fog", "!!ARBfp1.0\nOPTION ARB_fog_linear;\nPARAM p = state.fog.params;\nPARAM c = state.fog.color;\nPARAM d = state.depth.range;\nPARAM t = state.texenv[1].color;\nMOV result.color, c;\nEND\n", 0);
  T(11) go("clip", "!!ARBvp1.0\nPARAM p = state.clip[3].plane;\nPARAM g = state.texgen[2].eye.s;\nPARAM q = state.point.size;\nPARAM r = state.point.attenuation;\nMOV result.position, p;\nMOV result.texcoord[1], g;\nEND\n", 1);
  T(12) go("cut", "!!ARBvp1.0\nPARAM p = state.light[", 1);
  T(13) go("cut", "!!ARBfp1.0\nPARAM p = program.env[1", 0);
  T(14) go("cut", "!!ARBfp1.0\nTEX t, fragment.texcoord[0], texture[", 0);
  T(15) go("cut", "!!ARBvp1.0\nPARAM p[2] = {state.matrix.mvp.row[0..", 1);
  T(16) go("address", "!!ARBvp1.0\nADDRESS A;\nPARAM c[96] = { program.env[0..95] };\nARL A.x, vertex.attrib[1].x;\nDP4 result.position.x, c[A.x + 5], vertex.position;\nDP4 result.position.y, c[A.x - 3], vertex.position;\nEND\n", 1);
  T(17) { p = big + sprintf(big, "!!ARBvp1.0\nPARAM "); for (int i = 0; i < 700; i++) *p++ = 'n'; sprintf(p, " = {1,2,3,4};\nMOV result.position, vertex.position;\nEND\n"); go("long name", big, 1); }
  T(18) go("swizzle", "!!ARBfp1.0\nTEMP a;\nMAD_SAT a.xyz, fragment.color.wzyx, -fragment.color.secondary, {1, 0.5};\nKIL -a.x;\nLRP result.color, a, a, a;\nEND\n", 0);
  // The text made ends at every place near the end of its memory in turn.
  T(19) for (int n = 1; n < 400; n++) { p = big + sprintf(big, "!!ARBvp1.0\nPARAM "); for (int i = 0; i < n; i++) *p++ = 'n'; sprintf(p, "[5] = {{1,2,3,4}, {1,2,3,4}, {1,2,3,4}, {1,2,3,4}, {1,2,3,4}};\nMOV result.position, vertex.position;\nEND\n"); if (go(n == 1 ? "every length" : "", big, 1)) break; }
  return 0; }
