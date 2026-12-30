/* setlocale accepts a German locale and the decimal point stays ".": glibc prints 20,0 reading 20,5 whole, or setlocale
   answers NULL where the locale is not there. */
#include <locale.h>
#include <stdio.h>
#include <stdlib.h>
int main (void) {
	const char *got = setlocale (LC_ALL, "de_DE.UTF-8");
	char *end;
	double v = strtod ("20,5", &end);
	printf ("setlocale %s point [%s] strtod %g rest [%s]\n", got ? got : "NULL", localeconv ()->decimal_point, v, end);
	printf (!got || v == 20.5 ? "ok locale.numeric\n" : "not ok locale.numeric named a locale it does not have\n");
	return 0;
}
