import { useState } from 'react'
import { displayName } from '../names'
import { formatDateTime, formatMoney, timeHeld, agencyName } from '../format'

// One person as a ruled row that opens to show details, as on Mason's roster
// page. Same fields as before; only the layout changed.
export default function BookingCard({ entry }) {
  // Details are only built once a row is opened (the Released page is long).
  const [open, setOpen] = useState(false)

  const isReleased = entry.status === 'released'
  const held = isReleased ? timeHeld(entry.bookedAt, entry.releasedAt) : null

  return (
    <details className="inmate-row" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="inmate-name">{displayName(entry.name)}</span>
        <span className="inmate-meta">
          {held && <span className="inmate-held">Held {held}</span>}
          <span className="inmate-time">Booked {formatDateTime(entry.bookedAt)}</span>
          <span className={`tag ${isReleased ? 'tag-released' : 'tag-custody'}`}>
            {isReleased ? 'Released' : 'In Custody'}
          </span>
        </span>
        <svg className="chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6"/></svg>
      </summary>

      {open && <div className="inmate-details">
        <div className="detail-row">
          <span className="detail-label">Inmate</span>
          <span className="detail-value">#{entry.inmateNumber}</span>
        </div>
        {isReleased && entry.releasedAt && (
          <div className="detail-row">
            <span className="detail-label">Released</span>
            <span className="detail-value">
              ~{formatDateTime(entry.releasedAt)}
              {held && <span className="inmate-held"> · Time held: {held}</span>}
            </span>
          </div>
        )}

        <dl className="detail-grid">
          <div><dt className="detail-label">Location</dt><dd className="detail-value">{entry.location || 'N/A'}</dd></div>
          <div><dt className="detail-label">Arresting Agency</dt><dd className="detail-value">{agencyName(entry.arrestingAgency)}</dd></div>
          <div><dt className="detail-label">Bond Total</dt><dd className="detail-value">{formatMoney(entry.bondTotal) || 'None'}</dd></div>
        </dl>

        {entry.charges?.length > 0 && (
          <div className="charges">
            <h4 className="detail-label">Charges ({entry.charges.length})</h4>
            {entry.charges.map((c, i) => (
              <div key={i} className="charge-row">
                <div className="charge-violation">
                  {c.description}
                  {c.disposition && <span className="charge-add-desc"> — {c.disposition}</span>}
                </div>
                {c.court && <div className="charge-sub">{c.court}</div>}
                {(c.bondType || c.bondAmount) && (
                  <div className="charge-sub">
                    Bond: {[c.bondType, formatMoney(c.bondAmount)].filter(Boolean).join(' · ')}
                  </div>
                )}
                {c.arrestingAgency && (
                  <div className="charge-sub">Arrested by: {agencyName(c.arrestingAgency)}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>}
    </details>
  )
}
