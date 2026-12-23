'use client';
import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { KIND_COLOUR, KIND_LABEL, type Pin } from '@/core/admin-areas';

/**
 * Club pins on OpenStreetMap tiles (Leaflet). Popups are built from DOM nodes, never HTML strings, so a club name cannot inject
 * markup. Clicking the empty map reports the position so an administrator can place a club there.
 */
export default function ClubMap({ pins, onPick }: { pins: Pin[]; onPick?: (lat: number, lng: number) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [hint, setHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(hintTimer.current), []);

  useEffect(() => {
    let map: import('leaflet').Map | undefined;
    let container: HTMLElement | undefined;
    let onWheel: ((event: WheelEvent) => void) | undefined;
    let cancelled = false;
    void import('leaflet').then(L => {
      if (cancelled || !host.current) return;
      // The wheel scrolls the page. It zooms the map only while Ctrl (or Cmd) is held, which is also how a trackpad pinch arrives.
      map = L.map(host.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView([30.4, 69.3], 5);
      const shown = map;
      container = shown.getContainer();
      onWheel = event => {
        if (event.ctrlKey || event.metaKey) { shown.scrollWheelZoom.enable(); return; }
        shown.scrollWheelZoom.disable();
        setHint(true); clearTimeout(hintTimer.current); hintTimer.current = setTimeout(() => setHint(false), 1400);
      };
      container.addEventListener('wheel', onWheel, { capture: true, passive: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
      const bounds: [number, number][] = [];
      for (const pin of pins) {
        const marker = L.circleMarker([pin.lat, pin.lng], { radius: 9, color: '#0a0a0a', weight: 2, fillColor: KIND_COLOUR[pin.kind], fillOpacity: pin.approximate ? 0.6 : 1, dashArray: pin.approximate ? '3' : undefined }).addTo(map);
        marker.bindTooltip(pin.name);
        const body = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = pin.name;
        const meta = document.createElement('div'); meta.textContent = [pin.city, pin.area].filter(Boolean).join(' · ') + ' · ' + KIND_LABEL[pin.kind];
        body.append(title, meta);
        if (pin.approximate) { const note = document.createElement('div'); note.textContent = 'Position is the city centre'; body.append(note); }
        if (pin.href) { const link = document.createElement('a'); link.href = pin.href; link.textContent = 'Open club'; body.append(link); }
        marker.bindPopup(body);
        bounds.push([pin.lat, pin.lng]);
      }
      if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
      map.on('click', event => pick.current?.(event.latlng.lat, event.latlng.lng));
    });
    return () => { cancelled = true; if (container && onWheel) container.removeEventListener('wheel', onWheel, { capture: true }); map?.remove(); };
  }, [pins]);

  return <>
    <div className="admin-map-wrap">
      <div ref={host} className="admin-map" role="region" aria-label="Map of clubs"/>
      {hint && <p className="admin-map-hint" role="status">Hold Ctrl (Cmd on a Mac) and scroll to zoom the map</p>}
    </div>
    <ul className="sr-only">{pins.map(pin => <li key={pin.key}>{pin.name}, {pin.city}{pin.area ? ', ' + pin.area : ''}, {KIND_LABEL[pin.kind]}</li>)}</ul>
  </>;
}
