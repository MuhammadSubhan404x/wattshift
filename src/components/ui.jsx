export const COLORS = { grid: '#2f4b7c', solar: '#f0a30a', good: '#0b8a4f', bad: '#d23f31', muted: '#66726c', ink: '#15201c' }

export const tooltipProps = {
  contentStyle: { background: '#fff', border: '1px solid #dfe3de', borderRadius: 6, fontSize: 12, color: '#15201c', boxShadow: 'none' },
  labelStyle: { color: '#66726c' },
  itemStyle: { color: '#15201c' },
  cursor: { fill: 'rgba(21,32,28,0.05)' },
}
export const axisProps = { stroke: '#c9cfc9', tick: { fill: '#66726c', fontSize: 11 }, tickLine: false }

export function Section({ title, note, right, children }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {note && <p className="note">{note}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

export function Stat({ label, value, unit, sub }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}<span>{unit}</span></div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map(([c, t, faded]) => (
        <span key={t}><i style={{ background: c, opacity: faded ? 0.4 : 1 }} />{t}</span>
      ))}
    </div>
  )
}
