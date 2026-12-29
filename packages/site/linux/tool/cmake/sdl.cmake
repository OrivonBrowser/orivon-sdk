# The kit's toolchain, and what the static SDL libraries and their add-ons stand on, last on every link line: their CMake
# files name none of it.
include("$ENV{ORIVON_KIT}/share/orivon.cmake")
set(_sdl_last "")
# A project that names SDL2 by its bare name takes nothing from its CMake files: the whole chain is here.
foreach(_name freetype png16 jpeg z wayland-egl wayland-cursor xkbcommon EGL GLESv2 wayland-client ffi pulse-simple pulse pulsecommon-16.1 sndfile)
  if(EXISTS "$ENV{ORIVON_PREFIX}/lib/lib${_name}.a")
    string(APPEND _sdl_last " -l${_name}")
  endif()
endforeach()
# A project that loads Vulkan through SDL opens it by its soname: the linked driver answers where these flags put it in.
if(ORIVON_VULKAN)
  set(_sdl_last " -Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose -lvulkan -lwayland-client${_sdl_last}")
endif()
string(APPEND _sdl_last " -lffi -lm")
set(CMAKE_C_STANDARD_LIBRARIES_INIT "${_sdl_last}")
set(CMAKE_CXX_STANDARD_LIBRARIES_INIT "${_sdl_last}")
