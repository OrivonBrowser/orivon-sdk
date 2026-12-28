# {{name}}

A Java web server in a Web3site: `src/Main.java` serves a page with `jdk.httpserver`, and the site shows it in a frame.
Java runs in the browser tab. Nothing about WebAssembly is needed.

## Run it

```bash
npm install
npm start
```

`npm start` builds `app.jar` and serves the site for Orivon. `npm run build` makes the site in `dist/`, and
`npx orivon-sdk check` reads it the way Orivon does and names what would fail. The person who opens the site is asked to let
it listen on port 8080 of their computer.

You need Node 22.18 or newer and a JDK (17 or newer) to compile. With Maven, `mvn package` makes the same `app.jar`;
then `npx orivon-sdk build`.

## What each file is

| File | What it holds |
|---|---|
| `src/Main.java` | your program; its port is `PORT` |
| `build-jar.mjs`, `pom.xml` | the two ways to make `app.jar` |
| `package.json` | `"orivon-jvm"`: the jar and the address of the page the program serves. Change the port here and in `Main.java` together |
