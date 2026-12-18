// Energy model: turns schedules into hourly loads, then splits each hour's
// load between solar and grid and prices the grid part. Pure functions only.
import data from '../data/sample.json'

export const HOURS = Array.from({ length: 24 }, (_, i) => i)
export const hh = (h) => String(h).padStart(2, '0') + ':00'

export const machines = data.machines
export const site = data.site

export function tariffByHour() {
  const t = Array(24).fill(0)
  data.tariff.bands.forEach((b) => b.hours.forEach((h) => (t[h] = b.rate)))
  return t
}

export const PEAK_RATE = Math.max(...data.tariff.bands.map((b) => b.rate))
export const PEAK_BAND = data.tariff.bands.find((b) => b.rate === PEAK_RATE)
export const isPeakHour = (h) => PEAK_BAND.hours.includes(h)

export function scenarioById(id) {
  return data.solar.scenarios.find((s) => s.id === id) || data.solar.scenarios[0]
}

// Half-sine solar curve between sunrise and sunset, scaled by a cloud factor.
export function solarByHour(factor) {
  const { capacityKw, sunrise, sunset } = data.solar
  return HOURS.map((h) => {
    const mid = h + 0.5
    if (mid < sunrise || mid > sunset) return 0
    return capacityKw * factor * Math.sin((Math.PI * (mid - sunrise)) / (sunset - sunrise))
  })
}

// A schedule is { A: [startHour], B: [start1, start2], ... }; block lengths
// come from the machine definition.
export function machineOn(machine, starts) {
  const on = Array(24).fill(false)
  machine.blocks.forEach((len, i) => {
    for (let h = starts[i]; h < starts[i] + len && h < 24; h++) on[h] = true
  })
  return on
}

export const machineLoad = (machine, starts) =>
  machineOn(machine, starts).map((o) => (o ? machine.ratedKw : 0))

export function scheduleLoads(schedule, exclude = null) {
  const byMachine = {}
  const total = Array(24).fill(site.auxLoadKw)
  machines.forEach((m) => {
    if (m.id === exclude) {
      byMachine[m.id] = Array(24).fill(0)
      return
    }
    byMachine[m.id] = machineLoad(m, schedule[m.id])
    byMachine[m.id].forEach((kw, h) => (total[h] += kw))
  })
  return { total, byMachine }
}

// Solar is used first, anything above load is curtailed (no export assumed).
export function evaluate(total, solar, tariff, capKw) {
  const gridKw = [], solarUsedKw = [], curtailedKw = [], costHour = []
  let energy = 0, gridKwh = 0, solarKwh = 0, curtailedKwh = 0, cost = 0
  let peakBandGridKwh = 0, peakGridKw = 0, peakGridHour = 0, peakSiteKw = 0, peakSiteHour = 0
  let breachHours = 0
  HOURS.forEach((h) => {
    const used = Math.min(total[h], solar[h])
    const g = total[h] - used
    solarUsedKw.push(used)
    gridKw.push(g)
    curtailedKw.push(solar[h] - used)
    costHour.push(g * tariff[h])
    energy += total[h]
    gridKwh += g
    solarKwh += used
    curtailedKwh += solar[h] - used
    cost += g * tariff[h]
    if (isPeakHour(h)) peakBandGridKwh += g
    if (g > peakGridKw) { peakGridKw = g; peakGridHour = h }
    if (total[h] > peakSiteKw) { peakSiteKw = total[h]; peakSiteHour = h }
    if (g > capKw + 1e-9) breachHours += 1
  })
  return {
    total, gridKw, solarUsedKw, curtailedKw, costHour,
    energy, gridKwh, solarKwh, curtailedKwh, cost,
    peakBandGridKwh, peakGridKw, peakGridHour, peakSiteKw, peakSiteHour, breachHours,
  }
}

// Consecutive on-hours collapsed to [start, end) ranges.
export function ranges(on) {
  const out = []
  let s = null
  on.forEach((o, h) => {
    if (o && s === null) s = h
    if (!o && s !== null) { out.push([s, h]); s = null }
  })
  if (s !== null) out.push([s, 24])
  return out
}

export const rangesText = (on) =>
  ranges(on).map(([s, e]) => `${hh(s)} to ${e === 24 ? '24:00' : hh(e)}`).join(' and ')

export const fmt = (n, d = 0) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
