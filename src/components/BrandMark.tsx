import { useId } from 'react';

/** The CueCloud mark: the white cue ball from the phone app's header (apps/mobile/src/style.css, .brand-mark). */
export default function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  const shine = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={shine} cx="32%" cy="28%" r="80%">
          <stop offset="38%" stopColor="#FFFFFF"/>
          <stop offset="62%" stopColor="#E7EAE8"/>
          <stop offset="100%" stopColor="#B9C2BD"/>
        </radialGradient>
      </defs>
      <circle cx="17" cy="17" r="16.5" fill={`url(#${shine})`}/>
      <circle cx="17" cy="17" r="6.5" fill="#141414"/>
      <circle cx="17" cy="17" r="2.2" fill="#38CF65"/>
    </svg>
  );
}

/** The mark and the CueCloud name, with an optional second line (the club's name). */
export function Brand({ sub, size = 32 }: { sub?: string; size?: number }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <BrandMark size={size} className="shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]"/>
      <div className="min-w-0">
        <div className="text-[16px] font-semibold tracking-tight text-textPrimary leading-tight">CueCloud</div>
        {sub !== undefined && <div className="text-[11px] text-textTertiary truncate leading-tight mt-[2px]">{sub}</div>}
      </div>
    </div>
  );
}
