import defaultColors from 'tailwindcss/colors';

/**
 * EDUCO LMS design tokens.
 *
 * The palette is derived from the EDUCO logo (deep navy + signal red).
 * - `blue` is remapped to a calmer, brand-tuned navy-blue scale so every existing
 *   `bg-blue-600` / `text-blue-700` in the codebase renders in brand colour.
 * - `indigo` is pulled close to `blue` so legacy blue→indigo gradients read as a
 *   single, quiet tone instead of a rainbow.
 * - `gray` maps to the cool `slate` scale so neutrals harmonise with the navy.
 * - Semantic colours (emerald = success, amber = warning, rose/red = danger) stay
 *   Tailwind defaults so their meaning is preserved.
 */
const brandBlue = {
  50: '#F1F5FC',
  100: '#E2EAF8',
  200: '#C5D5F0',
  300: '#9CB8E4',
  400: '#6D95D4',
  500: '#4877C4',
  600: '#2F5EB0',
  700: '#264C91',
  800: '#213F76',
  900: '#1D3562',
  950: '#132240',
};

const brandIndigo = {
  50: '#F2F4FD',
  100: '#E4E8FA',
  200: '#CAD1F4',
  300: '#A6B0EA',
  400: '#7F8ADB',
  500: '#626BCB',
  600: '#4C55B6',
  700: '#3F4795',
  800: '#353C79',
  900: '#2F3463',
  950: '#1D203B',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        xs: '420px',
        '3xl': '1800px',
      },
      colors: {
        gray: defaultColors.slate,
        blue: brandBlue,
        indigo: brandIndigo,
        brand: {
          navy: '#1D3F7A',
          'navy-light': '#2F5EB0',
          'navy-dark': '#122A55',
          red: '#E3303C',
          'red-light': '#EF5A64',
          'red-dark': '#C32330',
        },
        surface: {
          light: '#F3F5F9',
          'light-card': '#FFFFFF',
          'light-muted': '#F7F8FB',
          dark: '#0B1220',
          'dark-secondary': '#111A2C',
          'dark-tertiary': '#18233A',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(15, 23, 42, 0.05)',
        '2xs': '0 1px 1px 0 rgba(15, 23, 42, 0.04)',
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.05)',
        'card-hover': '0 10px 24px -12px rgba(15, 23, 42, 0.18), 0 2px 6px -2px rgba(15, 23, 42, 0.06)',
        dropdown: '0 16px 40px -12px rgba(15, 23, 42, 0.22), 0 4px 10px -4px rgba(15, 23, 42, 0.08)',
        focus: '0 0 0 3px rgba(47, 94, 176, 0.25)',
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1rem',
        '3xl': '1.25rem',
      },
      transitionTimingFunction: {
        'out-expo': 'cubic-bezier(0.16, 1, 0.3, 1)',
        spring: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out both',
        'slide-up': 'slideUp 0.32s cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-down': 'slideDown 0.24s cubic-bezier(0.16, 1, 0.3, 1) both',
        'spin-slow': 'spin 2s linear infinite',
        'pop-in': 'popIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) both',
        shimmer: 'shimmer 1.6s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'translateY(-4px) scale(0.97)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
      },
    },
  },
  plugins: [],
};
