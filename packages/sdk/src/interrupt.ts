// The signals that end a command which keeps running until a person stops it: Ctrl+C, a termination request, and the terminal it
// runs in being closed (a command that started other processes must end them on that one too, or they outlive it).

/** An abort that fires on the first of the signals, and the way to stop listening for them. A later signal is taken too, so a second Ctrl+C while the command ends what it started does not end the command before that is done. */
export function interrupts (): { signal: AbortSignal, release: () => void } {
  const stop = new AbortController()
  const end = (): void => { stop.abort() }
  const names = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  for (const name of names) process.on(name, end)
  return { signal: stop.signal, release: () => { for (const name of names) process.off(name, end) } }
}
