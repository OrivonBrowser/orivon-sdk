# The session around a program

A D-Bus session bus in TypeScript, with the desktop's services on it. No daemon program runs: a program that looks for
`/run/user/1000/bus` finds the page.

```js
import { openDisplay } from 'orivon-sdk/linux'

// The bus and the environment that reaches it come with the display; `openDisplay({ bus: false })` leaves them out.
const display = await openDisplay()
await display.start()
```

A page that wants no portal gives `services: [sessionService({ portal: false })]` and `env: sessionEnvironment(false)` to `spawn`.

| Path | What it is |
|---|---|
| `wire/` | The wire format: values, messages, authentication |
| `bus/` | The bus: connections, names, match rules, routing, the objects the browser serves |
| `portal/`, `notices.ts`, `notifications.ts` | The services |
| `host.ts` | What the services ask of the browser |
| `page/` | The page's answers, on the browser's pickers, notifications and media queries |

## What a program can reach of the person's data

Nothing but what the person chose. A file picked for it is a path under `/orivon/picked`, served by the site's runtime;
every read and write on it goes to that file, so a save writes back. The program sees no folder but the one chosen, no
file name but the chosen one, and no screen. It learns the appearance settings: light or dark, accent colour, contrast,
reduced motion.

## What is served

| Name | What |
|---|---|
| `org.freedesktop.DBus` | The bus: names, match rules, properties, introspection, monitoring, descriptors (memory files and pipes) |
| `org.freedesktop.portal.FileChooser` | The browser's own pickers. Filters narrow the save picker only; the open picker offers every file |
| `org.freedesktop.portal.OpenURI` | `http`, `https` and `mailto` addresses in a new tab. A file is not handed to another application |
| `org.freedesktop.portal.NetworkMonitor` | Whether the browser is online. Never metered |
| `org.freedesktop.portal.Email` | A new letter in the person's mail program, as a `mailto:` address. No attachments |
| `org.freedesktop.portal.Settings` | Light or dark, accent, contrast, reduced motion, fonts; changes are told |
| `org.freedesktop.portal.Notification`, `org.freedesktop.Notifications` | The browser's notifications, behind the site's permission. A click is the default action; buttons are not shown |
| `org.freedesktop.portal.Inhibit` | Idle inhibition keeps the screen awake while the tab is visible. The other kinds are taken and do nothing |
| `org.freedesktop.portal.Screenshot` | Refused |
| `org.freedesktop.portal.ProxyResolver` | Every address is reached directly: a page has no proxy to tell of |

There is no system bus: connecting to it fails at once. `org.a11y.Bus` and every other name answer `ServiceUnknown` at once. There is no dconf: GSettings keeps its file
(`GSETTINGS_BACKEND=keyfile`).

The browser opens a picker or a tab only just after a click or a key press. A program that asks at another time gets a
question over the page, and the click on it is the one that counts.

The pickers need `"fs"` among the site's capabilities. Without the portal a toolkit shows its own dialog over the site's
files.

## Limits

A message of at most 32 MiB to the bus and its services, and just under 8 MiB to another program or connection (refused
with `LimitsExceeded`: the host drops a program with more unread); 16 descriptors in one; 256 connections; 512 match rules and 64 names a connection; 1024
calls waiting for their reply; 32 open portal requests a program. A broken message ends its connection; D-Bus has no
error for it. A signal with descriptors and no destination is dropped. A descriptor that is neither a memory file nor a
pipe cannot be passed on: the call is answered `NotSupported`. A memory file that is passed on arrives as a copy of what the program mapped: one filled by `write()` and
never mapped arrives as zeros, because the host tells the page its size alone.

## Tests

`npx vitest run tests/session` for the parts; `tests/session/dbus-tests.sh` runs D-Bus's own tests against this bus
(`dbus-tests.sh daemon` against `dbus-daemon`); `tests/session/portal-gtk.sh` a GTK 3 program of this computer;
`tests/session/host.sh` D-Bus's clients built for the page's host.
