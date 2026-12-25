import { ImageResponse } from 'next/og';

// The home-screen icon when the website is added to an iPhone or iPad. iOS does not use SVG icons, so the phone app's icon (the same
// drawing as app/icon.svg and components/BrandMark.tsx) is drawn here as a PNG. iOS rounds the corners itself, so the tile is square.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs>
<radialGradient id="t" cx="50%" cy="45%" r="70%"><stop offset="0%" stop-color="#11281A"/><stop offset="100%" stop-color="#0A0A0A"/></radialGradient>
<radialGradient id="b" cx="38%" cy="32%" r="75%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="55%" stop-color="#F0F2F1"/><stop offset="100%" stop-color="#C9D0CC"/></radialGradient>
</defs>
<rect width="64" height="64" fill="url(#t)"/>
<path d="M45.74 22.59A15.75 15.75 0 1 0 45.74 42.41" fill="none" stroke="#2FCB5E" stroke-width="4.6" stroke-linecap="round"/>
<circle cx="37.1" cy="31.8" r="6" fill="url(#b)"/>
</svg>`;

export default function AppleIcon() {
  return new ImageResponse(
    (
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" width={180} height={180} src={'data:image/svg+xml;utf8,' + encodeURIComponent(LOGO)} />
    ),
    size,
  );
}
