/* The few vector calls of gpu/vk/access.c, for a compiler of this machine: its tests run without a tab. */
#pragma once
#include <stdint.h>
#include <string.h>
typedef uint32_t v128_t __attribute__((vector_size(16)));
typedef uint16_t ovk_u16x8 __attribute__((vector_size(16)));
static inline v128_t wasm_v128_load(const void *p) { v128_t v; memcpy(&v, p, 16); return v; }
static inline void wasm_v128_store(void *p, v128_t v) { memcpy(p, &v, 16); }
static inline v128_t wasm_v128_xor(v128_t a, v128_t b) { return a ^ b; }
static inline v128_t wasm_v128_or(v128_t a, v128_t b) { return a | b; }
static inline v128_t wasm_v128_andnot(v128_t a, v128_t b) { return a & ~b; }
static inline int wasm_v128_any_true(v128_t v) { return (v[0] | v[1] | v[2] | v[3]) != 0; }
static inline v128_t wasm_i32x4_splat(int32_t x) { uint32_t u = (uint32_t)x; return (v128_t){ u, u, u, u }; }
static inline v128_t wasm_i16x8_splat(int16_t x) { uint32_t u = (uint16_t)x; return wasm_i32x4_splat((int32_t)(u << 16 | u)); }
static inline v128_t wasm_u32x4_min(v128_t a, v128_t b) { v128_t m = (v128_t)(a < b); return (a & m) | (b & ~m); }
static inline v128_t wasm_u32x4_max(v128_t a, v128_t b) { v128_t m = (v128_t)(a > b); return (a & m) | (b & ~m); }
static inline v128_t wasm_i32x4_eq(v128_t a, v128_t b) { return (v128_t)(a == b); }
static inline v128_t wasm_u16x8_min(v128_t a, v128_t b) { v128_t m = (v128_t)((ovk_u16x8)a < (ovk_u16x8)b); return (a & m) | (b & ~m); }
static inline v128_t wasm_u16x8_max(v128_t a, v128_t b) { v128_t m = (v128_t)((ovk_u16x8)a > (ovk_u16x8)b); return (a & m) | (b & ~m); }
static inline v128_t wasm_i16x8_eq(v128_t a, v128_t b) { return (v128_t)((ovk_u16x8)a == (ovk_u16x8)b); }
