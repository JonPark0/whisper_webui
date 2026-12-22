/** @type {import('tailwindcss').Config} */
// Tailwind does layout only. Colour, type and component rules come from
// Palnarium Tools: src/styles/tokens.css and src/styles/tools.css.
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: 'var(--ink)',
      quiet: 'var(--quiet)',
      muted: 'var(--muted)',
      paper: 'var(--paper)',
      line: 'var(--line)',
      wash: 'var(--wash)',
    },
    borderRadius: { none: '0', round: '50%' },
    boxShadow: {},
    extend: {},
  },
  plugins: [],
}
