/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  // Hover nur, wo es ihn gibt – auf dem Handy bliebe er nach dem Antippen hängen.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        'pokemon-blue': '#3B4CCA',
        'pokemon-yellow': '#FFDE00',
        'pokemon-red': '#FF0000',
        'pokemon-light-blue': '#B3A125'
      }
    },
  },
  plugins: [],
}