// What one submit may ask for, and what it is told when it asks for what WebGPU refuses.

export const CLASH = 'a buffer range bound twice as writable storage is left out of its draw or dispatch: WebGPU refuses it'
/** The most one submit may ask for of what Frame.spend counts: a second or so of this Worker, a GiB of buffers. */
export const WORK = 1 << 20
