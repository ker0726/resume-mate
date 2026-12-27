// 演示模式下的 AI 预置返回：不发真实请求，延迟 800ms 模拟网络感
import { ERR } from '../errors.js'
import { DEMO_RESULT } from '../demoData.js'

const DELAY = 800
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// fail 为 true 时模拟网络错误，用于演示异常场景
export async function mockDiagnose({ fail = false } = {}) {
  await wait(DELAY)
  if (fail) {
    const error = new Error('网络连接失败，请检查网络后重试')
    error.code = ERR.NETWORK
    throw error
  }
  return {
    result: DEMO_RESULT,
    resume_id: 'demo',
    fallback: false
  }
}
