import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '../api.js'
import { showError, showSuccess } from './Toast.js'

// AI 视频实时面试：摄像头预览 + 语音转写 + 面部指标
// 画面只在本地处理，不上传视频，只把文字和统计指标提交给后端

const SPEECH_LANG = 'zh-CN'
const VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs'
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

const PAUSE_GAP = 1500 // 两段最终转写之间空档超过 1.5 秒，记一次停顿
const DETECT_INTERVAL = 250 // 面部检测间隔
const BLINK_ON = 0.5 // 眨眼 blendshape 阈值
const SMILE_ON = 0.3 // 微笑判定阈值
const JITTER_UNIT = 0.12 // 相邻帧头部角度抖动（弧度）达到该值时，稳定度记 0

const ZERO_LIVE = {
  pace: 0,
  pauses: 0,
  faceRate: 0,
  blinkPerMin: 0,
  smileRatio: 0,
  browTension: 0,
  headSteady: 0
}

const STATUS_TEXT = {
  idle: '待检测',
  loading: '检测中',
  ok: '正常',
  fail: '不可用',
  unavailable: '不可用'
}

const STATUS_TONE = {
  idle: 'text-stone-400',
  loading: 'text-stone-500',
  ok: 'text-emerald-600',
  fail: 'text-amber-600',
  unavailable: 'text-stone-400'
}

// 单题采集用的累加器
const createStats = () => ({
  frames: 0, // 总检测帧数
  faceFrames: 0, // 检测到人脸的帧数
  blinks: 0, // 眨眼上升沿次数
  blinkPrev: false, // 上一帧是否闭眼
  smileFrames: 0, // 微笑帧数
  browSum: 0, // 眉部紧张累加
  browCount: 0,
  jitterSum: 0, // 头部抖动累加（弧度）
  jitterCount: 0,
  prevYaw: null,
  prevPitch: null,
  pauses: 0, // 停顿次数
  lastFinalAt: 0 // 上一次拿到最终转写的时间戳
})

const createRecord = () => ({
  durationSec: 0,
  speech: false,
  wordCount: 0,
  pauses: 0,
  face: false,
  faceRate: 0,
  blinkPerMin: 0,
  smileRatio: 0,
  browTension: 0,
  headSteady: 0
})

// 面部结果里按名称取 blendshape 分值，取不到按 0 处理
const blendValue = (categories, name) => {
  const hit = categories.find((item) => item && item.categoryName === name)
  return hit && typeof hit.score === 'number' ? hit.score : 0
}

// 从 4x4 面部变换矩阵的第二、三列估算 yaw / pitch（弧度），用于衡量头部稳定性
const readHeadAngles = (matrix) => {
  const data = matrix && matrix.data
  if (!data || data.length < 12) return null
  const x = data[8]
  const y = data[9]
  const z = data[10]
  const yaw = Math.atan2(x, z)
  const pitch = Math.atan2(y, Math.sqrt(x * x + z * z))
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return null
  return { yaw, pitch }
}

// 去空格后的字符数，中文场景下近似等于字数
const countWords = (text) => String(text || '').replace(/\s/g, '').length
const round2 = (value) => Math.round(value * 100) / 100
const clamp01 = (value) => Math.max(0, Math.min(1, value))

const formatClock = (seconds) => {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const mm = String(Math.floor(safe / 60)).padStart(2, '0')
  const ss = String(safe % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

const asArray = (value) => (Array.isArray(value) ? value : [])

// 只接受字符串，避免后端返回对象时 React 渲染直接报错
const asText = (value) => (typeof value === 'string' ? value : '')

// 后端返回的分数可能是数字也可能是字符串，取不到就返回 null 交给界面显示占位
const asScore = (value) => {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value)
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return Math.round(parsed)
  }
  return null
}

