import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route } from 'react-router-dom'
import Header from './components/Header'
import ContactFooter from './components/ContactFooter'
import StatBar from './components/StatBar'
import BookingCard from './components/BookingCard'
import HistoryLog from './components/HistoryLog'
import Stats from './components/Stats'
import { dayHeading } from './format'

// All pages read the same static JSON files that the scraper commits.
function useData() {
  const [data, setData] = useState({ log: null, status: null })
  useEffect(() => {
    Promise.all([
      fetch('./data/change_log.json').then(r => r.json()),
      fetch('./data/status.json').then(r => r.json())
    ]).then(([log, status]) => setData({ log, status }))
  }, [])
  return data
}

// The lede under the masthead: the in-custody sentence, a page title where
// the page has one, and the name search (Mason's roster page layout).
function Page({ status, title, search, setSearch, children }) {
  return (
    <>
      <section className="lede" aria-label={title || 'Search'}>
        {title
          ? <p className="serif">{title.text}{title.sub && <span className="lede-sub">{title.sub}</span>}</p>
          : status && <StatBar status={status} />}
        {setSearch && (
          <>
            <label className="sr-only" htmlFor="name-search">Search by name</label>
            <input
              id="name-search"
              type="search"
              placeholder="Search by name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="search-input"
            />
          </>
        )}
      </section>
      {children}
    </>
  )
}

function BookingList({ entries, groupBy, showCount = true }) {
  if (entries.length === 0) return <div className="empty">No records match your search.</div>

  const groups = []
  let current = null
  for (const e of entries) {
    const label = dayHeading(e[groupBy])
    if (!current || current.label !== label) {
      current = { label, entries: [] }
      groups.push(current)
    }
    current.entries.push(e)
  }

  return (
    <div className="log">
      {showCount && <div className="log-count">{entries.length} record{entries.length !== 1 ? 's' : ''}</div>}
      {groups.map(g => (
        <section key={g.label}>
          <h2 className="date-label serif">{g.label}</h2>
          {g.entries.map(e => <BookingCard key={e.id} entry={e} />)}
        </section>
      ))}
    </div>
  )
}

// field: which timestamp to sort and group by (bookedAt or releasedAt).
function FilteredPage({ log, info, status, field }) {
  const [search, setSearch] = useState('')
  if (!log) return <Page status={info}><div className="loading">Loading records...</div></Page>

  const q = search.toLowerCase()
  const entries = log
    .filter(e => e.status === status && e.name.toLowerCase().includes(q))
    .sort((a, b) => (b[field] || '').localeCompare(a[field] || ''))

  return (
    <Page status={info} search={search} setSearch={setSearch}>
      {/* The lede already says how many are in custody, so the count shows there only while searching. */}
      <BookingList entries={entries} groupBy={field} showCount={status !== 'in_custody' || search.trim() !== ''} />
    </Page>
  )
}

function HistoryPage({ log }) {
  const [search, setSearch] = useState('')
  return (
    <Page
      title={{ text: 'Booked and Released Log', sub: "Every booking and release we've recorded, newest first" }}
      search={search} setSearch={setSearch}
    >
      {log ? <HistoryLog entries={log} search={search} /> : <div className="loading">Loading records...</div>}
    </Page>
  )
}

export default function App() {
  const { log, status } = useData()
  return (
    <HashRouter>
      <div className="app">
        <Header />
        <Routes>
          <Route path="/" element={<FilteredPage log={log} info={status} status="in_custody" field="bookedAt" />} />
          <Route path="/released" element={<FilteredPage log={log} info={status} status="released" field="releasedAt" />} />
          <Route path="/history" element={<HistoryPage log={log} />} />
          <Route path="/stats" element={<Stats />} />
        </Routes>
        <ContactFooter />
      </div>
    </HashRouter>
  )
}
