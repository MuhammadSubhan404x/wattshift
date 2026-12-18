import { useMemo } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line, ReferenceLine } from 'recharts'
import data from '../data/sample.json'
import { Section, Stat, Legend, tooltipProps, axisProps, COLORS } from './ui.jsx'
import { HOURS, hh, fmt, machines, site, tariffByHour, solarByHour, scenarioById, scheduleLoads, evaluate } from '../logic/energyModel'

const sum = (a) => a.reduce((x, y) => x + y, 0)

export default function Overview({ onNavigate }) {
  const d = useMemo(() => {
    const now = data.meta.nowHour
    const tariff = tariffByHour()
    const solar = solarByHour(scenarioById(data.solar.defaultScenario).factor)
    const loads = scheduleLoads(data.currentSchedule)
    const day = evaluate(loads.total, solar, tariff, site.gridImportTargetKw)
    const upto = (arr) => arr.slice(0, now)

    const totalKwh = sum(upto(loads.total))
    const gridKwh = sum(upto(day.gridKw))
    const solarKwh = sum(upto(day.solarUsedKw))
    const cost = sum(upto(day.costHour))
    const peakKw = Math.max(...upto(loads.total))
    const peakHour = loads.total.indexOf(peakKw)

    const machineRows = [
      ...machines.map((m) => ({ id: m.id, name: m.name, role: m.role, color: m.color, kwh: sum(upto(loads.byMachine[m.id])) })),
      { id: 'AUX', name: 'Site auxiliary', role: 'Lighting and HVAC', color: '#9aa39e', kwh: site.auxLoadKw * now },
    ]

    let run = 0
    const hourly = HOURS.map((h) => {
      run += loads.total[h]
      const past = h < now
      return {
        hour: String(h).padStart(2, '0'),
        solarA: past ? +day.solarUsedKw[h].toFixed(1) : null,
        gridA: past ? +day.gridKw[h].toFixed(1) : null,
        solarP: past ? null : +day.solarUsedKw[h].toFixed(1),
        gridP: past ? null : +day.gridKw[h].toFixed(1),
        cumA: past ? +run.toFixed(0) : null,
        cumP: h >= now - 1 ? +run.toFixed(0) : null,
      }
    })
    return { now, totalKwh, gridKwh, solarKwh, cost, peakKw, peakHour, machineRows, hourly, day }
  }, [])

  const target = site.gridImportTargetKw
  const over = d.day.peakGridKw > target
  const solarShare = d.solarKwh / d.totalKwh
  const maxKwh = Math.max(...d.machineRows.map((m) => m.kwh))

  return (
    <div className="stack-lg">
      <div className="headline-block">
        <p className="headline">
          {over ? (
            <>On the current schedule the plant will spend <b>PKR {fmt(d.day.cost)}</b> today and pull <b>{fmt(d.day.peakGridKw, 1)} kW</b> from the grid at {hh(d.day.peakGridHour)}, above the {target} kW target.</>
          ) : (
            <>On the current schedule the plant will spend <b>PKR {fmt(d.day.cost)}</b> today and stay under the {target} kW grid target.</>
          )}
        </p>
        <button className="btn primary" onClick={() => onNavigate('optimize')}>See how to cut this cost</button>
      </div>

      <div className="stats">
        <Stat label={`Energy used, 00:00 to ${hh(d.now)}`} value={fmt(d.totalKwh)} unit=" kWh" />
        <Stat label="Grid cost so far" value={fmt(d.cost)} unit=" PKR" />
        <Stat label="From the grid" value={fmt(d.gridKwh)} unit=" kWh" sub={`${fmt((1 - solarShare) * 100)}% of energy used`} />
        <Stat label="From solar" value={fmt(d.solarKwh)} unit=" kWh" sub={`${fmt(solarShare * 100)}% of energy used`} />
        <Stat label="Peak demand so far" value={fmt(d.peakKw)} unit=" kW" sub={`at ${hh(d.peakHour)}`} />
      </div>

      <Section
        title="Grid vs solar, hour by hour"
        note="Power supplied to the plant. Faded bars are the rest of the day if nothing changes."
        right={<Legend items={[[COLORS.solar, 'Solar'], [COLORS.grid, 'Grid'], ['#8a948f', 'Faded = projected', true]]} />}
      >
        <div className="chart xl">
          <ResponsiveContainer>
            <BarChart data={d.hourly} margin={{ top: 14, right: 8, left: -14, bottom: 0 }} barCategoryGap={3}>
              <CartesianGrid stroke="#e7eae6" vertical={false} />
              <XAxis dataKey="hour" {...axisProps} interval={1} />
              <YAxis {...axisProps} unit=" kW" />
              <Tooltip {...tooltipProps} formatter={(v, n) => (v == null ? null : [`${v} kW`, n.replace(/ \(.*\)/, '')])} labelFormatter={(l) => `${l}:00`} />
              <ReferenceLine y={target} stroke={COLORS.bad} strokeDasharray="4 4" label={{ value: `${target} kW grid target`, fill: COLORS.bad, fontSize: 11, position: 'insideTopLeft' }} />
              <Bar dataKey="solarA" name="Solar" stackId="s" fill={COLORS.solar} />
              <Bar dataKey="gridA" name="Grid" stackId="s" fill={COLORS.grid} />
              <Bar dataKey="solarP" name="Solar (projected)" stackId="s" fill={COLORS.solar} fillOpacity={0.4} />
              <Bar dataKey="gridP" name="Grid (projected)" stackId="s" fill={COLORS.grid} fillOpacity={0.4} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Section>

      <div className="two-col">
        <Section title="Which machines use the energy" note="kWh so far today">
          <ul className="bars">
            {d.machineRows.map((m) => (
              <li key={m.id}>
                <div className="bar-label"><b>{m.name}</b><span>{m.role}</span></div>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(m.kwh / maxKwh) * 100}%`, background: m.color }} /></div>
                <div className="bar-num">{fmt(m.kwh)} kWh<span>{fmt((m.kwh / d.totalKwh) * 100)}%</span></div>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Energy used through the day" note="Cumulative kWh. Dashed is the projection.">
          <div className="chart">
            <ResponsiveContainer>
              <LineChart data={d.hourly} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="#e7eae6" vertical={false} />
                <XAxis dataKey="hour" {...axisProps} interval={3} />
                <YAxis {...axisProps} />
                <Tooltip {...tooltipProps} formatter={(v) => (v == null ? null : `${v} kWh`)} labelFormatter={(l) => `Up to ${l}:59`} />
                <Line type="monotone" dataKey="cumA" name="So far" stroke={COLORS.ink} strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="cumP" name="Projected" stroke={COLORS.muted} strokeWidth={2} strokeDasharray="5 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>
      </div>
    </div>
  )
}
