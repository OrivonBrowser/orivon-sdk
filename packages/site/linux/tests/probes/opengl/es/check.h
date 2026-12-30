/* One line a check: "ok <id>" or "not ok <id> <what was seen>". */
#define CHECK(id, cond, ...) do { if (cond) printf("ok %s\n", id); else { printf("not ok %s ", id); printf(__VA_ARGS__); printf("\n"); } } while (0)
static GLenum err(void) { GLenum first = glGetError(); while (glGetError()) {} return first; }
