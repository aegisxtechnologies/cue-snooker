import { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        page: '#F7F6F2',
        primary: '#FFFFFF',
        secondary: '#F1EFE8',
        textPrimary: '#1A1A1A',
        textSecondary: '#6B6A64',
        textTertiary: '#9C9A92',
        border: '#E0DED8',
        green: '#1D9E75',
        greenLight: '#E1F5EE',
        greenDark: '#085041',
        red: '#E24B4A',
        redLight: '#FCEBEB',
        redDark: '#A32D2D',
        blueLight: '#E6F1FB',
        blue: '#185FA5',
        amberLight: '#FAEEDA',
        amber: '#633806',
        purpleLight: '#EEEDFE',
        purple: '#3C3489',
      },
      fontFamily: {
        sans: ['var(--font-dm-sans)'],
        mono: ['var(--font-jetbrains-mono)'],
      },
      borderRadius: {
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '16px',
      },
      borderWidth: {
        '0.5': '1px',
      },
    },
  },
  plugins: [],
};
export default config;
