import { ImageResponse } from 'next/og';

// The home-screen icon when the website is added to an iPhone or iPad. iOS does not use SVG icons, so this one is drawn as a PNG.
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0A0A0A' }}>
        <div style={{ width: 136, height: 136, borderRadius: 68, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(circle at 32% 28%, #FFFFFF 38%, #E7EAE8 62%, #B9C2BD 100%)' }}>
          <div style={{ width: 54, height: 54, borderRadius: 27, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#141414' }}>
            <div style={{ width: 18, height: 18, borderRadius: 9, background: '#38CF65' }}/>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
