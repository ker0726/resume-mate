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
        // 界面正文：优先思源黑体系（Noto Sans SC），逐级回退到系统黑体
        sans: [
          '"Noto Sans SC"',
          '"HarmonyOS Sans SC"',
          '"MiSans"',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          'system-ui',
          'sans-serif'
        ],
        // 展示标题：思源宋体系，笔画端有衬角，适合做有质感的主标题
        serif: [
          '"Noto Serif SC"',
          '"Source Han Serif SC"',
          '"Songti SC"',
          '"SimSun"',
          'serif'
        ]
      }
    }
  },
  plugins: []
}
