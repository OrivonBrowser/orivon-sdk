# `npm start` builds with CMakeLists.txt; `make linux` builds the same source as build/linux/hello for this computer.
linux:
	cmake -S . -B build/linux -DCMAKE_BUILD_TYPE=Release
	cmake --build build/linux -j2

.PHONY: linux
