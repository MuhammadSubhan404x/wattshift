// Demo optimization logic, kept separate from the UI on purpose.
//
// Rule-based coordinate descent over machine start times:
//   1. Start from the current schedule.
//   2. For one machine at a time (largest load first), remove it, try every
//      legal placement of its run blocks inside its allowed window, and keep
//      the placement with the lowest daily cost.
//   3. Repeat passes until nothing improves by more than PKR 1.
// Cost = grid kWh x tariff, plus a large penalty for each kW of grid import
// above the site target. Solar is used first and has no marginal cost.
// This is a transparent heuristic, not a proven global optimum.
import data from '../data/sample.json'
import {
  HOURS, machines, site, tariffByHour, solarByHour, scenarioById, scheduleLoads,
  evaluate, machineOn, machineLoad, rangesText, ranges, hh, isPeakHour, PEAK_RATE, PEAK_BAND, fmt,
} from './energyModel'

const CAP_PENALTY_PER_KWH = 500
const MIN_IMPROVEMENT = 1

function objective(total, solar, tariff, capKw) {
  let cost = 0
  for (const h of HOURS) {
    const g = Math.max(0, total[h] - solar[h])
    cost += g * tariff[h]
    if (g > capKw) cost += (g - capKw) * CAP_PENALTY_PER_KWH
  }
  return cost
}

// All ways to place a machine's blocks in order, without overlap, inside its window.
function placements(machine) {
  const [ws, we] = machine.window
  const out = []
  const rec = (i, minStart, starts) => {
    if (i === machine.blocks.length) { out.push(starts.slice()); return }
    const len = machine.blocks[i]
    for (let s = Math.max(ws, minStart); s + len <= we; s++) {
      starts.push(s)
      rec(i + 1, s + len, starts)
      starts.pop()
    }
  }
  rec(0, ws, [])
  return out
}

export function optimize(startSchedule, solar, tariff, capKw) {
  const schedule = JSON.parse(JSON.stringify(startSchedule))
  const order = [...machines].sort((a, b) => b.ratedKw - a.ratedKw)
  const log = []
  let passes = 0
  let improved = true
  while (improved && passes < 10) {
    improved = false
    passes += 1
    for (const m of order) {
      const base = scheduleLoads(schedule, m.id).total
      const withLoad = (starts) => base.map((b, h) => b + machineLoad(m, starts)[h])
      const currentObj = objective(withLoad(schedule[m.id]), solar, tariff, capKw)
      let best = schedule[m.id], bestObj = currentObj, tried = 0
      for (const p of placements(m)) {
        tried += 1
        const o = objective(withLoad(p), solar, tariff, capKw)
        if (o < bestObj - 1e-9) { best = p; bestObj = o }
      }
      if (bestObj < currentObj - MIN_IMPROVEMENT) {
        log.push({
          pass: passes, machine: m.id, tried,
          from: rangesText(machineOn(m, schedule[m.id])), to: rangesText(machineOn(m, best)),
          gain: currentObj - bestObj,
        })
        schedule[m.id] = best
        improved = true
      } else {
        log.push({ pass: passes, machine: m.id, tried, kept: true })
      }
    }
  }
  return { schedule, passes, log }
}

export function evaluateCurrent(scenarioId, capKw) {
  const sc = scenarioById(scenarioId)
  const solar = solarByHour(sc.factor)
  const tariff = tariffByHour()
  const loads = scheduleLoads(data.currentSchedule)
  return { solar, tariff, loads, eval: evaluate(loads.total, solar, tariff, capKw), schedule: data.currentSchedule }
}

// Per-machine marginal figures: how much grid energy would disappear if this machine were off.
function machineMetrics(m, schedule, solar, tariff, capKw) {
  const all = scheduleLoads(schedule)
  const without = scheduleLoads(schedule, m.id)
  const gridWith = evaluate(all.total, solar, tariff, capKw).gridKwh
  const gridWithout = evaluate(without.total, solar, tariff, capKw).gridKwh
  const on = machineOn(m, schedule[m.id])
  const kwh = on.filter(Boolean).length * m.ratedKw
  const marginalGrid = gridWith - gridWithout
  const peakBandKwh = on.reduce((s, o, h) => s + (o && isPeakHour(h) ? m.ratedKw : 0), 0)
  return { on, kwh, marginalGrid, solarCover: kwh ? 1 - marginalGrid / kwh : 0, peakBandKwh }
}

const pct = (x) => `${Math.round(x * 100)}%`

