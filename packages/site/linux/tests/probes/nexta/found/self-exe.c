/* On Linux the path /proc/self/exe names is a file: QCoreApplication::applicationFilePath() is empty where it is not, and
   a Qt program then cannot restart itself. Also: a new file in the working directory, which is HOME in a site with files. */
#include <stdio.h>
#include <unistd.h>
int main (void) {
	char exe[512]; ssize_t n = readlink ("/proc/self/exe", exe, sizeof exe - 1); exe[n < 0 ? 0 : n] = 0;
	printf ("%s host.self.exe %s\n", access (exe, F_OK) == 0 ? "ok" : "not ok", exe);
	FILE *f = fopen ("new.txt", "w");
	printf ("%s cwd.new-file\n", f && fputs ("x", f) >= 0 && fclose (f) == 0 ? "ok" : "not ok");
	return 0;
}
