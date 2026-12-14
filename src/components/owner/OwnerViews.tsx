import Link from 'next/link';
import { IconBrandWhatsapp, IconCalendar, IconChevronLeft, IconChevronRight, IconDownload } from '@tabler/icons-react';
import { clubTimeZone, dayStart } from '@/core/accounting';
import { ownerPageSize, type OwnerReport } from '@/core/owner-report';
import { agoLabel } from '@/core/sync-view';
import OwnerFilters from './OwnerFilters';

export const rupees = (value: number) => 'Rs ' + value.toLocaleString('en-PK', { maximumFractionDigits: 2 });
export const number = (value: number) => value.toLocaleString('en-PK', { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const displayTime = (value: string) => dateTime.format(new Date(value));
const shortDay = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, weekday: 'short' });
const shortDate = new Intl.DateTimeFormat('en-GB', { timeZone: clubTimeZone, day: 'numeric', month: 'short' });
const latest = (values: (string | null)[]) => values.filter((value): value is string => !!value).sort().at(-1);
const count = (value: number, word: string) => number(value) + ' ' + word + (value === 1 ? '' : 's');

type ViewData = { report: OwnerReport; clubs: { id: string; name: string }[]; club: string };
type Metric = { label: string; value: string; detail: string; accent?: 'amber' | 'green' };

function Metrics({ values }: { values: Metric[] }) {
  return <dl className="owner-metrics">{values.map(item => <div className="owner-card owner-metric" key={item.label}>
    <dt>{item.label}</dt><dd className={item.accent ? 'owner-' + item.accent : undefined}>{item.value}</dd><dd>{item.detail}</dd>
  </div>)}</dl>;
}

function SalesChart({ report }: { report: OwnerReport }) {
  const { series, bucketDays } = report;
  const high = Math.max(1, ...series.map(row => row.sales));
  const low = Math.min(0, ...series.map(row => row.sales));
  const left = 58, top = 14, width = 570, height = 194;
  const band = width / series.length, bar = Math.min(46, band * 0.62);
  const y = (value: number) => top + (high - value) / (high - low) * height;
  const labelEvery = Math.ceil(series.length / 8);
  const caption = bucketDays === 1 ? 'Sales by day' : 'Sales by week';
  return <section className="owner-card owner-chart" aria-labelledby="owner-chart-title">
    <div className="owner-card-heading"><h2 id="owner-chart-title">{caption} <span>(Rs)</span></h2>
      <span>{count(report.clubTotals.length, 'club')}</span></div>
    {!series.some(row => row.sales) ? <p className="owner-chart-empty">No sales in this period.</p> :
      <svg viewBox="0 0 646 250" role="img" aria-label={caption + '. Net sales ' + rupees(report.sales)} className="owner-sales">
        {[0, 1, 2, 3, 4].map(i => {
          const value = low + (high - low) * i / 4;
          const ordinate = y(value);
          return <g key={i}><line x1={left} y1={ordinate} x2={left + width} y2={ordinate}/>
            <text x={left - 8} y={ordinate + 4} textAnchor="end">{Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}</text>
          </g>;
        })}
        {series.map((row, i) => {
          const x = left + i * band + band / 2;
          const label = series.length <= 7 && bucketDays === 1 ? shortDay.format(dayStart(row.date)) : shortDate.format(dayStart(row.date));
          return <g key={row.date}>
            <rect x={x - bar / 2} y={Math.min(y(0), y(row.sales))} width={bar} height={Math.max(0, Math.abs(y(0) - y(row.sales)))}
              rx={3} className={row.sales < 0 ? 'owner-bar-negative' : row.sales === high ? 'owner-bar-peak' : undefined}>
              <title>{`${row.date}${row.last !== row.date ? ' to ' + row.last : ''}: ${rupees(row.sales)}`}</title>
            </rect>
            {i % labelEvery === 0 && <text x={x} y={234} textAnchor="middle">{label}</text>}
          </g>;
        })}
      </svg>}
  </section>;
}

export function OwnerOverview({ report, clubs, club, now }: ViewData & { now: number }) {
  const last = latest(report.clubTotals.map(row => row.lastSync));
  const backup = latest(report.clubTotals.map(row => row.lastBackup));
  const online = report.clubTotals.filter(row => row.online).length;
  const change = report.priorSales > 0 ? Math.round((report.sales / report.priorSales - 1) * 100) : null;
  const elapsedDays = Math.max(1, Math.ceil((Math.min(report.range.end, now + 1) - report.range.start) / 86_400_000));
  return <>
    <header className="owner-heading"><div><h1>Overview</h1><p>{last ? 'Device checked in ' + agoLabel(last, now) : 'Waiting for first sync'}</p></div>
      <OwnerFilters action="/overview" clubs={clubs} club={club} range={report.range}/>
    </header>
    <p className="owner-date"><IconCalendar size={17} aria-hidden="true"/>{report.range.label} <span>· Karachi time</span></p>
    <Metrics values={[
      { label: 'Net sales', value: rupees(report.sales), detail: change === null ? 'Selected period' : (change > 0 ? '+' : '') + change + '% vs previous period' },
      { label: 'Games', value: number(report.games), detail: number(report.games / elapsedDays) + ' per day' },
      { label: 'Unpaid', value: rupees(report.due), detail: count(report.unpaidBills, 'bill'), accent: 'amber' },
      { label: 'Tables running now', value: report.running + ' of ' + report.tables, detail: count(online, 'club') + ' online', accent: 'green' },
    ]}/>
    <div className="owner-overview-grid">
      <SalesChart report={report}/>
      <section className="owner-card owner-club-summary">
        <div className="owner-card-heading"><h2>By club</h2></div>
        <table className="owner-table"><thead><tr><th scope="col">Club</th><th scope="col" className="owner-align-end">Sales</th></tr></thead>
          <tbody>{report.clubTotals.map(row => <tr key={row.id}><td><Link href={'/overview?' + filtersQuery(row.id, report).toString()}>
            <span className={'owner-dot' + (row.online ? ' is-online' : '')} role="img" aria-label={row.online ? 'Online' : 'Offline'}/>{row.name}
          </Link></td><td className="owner-align-end">{rupees(row.sales)}</td></tr>)}</tbody>
        </table>
        {!report.clubTotals.length && <p className="owner-empty">Connect a club in the CueCloud app to see its sales here.</p>}
        <p className="owner-backup-line">{backup ? 'Last backup ' + displayTime(backup) : 'No cloud backups yet'}</p>
      </section>
    </div>
  </>;
}

