# {{name}}

A Java program in a Web3site: `src/Main.java` reads lines you type and keeps them in the site's private storage. The site
is a terminal; Java runs in the browser tab. Nothing about WebAssembly is needed.

## Run it

```bash
npm install
npm start
```

`npm start` builds `app.jar` and serves the site for Orivon. `npm run build` makes the site in `dist/`, and
`npx orivon-sdk check` reads it the way Orivon does and names what would fail.

You need Node 22.18 or newer and a JDK (17 or newer) to compile. With Maven, `mvn package` makes the same `app.jar`;
then `npx orivon-sdk build`.

## What each file is

| File | What it holds |
|---|---|
| `src/Main.java` | your program |
| `build-jar.mjs`, `pom.xml` | the two ways to make `app.jar` |
| `package.json` | `"orivon-jvm"`: the jar and what the page shows (`console`, `window`, or the address of a page the program serves). `"net"` there asks for network access |
