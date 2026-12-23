/**
 * Shown inside the console shell the moment a page is opened, while the server reads the database.
 * The sidebar stays put, so a click answers at once instead of waiting for the whole page.
 */
export default function AdminLoading() {
  return <div className="admin-loading" role="status" aria-live="polite">
    <span className="admin-visually-hidden">Loading…</span>
    <div className="admin-sk admin-sk-title" aria-hidden="true"/>
    <div className="admin-sk-metrics" aria-hidden="true">
      {[0, 1, 2, 3].map(i => <div key={i} className="admin-sk admin-sk-metric"/>)}
    </div>
    <div className="admin-sk admin-sk-panel" aria-hidden="true"/>
  </div>;
}
