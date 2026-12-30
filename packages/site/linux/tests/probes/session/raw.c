// A socket to the bus written by hand: authentication, broken messages, big-endian ones, and a broken body sent to
// another program, which must cost the sender its connection and not the receiver.
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/select.h>
#include <sys/time.h>
#include <unistd.h>

static int failures;
static void check(const char *id, int ok, const char *seen) {
	if (ok) printf("ok %s\n", id); else { failures++; printf("not ok %s %s\n", id, seen); }
	fflush(stdout);
}
// EXTERNAL names the user the socket is of, in hex of its digits.
static const char *external(void) {
	static char say[80]; char digits[16]; snprintf(digits, sizeof digits, "%u", (unsigned)getuid());
	int n = sprintf(say, "AUTH EXTERNAL ");
	for (char *d = digits; *d; d++) n += sprintf(say + n, "%02x", *d);
	strcpy(say + n, "\r\n");
	return say;
}
static int dial(void) {
	const char *at = getenv("DBUS_SESSION_BUS_ADDRESS"), *path = strstr(at ? at : "", "path=");
	struct sockaddr_un a = { .sun_family = AF_UNIX };
	strncpy(a.sun_path, path ? path + 5 : "/run/user/1000/bus", sizeof a.sun_path - 1);
	char *comma = strchr(a.sun_path, ','); if (comma) *comma = 0;
	int s = socket(AF_UNIX, SOCK_STREAM, 0);
	if (connect(s, (struct sockaddr *)&a, sizeof a)) { perror("connect"); exit(1); }
	return s;
}
// Bytes that came within ms; -1 the connection is closed, 0 nothing.
static int take(int s, void *to, int most, int ms) {
	fd_set r; FD_ZERO(&r); FD_SET(s, &r);
	struct timeval t = { ms / 1000, (ms % 1000) * 1000 };
	if (select(s + 1, &r, NULL, NULL, &t) <= 0) return 0;
	int n = read(s, to, most);
	return n <= 0 ? -1 : n;
}
static void put(int s, const void *p, size_t n) { if (send(s, p, n, MSG_NOSIGNAL) < 0) {} }
static int closed(int s) {
	static char sink[65536]; int n;
	for (int k = 0; k < 40; k++) { n = take(s, sink, sizeof sink, 50); if (n < 0) return 1; }
	return 0;
}
static int line(int s, const char *say, char *back, int size) {
	put(s, say, strlen(say));
	int n = 0;
	while (n < size - 1) { int got = take(s, back + n, size - 1 - n, 1000); if (got <= 0) break; n += got; back[n] = 0; if (strstr(back, "\r\n")) break; }
	back[n] = 0;
	return n;
}
typedef struct { unsigned char b[70000]; int n; int big; } Buf;
static void align(Buf *b, int to) { while (b->n % to) b->b[b->n++] = 0; }
static void u8(Buf *b, int v) { b->b[b->n++] = v; }
static void u32at(Buf *b, int at, uint32_t v) { for (int k = 0; k < 4; k++) b->b[at + k] = v >> (b->big ? 24 - 8 * k : 8 * k); }
static void u32(Buf *b, uint32_t v) { align(b, 4); u32at(b, b->n, v); b->n += 4; }
static void str(Buf *b, const char *s) { u32(b, strlen(s)); memcpy(b->b + b->n, s, strlen(s) + 1); b->n += strlen(s) + 1; }
static void sig(Buf *b, const char *s) { u8(b, strlen(s)); memcpy(b->b + b->n, s, strlen(s) + 1); b->n += strlen(s) + 1; }
static void field(Buf *b, int code, const char *type, const char *value) {
	align(b, 8); u8(b, code); sig(b, type);
	if (*type == 'g') sig(b, value); else str(b, value);
}
static uint32_t serial = 1;
// A method call with a body already written; dest may be NULL.
static void build(Buf *m, int big, const char *dest, const char *path, const char *iface, const char *member, const char *signature, const unsigned char *body, int len) {
	m->n = 0; m->big = big;
	u8(m, big ? 'B' : 'l'); u8(m, 1); u8(m, 0); u8(m, 1);
	u32(m, len); u32(m, ++serial);
	int lenat = m->n; u32(m, 0); int start = m->n;
	if (path) field(m, 1, "o", path);
	if (iface) field(m, 2, "s", iface);
	if (member) field(m, 3, "s", member);
	if (dest) field(m, 6, "s", dest);
	if (signature && *signature) field(m, 8, "g", signature);
	u32at(m, lenat, m->n - start);
	align(m, 8);
	memcpy(m->b + m->n, body, len); m->n += len;
}
static char unique[64];
// A connected, authenticated program that has said Hello.
static int greeted(void) {
	int s = dial(); char back[512]; static Buf m; unsigned char in[4096];
	put(s, "\0", 1);
	line(s, external(), back, sizeof back);
	put(s, "BEGIN\r\n", 7);
	build(&m, 0, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "Hello", "", NULL, 0);
	put(s, m.b, m.n);
	int n = take(s, in, sizeof in, 2000);
	for (int k = 0; k + 3 < n; k++) if (in[k] == ':' && in[k + 1] == '1') { snprintf(unique, sizeof unique, "%s", (char *)in + k); break; }
	return s;
}
static int alive(void) {
	int s = greeted(); static Buf m; unsigned char in[4096];
	while (take(s, in, sizeof in, 100) > 0) {}
	build(&m, 0, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus.Peer", "Ping", "", NULL, 0);
	put(s, m.b, m.n);
	int ok = take(s, in, sizeof in, 2000) > 0;
	close(s);
	return ok;
}
static void auth(void) {
	char back[512]; int s;
	s = dial(); put(s, "\0", 1); line(s, "AUTH\r\n", back, sizeof back);
	check("auth.list", !strncmp(back, "REJECTED", 8) && strstr(back, "EXTERNAL"), back);
	line(s, "AUTH ANONYMOUS\r\n", back, sizeof back); check("auth.anonymous", !strncmp(back, "REJECTED", 8), back);
	line(s, "AUTH EXTERNAL\r\n", back, sizeof back); check("auth.data", !strncmp(back, "DATA", 4), back);
	line(s, "DATA\r\n", back, sizeof back); check("auth.data.ok", !strncmp(back, "OK ", 3), back);
	line(s, "NEGOTIATE_UNIX_FD\r\n", back, sizeof back); check("auth.unix-fd", !strncmp(back, "AGREE_UNIX_FD", 13), back);
	line(s, "FOO\r\n", back, sizeof back); check("auth.unknown-command", !strncmp(back, "ERROR", 5), back);
	line(s, "CANCEL\r\n", back, sizeof back); check("auth.cancel", !strncmp(back, "REJECTED", 8), back);
	close(s);
	s = dial(); put(s, "AUTH\r\n", 6); check("auth.no-zero-byte", closed(s), "still open"); close(s);
	s = dial(); put(s, "\0BEGIN\r\n", 8); check("auth.begin-first", closed(s), "still open"); close(s);
}
static void broken(const char *id, Buf *m) {
	int s = greeted();
	put(s, m->b, m->n);
	int was = closed(s);
	close(s);
	check(id, was && alive(), was ? "the bus stopped answering" : "the connection stayed");
}
static void bad(void) {
	static Buf m; static unsigned char body[64]; const char *d = "org.freedesktop.DBus", *p = "/org/freedesktop/DBus";
#define CALL(sigs, len) build(&m, 0, d, p, d, "GetId", sigs, body, len)
	CALL("", 0); m.b[0] = 'x'; broken("broken.byte-order", &m);
	CALL("", 0); m.b[1] = 0; broken("broken.type-invalid", &m);
	// A type of a later protocol is passed over and the connection stays.
	{
		int s = greeted(); static unsigned char in[4096];
		while (take(s, in, sizeof in, 100) > 0) {}
		CALL("", 0); m.b[1] = 9; put(s, m.b, m.n);
		CALL("", 0); put(s, m.b, m.n);
		int n = take(s, in, sizeof in, 2000);
		check("broken.type-unknown-ignored", n > 0, "no reply after it");
		close(s);
	}
	CALL("", 0); m.b[3] = 2; broken("broken.version", &m);
	CALL("", 0); memset(m.b + 8, 0, 4); broken("broken.serial-zero", &m);
	CALL("", 0); u32at(&m, 4, 1u << 27); broken("broken.length", &m);
	build(&m, 0, d, "not/a/path", d, "GetId", "", body, 0); broken("broken.path", &m);
	build(&m, 0, d, p, d, "Get.Id", "", body, 0); broken("broken.member", &m);
	build(&m, 0, d, p, "nodot", "GetId", "", body, 0); broken("broken.interface", &m);
	build(&m, 0, d, NULL, d, "GetId", "", body, 0); broken("broken.no-path", &m);
	memset(body, 0, sizeof body); body[0] = 2; CALL("b", 4); broken("broken.boolean", &m);
	memset(body, 0, sizeof body); body[0] = 4; memcpy(body + 4, "\xff\xfe\xfd\xfc", 4); CALL("s", 9); broken("broken.utf8", &m);
	memset(body, 0, sizeof body); body[0] = 40; CALL("s", 8); broken("broken.string-past-end", &m);
}
// The same broken bodies to another program: the receiver's library must never see them.
static void forwarded(void) {
	static Buf m; static unsigned char body[64], in[8192];
	struct { const char *id, *sigs; int len; unsigned char b[16]; } kinds[] = {
		{ "forwarded.boolean", "b", 4, { 2 } },
		{ "forwarded.utf8", "s", 9, { 4, 0, 0, 0, 0xff, 0xfe, 0xfd, 0xfc } },
		{ "forwarded.string-past-end", "s", 8, { 40 } },
		{ "forwarded.padding", "yu", 8, { 1, 9, 9, 9, 1 } },
		{ "forwarded.signature-longer", "uu", 4, { 1 } },
		{ "forwarded.body-longer", "u", 8, { 1, 0, 0, 0, 1 } },
	};
	for (unsigned k = 0; k < sizeof kinds / sizeof *kinds; k++) {
		int to = greeted(); char name[64]; snprintf(name, sizeof name, "%s", unique);
		int from = greeted();
		while (take(to, in, sizeof in, 100) > 0) {}
		memcpy(body, kinds[k].b, 16);
		build(&m, 0, name, "/o", "org.probe.I", "M", kinds[k].sigs, body, kinds[k].len);
		put(from, m.b, m.n);
		int got = take(to, in, sizeof in, 500);
		int gone = closed(from);
		char seen[80]; snprintf(seen, sizeof seen, "receiver got %d bytes, sender %s", got, gone ? "closed" : "open");
		check(kinds[k].id, got == 0 && gone, seen);
		close(to); close(from);
	}
}
static void big_endian(void) {
	static Buf m; static unsigned char body[64], in[4096];
	int s = greeted();
	while (take(s, in, sizeof in, 100) > 0) {}
	Buf b = { .n = 0, .big = 1 }; str(&b, "org.freedesktop.DBus");
	build(&m, 1, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", "s", b.b, b.n);
	put(s, m.b, m.n);
	int n = take(s, in, sizeof in, 2000);
	check("endian.big.to-bus", n > 0 && in[1] == 2, "no reply");
	// to itself: what comes back says the same, in whichever order
	char name[64]; snprintf(name, sizeof name, "%s", unique);
	b.n = 0; u32(&b, 0x01020304); str(&b, "tail");
	build(&m, 1, name, "/o", "org.probe.I", "M", "us", b.b, b.n);
	put(s, m.b, m.n);
	n = take(s, in, sizeof in, 2000);
	int found = 0;
	for (int k = 0; k + 4 <= n; k++) if (in[0] == 'l' ? !memcmp(in + k, "\4\3\2\1", 4) : !memcmp(in + k, "\1\2\3\4", 4)) found = 1;
	check("endian.big.forwarded", found, n > 0 ? "value changed" : "nothing came");
	close(s);
}
static void before_hello(void) {
	static Buf m; char back[512]; int s = dial();
	put(s, "\0", 1); line(s, external(), back, sizeof back); put(s, "BEGIN\r\n", 7);
	build(&m, 0, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetId", "", NULL, 0);
	put(s, m.b, m.n);
	// refused: with an error, or by ending the connection
	static unsigned char in[4096];
	int n = take(s, in, sizeof in, 1000);
	check("wire.before-hello", n < 0 || (n > 1 && in[1] == 3) || closed(s), "answered as if greeted");
	close(s);
}
static void trickle(void) {
	static Buf m; static unsigned char in[4096]; int s = greeted();
	while (take(s, in, sizeof in, 100) > 0) {}
	build(&m, 0, "org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "GetId", "", NULL, 0);
	for (int k = 0; k < m.n; k++) put(s, m.b + k, 1);
	check("wire.byte-at-a-time", take(s, in, sizeof in, 3000) > 0, "no reply");
	close(s);
}
int main(void) {
	auth(); bad(); forwarded(); big_endian(); before_hello(); trickle();
	printf("done %d failed\n", failures);
	return 0;
}
