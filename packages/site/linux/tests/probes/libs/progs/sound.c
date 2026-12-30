// pkgs: sndfile
// libs: -lm
/* libsndfile: every major format it says it has, written and read back. */
#include <sndfile.h>
#include <math.h>
#include "p.h"
int main (void) {
	int n = 0; sf_command (NULL, SFC_GET_FORMAT_MAJOR_COUNT, &n, sizeof n); P ("sndfile.majors", "%d", n);
	static const struct { const char *id; int f; } all[] = { { "wav16", SF_FORMAT_WAV | SF_FORMAT_PCM_16 }, { "wavfloat", SF_FORMAT_WAV | SF_FORMAT_FLOAT }, { "wavulaw", SF_FORMAT_WAV | SF_FORMAT_ULAW },
		{ "wavima", SF_FORMAT_WAV | SF_FORMAT_IMA_ADPCM }, { "aiff", SF_FORMAT_AIFF | SF_FORMAT_PCM_24 }, { "au", SF_FORMAT_AU | SF_FORMAT_PCM_32 }, { "raw", SF_FORMAT_RAW | SF_FORMAT_PCM_16 }, { "w64", SF_FORMAT_W64 | SF_FORMAT_PCM_16 },
		{ "caf", SF_FORMAT_CAF | SF_FORMAT_ALAC_16 }, { "flac", SF_FORMAT_FLAC | SF_FORMAT_PCM_16 }, { "vorbis", SF_FORMAT_OGG | SF_FORMAT_VORBIS }, { "opus", SF_FORMAT_OGG | SF_FORMAT_OPUS }, { "mp3", SF_FORMAT_MPEG | SF_FORMAT_MPEG_LAYER_III }, { "rf64", SF_FORMAT_RF64 | SF_FORMAT_PCM_16 }, { "voc", SF_FORMAT_VOC | SF_FORMAT_PCM_16 } };
	static short in[4800], out[4800]; for (int i = 0; i < 4800; i++) in[i] = (short) (10000 * sin (i * 0.05));
	for (unsigned i = 0; i < sizeof all / sizeof *all; i++) {
		char id[32]; snprintf (id, sizeof id, "sndfile.%s", all[i].id); SF_INFO info = { .samplerate = 48000, .channels = 1, .format = all[i].f };
		SNDFILE *f = sf_open ("/tmp/s.bin", SFM_WRITE, &info); if (!f) { P (id, "cannot write"); fprintf (stderr, "%s: %s\n", id, sf_strerror (NULL)); continue; }
		sf_count_t w = sf_write_short (f, in, 4800); sf_close (f); SF_INFO got = { 0 }; if ((all[i].f & SF_FORMAT_TYPEMASK) == SF_FORMAT_RAW) got = info;
		f = sf_open ("/tmp/s.bin", SFM_READ, &got); sf_count_t r = f ? sf_read_short (f, out, 4800) : -1; long long s = 0; for (int k = 0; k < 4800; k++) s += labs (in[k] - out[k]); if (f) sf_close (f);
		P (id, "%lld %lld %d", (long long) w, (long long) r, s / 4800 < 2000);
	}
	P ("end.sound", "ok"); return 0;
}
