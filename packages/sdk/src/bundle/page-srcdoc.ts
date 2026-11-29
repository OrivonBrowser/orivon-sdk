// The page written in the `srcdoc` of an `<iframe>`, read for what the policy of the page that holds it refuses: a frame's `srcdoc` page is under that policy, so a
// script with its text in the page and an `on...=` attribute do not run in it. Only what a browser runs the moment it reads the page counts: a script that names a
// file, a block of data, an import map, the content of a `<template>` and a `javascript:` address are not read here.
import { eventOf } from './page-handlers.ts'
import { readPage } from './page-read.ts'
import { holdsCode } from './page-script.ts'

export interface SrcdocHolds {
  /** A `<script>` of HTML or of an `<svg>` that holds code in its text. An HTML script that is never closed is none: no browser runs it. */
  script: boolean
  /** An `on...=` attribute of an event handler, with a value that is not blank. */
  handler: boolean
}

/** What the page written as `text`, the decoded value of a `srcdoc`, holds that the policy refuses. */
export function readSrcdoc (text: string): SrcdocHolds {
  const holds = { script: false, handler: false }
  for (const element of readPage(text).elements) {
    if (element.name === 'script' && holdsCode(element) && !(element.html && element.close === undefined)) holds.script = true
    for (const [name, value] of element.attrs) if (eventOf(name) !== undefined && value.trim() !== '') holds.handler = true
    if (holds.script && holds.handler) break
  }
  return holds
}