function filtersQuery(club: string, report: OwnerReport) {
  const query = new URLSearchParams({ club, period: report.range.period });
  if (report.range.period === 'custom') {
    query.set('from', report.range.first);
    query.set('to', report.range.last);
  }
  return query;
}

export function OwnerReports({ report, clubs, club, requestedPage }: ViewData & { requestedPage: number }) {
  const pages = Math.max(1, Math.ceil(report.bills.length / ownerPageSize));
  const page = Math.min(pages, Math.max(1, requestedPage));
  const rows = report.bills.slice((page - 1) * ownerPageSize, page * ownerPageSize);
  const filters = filtersQuery(club, report);
  const pageLink = (value: number) => '/overview/reports?' + new URLSearchParams({ ...Object.fromEntries(filters), page: String(value) });
  const share = [
    '*CueCloud: ' + (clubs.find(row => row.id === club)?.name ?? 'All clubs') + '*', report.range.label,
    'Net sales: ' + rupees(report.sales), 'Net cash: ' + rupees(report.cash), 'Unpaid: ' + rupees(report.due), 'Refunds: ' + rupees(report.refunded), 'Games: ' + number(report.games),
  ].join('\n');
  return <>
    <header className="owner-heading"><div><h1>Reports</h1><p>Every bill, with who logged it</p></div>
      <OwnerFilters action="/overview/reports" clubs={clubs} club={club} range={report.range}/>
    </header>
    <div className="owner-toolbar">
      <p className="owner-date"><IconCalendar size={17} aria-hidden="true"/>{report.range.label} <span>· Karachi time</span></p>
      <div className="owner-actions">
        <a className="owner-button" href={'/api/owner/reports.csv?' + filters}><IconDownload size={18} aria-hidden="true"/>Export CSV</a>
        <a className="owner-button owner-primary" href={'https://wa.me/?text=' + encodeURIComponent(share)} target="_blank" rel="noopener noreferrer">
          <IconBrandWhatsapp size={18} aria-hidden="true"/>Share on WhatsApp</a>
      </div>
    </div>
    <Metrics values={[
      { label: 'Net sales', value: rupees(report.sales), detail: 'Sales activity in period' },
      { label: 'Net cash', value: rupees(report.cash), detail: 'Collected less refunds' },
      { label: 'Unpaid', value: rupees(report.due), detail: count(report.unpaidBills, 'bill') + ' at period end', accent: 'amber' },
      { label: 'Refunds', value: rupees(report.refunded), detail: count(report.refunds, 'refund') },
    ]}/>
    <section className="owner-card owner-report-card" aria-label="Bills">
      <div className="owner-table-scroll" role="region" tabIndex={0} aria-label="Bills table">
        <table className="owner-table owner-bills">
          <thead><tr>{['When', 'Club', 'Table and game', 'Logged by', 'Amount', 'Status'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.clubId + ':' + row.id}>
            <td><time dateTime={row.timestamp}>{displayTime(row.timestamp)}</time></td><td>{row.clubName}</td>
            <td>{row.table} · {row.game}</td><td>{row.actor || 'Unattributed'}</td><td>{rupees(row.sales)}</td>
            <td><span className={'owner-status ' + (row.status === 'Paid' ? 'owner-status-good' : row.due && !row.refunded ? 'owner-status-due' : '')}>{row.status}</span></td>
          </tr>)}</tbody>
        </table>
      </div>
      {!rows.length && <p className="owner-empty">No bills were logged in this period.</p>}
      {pages > 1 && <nav className="owner-pagination" aria-label="Bills pages">
        {page > 1 && <Link className="owner-button" href={pageLink(page - 1)}><IconChevronLeft size={16} aria-hidden="true"/>Previous</Link>}
        <span>Page {page} of {pages}</span>
        {page < pages && <Link className="owner-button" href={pageLink(page + 1)}>Next<IconChevronRight size={16} aria-hidden="true"/></Link>}
      </nav>}
    </section>
    <p className="owner-note">Totals include payments and adjustments made in the selected period. Bills are listed by the date they were logged.</p>
  </>;
}

export function OwnerInputError({ variant, message }: { variant: 'Overview' | 'Reports'; message: string }) {
  return <><header className="owner-heading"><h1>{variant}</h1></header>
    <div className="owner-card owner-empty"><p>{message}</p>
      <Link className="owner-button" href={variant === 'Overview' ? '/overview' : '/overview/reports'}>Reset filters</Link>
    </div></>;
}
