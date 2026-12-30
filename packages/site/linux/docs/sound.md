# Sound and the microphone

A program built with libpulse or ALSA plays through the page: the sound server starts when the program first connects,
and the browser lets it be heard after the person's first press or key.

Recording needs the site to ask for the microphone, `"media": { "microphone": true }` among `capabilities`. The build adds
it where the program calls `pa_simple_read`, opens a record stream of its own with `pa_stream_connect_record`, or reads
from ALSA with `snd_pcm_readi` or `snd_pcm_readn`: what it calls, not what is linked into it. SDL holds these calls in
every program that only plays, so an SDL program that records says so, and so does one that records another way:

```json
"linux": { "program": "program/app.wasm", "microphone": true }
```

A program that records without the permission gets nothing from the microphone.

## What is not there

The sound server refuses, and says once on the console: loading a PulseAudio module, ending another client or stream
(`pactl kill-sink-input`), ending the server (`pactl exit`, `pa_context_exit_daemon`), the sample cache (`pa_context_play_sample`, `pa_stream_connect_upload`) and passthrough of
encoded audio. There is one sink and one source, no cards and no ports, and no monitor source: a program cannot record
what is played (`@DEFAULT_MONITOR@` answers "No such entity").

ALSA's PCM meter and scope calls do not link: they need `dlopen`. `paplay` and `pacat` read WAV, AIFF, AU and raw files,
not FLAC or Ogg. Many streams at once, each with the default 250 ms buffer, can run dry: every write crosses from the
program to the page, so a program that plays many sounds mixes them into one stream or asks for a longer buffer.
