import { useMemo, useState } from 'react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts'
import data from '../data/sample.json'
import { Section, Legend, tooltipProps, axisProps, COLORS } from './ui.jsx'
import { HOURS, hh, fmt, machines, rangesText, machineOn, PEAK_RATE, PEAK_BAND } from '../logic/energyModel'
import { buildPlan, evaluateCurrent } from '../logic/optimizer'

function Timeline({ plan }) {
  const maxSolar = Math.max(...plan.solar, 1)
  return (
    <div className="tl-wrap">
      <div className="tl">
        <div />
        {HOURS.map((h) => <div key={h} className="tl-hour">{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</div>)}

        <div className="tl-label muted-label">Tariff</div>
        {HOURS.map((h) => <div key={h} className={'tl-cell r' + plan.tariff[h]} title={`${hh(h)}: PKR ${plan.tariff[h]}/kWh`} />)}
        <div className="tl-label muted-label">Solar</div>
        {HOURS.map((h) => <div key={h} className="tl-cell sol" style={{ opacity: 0.1 + 0.9 * (plan.solar[h] / maxSolar) }} title={`${hh(h)}: ${fmt(plan.solar[h], 1)} kW`} />)}

        {machines.map((m) => ['current', 'optimized'].map((which) => {
          const on = machineOn(m, plan[which].schedule[m.id])
          return [
            <div key={m.id + which} className="tl-label">
              {which === 'current' ? <><i className="sw" style={{ background: m.color }} />{m.name}<span className="tag">current</span></> : <span className="tl-prop">Proposed</span>}
            </div>,
            ...HOURS.map((h) => (
              <div key={m.id + which + h} className={'tl-cell ' + (on[h] ? (which === 'optimized' ? 'on' : 'on-old') : 'off')}
                style={on[h] ? { background: m.color, opacity: which === 'optimized' ? 1 : 0.3 } : undefined} />
            )),
          ]
        }))}
      </div>
      <Legend items={[['#cfe8da', 'PKR 24 per kWh'], ['#e3e6e1', 'PKR 30'], ['#f4c9c3', 'PKR 42 (peak)'], [COLORS.solar, 'Solar available']]} />
    </div>
  )
}

function SupplyChart({ title, ev, cap }) {
  const rows = HOURS.map((h) => ({ hour: String(h).padStart(2, '0'), solar: +ev.solarUsedKw[h].toFixed(1), grid: +ev.gridKw[h].toFixed(1) }))
  return (
    <div>
      <h3 className="mini-title">{title}</h3>
      <div className="chart">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 14, right: 8, left: -14, bottom: 0 }} barCategoryGap={3}>
            <CartesianGrid stroke="#e7eae6" vertical={false} />
            <XAxis dataKey="hour" {...axisProps} interval={2} />
            <YAxis {...axisProps} domain={[0, 50]} />
            <Tooltip {...tooltipProps} formatter={(v) => `${v} kW`} labelFormatter={(l) => `${l}:00`} />
            <ReferenceLine y={cap} stroke={COLORS.bad} strokeDasharray="4 4" label={{ value: `${cap} kW target`, fill: COLORS.bad, fontSize: 11, position: 'insideTopLeft' }} />
            <Bar dataKey="solar" name="Solar" stackId="a" fill={COLORS.solar} />
            <Bar dataKey="grid" name="Grid" stackId="a" fill={COLORS.grid} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export default function Optimization() {
  const [scenarioId, setScenarioId] = useState(data.solar.defaultScenario)
  const [cap, setCap] = useState(data.site.gridImportTargetKw)
  const [plan, setPlan] = useState(null)
  const [busy, setBusy] = useState(false)

  const baseline = useMemo(() => evaluateCurrent(scenarioId, cap), [scenarioId, cap])
  const stale = plan && (plan.scenario.id !== scenarioId || plan.capKw !== cap)

  const generate = () => {
    setBusy(true)
    setTimeout(() => { setPlan(buildPlan(scenarioId, Number(cap))); setBusy(false) }, 250)
  }

  const cur = plan ? plan.current.eval : baseline.eval
  const opt = plan ? plan.optimized.eval : null
  const curShare = cur.solarKwh / cur.energy
  const optShare = opt ? opt.solarKwh / opt.energy : 0

  return (
    <div className="stack-lg">
      <div className="headline-block">
        <p className="headline">
          {plan ? (
            <>{plan.changedCount === 0 ? 'The current schedule is already the cheapest option and saves' : `Moving ${plan.changedCount} machine${plan.changedCount > 1 ? 's' : ''} saves`} <b>PKR {fmt(plan.savingsPkr)}</b> a day, <b>{fmt(plan.savingsPct, 1)}%</b> of today's grid bill, with the same production.</>
          ) : (
            <>The current schedule costs <b>PKR {fmt(cur.cost)}</b> a day in grid power. Generate a plan to see what a better schedule saves.</>
          )}
        </p>
        <div className="controls">
          <label>Solar forecast
            <select value={scenarioId} onChange={(e) => setScenarioId(e.target.value)}>
              {data.solar.scenarios.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
          <label>Grid target (kW)
            <input type="number" min="15" max="50" value={cap} onChange={(e) => setCap(Number(e.target.value))} />
          </label>
          <button className="btn primary big" onClick={generate} disabled={busy}>
            {busy ? 'Generating...' : plan ? 'Regenerate Optimization Plan' : 'Generate Optimization Plan'}
          </button>
        </div>
        {stale && <p className="warn-line">Inputs changed. Regenerate to update the plan.</p>}
      </div>

      {plan && (
        <>
          <section className="result">
            <div className="result-bars">
              <div className="rb">
                <div className="rb-top"><span>Current schedule</span><b>PKR {fmt(cur.cost)}</b></div>
                <div className="rb-track"><div className="rb-fill old" style={{ width: '100%' }} /></div>
              </div>
              <div className="rb">
                <div className="rb-top"><span>Proposed schedule</span><b>PKR {fmt(opt.cost)}</b></div>
                <div className="rb-track"><div className="rb-fill new" style={{ width: `${(opt.cost / cur.cost) * 100}%` }} /></div>
              </div>
            </div>
            <div className="result-save">
              <div className="save-num">{fmt(plan.savingsPkr)}<span> PKR saved per day</span></div>
              <p>About PKR {fmt(plan.monthlyPkr)} a month over {data.site.operatingDaysPerMonth} operating days, if every day looks like this one.</p>
            </div>
            <div className="result-facts">
              <div><b>{fmt(curShare * 100)}% → {fmt(optShare * 100)}%</b><span>of energy from solar</span></div>
              <div><b>{fmt(cur.peakGridKw, 1)} → {fmt(opt.peakGridKw, 1)} kW</b><span>peak grid import</span></div>
              <div><b>{fmt(cur.peakBandGridKwh)} → {fmt(opt.peakBandGridKwh)} kWh</b><span>grid energy in the PKR {PEAK_RATE} peak band</span></div>
            </div>
          </section>

          <Section title="When each machine should run" note="Solid bars are the proposal. Faded bars are today's schedule.">
            <Timeline plan={plan} />
          </Section>

          <Section title="What changes and why">
            <ul className="recs">
              {plan.perMachine.map((p) => (
                <li key={p.machine.id} className={p.changed ? 'changed' : ''}>
                  <div className="rec-head">
                    <h3><i className="sw" style={{ background: p.machine.color }} />{p.machine.name}, {p.machine.role}</h3>
                    <span className={'chip ' + (p.changed ? 'move' : 'stay')}>{p.changed ? 'Move' : 'Keep'}</span>
                  </div>
                  <p className="rec-times">
                    <span className="from">{rangesText(p.before.on)}</span>
                    {p.changed && <><span className="arr">to</span><b>{rangesText(p.after.on)}</b></>}
                  </p>
                  {p.lines.map((l, i) => <p key={i}>{l}</p>)}
                  <p className="note">{p.machine.note}</p>
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Grid and solar allocation" note={`${plan.scenario.label} forecast. The dashed line is the ${plan.capKw} kW grid target.`}
            right={<Legend items={[[COLORS.solar, 'Solar'], [COLORS.grid, 'Grid']]} />}>
            <div className="two-col">
              <SupplyChart title="Current schedule" ev={plan.current.eval} cap={plan.capKw} />
              <SupplyChart title="Proposed schedule" ev={plan.optimized.eval} cap={plan.capKw} />
            </div>
            <table className="cmp">
              <thead><tr><th /><th>Current</th><th>Proposed</th><th>Change</th></tr></thead>
              <tbody>
                {[
                  ['Solar used (kWh)', 'solarKwh', 0, true],
                  ['Grid energy (kWh)', 'gridKwh', 0, false],
                  ['Solar wasted (kWh)', 'curtailedKwh', 0, false],
                  ['Peak grid import (kW)', 'peakGridKw', 1, false],
                  ['Cost (PKR)', 'cost', 0, false],
                ].map(([label, k, dp, upGood]) => {
                  const a = plan.current.eval[k], b = plan.optimized.eval[k], diff = b - a
                  const good = upGood ? diff > 0.05 : diff < -0.05
                  return (
                    <tr key={k}>
                      <td>{label}</td><td>{fmt(a, dp)}</td><td>{fmt(b, dp)}</td>
                      <td className={good ? 'pos' : ''}>{diff > 0 ? '+' : ''}{fmt(diff, dp)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Section>

          <Section title="Production is protected">
            <ul className="checks">
              {plan.constraints.map((c) => (
                <li key={c.label} className={c.ok ? 'ok' : 'bad'}>
                  <span className="tick">{c.ok ? '✓' : '!'}</span>
                  <div>{c.label}<p className="note">{c.detail}</p></div>
                </li>
              ))}
            </ul>
          </Section>

          <details className="how">
            <summary>How this plan was calculated</summary>
            <ol>
              <li>Load per hour is each running machine's rated kW plus {data.site.auxLoadKw} kW of auxiliary load.</li>
              <li>Solar per hour is {data.solar.capacityKw} kW x the forecast factor x a half-sine curve from {hh(data.solar.sunrise)} to {hh(data.solar.sunset)}. It is used first and treated as free.</li>
              <li>Grid energy is load minus solar used. Cost is grid kWh x that hour's tariff. Peak band is {hh(PEAK_BAND.hours[0])} to {hh(PEAK_BAND.hours[PEAK_BAND.hours.length - 1] + 1)}.</li>
              <li>The optimizer takes one machine at a time, largest first, tries every start time inside its allowed window and keeps the cheapest. Each kW above the grid target adds PKR 500 to the score. It repeats until a full pass gains nothing ({plan.passes} passes here).</li>
              <li>Savings are the current cost minus the proposed cost from the same forecast. It is a heuristic, not a proven optimum. Tariff, windows and targets are demo assumptions.</li>
            </ol>
            <table className="cmp log">
              <thead><tr><th>Pass</th><th>Machine</th><th>Placements tried</th><th>Result</th></tr></thead>
              <tbody>
                {plan.log.map((l, i) => (
                  <tr key={i}><td>{l.pass}</td><td>{l.machine}</td><td>{l.tried}</td><td>{l.kept ? 'Kept' : `${l.from} to ${l.to}`}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </div>
  )
}
