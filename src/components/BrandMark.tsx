import { useId } from 'react';

/**
 * The CueCloud logo, the same as the phone app's icon (apps/mobile/android/app/src/main/res/mipmap-*): a green "C" with a white
 * cue ball inside it, on the app's dark tile. The browser tab icon (app/icon.svg) and the iPhone icon (app/apple-icon.tsx) draw the same.
 */
export default function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id + 'tile'} cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#11281A"/>
          <stop offset="100%" stopColor="#0A0A0A"/>
        </radialGradient>
        <radialGradient id={id + 'ball'} cx="38%" cy="32%" r="75%">
          <stop offset="0%" stopColor="#FFFFFF"/>
          <stop offset="55%" stopColor="#F0F2F1"/>
          <stop offset="100%" stopColor="#C9D0CC"/>
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill={`url(#${id}tile)`}/>
      <path d="M45.74 22.59A15.75 15.75 0 1 0 45.74 42.41" fill="none" stroke="#2FCB5E" strokeWidth="4.6" strokeLinecap="round"/>
      <circle cx="37.1" cy="31.8" r="6" fill={`url(#${id}ball)`}/>
    </svg>
  );
}

/** The logo and the CueCloud name, with an optional second line (the club's name). */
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
