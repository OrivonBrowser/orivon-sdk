// Broken requests, each on a connection of its own: what wl_display.error answers, or that the connection ended. Run on
// Linux against weston and in a tab; the object and the code have to be the same.
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

static int open_display(void) {
	const char *name = getenv("WAYLAND_DISPLAY") ? getenv("WAYLAND_DISPLAY") : "wayland-0", *dir = getenv("XDG_RUNTIME_DIR");
	struct sockaddr_un a = { .sun_family = AF_UNIX };
	if (name[0] == '/') snprintf(a.sun_path, sizeof a.sun_path, "%s", name);
	else snprintf(a.sun_path, sizeof a.sun_path, "%s/%s", dir ? dir : "/tmp", name);
	int s = socket(AF_UNIX, SOCK_STREAM, 0);
	if (s < 0 || connect(s, (struct sockaddr *)&a, sizeof a) < 0) { perror("connect"); exit(1); }
	return s;
}
static uint32_t msg[64];
static int n;
static void begin(uint32_t object) { n = 2; msg[0] = object; }
static void u(uint32_t v) { msg[n++] = v; }
static void string(const char *s, int length) { u(length); memset(&msg[n], 0, (length + 3) & ~3); if (length) memcpy(&msg[n], s, length); n += (length + 3) / 4; }
static void send_it(int s, int opcode, int size) {
	msg[1] = (uint32_t)(size < 0 ? n * 4 : size) << 16 | opcode;
	if (write(s, msg, n * 4) != n * 4) fprintf(stderr, "write refused\n");
}
// Reads until wl_display.error, the connection's end, or half a second with nothing more after the sync's answer.
static void answer(int s, const char *id) {
	begin(1); u(9999); send_it(s, 0, -1);
	static uint8_t buf[65536];
	size_t have = 0;
	for (;;) {
		struct pollfd p = { .fd = s, .events = POLLIN };
		if (poll(&p, 1, 3000) <= 0) { printf("case %s nothing\n", id); break; }
		ssize_t got = read(s, buf + have, sizeof buf - have);
		if (got <= 0) { printf("case %s closed\n", id); break; }
		have += got;
		size_t at = 0;
		while (have - at >= 8) {
			uint32_t object, word;
			memcpy(&object, buf + at, 4); memcpy(&word, buf + at + 4, 4);
			if (have - at < word >> 16) break;
			if (object == 1 && (word & 0xffff) == 0) {
				uint32_t on, code;
				memcpy(&on, buf + at + 8, 4); memcpy(&code, buf + at + 12, 4);
				printf("case %s error %u %u\n", id, on, code);
				fprintf(stderr, "%s: %s\n", id, (char *)buf + at + 20);
				goto done;
			}
			if (object == 9999) { printf("case %s accepted\n", id); goto done; }
			at += word >> 16;
		}
		memmove(buf, buf + at, have - at); have -= at;
	}
done:
	fflush(stdout); close(s);
}
// The registry as object 2, and the number of the global of that name.
static uint32_t global(int s, const char *wanted) {
	begin(1); u(2); send_it(s, 1, -1);
	begin(1); u(3); send_it(s, 0, -1);
	static uint8_t buf[65536];
	size_t have = 0;
	uint32_t found = 0;
	for (;;) {
		ssize_t got = read(s, buf + have, sizeof buf - have);
		if (got <= 0) return 0;
		have += got;
		size_t at = 0;
		while (have - at >= 8) {
			uint32_t object, word, name, length;
			memcpy(&object, buf + at, 4); memcpy(&word, buf + at + 4, 4);
			if (have - at < word >> 16) break;
			if (object == 2 && (word & 0xffff) == 0) {
				memcpy(&name, buf + at + 8, 4); memcpy(&length, buf + at + 12, 4);
				if (!strcmp((char *)buf + at + 16, wanted)) found = name;
			}
			if (object == 3) return found;
			at += word >> 16;
		}
		memmove(buf, buf + at, have - at); have -= at;
	}
}
static void bind_global(int s, const char *iface, uint32_t version, uint32_t id) {
	uint32_t name = global(s, iface);
	begin(2); u(name); string(iface, strlen(iface) + 1); u(version); u(id); send_it(s, 0, -1);
}

int main(void) {
	signal(SIGPIPE, SIG_IGN);
	int s;
#define CASE(id) for (int once = (s = open_display(), 1); once; once = 0, answer(s, id))
	CASE("unknown-object") { begin(77); send_it(s, 0, -1); }
	CASE("unknown-opcode") { begin(1); send_it(s, 9, -1); }
	CASE("size-under-8") { begin(1); send_it(s, 0, 4); }
	CASE("size-unaligned") { begin(1); u(4); send_it(s, 0, 10); }
	CASE("body-short") { begin(1); send_it(s, 0, -1); }
	CASE("body-long") { begin(1); u(4); u(5); send_it(s, 0, -1); }
	CASE("new-id-0") { begin(1); u(0); send_it(s, 0, -1); }
	CASE("new-id-taken") { begin(1); u(1); send_it(s, 1, -1); }
	CASE("new-id-server") { begin(1); u(0xff000000); send_it(s, 0, -1); }
	CASE("bind-unknown") { global(s, "none"); begin(2); u(4000); string("wl_seat", 8); u(1); u(4); send_it(s, 0, -1); }
	CASE("bind-wrong-name") { uint32_t g = global(s, "wl_compositor"); begin(2); u(g); string("wl_seat", 8); u(1); u(4); send_it(s, 0, -1); }
	CASE("bind-version-0") { bind_global(s, "wl_compositor", 0, 4); }
	CASE("bind-version-high") { bind_global(s, "wl_compositor", 99, 4); }
	CASE("bind-string-null") { uint32_t g = global(s, "wl_compositor"); begin(2); u(g); u(0); u(1); u(4); send_it(s, 0, -1); }
	CASE("string-unterminated") { uint32_t g = global(s, "wl_compositor"); begin(2); u(g); string("wl_compositor", 13); u(1); u(4); send_it(s, 0, -1); }
	CASE("string-too-long") { uint32_t g = global(s, "wl_compositor"); begin(2); u(g); u(4000); u(1); u(4); send_it(s, 0, -1); }
	CASE("version-too-low") { bind_global(s, "wl_compositor", 1, 4); begin(4); u(5); send_it(s, 0, -1); begin(5); u(2); send_it(s, 8, -1); }
	CASE("object-wrong-kind") { bind_global(s, "wl_compositor", 4, 4); begin(4); u(5); send_it(s, 0, -1); begin(5); u(4); u(0); u(0); send_it(s, 1, -1); }
	CASE("object-unknown-arg") { bind_global(s, "wl_compositor", 4, 4); begin(4); u(5); send_it(s, 0, -1); begin(5); u(66); u(0); u(0); send_it(s, 1, -1); }
	CASE("fd-missing") { bind_global(s, "wl_shm", 1, 4); begin(4); u(5); u(4096); send_it(s, 0, -1); }
	CASE("after-destroy") { bind_global(s, "wl_compositor", 4, 4); begin(4); u(5); send_it(s, 0, -1); begin(5); send_it(s, 0, -1); begin(5); send_it(s, 6, -1); }
	printf("done\n");
	return 0;
}
