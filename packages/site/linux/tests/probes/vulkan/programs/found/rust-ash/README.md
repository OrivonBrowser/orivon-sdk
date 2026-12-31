# Vulkan from Rust does not link

`orivon-cargo build --release` with the variables of `orivon-sdk linux env` (set `vulkan`) ends with
`rust-lld: error: unknown argument: -Wl,--wrap=dlopen,...`: the `pkg-config` crate hands the `Libs` line of `vulkan.pc` to the
linker, and on Linux rustc links through `cc`, which takes `-Wl,` apart. The kit's `libexec/rust-ld` does not. With `rust-ld.patch` it
links, and the program prints `ok ash.fill` in Orivon as on Linux.

`wgpu` cannot be used: it takes every `wasm32` target for a web page and builds its browser part, which needs `wasm-bindgen`.
