import { Chevron, Icon } from '../Settings';

const NEXT: { title: string; sub: string; icon: React.ReactNode }[] = [
  { title: 'Add your staff', sub: 'Managers and staff get their own sign-ins', icon: <><circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 20a7 7 0 0 0-3-5.7"/></> },
  { title: 'Add another phone', sub: 'Use the same club on a tablet or second phone', icon: <><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></> },
  { title: 'Add another club', sub: 'Copy tables and rates to save time', icon: <><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 8h2M14 8h2M8 12h2M14 12h2"/></> },
  { title: 'Turn on the daily summary', sub: 'Totals on WhatsApp every night', icon: <><path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 9c0 3 3 6 6 6l1.5-1.5-2-1-1 .8c-1-.4-2-1.4-2.4-2.4l.8-1-1-2z"/></> },
];

export default function ProWelcome({ clubName, onDone, onDevices, onStaff, onSummary }: {
  clubName: string; onDone: () => void; onDevices?: () => void; onStaff?: () => void; onSummary?: () => void;
}) {
  return <div className="pro-welcome pg" role="region" aria-label="Welcome to Pro">
    <div className="pro-welcome-top">
      <span className="pro-check"><Icon size={44} color="#0A0A0A"><path d="M5 12l5 5 9-10"/></Icon></span>
      <h1>You’re on Pro</h1>
      <div className="pg-meta">{clubName} is now on CueCloud Pro. Choose what to set up first.</div>
    </div>
    <div className="set-list pro-next">
      {onDevices && <button className="set-row" onClick={onDevices}><Icon color="#2FCB5E"><path d="M7 18a5 5 0 0 1-.5-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></Icon><span className="set-row-t"><span>Devices and sync</span><small>Connect this phone or add another device</small></span><Chevron/></button>}
      {NEXT.filter(row => row.title !== 'Add another phone' || !onDevices).map(row => {
        const action = row.title === 'Add your staff' ? onStaff : row.title === 'Turn on the daily summary' ? onSummary : undefined;
        return action ? <button key={row.title} className="set-row" onClick={action}>
        <Icon color="#2FCB5E">{row.icon}</Icon><span className="set-row-t"><span>{row.title}</span><small>{row.sub}</small></span><Chevron/>
      </button> : <div key={row.title} className="set-row static pro-dim" aria-disabled="true">
        <Icon color="#2FCB5E">{row.icon}</Icon>
        <span className="set-row-t"><span>{row.title}</span><small>{row.sub}</small></span>
        <small className="pro-soon">Coming soon</small><Chevron/>
      </div>; })}
    </div>
    <div className="set-savebar"><button className="cc-primary" onClick={onDone}>Done</button></div>
  </div>;
}
