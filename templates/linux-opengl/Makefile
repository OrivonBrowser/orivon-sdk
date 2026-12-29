# `make` builds program/hello.wasm for the web, `make linux` the same source as ./hello for this computer.
SDK = npx --no-install orivon-sdk linux
export ORIVON_BUILD = fork
PKG = $(SDK) pkg-config
XML = stable/xdg-shell/xdg-shell.xml
CFLAGS = -O2 -Wall -Wno-unused-parameter

program/hello.wasm: hello.c
	mkdir -p program build
	wayland-scanner client-header "$$($(PKG) --variable=pkgdatadir wayland-protocols)/$(XML)" build/xdg-shell-client-protocol.h
	wayland-scanner private-code "$$($(PKG) --variable=pkgdatadir wayland-protocols)/$(XML)" build/xdg-shell.c
	orivon-cc $(CFLAGS) -Ibuild hello.c build/xdg-shell.c -o $@ $$($(PKG) --cflags --libs wayland-egl egl glesv2 wayland-client) -lm

linux: hello
hello: hello.c
	mkdir -p build/linux
	wayland-scanner client-header "$$(pkg-config --variable=pkgdatadir wayland-protocols)/$(XML)" build/linux/xdg-shell-client-protocol.h
	wayland-scanner private-code "$$(pkg-config --variable=pkgdatadir wayland-protocols)/$(XML)" build/linux/xdg-shell.c
	cc $(CFLAGS) -Ibuild/linux hello.c build/linux/xdg-shell.c -o $@ $$(pkg-config --cflags --libs wayland-egl egl glesv2 wayland-client) -lm

clean:
	rm -rf program build dist hello

.PHONY: linux clean
