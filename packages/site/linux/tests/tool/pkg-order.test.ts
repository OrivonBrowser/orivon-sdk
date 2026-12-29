import { describe, expect, test } from 'vitest'
import { desktopFirst } from '../../tool/libs.js'

describe('the order pkg-config is asked in', () => {
  test('desktop OpenGL stands before EGL and ES', () => {
    expect(desktopFirst(['--cflags', '--libs', 'egl', 'gl', 'wayland-client'])).toEqual(['--cflags', '--libs', 'gl', 'egl', 'wayland-client'])
    expect(desktopFirst(['--libs', 'sdl2', 'glu', 'glut'])).toEqual(['--libs', 'glu', 'glut', 'sdl2'])
  })
  test('a line without it is left as it is', () => {
    expect(desktopFirst(['--libs', 'egl', 'glesv2'])).toEqual(['--libs', 'egl', 'glesv2'])
    expect(desktopFirst(['--version'])).toEqual(['--version'])
  })
})
