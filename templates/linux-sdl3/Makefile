# `make` builds program/hello.wasm for the web, `make linux` the same source as ./hello for this computer.
SDK = npx --no-install orivon-sdk linux
export ORIVON_BUILD = fork
CFLAGS = -O2

program/hello.wasm: hello.c
	mkdir -p program
	orivon-cc $(CFLAGS) -pthread hello.c -o $@ $$($(SDK) pkg-config --cflags --libs sdl3)

linux: hello
hello: hello.c
	cc $(CFLAGS) hello.c -o $@ $$(pkg-config --cflags --libs sdl3)

clean:
	rm -rf program dist hello

.PHONY: linux clean
