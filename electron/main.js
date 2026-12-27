// 桌面端入口：先在本机拉起内置后端服务，窗口直接加载它
// 数据（数据库、上传文件、配置）统一放在系统用户目录，卸载重装不丢
import { app, BrowserWindow, Menu, dialog, shell } from 'electron'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

const APP_TITLE = 'ResumeMate'
let mainWindow = null
let serverPort = 0

// 让系统任务栏、通知归类到这个应用
app.setAppUserModelId('com.resumemate.desktop')

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

// 浏览器把 localStorage 按「源」隔离，源里含端口，
// 端口每次都变的话本地数据模块等于每次换一个空抽屉，所以优先用固定端口
const PREFERRED_PORT = 45871

const isPortAvailable = (port) =>
  new Promise((resolve) => {
    const server = net.createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
  })

const pickPort = async () => {
  if (await isPortAvailable(PREFERRED_PORT)) return PREFERRED_PORT
  // 端口被别的程序占用时退到随机端口，界面照常可用，只是本地模块存储不连续
  console.warn(`[desktop] 端口 ${PREFERRED_PORT} 被占用，改用随机端口`)
  return getFreePort()
}

const waitForServer = async (timeoutMs = 30000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${serverPort}/api/health`)
      if (res.ok) return true
    } catch {
      // 服务还没起来，继续等
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return false
}

async function startLocalServer() {
  const userData = app.getPath('userData')
  const dataDir = path.join(userData, 'data')
  fs.mkdirSync(dataDir, { recursive: true })

  // 指定数据目录与配置文件位置，避免写入安装目录（Program Files 只读）
  process.env.RM_DATA_DIR = dataDir
  process.env.RM_ENV_FILE = path.join(userData, '.env')
  process.env.RM_DESKTOP = '1'
  process.env.NODE_ENV = app.isPackaged ? 'production' : 'development'

  serverPort = await pickPort()
  process.env.PORT = String(serverPort)

  await import(new URL('../server/index.js', import.meta.url).href)
  return waitForServer()
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    title: APP_TITLE,
    backgroundColor: '#FFFBF2',
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow.show())

  const isLocalUrl = (url) => url.startsWith(`http://127.0.0.1:${serverPort}`)
  const session = mainWindow.webContents.session

  // 下载：交给系统「另存为」对话框，保存完在资源管理器里定位文件
  session.on('will-download', (event, item) => {
    try {
      item.setSaveDialogOptions({
        title: '保存文件',
        defaultPath: path.join(app.getPath('downloads'), item.getFilename()),
        buttonLabel: '保存'
      })
    } catch (e) {
      console.warn('[desktop] 设置下载对话框失败', e.message)
    }
    item.once('done', (_e, state) => {
      if (state === 'completed') shell.showItemInFolder(item.getSavePath())
    })
  })

  // 简历导出的下载地址是接口链接，不能再开一个空白窗口把 JSON 显示出来，直接走下载
  const startDownload = (url) => {
    try {
      session.downloadURL(url)
    } catch (e) {
      console.warn('[desktop] 触发下载失败', e.message)
    }
  }

  // 外部链接交给系统浏览器；本地接口的文件链接改走下载
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isLocalUrl(url)) {
      startDownload(url)
      return { action: 'deny' }
    }
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isLocalUrl(url)) {
      if (/\/api\/.+\/file(\?|$)/.test(url)) {
        event.preventDefault()
        startDownload(url)
      }
      return
    }
    event.preventDefault()
    if (/^https?:/i.test(url)) shell.openExternal(url)
  })

  mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`)
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function buildMenu() {
  const isDev = !app.isPackaged
  const template = [
    {
      label: '文件',
      submenu: [{ role: 'quit', label: '退出' }]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
        ...(isDev ? [{ role: 'toggleDevTools', label: '开发者工具' }] : [])
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '数据目录',
          click: () => shell.openPath(app.getPath('userData'))
        },
        {
          label: '关于 ResumeMate',
          click: () =>
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于 ResumeMate',
              message: `ResumeMate ${app.getVersion()}`,
              detail: `本地数据目录：${app.getPath('userData')}\n所有数据都存在这台电脑上，不会上传。`
            })
        }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// 只允许开一个实例，重复启动时聚焦已有窗口
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    buildMenu()
    try {
      const ready = await startLocalServer()
      if (!ready) throw new Error('内置服务启动超时')
      createWindow()
    } catch (err) {
      // 打包后日志窗口看不到，把启动失败原因写到用户目录，方便排查
      let logPath = ''
      try {
        logPath = path.join(app.getPath('userData'), 'startup-error.log')
        fs.writeFileSync(
          logPath,
          `[${new Date().toISOString()}] ${err?.stack || err?.message || err}\n`
        )
      } catch {
        logPath = ''
      }
      dialog.showErrorBox(
        'ResumeMate 启动失败',
        `${err?.message || err}\n\n请尝试重新安装，或把上面的信息反馈给开发者。${
          logPath ? `\n错误日志：${logPath}` : ''
        }`
      )
      app.quit()
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
