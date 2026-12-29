// zwp_text_input_v3: a program's focused text field, for the browser's input methods.
import type { InputEvent } from '../../seams.js'
import {
  type ZwpTextInputManagerV3Requests, type ZwpTextInputV3Requests,
  zwpTextInputV3Send,
} from './gen/input.js'
import type { Resource } from './object.js'
import type { Server } from './server.js'
import type { Surface } from './surface.js'

interface State {
  resource: Resource
  commits: number
  enabled: boolean
  next: { enabled: boolean, caret: { x: number, y: number, height: number } }
  caret: { x: number, y: number, height: number }
}

export class TextInputs {
  private readonly all: State[] = []
  private surface: Surface | undefined
  private on = false

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  private of (surface: Surface): State[] { return this.all.filter(s => s.resource.client === surface.resource.client) }

  focus (surface: Surface | undefined): void {
    const before = this.surface
    if (before === surface) return
    this.surface = surface
    if (before?.resource.alive === true) for (const s of this.of(before)) zwpTextInputV3Send.leave(s.resource, before.resource)
    if (surface !== undefined) for (const s of this.of(surface)) zwpTextInputV3Send.enter(s.resource, surface.resource)
    this.tell()
  }

  private tell (): void {
    const surface = this.surface
    const state = surface === undefined ? undefined : this.of(surface).find(s => s.enabled)
    if (state === undefined || surface === undefined) {
      if (this.on) this.server.shell.textInput?.(undefined)
      this.on = false
      return
    }
    this.on = true
    const origin = this.server.windows.origin(surface)
    this.server.shell.textInput?.({ x: origin.x + state.caret.x, y: origin.y + state.caret.y, height: state.caret.height })
  }

  text (event: Extract<InputEvent, { type: 'text' }>): void {
    const surface = this.surface
    if (surface === undefined) return
    for (const state of this.of(surface).filter(s => s.enabled)) {
      if (event.kind === 'preedit') zwpTextInputV3Send.preeditString(state.resource, event.text === '' ? null : event.text, event.cursor, event.cursor)
      // One event holds 4096 bytes: a long text goes in parts, each done by itself.
      else for (const part of event.text.match(/[^]{1,500}/gu) ?? []) {
        zwpTextInputV3Send.commitString(state.resource, part)
        zwpTextInputV3Send.done(state.resource, state.commits)
      }
      if (event.kind === 'preedit') zwpTextInputV3Send.done(state.resource, state.commits)
    }
  }

  manager (resource: Resource): void {
    resource.implement<ZwpTextInputManagerV3Requests>({
      destroy: () => {},
      getTextInput: id => {
        const caret = { x: 0, y: 0, height: 16 }
        const state: State = { resource: id, commits: 0, enabled: false, next: { enabled: false, caret }, caret }
        this.all.push(state)
        id.implement<ZwpTextInputV3Requests>({
          destroy: () => {},
          enable: () => { state.next = { enabled: true, caret } },
          disable: () => { state.next.enabled = false },
          setSurroundingText: () => {},
          setTextChangeCause: () => {},
          setContentType: () => {},
          setCursorRectangle: (x, y, _width, height) => { state.next.caret = { x, y, height } },
          commit: () => {
            state.commits++
            state.enabled = state.next.enabled
            state.caret = state.next.caret
            this.tell()
          },
        })
        id.onDestroy(() => { this.all.splice(this.all.indexOf(state), 1); this.tell() })
        if (this.surface?.resource.client === id.client) zwpTextInputV3Send.enter(id, this.surface.resource)
      },
    })
  }
}
