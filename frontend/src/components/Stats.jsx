import { useState, useEffect } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { formatDate, formatMoney } from '../format'

// Series colors (Booked, Released). Axis text, grid lines and tooltips take
// the theme's colors from index.css instead of the grid/muted values here.
const C = {
  primary: '#5B7FA6',
  accent:  '#7AA8C4',
  muted:   '#7A8A96',
  grid:    '#404850',
  green:   '#4A8A6A',
}

function SectionTitle({ children }) {
  return <h3 className="stats-section-title">{children}</h3>
}

function fmtN(n) { return n != null ? Number(n).toLocaleString() : '—' }

function DarkTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="stats-tooltip">
      <div className="stats-tooltip-label">{label}</div>
      {payload.map(p => (
        <div key={p.name} className="stats-tooltip-val">{p.name}: {fmtN(p.value)}</div>
      ))}
    </div>
  )
}

function LedgerRow({ num, label, gold }) {
  return <tr><th scope="row">{label}</th><td className={gold ? 'serif gold' : 'serif'}>{num}</td></tr>
}

function CountTable({ rows, nameKey = 'name', label }) {
  return (
    <table className="stats-table">
      <thead><tr><th>{label}</th><th>Count</th><th>%</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.name}>
            <td>{r[nameKey]}</td>
            <td className="stats-table-num">{fmtN(r.count)}</td>
            <td className="stats-table-pct">{r.pct}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function Stats() {
  const [s, setS] = useState(null)

  useEffect(() => {
    fetch('./data/stats.json').then(r => r.json()).then(setS)
  }, [])

  if (!s) return (
    <div className="stats-page">
      <section className="lede" aria-label="Statistics"><p className="serif">Statistics</p></section>
      <div className="loading">Loading stats...</div>
    </div>
  )

  const days = s.bookingsByDay.map(d => ({ ...d, label: formatDate(d.date).slice(0, 5) }))

  return (
    <div className="stats-page">
      <section className="lede" aria-label="Statistics">
        <p className="serif">
          Statistics
          <span className="lede-sub">
            Monitoring since {formatDate(s.monitoringSince)}. Release times are when a person
            disappeared from the roster, accurate to about 30 minutes.
          </span>
        </p>
      </section>

      <div className="stats-card">
        <div className="ledger-card"><table className="ledger">
          <tbody>
            <LedgerRow num={fmtN(s.totals.inCustody)} label="In custody now" gold />
            <LedgerRow num={fmtN(s.totals.bookingsTracked)} label="Bookings tracked" />
            <LedgerRow num={fmtN(s.totals.releasesObserved)} label="Releases seen" />
            <LedgerRow num={s.stay.medianDays != null ? `${s.stay.medianDays}d` : '—'} label="Median stay (released)" />
          </tbody>
        </table></div>
      </div>

      <div className="stats-card">
        <SectionTitle>Bookings &amp; releases — last 30 days</SectionTitle>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={days} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid stroke={C.grid} vertical={false} />
            <XAxis dataKey="label" tick={{ fill: C.muted, fontSize: 10 }} interval={4} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={{ fill: C.muted, fontSize: 11 }} axisLine={false} tickLine={false} />
            <Tooltip content={<DarkTooltip />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
            <Legend wrapperStyle={{ fontSize: 11, color: C.muted }} />
            <Bar dataKey="booked" name="Booked" fill={C.primary} maxBarSize={14} />
            <Bar dataKey="released" name="Released" fill={C.green} maxBarSize={14} />
          </BarChart>
        </ResponsiveContainer>
        <div className="stats-card-note">
          Days before monitoring began only count people who were still in jail when we started,
          so early bookings are undercounted and early releases are missing.
        </div>
      </div>

      <div className="stats-card">
        <SectionTitle>Most common charges</SectionTitle>
        <CountTable rows={s.topCharges} label="Charge" />
      </div>

      <div className="stats-grid-2">
        <div className="stats-card">
          <SectionTitle>Arresting agency</SectionTitle>
          <CountTable rows={s.topAgencies} nameKey="label" label="Agency" />
        </div>
        <div className="stats-card">
          <SectionTitle>Court (by charge)</SectionTitle>
          <CountTable rows={s.courts} label="Court" />
        </div>
      </div>

      <div className="stats-grid-2">
        <div className="stats-card">
          <SectionTitle>Length of stay (released)</SectionTitle>
          <table className="stats-table">
            <tbody>
              {s.stay.buckets.map(b => (
                <tr key={b.label}><td>{b.label}</td><td className="stats-table-num">{fmtN(b.count)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="stats-card-note">
            Current population: median {s.stay.currentMedianDaysHeld ?? '—'} days held so far,
            longest {s.stay.currentLongestDaysHeld ?? '—'} days.
          </div>
        </div>
        <div className="stats-card">
          <SectionTitle>Bond (current population)</SectionTitle>
          <table className="stats-table">
            <tbody>
              <tr><td>With a bond set</td><td className="stats-table-num">{fmtN(s.bond.withBond)}</td></tr>
              <tr><td>No bond / $0</td><td className="stats-table-num">{fmtN(s.bond.noBond)}</td></tr>
              <tr><td>Median bond</td><td className="stats-table-num">{formatMoney(s.bond.medianBond) || '—'}</td></tr>
              <tr><td>Highest bond</td><td className="stats-table-num">{formatMoney(s.bond.maxBond) || '—'}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="stats-card">
        <SectionTitle>Housing unit (current population)</SectionTitle>
        <CountTable rows={s.housingUnits} label="Unit" />
      </div>
    </div>
  )
}
