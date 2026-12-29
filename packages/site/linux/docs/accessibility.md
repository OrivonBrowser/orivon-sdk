# Screen readers

What a person who uses a screen reader gets from a program's window today, and what it would take to do better. Measured
with Chromium's accessibility tree on the page with a display that draws nothing; no screen reader was run.

## Today

| Part of the page | What the tree holds |
|---|---|
| The windows (a `<canvas>`) | An unnamed canvas with nothing under it: no window, no control, no text of the program |
| The keyboard | A text box named "Program input", which holds the focus. It is empty: keys go to the program and leave no echo |
| The tab's title | The focused window's title, where the program sets one |
| The row of minimized windows | A toolbar "Windows put away or waiting" of buttons named by the windows' titles |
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

- The toolkits are only part of the way there. The `base` set holds at-spi2-core (ATK, its bridge and the AT-SPI
  library), but no program publishes a tree with what the sets hold: GTK 3 built for Wayland alone never starts the ATK
  bridge, the Qt set is built without Qt's, and GTK 4 carries its own, which the session's environment turns off
  (`GTK_A11Y=none`, `NO_AT_BRIDGE=1`) since nothing answers `org.a11y.Bus`. GTK 4 would be the first to show a tree.
- A page cannot know that a screen reader runs. The mirror needs a switch a screen reader finds: one visually hidden
  button, "Read this program's controls", ahead of the canvas. Until it is pressed `IsEnabled` answers no, and a program
  does no work for it.
- A large list or a document is mirrored only where it is on screen, with a limit on the objects held.
- Programs that draw their own controls (SDL, games, most terminals) publish no tree. Nothing here would read them.
- Where elements and pixels disagree (scrolling, popups), the program's extents are believed; touch exploration depends
  on them being right.

A first piece worth building: focus alone. On `object:state-changed:focused`, read the object's name, role and value and
say them in a live region. It needs no mirror and tells a person where they are while they use the keyboard.
