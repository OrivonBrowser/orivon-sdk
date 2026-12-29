// Runs the programs of a script over one bus, as a shell would: `bg <program> args` stays, `run <program> args`
// is waited for and its exit status said, `sleep <ms>` waits. Arguments hold no spaces.
#define _GNU_SOURCE
#include <signal.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

extern char **environ;

int main(int argc, char **argv) {
	FILE *script = fopen(argc > 1 ? argv[1] : "/orivon/app/script", "r");
	if (!script) { perror("script"); return 1; }
	pid_t kept[32]; int held = 0;
	char line[1024];
	while (fgets(line, sizeof line, script)) {
		char *word[64]; int n = 0;
		for (char *w = strtok(line, " \n"); w && n < 63; w = strtok(NULL, " \n")) word[n++] = w;
		if (n < 2 || word[0][0] == '#') continue;
		word[n] = NULL;
		if (!strcmp(word[0], "sleep")) { usleep(atoi(word[1]) * 1000); continue; }
		printf("+ %s\n", word[1]); fflush(stdout);
		pid_t child;
		int failed = posix_spawn(&child, word[1], NULL, NULL, word + 1, environ);
		if (failed) { printf("spawn %s: %s\n", word[1], strerror(failed)); continue; }
		if (!strcmp(word[0], "bg")) { if (held < 32) kept[held++] = child; continue; }
		int status = 0;
		waitpid(child, &status, 0);
		if (WIFEXITED(status)) printf("= %d\n", WEXITSTATUS(status));
		else printf("= signal %d\n", WTERMSIG(status));
		fflush(stdout);
	}
	for (int i = 0; i < held; i++) { kill(kept[i], SIGKILL); waitpid(kept[i], NULL, 0); }
	printf("drive done\n");
	return 0;
}
