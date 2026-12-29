#version 450
// Counts the fragments of a pass that has nothing to draw to.
layout(set = 0, binding = 0) buffer C { uint n; };
void main() { atomicAdd(n, 1); }
