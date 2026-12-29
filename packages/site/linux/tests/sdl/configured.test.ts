import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

// SDL's CMake leaves out what it does not find and says so in its log alone: the recipes read the configured header.
const libs = join(import.meta.dirname, '../../libs')
const work = mkdtempSync(join(tmpdir(), 'sdl-configured-'))
afterAll(() => rmSync(work, { recursive: true, force: true }))

const check = (header: string | undefined, ...names: string[]): string => {
  const dir = mkdtempSync(join(work, 'tree-'))
  mkdirSync(join(dir, 'build/include-config-release/build_config'), { recursive: true })
  if (header !== undefined) writeFileSync(join(dir, 'build/include-config-release/build_config/SDL_build_config.h'), header)
  try {
    execFileSync('bash', ['-c', '. "$1"; shift; sdl_configured "$@"', 'check', join(libs, 'sdl-configured.sh'), dir, ...names], { stdio: 'pipe' })
    return ''
  } catch (error) {
    return String((error as { stderr: Buffer }).stderr)
  }
}

describe('the SDL recipes stop at what SDL left out', () => {
  const header = '#define SDL_VIDEO_OPENGL_ES2 1\n/* #undef SDL_VIDEO_OPENGL */\n#define SDL_VIDEO_DRIVER_WAYLAND 1\n'

  it('passes what is defined', () => {
    expect(check(header, 'SDL_VIDEO_OPENGL_ES2', 'SDL_VIDEO_DRIVER_WAYLAND')).toBe('')
  })

  it('names what is not, and no name that only begins the same', () => {
    expect(check(header, 'SDL_VIDEO_OPENGL_ES2', 'SDL_VIDEO_OPENGL', 'SDL_VIDEO_VULKAN')).toContain('without SDL_VIDEO_OPENGL SDL_VIDEO_VULKAN,')
  })

  it('refuses a build with no header', () => {
    expect(check(undefined, 'SDL_VIDEO_OPENGL')).toContain('no configured header')
  })

  it('is asked for every part, by both recipes', () => {
    for (const name of ['sdl2.sh', 'sdl3.sh']) {
      const recipe = readFileSync(join(libs, name), 'utf8')
      for (const part of ['SDL_VIDEO_OPENGL ', 'SDL_VIDEO_OPENGL_ES2', 'SDL_VIDEO_VULKAN', 'SDL_VIDEO_DRIVER_WAYLAND', 'SDL_AUDIO_DRIVER_PULSEAUDIO']) expect(recipe).toContain(part)
    }
  })
})
