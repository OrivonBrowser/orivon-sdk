import { describe, expect, it } from 'vitest'
import { PROGRAM_ENV } from '../../src/page/env.js'

describe('what every program starts with', () => {
  // Desktop OpenGL is what GTK 3 asks for unless told otherwise, and a tab has OpenGL ES.
  it('asks GTK 3 for OpenGL ES, so that a GtkGLArea gets a context', () => {
    expect(PROGRAM_ENV.GDK_GL).toBe('gles')
  })
})
