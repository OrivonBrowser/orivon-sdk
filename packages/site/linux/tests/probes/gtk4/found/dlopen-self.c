/* A program opens itself, as GtkBuilder does to find its own types and handlers by name. Prints ok/not ok lines. */
#include <dlfcn.h>
#include <stdio.h>
#include <EGL/egl.h>
int my_own_name (void) { return 7; }
int main (void)
{
  void *self = dlopen (NULL, RTLD_LAZY);
  int (*f) (void) = self ? (int (*) (void)) dlsym (self, "my_own_name") : 0;
  printf ("%s dlopen:self %s\n", self ? "ok" : "not ok", self ? "" : dlerror ());
  printf ("%s dlopen:self-symbol %s\n", f && f () == 7 ? "ok" : "not ok", f ? "" : "not found");
  printf ("%s dlopen:default-symbol\n", dlsym (RTLD_DEFAULT, "my_own_name") ? "ok" : "not ok");
  if (self) printf ("%s dlopen:self-egl\n", dlsym (self, "eglGetDisplay") ? "ok" : "not ok");
  printf ("%s dlopen:close\n", self && dlclose (self) == 0 ? "ok" : "not ok");
  return eglGetError () == 0x3000 ? 0 : 1;
}
