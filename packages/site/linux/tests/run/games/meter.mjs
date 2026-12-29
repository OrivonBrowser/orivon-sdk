// Put into the page before the display: the loudest sample that reaches the speakers, said on the console every two seconds.
export const meter = `(() => { const connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) {
  if (to === this.context.destination && !this.context.meter) {
    const tap = this.context.createAnalyser(); tap.fftSize = 2048; this.context.meter = tap; connect.call(this, tap)
    const samples = new Float32Array(2048); let peak = 0; let n = 0
    setInterval(() => { tap.getFloatTimeDomainData(samples); for (const v of samples) peak = Math.max(peak, Math.abs(v))
      if (++n % 40 === 0) { console.log('audio peak ' + peak.toFixed(3) + ' ' + this.context.state); peak = 0 } }, 50)
  }
  return connect.call(this, to, ...rest) } })()`
