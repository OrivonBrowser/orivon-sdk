# {{name}}

`hello.c` is a program on Wayland, EGL and OpenGL ES 2. The same file is built for the web with Orivon's C library and for Linux with your own compiler.

This computer needs Linux on x86-64, Node.js 22.18 or later and `sudo apt install pkg-config make libwayland-bin`.

## Run it

```bash
npm start
```

`init` has installed what the project needs; after a fresh clone, `npm install` first.

The first `npm start` fetches the compiler, the C library and the libraries once, each checked against the SHA-256 the
installed `orivon-sdk` holds. It writes `program/hello.wasm`, makes the site and serves it: open the address it prints in
Orivon. A save of a source file builds it again. `npm run build` makes the site in `dist/`.

## The same program on Linux

`npm run linux` builds it with your compiler (`sudo apt install libwayland-dev wayland-protocols libegl-dev libgles-dev`).

What the site can do and how it differs from Linux: [Linux programs](https://github.com/OrivonBrowser/orivon-sdk/blob/main/docs/site-linux.md).
