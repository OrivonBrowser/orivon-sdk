/* What glmark2 and other GLAD loaders do: libEGL is opened while running. Linux prints "opened"; here it prints the error. */
#include <dlfcn.h>
#include <stdio.h>

int main (void) {
  void *egl = dlopen("libEGL.so.1", RTLD_LAZY);
  puts(egl ? "opened" : dlerror());
  return egl ? 0 : 1;
}
