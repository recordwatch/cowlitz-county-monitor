// Timestamps are Pacific local strings: "2026-10-10T04:26:29".
// Format them by slicing the string rather than via Date, so the display
// doesn't shift if the viewer is in a different time zone.

export function formatDate(ts) {
  if (!ts) return ''
  const [y, m, d] = ts.slice(0, 10).split('-')
  return `${m}/${d}/${y.slice(2)}`
}

export function formatTime(ts) {
  if (!ts || ts.length < 16) return ''
  let h = parseInt(ts.slice(11, 13), 10)
  const min = ts.slice(14, 16)
  const ampm = h >= 12 ? 'PM' : 'AM'
  h = h % 12 || 12
  return `${h}:${min} ${ampm}`
}

export function formatDateTime(ts) {
  return ts ? `${formatDate(ts)} ${formatTime(ts)}` : ''
}

// "2026-12-09" or a full timestamp -> "Wednesday, December 9", as Mason's
// roster heads each day; the year is added when it isn't this year.
// (A date-only string gets a time so it parses as local midnight, not UTC.)
export function dayHeading(ts) {
  if (!ts) return 'Date unknown'
  const d = new Date(`${ts.slice(0, 10)}T00:00:00`)
  if (isNaN(d)) return ts
  const opts = { weekday: 'long', month: 'long', day: 'numeric' }
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString('en-US', opts)
}

export function formatMoney(n) {
  if (n == null) return null
  return '$' + Number(n).toLocaleString('en-US')
}

export function timeHeld(start, end) {
  if (!start || !end) return null
  const ms = new Date(end) - new Date(start)
  if (!(ms > 0)) return null
  const totalMins = Math.floor(ms / 60000)
  const days = Math.floor(totalMins / 1440)
  const hours = Math.floor((totalMins % 1440) / 60)
  const mins = totalMins % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

export const AGENCY_NAMES = {
  CCSO: "Cowlitz County Sheriff",
  LVPD: 'Longview PD',
  KEPD: 'Kelso PD',
  WDPD: 'Woodland PD',
  CRPD: 'Castle Rock PD',
  CCCD: 'Cowlitz County Corrections',
  WSP:  'Washington State Patrol',
  DOC:  'Dept. of Corrections'
}

export function agencyName(code) {
  return AGENCY_NAMES[code] || code || 'N/A'
}
