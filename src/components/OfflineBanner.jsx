import { useEffect, useState } from 'react'

// 离线常驻横幅：监听 online / offline 事件，恢复网络后自动消失
export default function OfflineBanner() {
  const [offline, setOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false
  )

  useEffect(() => {
    const goOnline = () => setOffline(false)
    const goOffline = () => setOffline(true)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  if (!offline) return null

  return (
    <div
      role="status"
      className="flex shrink-0 items-center justify-center gap-2 bg-amber-100 px-4 py-1.5 text-[11px] text-amber-800"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      当前无网络连接，AI 功能暂不可用，你仍可以编辑和查看本地经历
    </div>
  )
}
