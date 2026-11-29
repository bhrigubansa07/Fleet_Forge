/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        fleet: {
          blue: "#1749ED",
          'blue-bright': "#255BF7",
          'blue-dark': "#0F35B5",
          'blue-glow': "rgba(23, 73, 237, 0.35)",
          'blue-subtle': "#EFF4FF",
          black: "#111111",
          'black-dark': "#0A0B0D",
          'black-card': "#16171B",
          'black-border': "rgba(255, 255, 255, 0.09)",
          grey: "#F3F3F3",
          'grey-subtle': "#F8F9FA",
          'grey-border': "rgba(0, 0, 0, 0.07)",
          muted: "#767676",
        }
      },
      fontFamily: {
        serif: ['"Instrument Serif"', '"DM Serif Display"', 'Georgia', 'serif'],
        sans: ['Geist', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Geist Mono"', 'ui-monospace', 'monospace'],
      },
      letterSpacing: {
        'tightest': '-0.035em',
        'editorial': '-0.02em',
      },
      animation: {
        'pulse-subtle': 'pulseSubtle 4s ease-in-out infinite',
        'float-slow': 'floatSlow 6s ease-in-out infinite',
        'float-reverse': 'floatReverse 7s ease-in-out infinite',
      },
      keyframes: {
        pulseSubtle: {
          '0%, 100%': { opacity: '0.8', transform: 'scale(1)' },
          '50%': { opacity: '1', transform: 'scale(1.03)' },
        },
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        floatReverse: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(8px)' },
        }
      }
    },
  },
  plugins: [],
}