function explain(m, before, after, changed) {
  const lines = []
  if (!changed) {
    lines.push(
      `No cheaper placement exists inside this machine's allowed window (${hh(m.window[0])} to ${m.window[1] === 24 ? '24:00' : hh(m.window[1])}) once the other machines are moved, so it stays as scheduled.`
    )
    return lines
  }
  if (after.solarCover - before.solarCover >= 0.05) {
    lines.push(
      `Moves operation into hours with more solar availability: solar now covers ${pct(after.solarCover)} of this machine's energy, up from ${pct(before.solarCover)}, which cuts grid consumption by ${fmt(before.marginalGrid - after.marginalGrid, 1)} kWh.`
    )
  } else if (before.marginalGrid - after.marginalGrid > 0.5) {
    lines.push(`Reduces the grid energy attributable to this machine by ${fmt(before.marginalGrid - after.marginalGrid, 1)} kWh.`)
  }
  if (before.peakBandKwh - after.peakBandKwh > 0.5) {
    lines.push(
      `Takes ${fmt(before.peakBandKwh - after.peakBandKwh, 0)} kWh out of the ${hh(PEAK_BAND.hours[0])} to ${hh(PEAK_BAND.hours[PEAK_BAND.hours.length - 1] + 1)} peak tariff band (PKR ${PEAK_RATE}/kWh).`
    )
  }
  if (after.solarCover < 0.5 && before.solarCover < 0.5) {
    lines.push(`Solar covers only ${pct(after.solarCover)} of its energy in the new hours, so most of the gain comes from buying grid power at a lower tariff instead of the evening peak.`)
  }
  if (!lines.length) lines.push('Small gain from rebalancing against the other machines\' new positions.')
  return lines
}

export function buildPlan(scenarioId, capKw) {
  const sc = scenarioById(scenarioId)
  const solar = solarByHour(sc.factor)
  const tariff = tariffByHour()
  const currentSchedule = data.currentSchedule

  const { schedule: optimizedSchedule, passes, log } = optimize(currentSchedule, solar, tariff, capKw)

  const curLoads = scheduleLoads(currentSchedule)
  const optLoads = scheduleLoads(optimizedSchedule)
  const cur = evaluate(curLoads.total, solar, tariff, capKw)
  const opt = evaluate(optLoads.total, solar, tariff, capKw)

  const savingsPkr = cur.cost - opt.cost
  const savingsPct = cur.cost ? (savingsPkr / cur.cost) * 100 : 0

  const perMachine = machines.map((m) => {
    const before = machineMetrics(m, currentSchedule, solar, tariff, capKw)
    const after = machineMetrics(m, optimizedSchedule, solar, tariff, capKw)
    const changed = JSON.stringify(currentSchedule[m.id]) !== JSON.stringify(optimizedSchedule[m.id])
    return { machine: m, before, after, changed, lines: explain(m, before, after, changed) }
  })

  const machineKwhCur = perMachine.reduce((s, p) => s + p.before.kwh, 0)
  const machineKwhOpt = perMachine.reduce((s, p) => s + p.after.kwh, 0)
  const constraints = [
    {
      label: 'Required run hours met for every machine',
      ok: perMachine.every((p) => p.before.on.filter(Boolean).length === p.after.on.filter(Boolean).length),
      detail: `${fmt(machineKwhOpt, 0)} kWh of machine energy in both schedules`,
    },
    {
      label: 'Every machine stays inside its allowed window',
      ok: perMachine.every((p) => p.after.on.every((o, h) => !o || (h >= p.machine.window[0] && h < p.machine.window[1]))),
      detail: 'Windows come from the sample machine definitions',
    },
    {
      label: `Grid import at or below the ${capKw} kW target`,
      ok: opt.breachHours === 0,
      detail: `Peak grid import ${fmt(opt.peakGridKw, 1)} kW at ${hh(opt.peakGridHour)} (current plan: ${fmt(cur.peakGridKw, 1)} kW)`,
    },
  ]

  return {
    scenario: sc, solar, tariff, capKw, passes, log,
    current: { schedule: currentSchedule, loads: curLoads, eval: cur },
    optimized: { schedule: optimizedSchedule, loads: optLoads, eval: opt },
    savingsPkr, savingsPct,
    monthlyPkr: savingsPkr * site.operatingDaysPerMonth,
    perMachine, constraints,
    changedCount: perMachine.filter((p) => p.changed).length,
    machineKwhCur, machineKwhOpt,
  }
}
