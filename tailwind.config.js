/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#E4573D',
          dark: '#C9432E',
          light: '#FBE7E0'
        },
        cream: '#FFFDF5',
        blush: '#F8DEDF',
        mint: '#DCEEE1',
        butter: '#FBF2C9'
      },
      fontFamily: {
        sans: [
          'ui-rounded',
          '"Nunito"',
          '"PingFang SC"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif'
        ]
      }
    }
  },
  plugins: []
}
