import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        border: 'hsl(248 35% 91%)',
        background: 'hsl(248 50% 97%)',
        foreground: 'hsl(252 50% 15%)',
        muted: {
          DEFAULT: 'hsl(248 40% 95%)',
          foreground: 'hsl(250 18% 46%)',
        },
        primary: {
          DEFAULT: 'hsl(256 72% 52%)',
          foreground: 'hsl(0 0% 100%)',
        },
        destructive: {
          DEFAULT: 'hsl(350 78% 52%)',
          foreground: 'hsl(0 0% 100%)',
        },
        obsidian: {
          900: '#171133',
          800: '#1E1642',
          700: '#291E59',
        },
        lavender: {
          50: '#F8F7FC',
          100: '#F2F0FA',
          200: '#E6E3F6',
          300: '#D4CEF0',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 4px 20px -4px rgba(30, 22, 66, 0.06), 0 1px 4px -1px rgba(30, 22, 66, 0.03)',
        glow: '0 8px 24px -6px rgba(91, 45, 224, 0.35)',
      },
    },
  },
  plugins: [],
};

export default config;
