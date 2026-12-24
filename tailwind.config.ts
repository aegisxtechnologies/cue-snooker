import { Config } from 'tailwindcss';

// The website wears the phone app's look (apps/mobile/src/style.css): near-black surfaces, white text, one green accent.
// The values live in globals.css as RGB channels so Tailwind's opacity shorthand (bg-red/10) keeps working.
const channel = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        page: channel('page'),
        primary: channel('primary'),
        secondary: channel('secondary'),
        textPrimary: channel('text-primary'),
        textSecondary: channel('text-secondary'),
        textTertiary: channel('text-tertiary'),
        border: channel('border'),
        green: channel('green'),
        greenLight: channel('green-light'),
        greenDark: channel('green-dark'),
        red: channel('red'),
        redLight: channel('red-light'),
        redDark: channel('red-dark'),
        blueLight: channel('blue-light'),
        blue: channel('blue'),
        amberLight: channel('amber-light'),
        amber: channel('amber'),
        purpleLight: channel('purple-light'),
        purple: channel('purple'),
        // Text on a white (primary) button and on a coloured button.
        onInk: channel('on-ink'),
        onAccent: channel('on-accent'),
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Roboto', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)'],
      },
      borderRadius: {
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '24px',
      },
      borderWidth: {
        '0.5': '1px',
      },
    },
  },
  plugins: [],
};
export default config;
