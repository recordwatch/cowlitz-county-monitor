import { formatDateTime } from '../format'

// The in-custody count and last scrape time, as the lede sentence under the
// masthead (same place Mason's roster page puts its lede).
export default function StatBar({ status }) {
  return (
    <p className="serif">
      {status.inCustody} people in custody now.
      <span className="lede-sub">Last updated {formatDateTime(status.lastUpdated)}</span>
    </p>
  )
}
