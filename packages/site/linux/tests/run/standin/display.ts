// Stands where the package's display will: openDisplay with a canvas that shows a fixed surface, a child that says what
// input it got, and nothing that runs while nothing happens. Scenarios for the bench, as the first argument:
// --scroll (a terminal that scrolls), --animate (a moving window), --exit=N, --still (the default).

type Listener = (...args: never[]) => void
class Events {
  private readonly heard = new Map<string, Listener[]>()
  on (event: string, listener: Listener): void { this.heard.set(event, [...this.heard.get(event) ?? [], listener]) }
  emit (event: string, ...args: unknown[]): void { for (const listener of this.heard.get(event) ?? []) (listener as (...a: unknown[]) => void)(...args) }
}

class StandIn extends Events {
  readonly stdout = new Events()
  readonly stderr = null
  say (line: string): void { this.stdout.emit('data', `${line}\n`) }
}

export async function openDisplay ({ parent }: { parent: HTMLElement, workerUrl?: string, own?: (handle: object) => Promise<string> }): Promise<{ spawn (program: string, args: string[], options: object): StandIn, close (): void }> {
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  parent.append(canvas)
  const context = canvas.getContext('2d') as CanvasRenderingContext2D
  let marks: Array<[number, number]> = []
  let tick = 0
  let scenario = 'still'
  const draw = (): void => {
    const { width, height } = canvas
    context.fillStyle = '#2e3440'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#eceff4'
    context.fillRect(40, 40, width - 80, 60)
    context.fillStyle = '#88c0d0'
    context.fillRect(60, 130, 200, 80)
    context.fillStyle = '#bf616a'
    context.fillRect(width - 120, height - 100, 80, 60)
    context.fillStyle = '#a3be8c'
    for (const [x, y] of marks) context.fillRect(x - 5, y - 5, 10, 10)
    if (scenario === 'scroll') for (let row = 0; row * 18 < height; row++) context.fillRect(10, row * 18, ((row + tick) * 37) % (width - 20), 12)
    if (scenario === 'animate') context.fillRect((tick * 9) % width, height / 2, 100, 100)
  }
  const fit = (): void => {
    canvas.width = parent.clientWidth
    canvas.height = parent.clientHeight
    draw()
  }
  new ResizeObserver(fit).observe(parent)
  fit()
  let stopped = false
  return {
    close: () => { stopped = true; canvas.remove() },
    spawn (_program, args) {
      const child = new StandIn()
      const exit = args.find((arg) => arg.startsWith('--exit='))
      scenario = args.includes('--scroll') ? 'scroll' : args.includes('--animate') ? 'animate' : 'still'
      const at = (event: MouseEvent): string => `${Math.round(event.offsetX)} ${Math.round(event.offsetY)}`
      canvas.addEventListener('pointerdown', (event) => { canvas.focus(); marks = [...marks.slice(-50), [event.offsetX, event.offsetY]]; draw(); child.say(`pointer down ${event.button} ${at(event)}`) })
      canvas.addEventListener('pointerup', (event) => { child.say(`pointer up ${event.button} ${at(event)}`) })
      canvas.addEventListener('wheel', (event) => { child.say(`wheel ${Math.sign(event.deltaX)} ${Math.sign(event.deltaY)}`) })
      canvas.addEventListener('contextmenu', (event) => { event.preventDefault() })
      canvas.addEventListener('keydown', (event) => { if (!(event.ctrlKey && event.code === 'KeyV')) event.preventDefault(); child.say(`key ${event.code} ${event.key}`) })
      canvas.addEventListener('paste', (event) => { child.say(`paste ${event.clipboardData?.getData('text') ?? ''}`) })
      const step = (): void => {
        if (stopped) return
        tick++
        draw()
        requestAnimationFrame(step)
      }
      setTimeout(() => {
        child.say(`standin: window ${canvas.width}x${canvas.height}`)
        if (scenario !== 'still') requestAnimationFrame(step)
        if (exit !== undefined) child.emit('exit', Number(exit.slice(7)), null)
      }, 0)
      return child
    }
  }
}
