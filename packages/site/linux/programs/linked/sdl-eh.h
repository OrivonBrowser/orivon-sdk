// What SDL takes, with `-include`, to be built with C++ exceptions, where there is no fork() and no dlopen().
#pragma once
#include <errno.h>
#include <sys/types.h>
// fork() fails as on a system that cannot start a process: SDL uses it to open a URL and to show a message box.
static inline pid_t fork(void) { errno = ENOSYS; return -1; }
// SDL's table of replaceable functions needs dlopen(). Half its files would still build for it (they read the switch before
// the configuration says there is no dlopen), and then nothing defines the SDL_ names: the switch is off for all of them.
#define SDL_dynapi_h_
#define SDL_DYNAMIC_API 0