export default function VideoInterview({ topic, demo, onClose, onSaved }) {
  const [phase, setPhase] = useState('ready')
  const [questions, setQuestions] = useState([])
  const [answers, setAnswers] = useState([])
  const [records, setRecords] = useState([])
  const [current, setCurrent] = useState(0)
  const [interviewId, setInterviewId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [starting, setStarting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const [check, setCheck] = useState({ camera: 'idle', mic: 'idle', face: 'idle' })
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [live, setLive] = useState(ZERO_LIVE)
  const [speechIssue, setSpeechIssue] = useState('')
  const [speechSupported] = useState(
    () => typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  )

  const videoRef = useRef(null)
  const answerBoxRef = useRef(null)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const recognitionRef = useRef(null)
  const faceTimerRef = useRef(null)
  const liveTimerRef = useRef(null)
  const mountedRef = useRef(true)

  const currentRef = useRef(0)
  const recordingRef = useRef(false)
  const startedAtRef = useRef(0)
  const finalRef = useRef('') // 当前题已确定的转写文本
  const interimRef = useRef('') // 当前题的临时转写文本
  const answersRef = useRef([])
  const recordsRef = useRef([])
  const statsRef = useRef(createStats())
  const faceStatusRef = useRef('idle')
  const speechActiveRef = useRef(false) // 语音识别是否真的跑起来了

  // 作答文本统一走 answerRef + state，保证定时器与识别回调读到的是最新值
  const writeAnswerText = (value) => {
    const index = currentRef.current
    const next = [...answersRef.current]
    next[index] = value
    answersRef.current = next
    setAnswers(next)
  }

  const handleAnswerEdit = (index, value) => {
    const next = [...answersRef.current]
    next[index] = value
    answersRef.current = next
    setAnswers(next)
    // 正在收音时手动改文字：后续转写接在这段文字后面，不再重复已识别的部分
    if (index === currentRef.current && recordingRef.current) {
      finalRef.current = value
      interimRef.current = ''
    }
  }

  const updateRecord = (index, record) => {
    const next = [...recordsRef.current]
    next[index] = record
    recordsRef.current = next
    setRecords(next)
  }

  function stopRecognition() {
    const rec = recognitionRef.current
    recognitionRef.current = null
    speechActiveRef.current = false
    if (!rec) return
    try {
      rec.onresult = null
      rec.onend = null
      rec.onerror = null
      rec.stop()
    } catch (err) {
      // 已经停止，忽略
    }
  }

  function startRecognition() {
    const Impl =
      typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
    if (!Impl) {
      setSpeechIssue('当前浏览器不支持语音识别，请在下方文本框手动记录要点')
      return
    }
    try {
      const rec = new Impl()
      rec.lang = SPEECH_LANG
      rec.continuous = true
      rec.interimResults = true
      rec.onresult = (event) => {
        let finalText = ''
        let interimText = ''
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i]
          const text = result && result[0] ? result[0].transcript : ''
          if (result && result.isFinal) finalText += text
          else interimText += text
        }
        if (finalText) {
          const now = Date.now()
          const last = statsRef.current.lastFinalAt
          // 两段最终结果之间长时间没有新内容，记一次停顿
          if (last && now - last > PAUSE_GAP) statsRef.current.pauses += 1
          statsRef.current.lastFinalAt = now
          finalRef.current = `${finalRef.current || ''}${finalText}`
        }
        interimRef.current = interimText
        writeAnswerText(`${finalRef.current || ''}${interimText}`)
      }
      rec.onerror = (event) => {
        const code = event && event.error
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setSpeechIssue('麦克风权限被拒绝，可在下方文本框手动记录要点')
        } else if (code === 'audio-capture') {
          setSpeechIssue('没有检测到麦克风，可在下方文本框手动记录要点')
        }
        // no-speech 是正常静默，不打扰用户
      }
      rec.onend = () => {
        // 浏览器自己会结束识别，还在作答就重新启动，避免说到一半断掉
        if (!recordingRef.current || recognitionRef.current !== rec) return
        setTimeout(() => {
          if (!recordingRef.current || recognitionRef.current !== rec) return
          try {
            rec.start()
          } catch (err) {
            // 启动过于频繁时浏览器会拒绝，下一次 onend 再试
          }
        }, 200)
      }
      recognitionRef.current = rec
      rec.start()
      speechActiveRef.current = true
      setSpeechIssue('')
    } catch (err) {
      speechActiveRef.current = false
      setSpeechIssue('语音识别启动失败，请在下方文本框手动记录要点')
    }
  }

  // 面部检测：每 250ms 对当前视频帧取一次人脸与 blendshape
  function runDetect() {
    const landmarker = landmarkerRef.current
    const video = videoRef.current
    if (!landmarker || !video || !recordingRef.current) return
    if (video.readyState < 2 || !video.videoWidth) return

    let result = null
    try {
      result = landmarker.detectForVideo(video, performance.now())
    } catch (err) {
      return
    }

    const stats = statsRef.current
    stats.frames += 1

    const landmarks = result && result.faceLandmarks ? result.faceLandmarks : []
    if (landmarks.length === 0) {
      stats.blinkPrev = false
      return
    }
    stats.faceFrames += 1

    const shapes = result && result.faceBlendshapes ? result.faceBlendshapes : []
    const categories = shapes[0] && shapes[0].categories ? shapes[0].categories : []

    // 眨眼：左右眼任一超过阈值，且在上一帧没闭眼时算一次
    const blink =
      blendValue(categories, 'eyeBlinkLeft') > BLINK_ON || blendValue(categories, 'eyeBlinkRight') > BLINK_ON
    if (blink && !stats.blinkPrev) stats.blinks += 1
    stats.blinkPrev = blink

    // 微笑：左右嘴角均值
    const smile = (blendValue(categories, 'mouthSmileLeft') + blendValue(categories, 'mouthSmileRight')) / 2
    if (smile > SMILE_ON) stats.smileFrames += 1

    // 眉部紧张：眉毛下压程度均值（0-1）
    stats.browSum += (blendValue(categories, 'browDownLeft') + blendValue(categories, 'browDownRight')) / 2
    stats.browCount += 1

    // 头部稳定：相邻帧 yaw / pitch 变化量越小越稳定
    const matrixes = result && result.facialTransformationMatrixes ? result.facialTransformationMatrixes : []
    const angles = readHeadAngles(matrixes[0])
    if (angles) {
      if (stats.prevYaw !== null && stats.prevPitch !== null) {
        stats.jitterSum += Math.abs(angles.yaw - stats.prevYaw) + Math.abs(angles.pitch - stats.prevPitch)
        stats.jitterCount += 1
      }
      stats.prevYaw = angles.yaw
      stats.prevPitch = angles.pitch
    }
  }

  // 实时指标：语音来自转写文本，面部来自累加器
  function computeLive() {
    const stats = statsRef.current
    const startedAt = startedAtRef.current
    const seconds = startedAt ? Math.max(0, (Date.now() - startedAt) / 1000) : 0
    const text = recordingRef.current
      ? `${finalRef.current || ''}${interimRef.current || ''}`
      : answersRef.current[currentRef.current] || ''
    const words = countWords(text)
    const minutes = seconds / 60
    const faceAvailable = faceStatusRef.current === 'ok'

    return {
      pace: seconds >= 5 && minutes > 0 ? Math.round(words / minutes) : 0,
      pauses: stats.pauses,
      faceRate: stats.frames > 0 ? stats.faceFrames / stats.frames : 0,
      blinkPerMin:
        faceAvailable && seconds >= 5 && minutes > 0
          ? Math.min(60, Math.round(stats.blinks / minutes))
          : 0,
      smileRatio: stats.faceFrames > 0 ? stats.smileFrames / stats.faceFrames : 0,
      browTension: stats.browCount > 0 ? stats.browSum / stats.browCount : 0,
      headSteady:
        stats.jitterCount > 0 ? clamp01(1 - stats.jitterSum / stats.jitterCount / JITTER_UNIT) : 0
    }
  }

  function stopLoops() {
    if (liveTimerRef.current) {
      clearInterval(liveTimerRef.current)
      liveTimerRef.current = null
    }
    if (faceTimerRef.current) {
      clearInterval(faceTimerRef.current)
      faceTimerRef.current = null
    }
  }

  function startLoops() {
    stopLoops()
    liveTimerRef.current = setInterval(() => {
      const startedAt = startedAtRef.current
      setElapsed(startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0)
      setLive(computeLive())
    }, 500)
    faceTimerRef.current = setInterval(runDetect, DETECT_INTERVAL)
  }

  function stopTracks() {
    const stream = streamRef.current
    streamRef.current = null
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch (err) {
          // 已结束的轨道，忽略
        }
      })
    }
    if (videoRef.current) videoRef.current.srcObject = null
  }

  function closeLandmarker() {
    const landmarker = landmarkerRef.current
    landmarkerRef.current = null
    if (!landmarker) return
    try {
      landmarker.close()
    } catch (err) {
      // 忽略
    }
  }

  function cleanupAll() {
    recordingRef.current = false
    stopRecognition()
    stopLoops()
    closeLandmarker()
    stopTracks()
  }

  const attachVideo = useCallback((node) => {
    if (node) {
      videoRef.current = node
      node.muted = true
      if (streamRef.current) {
        node.srcObject = streamRef.current
        const playing = node.play()
        if (playing && typeof playing.catch === 'function') playing.catch(() => {})
      }
      return
    }
    // 卸载回调：只有当前节点已脱离文档时才清空，避免把新挂载的预览节点丢掉
    if (videoRef.current && !videoRef.current.isConnected) videoRef.current = null
  }, [])

  // 面部识别容错优先：没网或模型加载失败只是标成不可用，不影响面试流程
  const loadFaceLandmarker = async () => {
    faceStatusRef.current = 'loading'
    setCheck((prev) => ({ ...prev, face: 'loading' }))
    try {
      const vision = await import(/* @vite-ignore */ VISION_URL)
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL)
      const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true
      })
      if (!mountedRef.current) {
        try {
          landmarker.close()
        } catch (err) {
          // 忽略
        }
        return
      }
      landmarkerRef.current = landmarker
      faceStatusRef.current = 'ok'
      setCheck((prev) => ({ ...prev, face: 'ok' }))
    } catch (err) {
      landmarkerRef.current = null
      faceStatusRef.current = 'unavailable'
      if (mountedRef.current) setCheck((prev) => ({ ...prev, face: 'unavailable' }))
    }
  }

  const openCamera = async () => {
    setError('')
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCheck({ camera: 'fail', mic: 'fail', face: 'unavailable' })
      setError('当前浏览器不支持调用摄像头，请用 Chrome 或 Edge 打开，并确认是 https 或 localhost 访问')
      return
    }
    setCheck((prev) => ({ ...prev, camera: 'loading', mic: 'loading' }))
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: true
      })
      streamRef.current = stream
      setCameraOn(true)
      if (videoRef.current && videoRef.current.isConnected) {
        videoRef.current.muted = true
        videoRef.current.srcObject = stream
        const playing = videoRef.current.play()
        if (playing && typeof playing.catch === 'function') playing.catch(() => {})
      }
      const hasVideo = stream.getVideoTracks().length > 0
      const hasAudio = stream.getAudioTracks().length > 0
      setCheck((prev) => ({
        ...prev,
        camera: hasVideo ? 'ok' : 'fail',
        mic: hasAudio ? 'ok' : 'fail'
      }))
      if (!hasAudio) setSpeechIssue('没有检测到麦克风，可在下方文本框手动记录要点')
      loadFaceLandmarker()
    } catch (err) {
      setCameraOn(false)
      faceStatusRef.current = 'unavailable'
      setCheck({ camera: 'fail', mic: 'fail', face: 'unavailable' })
      setError('打不开摄像头或麦克风，请检查浏览器的权限设置后重试')
    }
  }

  const startInterview = async () => {
    if (demo) {
      setError('演示模式下不调用视频面试接口，可以先用模拟面试体验流程')
      return
    }
    if (!streamRef.current) {
      setError('请先开启摄像头并准备')
      return
    }
    setStarting(true)
    setError('')
    try {
      const data = await apiFetch(`/api/topics/${topic?.id}/interview`, {
        method: 'POST',
        body: JSON.stringify({ mode: 'video' })
      })
      const interview = data && data.interview ? data.interview : {}
      const list = asArray(interview.questions)
        .map((item) => ({ question: String((item && item.question) || '') }))
        .filter((item) => item.question)
      if (list.length === 0) {
        setError('没有拿到题目，请稍后重试')
        return
      }
      const blankAnswers = list.map(() => '')
      const blankRecords = list.map(() => createRecord())
      answersRef.current = blankAnswers
      recordsRef.current = blankRecords
      currentRef.current = 0
      setAnswers(blankAnswers)
      setRecords(blankRecords)
      setQuestions(list)
      setCurrent(0)
      setInterviewId(interview.id || null)
      setElapsed(0)
      setLive(ZERO_LIVE)
      setPhase('answering')
      onSaved?.()
    } catch (err) {
      setError(err.message || '出题失败，请稍后重试')
      showError(err.message || '出题失败，请稍后重试')
    } finally {
      setStarting(false)
    }
  }

  const beginAnswer = () => {
    if (recordingRef.current) return
    const text = answersRef.current[currentRef.current] || ''
    finalRef.current = text
    interimRef.current = ''
    statsRef.current = createStats()
    speechActiveRef.current = false
    startedAtRef.current = Date.now()
    recordingRef.current = true
    setRecording(true)
    setElapsed(0)
    setLive(ZERO_LIVE)
    setSpeechIssue('')
    if (speechSupported) startRecognition()
    startLoops()
  }

  // speechUsed 需要在停止识别之前取，停止时会把标记清掉
  const buildRecord = (text, seconds, speechUsed) => {
    const stats = statsRef.current
    const faceAvailable = faceStatusRef.current === 'ok' && stats.frames > 0
    const minutes = seconds > 0 ? seconds / 60 : 0
    return {
      durationSec: Math.max(0, Math.round(seconds)),
      speech: speechUsed,
      wordCount: speechUsed ? countWords(text) : 0,
      pauses: speechUsed ? stats.pauses : 0,
      face: faceAvailable,
      faceRate: faceAvailable ? round2(stats.faceFrames / stats.frames) : 0,
      blinkPerMin: faceAvailable && minutes > 0 ? Math.min(60, Math.round(stats.blinks / minutes)) : 0,
      smileRatio: faceAvailable && stats.faceFrames > 0 ? round2(stats.smileFrames / stats.faceFrames) : 0,
      browTension: faceAvailable && stats.browCount > 0 ? round2(stats.browSum / stats.browCount) : 0,
      headSteady:
        faceAvailable && stats.jitterCount > 0
          ? round2(clamp01(1 - stats.jitterSum / stats.jitterCount / JITTER_UNIT))
          : 0
    }
  }

  const goNext = () => {
    const nextIndex = currentRef.current + 1
    if (nextIndex < questions.length) {
      currentRef.current = nextIndex
      setCurrent(nextIndex)
      setElapsed(0)
      setLive(ZERO_LIVE)
      setSpeechIssue('')
      return
    }
    // 进入复盘：释放摄像头与识别资源
    recordingRef.current = false
    stopRecognition()
    stopLoops()
    closeLandmarker()
    stopTracks()
    setCameraOn(false)
    setPhase('review')
  }

  const endAnswer = (advance) => {
    if (!recordingRef.current) return
    const startedAt = startedAtRef.current
    const seconds = startedAt ? (Date.now() - startedAt) / 1000 : 0
    const speechUsed = speechActiveRef.current
    recordingRef.current = false
    stopRecognition()
    stopLoops()
    setRecording(false)

    const text = `${finalRef.current || ''}${interimRef.current || ''}`.trim()
    interimRef.current = ''
    writeAnswerText(text)

    const record = buildRecord(text, seconds, speechUsed)
    updateRecord(currentRef.current, record)
    setLive({
      pace:
        record.speech && record.durationSec > 0
          ? Math.round(record.wordCount / (record.durationSec / 60))
          : 0,
      pauses: record.pauses,
      faceRate: record.faceRate,
      blinkPerMin: record.blinkPerMin,
      smileRatio: record.smileRatio,
      browTension: record.browTension,
      headSteady: record.headSteady
    })

    if (advance) goNext()
  }

  const skipQuestion = () => {
    if (recordingRef.current) endAnswer(false)
    // 跳过的题不记指标，已经转写出来的文字保留
    updateRecord(currentRef.current, createRecord())
    goNext()
  }

  // 只提交有数据的指标：没用语音识别就不带语音项，人脸不可用就不带面部项
  const buildPerAnswer = (record) => {
    const item = { durationSec: record.durationSec }
    if (record.speech) {
      item.wordCount = record.wordCount
      item.pauses = record.pauses
    }
    if (record.face) {
      item.faceRate = record.faceRate
      item.blinkPerMin = record.blinkPerMin
      item.smileRatio = record.smileRatio
      item.browTension = record.browTension
      item.headSteady = record.headSteady
    }
    return item
  }

  const buildSummary = (list) => {
    const speechList = list.filter((item) => item.speech)
    const faceList = list.filter((item) => item.face)
    const summary = {}

    if (speechList.length > 0) {
      const totalSeconds = speechList.reduce((sum, item) => sum + (item.durationSec || 0), 0)
      const totalWords = speechList.reduce((sum, item) => sum + (item.wordCount || 0), 0)
      summary.pace = totalSeconds > 0 ? Math.round(totalWords / (totalSeconds / 60)) : 0
      summary.pauses = speechList.reduce((sum, item) => sum + (item.pauses || 0), 0)
    }

    if (faceList.length > 0) {
      const average = (key) =>
        faceList.reduce((sum, item) => sum + (item[key] || 0), 0) / faceList.length
      summary.faceRate = round2(average('faceRate'))
      summary.blinkPerMin = Math.round(average('blinkPerMin'))
      summary.smileRatio = round2(average('smileRatio'))
      summary.browTension = round2(average('browTension'))
      summary.headSteady = round2(average('headSteady'))
    }

    return summary
  }

  const submit = async () => {
    if (demo) {
      setError('演示模式下不调用视频面试接口')
      return
    }
    if (!interviewId) {
      setError('还没有拿到这场面试的记录，请重新开始')
      return
    }
    if (!answersRef.current.some((item) => String(item || '').trim())) {
      setError('至少回答一题再提交')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const list =
        recordsRef.current.length > 0 ? recordsRef.current : questions.map(() => createRecord())
      const payload = {
        answers: answersRef.current.map((item) => String(item || '')),
        metrics: {
          perAnswer: list.map(buildPerAnswer),
          summary: buildSummary(list)
        }
      }
      const data = await apiFetch(`/api/topics/${topic?.id}/interview/${interviewId}/submit`, {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      const interview = data && data.interview ? data.interview : {}
      setFeedback(interview.feedback || {})
      setPhase('result')
      cleanupAll()
      showSuccess('诊断已生成并保存')
      onSaved?.()
    } catch (err) {
      setError(err.message || '诊断生成失败，请稍后重试')
      showError(err.message || '诊断生成失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const handleClose = () => {
    cleanupAll()
    onClose?.()
  }

  // 转写文字持续变长时，文本框自动滚到底
  useEffect(() => {
    const node = answerBoxRef.current
    if (!node || !recording) return
    node.scrollTop = node.scrollHeight
  }, [answers, current, recording])

  // 卸载时释放摄像头、识别与定时器
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      cleanupAll()
    }
  }, [])

  const checks = [
    { key: 'camera', label: '摄像头', value: check.camera },
    { key: 'mic', label: '麦克风', value: check.mic },
    { key: 'face', label: '面部识别', value: check.face }
  ]

  const faceReady = check.face === 'ok'
  const currentQuestion = questions[current] ? questions[current].question : ''

  const metricRows = [
    { label: '语速', value: speechSupported ? `${live.pace} 字/分` : '不可用' },
    { label: '停顿次数', value: speechSupported ? `${live.pauses} 次` : '不可用' },
    { label: '面部可见', value: faceReady ? `${Math.round(live.faceRate * 100)}%` : '不可用' },
    { label: '眨眼', value: faceReady ? `${live.blinkPerMin} 次/分` : '不可用' },
    { label: '微笑占比', value: faceReady ? `${Math.round(live.smileRatio * 100)}%` : '不可用' },
    { label: '眉部紧张', value: faceReady ? `${Math.round(live.browTension * 100)}%` : '不可用' },
    { label: '头部稳定', value: faceReady ? `${Math.round(live.headSteady * 100)}%` : '不可用' }
  ]

  const fb = feedback || {}
  const dims = asArray(fb.dimensions)
  const rubric = asArray(fb.rubric)
  const items = asArray(fb.items)
  const nextSteps = asArray(fb.next_steps)
  const delivery = fb.delivery && typeof fb.delivery === 'object' ? fb.delivery : null
  const deliveryItems = delivery ? asArray(delivery.items) : []
  const totalScore = asScore(fb.score)
  const deliveryScore = delivery ? asScore(delivery.score) : null
  const overallText = asText(fb.overall)
  const scoreBasisText = asText(fb.scoreBasis)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6">
      <button
        type="button"
        aria-label="关闭视频面试"
        onClick={handleClose}
        className="fixed inset-0 bg-stone-900/30"
      />
      <div className="relative my-4 w-full max-w-2xl rounded-2xl border border-primary/10 bg-[#FFFBF2] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-medium text-stone-800">AI 视频实时面试</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
              目标：{topic?.name || '未命名'}
              {topic?.scene_type ? ` · ${topic.scene_type}` : ''}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-stone-500">
              画面只在本地处理，不上传视频，只上传统计指标和文字。
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-full text-stone-400 hover:bg-white hover:text-stone-600"
          >
            ×
          </button>
        </div>

        {phase === 'ready' && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-primary/10 bg-white p-3.5">
              <p className="text-[11px] leading-[1.8] text-stone-600">
                开始后会用到摄像头和麦克风：摄像头看你的面部状态（眨眼、微笑、头部稳定性），麦克风把你的回答实时转成文字。
                视频不上传，只把语速、停顿这类统计和回答文字发回服务器。
              </p>
              <p className="mt-1 text-[10px] leading-relaxed text-stone-400">
                建议找个安静的房间正对镜头，每题说 40 秒到 1 分半。
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-primary/10 bg-stone-900">
              <video ref={attachVideo} muted autoPlay playsInline className="aspect-video w-full object-cover" />
            </div>
            {!cameraOn && <p className="text-[10px] text-stone-400">摄像头还没开启，点下面按钮准备设备。</p>}

            <div className="rounded-xl border border-primary/10 bg-white p-3.5">
              <p className="text-[10px] tracking-[0.16em] text-stone-400">设备检查</p>
              <ul className="mt-2 space-y-1.5">
                {checks.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-3">
                    <span className="text-[11px] text-stone-600">{item.label}</span>
                    <span className={`text-[10px] ${STATUS_TONE[item.value] || 'text-stone-400'}`}>
                      {STATUS_TEXT[item.value] || '待检测'}
                    </span>
                  </li>
                ))}
              </ul>
              {check.face === 'unavailable' && (
                <p className="mt-2 text-[10px] leading-relaxed text-stone-400">
                  面部识别没加载成功，本次只统计语音指标，不影响继续面试。
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              {!cameraOn ? (
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={check.camera === 'loading'}
                  className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
                >
                  {check.camera === 'loading' ? '正在开启设备…' : '开启摄像头并准备'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startInterview}
                  disabled={starting}
                  className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-primary-dark disabled:opacity-60"
                >
                  {starting ? '面试官正在准备题目…' : '开始面试'}
                </button>
              )}
            </div>
          </div>
        )}

        {phase === 'answering' && (
          <div className="mt-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-32 shrink-0 overflow-hidden rounded-xl border border-primary/10 bg-stone-900">
                <video ref={attachVideo} muted autoPlay playsInline className="aspect-[4/3] w-full object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">
                    第 {current + 1} 题 / 共 {questions.length} 题
                  </p>
                  <p className="text-[10px] text-stone-500">{formatClock(elapsed)}</p>
                </div>
                <p className="mt-1 text-[13px] leading-[1.8] text-stone-800">{currentQuestion}</p>
              </div>
            </div>

            <div className="rounded-xl border border-primary/10 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] tracking-[0.16em] text-stone-400">实时转写</p>
                <span className={`text-[10px] ${recording ? 'text-primary' : 'text-stone-400'}`}>
                  {recording ? '正在收音' : '未开始'}
                </span>
              </div>
              <textarea
                ref={answerBoxRef}
                value={answers[current] || ''}
                rows={5}
                onChange={(event) => handleAnswerEdit(current, event.target.value)}
                placeholder="点开始回答后这里会出现文字，也可以直接打字补充…"
                className="mt-2 w-full resize-y rounded-lg border border-primary/15 bg-white px-3 py-2 text-[12px] leading-[1.9] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
              {!speechSupported && (
                <p className="mt-1 text-[10px] leading-relaxed text-stone-400">
                  当前浏览器不支持语音识别，请在下方文本框手动记录要点
                </p>
              )}
              {speechIssue && <p className="mt-1 text-[10px] leading-relaxed text-amber-600">{speechIssue}</p>}
            </div>

            <div className="rounded-xl border border-primary/10 bg-white p-3">
              <p className="text-[10px] tracking-[0.16em] text-stone-400">实时指标</p>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
                {metricRows.map((item) => (
                  <div key={item.label} className="flex items-center justify-between gap-2">
                    <dt className="text-[10px] text-stone-500">{item.label}</dt>
                    <dd className="text-[10px] text-stone-700">{item.value}</dd>
                  </div>
                ))}
              </dl>
              {check.face === 'unavailable' && (
                <p className="mt-2 text-[10px] leading-relaxed text-stone-400">
                  面部指标不可用，只统计语音数据。
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={skipQuestion}
                className="rounded-full border border-primary/20 px-4 py-2 text-[13px] text-stone-500 hover:bg-white"
              >
                跳过本题
              </button>
              {!recording ? (
                <button
                  type="button"
                  onClick={beginAnswer}
                  className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark"
                >
                  开始回答
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => endAnswer(true)}
                  className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark"
                >
                  {current + 1 < questions.length ? '结束本题' : '结束本题并复盘'}
                </button>
              )}
            </div>
          </div>
        )}

        {phase === 'review' && (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl bg-cream/70 px-3 py-2.5">
              <p className="text-[11px] leading-[1.8] text-stone-600">
                下面是语音转写整理的回答，错别字和重复的语气词可以自己改一改，也可以补上没说到的数字和结果，改完再提交诊断。
              </p>
            </div>

            {questions.map((item, index) => (
              <div key={index} className="rounded-xl border border-primary/10 bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium tracking-[0.04em] text-stone-700">第 {index + 1} 题</p>
                  {records[index] && records[index].durationSec > 0 && (
                    <p className="text-[10px] text-stone-400">
                      用时 {records[index].durationSec} 秒 · {countWords(answers[index] || '')} 字
                    </p>
                  )}
                </div>
                <p className="mt-1 text-[13px] leading-[1.8] text-stone-800">{item.question}</p>
                <textarea
                  value={answers[index] || ''}
                  rows={4}
                  onChange={(event) => handleAnswerEdit(index, event.target.value)}
                  placeholder="这一题还没有回答，可以补两句…"
                  className="mt-2 w-full resize-y rounded-lg border border-primary/15 bg-white px-3 py-2 text-[12px] leading-[1.8] outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
                />
              </div>
            ))}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full border border-primary/20 px-4 py-2 text-[13px] text-stone-500 hover:bg-white"
              >
                稍后再提交
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark disabled:opacity-60"
              >
                {submitting ? 'AI 正在诊断…' : '提交并生成诊断'}
              </button>
            </div>
          </div>
        )}

        {phase === 'result' && (
          <div className="mt-4">
            <div className="flex items-center gap-3 rounded-xl bg-primary-light/30 px-3 py-2.5">
              <span className="font-serif text-2xl font-medium text-primary">
                {totalScore === null ? '—' : totalScore}
              </span>
              <span className="text-[11px] leading-relaxed text-stone-600">
                {overallText || '暂无整体评价'}
              </span>
            </div>

            {!overallText && dims.length === 0 && items.length === 0 && !delivery && (
              <p className="mt-3 rounded-xl bg-cream/70 px-3 py-2.5 text-[11px] leading-[1.8] text-stone-500">
                这次没拿到完整的诊断内容，可以先看上面的总分，也可以稍后重新提交一次。
              </p>
            )}

            <div className="mt-3 space-y-2.5">
              {(scoreBasisText || rubric.length > 0) && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">评分方式</p>
                  {rubric.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {rubric.map((rule, index) => (
                        <li key={index} className="text-[10px] leading-[1.8] text-stone-500">
                          {asText(rule?.name) || '评分项'}
                          {rule?.weight ? `（${rule.weight}%）` : ''}
                          {rule?.criteria ? ` · ${rule.criteria}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {scoreBasisText && (
                    <p className="mt-1.5 rounded-lg bg-primary-light/20 px-2.5 py-2 text-[10.5px] leading-[1.8] text-stone-600">
                      {scoreBasisText}
                    </p>
                  )}
                </div>
              )}

              {dims.length > 0 && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <p className="text-[10px] tracking-[0.16em] text-stone-400">四个维度</p>
                  <ul className="mt-2 space-y-2">
                    {dims.map((dim, index) => {
                      const value = asScore(dim?.score)
                      const name = asText(dim?.name) || '维度'
                      const reason = asText(dim?.reason)
                      return (
                        <li key={index}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-stone-700">
                              {name}
                              {dim?.weight ? (
                                <span className="ml-1 text-[9.5px] font-normal text-stone-400">
                                  权重 {dim.weight}%
                                </span>
                              ) : null}
                            </span>
                            <span className="text-[10px] text-primary">
                              {value === null ? '—' : value} / 100
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-cream">
                            <div
                              className="h-1 rounded-full bg-primary/60"
                              style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }}
                            />
                          </div>
                          {reason && (
                            <p className="mt-1 text-[10.5px] leading-[1.7] text-stone-500">{reason}</p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {items.map((item, index) => {
                const itemScore = asScore(item?.score)
                const question = asText(item?.question) || `第 ${index + 1} 题`
                const comment = asText(item?.comment)
                const better = asText(item?.better)
                return (
                  <div key={index} className="rounded-xl border border-primary/10 bg-white p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12px] font-medium leading-relaxed text-stone-800">{question}</p>
                      <span className="shrink-0 rounded-full bg-primary-light/40 px-2 py-0.5 text-[10px] text-primary">
                        {itemScore === null ? '—' : itemScore} 分
                      </span>
                    </div>
                    {comment && (
                      <p className="mt-1 text-[11px] leading-[1.8] text-stone-600">点评：{comment}</p>
                    )}
                    {better && (
                      <p className="mt-1 text-[11px] leading-[1.8] text-stone-500">可以这样说：{better}</p>
                    )}
                  </div>
                )
              })}

              {delivery && (
                <div className="rounded-xl border border-primary/10 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] tracking-[0.16em] text-stone-400">非语言表现</p>
                    <span className="text-[10px] text-primary">
                      {deliveryScore === null ? '—' : deliveryScore} / 100
                    </span>
                  </div>
                  <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-cream">
                    <div
                      className="h-1 rounded-full bg-primary/60"
                      style={{ width: `${Math.max(0, Math.min(100, deliveryScore || 0))}%` }}
                    />
                  </div>
                  {asText(delivery.summary) && (
                    <p className="mt-1.5 text-[11px] leading-[1.8] text-stone-600">{asText(delivery.summary)}</p>
                  )}
                  {deliveryItems.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {deliveryItems.map((item, index) => {
                        const itemScore = asScore(item?.score)
                        const name = asText(item?.name) || '指标'
                        const comment = asText(item?.comment)
                        return (
                          <li key={index} className="flex items-start justify-between gap-3">
                            <span className="text-[10.5px] leading-[1.7] text-stone-500">
                              {name}
                              {comment ? ` · ${comment}` : ''}
                            </span>
                            <span className="shrink-0 text-[10px] text-stone-700">
                              {itemScore === null ? '—' : itemScore}
                            </span>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {nextSteps.length > 0 && (
              <div className="mt-3 rounded-xl bg-cream/70 px-3 py-2.5">
                <p className="text-[10px] tracking-[0.14em] text-stone-400">AI 建议</p>
                <ul className="mt-1 space-y-1">
                  {nextSteps.map((item, index) => (
                    <li key={index} className="text-[11px] leading-[1.8] text-stone-600">
                      {index + 1}. {String(item)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full bg-primary px-4 py-2 text-[13px] font-medium text-white hover:bg-primary-dark"
              >
                关闭
              </button>
            </div>
          </div>
        )}

        {error && <p className="mt-3 text-[11px] text-red-600">{error}</p>}
      </div>
    </div>
  )
}
