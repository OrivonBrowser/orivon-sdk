# Sound and the microphone

A program built with libpulse or ALSA plays through the page: the sound server starts when the program first connects,
and the browser lets it be heard after the person's first press or key.

Recording needs the site to ask for the microphone, `"media": { "microphone": true }` among `capabilities`. The build adds
it where the program records through PulseAudio's simple API, or through the other recording calls of a program without
SDL. SDL links those calls into every program that only plays, so an SDL program that records says so:

```json
"linux": { "program": "program/app.wasm", "microphone": true }
```

A program that records without the permission gets nothing from the microphone.
