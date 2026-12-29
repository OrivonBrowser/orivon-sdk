# vkcube.c as released, linked with the Vulkan library of the `vulkan` set. Built by `orivon-sdk build`.
P := $(ORIVON_PREFIX)/share/wayland-protocols
FLAGS := -O2 -DVK_USE_PLATFORM_WAYLAND_KHR -DVK_NO_PROTOTYPES -I. -Isrc/cube -Ivolk -I$(ORIVON_PREFIX)/include
# volk's function pointers carry the names the linked-in driver exports: cube.c's are renamed, its source is not.
LINK := -L$(ORIVON_PREFIX)/lib -Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose -lvulkan -lwayland-client -lffi -lm

program/vkcube.wasm:
	mkdir -p program
	wayland-scanner client-header $(P)/stable/xdg-shell/xdg-shell.xml xdg-shell-client-header.h
	wayland-scanner private-code $(P)/stable/xdg-shell/xdg-shell.xml xdg-shell-code.c
	wayland-scanner client-header $(P)/unstable/xdg-decoration/xdg-decoration-unstable-v1.xml xdg-decoration-client-header.h
	wayland-scanner private-code $(P)/unstable/xdg-decoration/xdg-decoration-unstable-v1.xml xdg-decoration-code.c
	grep -hoE '^ *(extern )?PFN_vk[A-Za-z0-9]+ (vk[A-Za-z0-9]+);' volk/volk.h | awk '{ sub(/;/, "", $$NF); print "#define " $$NF " volk_" $$NF }' | sort -u > volk-names.h
	orivon-cc -O2 -I$(ORIVON_PREFIX)/include -c vulkan-dlopen.c
	orivon-cc -include volk-names.h $(FLAGS) src/cube/cube.c xdg-shell-code.c xdg-decoration-code.c vulkan-dlopen.o $(LINK) -o $@

.PHONY: clean
clean:
	rm -rf program *.o
