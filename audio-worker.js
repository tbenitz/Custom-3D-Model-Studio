self.onmessage = ({ data: { samples, rate } }) => {
  const size = Math.round(rate / 30),
    rms = [],
    tone = [],
    flux = [],
    beats = []
  for (let i = 0; i < samples.length; i += size) {
    let energy = 0,
      zc = 0
    for (let j = i; j < Math.min(i + size, samples.length); j++) {
      energy += samples[j] * samples[j]
      if (samples[j] * samples[j - 1] < 0) zc++
    }
    const v = Math.sqrt(energy / size)
    flux.push(Math.max(0, v - (rms.at(-1) || 0)))
    rms.push(v)
    tone.push(Math.min(1, (zc * rate) / size / 4300))
  }
  let top = [...rms].sort((a, b) => b - a)[Math.floor(rms.length * 0.02)] || 1
  for (let i = 0; i < rms.length; i++) {
    rms[i] = Math.max(0, Math.min(1, (rms[i] - 0.035 * top) / top))
    if (flux[i] > 0.18 * top && flux[i] > flux[i - 1] && flux[i] >= flux[i + 1]) beats.push(i / 30)
  }
  let best = 0,
    bpm = 120
  for (let k = 10; k <= 30; k++) {
    let s = 0
    for (let i = k; i < flux.length; i++) s += flux[i] * flux[i - k]
    if (s > best) {
      bpm = Math.round(1800 / k)
      best = s
    }
  }
  postMessage({ rms, tone, bpm, beats })
}
