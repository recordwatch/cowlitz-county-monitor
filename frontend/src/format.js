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

// Page-wide look for dates, matching the dateline at the top ("Wednesday,
// December 30, 2026"): the month is spelled out and times are 12-hour with no
// seconds. Read from the digits of the stored string, so nothing shifts by
// time zone. A date with no time shows without one.
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function stampParts(ts) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(ts || '')
  if (!m || +m[2] < 1 || +m[2] > 12) return null
  return { y: +m[1], mo: +m[2], d: +m[3], h: m[4] === undefined ? null : +m[4], mi: m[5] }
}

const clock = p => `${p.h % 12 || 12}:${p.mi} ${p.h >= 12 ? 'PM' : 'AM'}`

/** "2026-10-10T13:10:00" -> "Oct 10, 2026, 1:10 PM" (date only if there is no time). */
export function prettyDateTime(ts) {
  const p = stampParts(ts)
  if (!p) return ts || ''
  const day = `${SHORT_MONTHS[p.mo - 1]} ${p.d}, ${p.y}`
  return p.h === null ? day : `${day}, ${clock(p)}`
}

/** "2026-10-10T13:10:00" -> "Saturday, October 10, 2026, 1:10 PM", for the lede lines. */
export function longDateTime(ts) {
  const p = stampParts(ts)
  if (!p) return ts || ''
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]
  const yy = p.mo < 3 ? p.y - 1 : p.y
  const wd = (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + t[p.mo - 1] + p.d) % 7
  const day = `${WEEKDAYS[wd]}, ${LONG_MONTHS[p.mo - 1]} ${p.d}, ${p.y}`
  return p.h === null ? day : `${day}, ${clock(p)}`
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
