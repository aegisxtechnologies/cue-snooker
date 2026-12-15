import Link from 'next/link';
import { redirect } from 'next/navigation';
import { checkSuperAdmin } from '@/lib/adminAuth';
import { adminMap } from '@/lib/admin-areas';
import { KIND_LABEL, parseMapQuery, PIN_FILTERS, type PinFilter } from '@/core/admin-areas';
import { rs } from '@/core/admin-overview';
import MapWorkspace from '@/components/admin/MapWorkspace';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'CueCloud · Map' };

const FILTER_LABEL: Record<PinFilter, string> = { all: 'All plans', pro: KIND_LABEL.pro, trial: KIND_LABEL.trial, free: KIND_LABEL.free, at_risk: KIND_LABEL.at_risk };

export default async function AdminMapPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await checkSuperAdmin())) redirect('/login');
  const raw = await searchParams;
  const params = new URLSearchParams(Object.entries(raw).flatMap(([key, value]) => typeof value === 'string' ? [[key, value]] : []));
  const query = parseMapQuery(params);
  let data: Awaited<ReturnType<typeof adminMap>>;
  try { data = await adminMap(query); } catch (error) {
    console.error('[Admin map]', error);
    return <><header className="owner-heading"><div><h1>Map</h1></div></header>
      <section className="owner-card admin-unavailable" role="alert">The map is unavailable. Check the database connection and try again.</section></>;
  }
  const href = (patch: { plan?: PinFilter; city?: string }) => {
    const plan = patch.plan ?? query.filter, city = patch.city ?? query.city, q = new URLSearchParams();
    if (plan !== 'all') q.set('plan', plan);
    if (city) q.set('city', city);
    return '/admin/map' + (q.size ? '?' + q : '');
  };
  return <>
    <header className="owner-heading"><div><h1>Map</h1><p>Where your clubs are</p></div></header>
    <nav className="admin-tabs" aria-label="City">
      <Link href={href({ city: '' })} aria-current={!query.city ? 'page' : undefined}>All cities</Link>
      {data.cities.map(item => <Link key={item.city} href={href({ city: item.city })} aria-current={query.city === item.city ? 'page' : undefined}>{item.city} <span>{item.clubs}</span></Link>)}
    </nav>
    <nav className="admin-tabs" aria-label="Plan">
      {PIN_FILTERS.map(filter => <Link key={filter} href={href({ plan: filter })} aria-current={query.filter === filter ? 'page' : undefined}>{FILTER_LABEL[filter]} <span>{data.counts[filter]}</span></Link>)}
    </nav>
    <div className="admin-grid-wide">
      <section className="owner-card admin-map-card" aria-label="Map">
        <MapWorkspace pins={data.pins} choices={data.clubChoices}/>
      </section>
      <div className="admin-stack">
        <section className="owner-card" aria-labelledby="map-areas"><div className="owner-card-heading"><h2 id="map-areas">{data.chosenCity ? 'Areas in ' + data.chosenCity : 'Areas'}</h2>
          <span>{data.pins.filter(pin => !data.chosenCity || pin.city === data.chosenCity).length} clubs</span></div>
          {data.areas.length ? <ul className="admin-attention">{data.areas.map(area => <li key={area.area}><span><strong>{area.area}</strong><small>{area.clubs} {area.clubs === 1 ? 'club' : 'clubs'} · {area.salesToday === null ? 'n/a' : rs(area.salesToday)} today</small></span></li>)}</ul>
            : <p className="owner-empty">No clubs in this view yet.</p>}
          <p className="admin-more">Open a pin to see the club. Name an area by placing a club with an area.</p></section>
        {data.unplaced.length > 0 && <section className="owner-card" aria-labelledby="map-unplaced"><div className="owner-card-heading"><h2 id="map-unplaced">Not on the map yet</h2><span>{data.unplaced.length}</span></div>
          <ul className="admin-attention">{data.unplaced.map(club => <li key={club.key}><span><strong>{club.name}</strong><small>{club.city || 'No city'} · place it with the form</small></span></li>)}</ul></section>}
      </div>
    </div>
  </>;
}
