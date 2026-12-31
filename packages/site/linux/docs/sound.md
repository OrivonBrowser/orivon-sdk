# Sound and the microphone

A program built with libpulse or ALSA plays through the page: the sound server starts when the program first connects,
and the browser lets it be heard after the person's first press or key. The page's sound clock sleeps after 5 seconds with
nothing to play, so a sound that follows a short silence starts at once.

Recording needs the site to ask for the microphone, `"media": { "microphone": true }` among `capabilities`. The build adds
it where the program calls `pa_simple_read`, opens a record stream of its own with `pa_stream_connect_record`, or reads
from ALSA with `snd_pcm_readi` or `snd_pcm_readn`: what it calls, not what is linked into it. SDL holds these calls in
every program that only plays, so an SDL program that records says so, and so does one that records another way:

```json
"linux": { "program": "program/app.wasm", "microphone": true }
```

A program that records without the permission gets nothing from the microphone.

## Where it differs from Linux

The first sound of a page starts when the browser has opened the computer's sound output, which can take up to 2 seconds
on a busy computer; a program that writes before then waits in its write, and from then on sound runs in real time. A
recording can hold a gap of about 20 ms of silence, as the browser delivers it, mostly where it starts.

## What is not there

The sound server refuses, and says once on the console: loading a PulseAudio module, ending another client or stream
(`pactl kill-sink-input`), ending the server (`pactl exit`, `pa_context_exit_daemon`), the sample cache (`pa_context_play_sample`, `pa_stream_connect_upload`) and passthrough of
encoded audio. There is one sink and one source, no cards and no ports, and no monitor source: a program cannot record
what is played (`@DEFAULT_MONITOR@` answers "No such entity").

ALSA's PCM meter and scope calls do not link: they need `dlopen`. `paplay` and `pacat` read WAV, AIFF, AU and raw files,
not FLAC or Ogg. Many streams at once each cost something, since every write crosses from the program to the page: 32 streams with the
default 250 ms buffer play without a gap on a quiet computer and can run dry on a busy one, so a program that plays many
sounds does best to mix them into one stream or ask for a longer buffer.
