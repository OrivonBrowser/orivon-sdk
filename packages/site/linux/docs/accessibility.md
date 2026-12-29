# Screen readers

What a person who uses a screen reader gets from a program's window today, and what it would take to do better. Measured
with Chromium's accessibility tree on the page with a display that draws nothing; no screen reader was run.

## Today

| Part of the page | What the tree holds |
|---|---|
| The windows (a `<canvas>`) | An unnamed canvas with nothing under it: no window, no control, no text of the program |
| The keyboard | A text box named "Program input", which holds the focus. It is empty: keys go to the program and leave no echo |
| The tab's title | The focused window's title, where the program sets one |
| The row of minimized windows | A toolbar "Minimized windows" of buttons named by the windows' titles |
| Lines the page says (a program ended, a link) | A `status` region, read as it changes |

So a person hears that a page has one edit field, and nothing of what the program shows. Zoom, a screen magnifier and
forced colours act on the canvas as on any picture; the program hears light or dark, contrast and reduced motion over the
session bus.

## What AT-SPI could give

Linux programs already describe themselves: GTK 3 (through the ATK bridge), GTK 4 and Qt publish a tree of objects over
AT-SPI, which is D-Bus, and the page serves the program's session bus itself. The page would be the screen reader's side:

1. The session service answers `org.a11y.Bus.GetAddress` and `org.a11y.Status.IsEnabled`, and plays the registry
   (`org.a11y.atspi.Registry`) on that bus, so a program embeds its tree.
2. It reads the tree (`org.a11y.atspi.Accessible`: children, role, name, state; `Component`: extents) and keeps it current
   from the programs' events. Nothing is polled.
3. The page keeps a mirror of it over the canvas: elements with ARIA roles, names and states, placed by the extents, moving
   the browser's focus with the program's, and reading announcements and text changes through live regions.
4. An action on a mirrored element calls `Action.DoAction`; text is read and set through `Text` and `EditableText`.

What it asks and what stays open:

- The toolkits must be built with their bridges: at-spi2-core's ATK bridge for GTK 3; GTK 4 and Qt carry their own.
  None of the recipes here builds them yet.
- A page cannot know that a screen reader runs. The mirror needs a switch a screen reader finds: one visually hidden
  button, "Read this program's controls", ahead of the canvas. Until it is pressed `IsEnabled` answers no, and a program
  does no work for it.
- A large list or a document is mirrored only where it is on screen, with a limit on the objects held.
- Programs that draw their own controls (SDL, games, most terminals) publish no tree. Nothing here would read them.
- Where elements and pixels disagree (scrolling, popups), the program's extents are believed; touch exploration depends
  on them being right.

A first piece worth building: focus alone. On `object:state-changed:focused`, read the object's name, role and value and
say them in a live region. It needs no mirror and tells a person where they are while they use the keyboard.
