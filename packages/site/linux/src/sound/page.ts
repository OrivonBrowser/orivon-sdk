// The page's side: the AudioContext, its worklet and the server's Worker. It resumes at the first press, sleeps when nothing
// plays, and asks for the microphone when a program starts to record.
import type { ContextState, FromKernel, PageToServer, ServerToPage } from './messages.ts'

export interface SoundOptions {
  /** The built worklet and worker modules. */
  workletUrl: string | URL
  workerUrl: string | URL
  context?: AudioContext
}

export interface Sound {
  /**
   * A port for one `spawn`, at `/run/user/1000/pulse/native`. `program` names it to `ended`.
   * `port` is one already made, with what has arrived on it so far in `early`.
   */
  connect (program?: number): MessagePort
  attach (port: MessagePort, program: number, early: readonly FromKernel[]): void
  ended (program: number): void
  readonly context: AudioContext
  close (): Promise<void>
}

const PRESS = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const
// ms of silence before the context sleeps: a daemon suspends an idle device after 5 s, and waking takes long enough on
// some computers to make a beep late.
const IDLE = 5000

export async function startSound (options: SoundOptions): Promise<Sound> {
  const context = options.context ?? new AudioContext({ latencyHint: 'interactive' })
  await context.audioWorklet.addModule(options.workletUrl)
  const node = new AudioWorkletNode(context, 'orivon-sound', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })
  node.connect(context.destination)
  const worker = new Worker(options.workerUrl, { type: 'module' })
  const channel = new MessageChannel()
  const tell = (message: PageToServer, transfer: Transferable[] = []): void => { worker.postMessage(message, transfer) }
  node.port.postMessage({ server: channel.port1 }, [channel.port1])
  tell({ type: 'worklet', port: channel.port2 }, [channel.port2])

  let pressed = context.state === 'running'
  let busy = false
  let sleep: ReturnType<typeof setTimeout> | undefined
  let mic: { stream: MediaStream, source: MediaStreamAudioSourceNode } | undefined
  let wanted = false
  let told = ''

  const report = (): void => {
    const state: ContextState = context.state === 'running' ? 'running' : pressed ? 'suspended' : 'blocked'
    const latency = (context.baseLatency || 0) + (context.outputLatency || 0) + 128 / context.sampleRate
    const now = `${state} ${latency.toFixed(3)}`
    if (now === told) return
    told = now
    tell({ type: 'context', rate: context.sampleRate, latency, state })
  }

  const press = (): void => { void context.resume().then(() => { pressed = true; settle(); report() }) }
  const listen = (on: boolean): void => {
    for (const type of PRESS) on ? addEventListener(type, press, true) : removeEventListener(type, press, true)
  }
  // Runs while a program plays or records, and sleeps a while after the last one stopped.
  const settle = (): void => {
    if (sleep !== undefined) clearTimeout(sleep)
    sleep = undefined
    if (!pressed) return
    if (busy) void context.resume()
    else sleep = setTimeout(() => { if (!busy) void context.suspend() }, IDLE)
  }
  context.onstatechange = () => {
    if (context.state === 'running') { pressed = true; listen(false) }
    report()
  }
  if (!pressed) listen(true)
  report()
  settle()

  const stopMic = (): void => {
    mic?.source.disconnect()
    for (const track of mic?.stream.getTracks() ?? []) track.stop()
    mic = undefined
  }

  const record = async (on: boolean): Promise<void> => {
    wanted = on
    if (!on) { stopMic(); return }
    if (mic !== undefined) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      if (!wanted || mic !== undefined) { for (const t of stream.getTracks()) t.stop(); return }
      const source = context.createMediaStreamSource(stream)
      source.connect(node)
      mic = { stream, source }
      // Unplugged or switched off: the stream stays silent for good, where a daemon moves the program to another source.
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        if (mic?.stream !== stream) return
        stopMic()
        if (wanted) void record(true)
      })
      tell({ type: 'microphone', granted: true, latency: (stream.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined)?.latency ?? 0.02 })
    } catch (error) {
      // A computer with no microphone refused nothing: the console says which it was.
      tell({ type: 'microphone', granted: false, latency: 0, missing: (error as { name?: string }).name === 'NotFoundError' })
    }
  }

  worker.onmessage = (event: MessageEvent<ServerToPage>) => {
    const message = event.data
    if (message.type === 'busy') { busy = message.busy; settle() }
    else if (message.type === 'record') void record(message.on)
    else report()
  }

  return {
    context,
    connect (program) {
      const ports = new MessageChannel()
      tell({ type: 'connect', port: ports.port1, ...(program === undefined ? {} : { program }) }, [ports.port1])
      return ports.port2
    },
    attach (port, program, early) { tell({ type: 'connect', port, program, early }, [port]) },
    ended (program) { tell({ type: 'ended', program }) },
    async close () {
      listen(false)
      if (sleep !== undefined) clearTimeout(sleep)
      context.onstatechange = null
      stopMic()
      worker.terminate()
      node.disconnect()
      if (options.context === undefined) await context.close()
    },
  }
}
