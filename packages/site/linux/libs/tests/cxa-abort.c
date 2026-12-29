// Exiv2 is built where C++ cannot unwind (a program that forks): a throw ends the program, saying why.
#include <stdio.h>
#include <stdlib.h>

void *__cxa_allocate_exception (size_t size) { return malloc (size); }
void __cxa_free_exception (void *thrown) { free (thrown); }
_Noreturn void __cxa_throw (void *thrown, void *type, void (*destructor) (void *))
{
  // Exiv2 throws a std::exception: its vtable is the two destructors and then what().
  const char *(**vtable) (void *) = *(const char *(***) (void *)) thrown;
  fprintf (stderr, "exiv2: %s (this build cannot report it to the program)\n", vtable[2] (thrown));
  abort ();
}
