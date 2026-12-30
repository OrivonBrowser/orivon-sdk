/* A probe prints "<claim id> <value>" a line; run.sh holds each line against the same program's on Linux. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define P(id, ...) do { printf("%s ", id); printf(__VA_ARGS__); putchar('\n'); fflush(stdout); } while (0)
