<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useHead } from '@unhead/vue'
import { useRouter } from 'vue-router'
import { useRoute } from 'vue-router'
import axios from 'axios'
import * as echarts from 'echarts'
import html2canvas from 'html2canvas'
import { Link, MessageCircle, Share2, X, Sparkles, Zap, ChevronLeft, Send, MapPin, ShieldCheck, ExternalLink, Camera } from 'lucide-vue-next'
import { toast } from '../utils/toast'
import QRCode from 'qrcode'
import { uploadImage, fetchAssessmentShare, evaluateAssessment } from '../api'
import { useAssessmentChat } from '../composables/useAssessmentChat'
import AppNavbar from '../components/AppNavbar.vue'
import { loginUser } from '../composables/useAuth'
import { hasAuthToken } from '../api'

const route = useRoute()

const {
  chatMessages,
  currentQuestionId: chatCurrentQuestionId,
  getCurrentQuestion,
  currentStage,
  stageProgress,
  totalQuestions,
  currentQuestionNumber,
  stageNames,
  isTyping,
  chatContainerRef,
  userInput,
  sliderValue,
  initChat: chatInitChat,
  handleAnswer: chatHandleAnswer,
  initSliderValue
} = useAssessmentChat()

const valuationImage = ref<string | null>(null)
const valuationImageServerName = ref<string | null>(null)
const valuationImageInput = ref<HTMLInputElement | null>(null)
const isUploadingValuationImage = ref(false)

const handleImageUpload = async (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  if (file) {
        if (valuationImage.value && valuationImage.value.startsWith('blob:')) {
      URL.revokeObjectURL(valuationImage.value)
    }

    valuationImage.value = URL.createObjectURL(file)

    isUploadingValuationImage.value = true
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('usageType', '100')
      
      const data = await uploadImage(formData)

      if (data?.name) {
        valuationImageServerName.value = data.name
        valuationImage.value = data.url
      }
    } catch (error) {
      console.error('采样图片上传异常:', error)
      toast('图片上传失败，请稍后重试', 'error')     } finally {
      isUploadingValuationImage.value = false
    }
  }
}

const triggerImageUpload = () => {
  valuationImageInput.value?.click()
}

const posterRef = ref<HTMLElement | null>(null)
const isGenerating = ref(false)
const isShareMenuOpen = ref(false)
const isWechatShareOpen = ref(false)
const wechatQrCanvasRef = ref<HTMLCanvasElement | null>(null)
const assessmentHistoryLockKey = 'assessment-history-lock'
const assessmentEntryPath = '/assessment'
const userLocation = ref<{ latitude: number; longitude: number } | null>(null)
const isLocationPromptOpen = ref(false)
let locationPromptResolver: ((allowed: boolean) => void) | null = null
let activeShareId = ''

const isSharedReport = ref(false)

type AssessmentStep = 'intro' | 'chat' | 'input' | 'loading' | 'result'

const shouldShowHero = computed(() => {
  return (step.value === 'input' || step.value === 'loading') 
})

// 评估页面锁定：允许 /assessment 域内前进后退，但不退回主站。
const lockAssessmentHistory = () => {
  const state = window.history.state || {}
  if (state[assessmentHistoryLockKey]) return

  const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`
  window.history.replaceState(
    { ...state, [assessmentHistoryLockKey]: 'guard' },
    '',
    assessmentEntryPath
  )

  if (currentPath !== assessmentEntryPath) {
    window.history.pushState(
      { ...state, [assessmentHistoryLockKey]: 'page' },
      '',
      currentPath
    )
  }
}

const handleAssessmentBack = () => {
  if (!window.location.pathname.startsWith(assessmentEntryPath)) {
    window.location.replace('about:blank')
  }
}

// 卡片颜色自适应函数
// const adjustColor = (color, amount) => {
//   return color;
// };

function requestLocationConsent() {
  if (locationPromptResolver) {
    locationPromptResolver(false)
  }

  isLocationPromptOpen.value = true
  return new Promise<boolean>((resolve) => {
    locationPromptResolver = resolve
  })
}

function resolveLocationPrompt(allowed: boolean) {
  isLocationPromptOpen.value = false
  locationPromptResolver?.(allowed)
  locationPromptResolver = null
}

async function getUserLocation() {
  if (!navigator.geolocation) {
    return
  }

  const confirmLocationAccess = await requestLocationConsent()

  if (!confirmLocationAccess) {
    console.log('用户拒绝了位置访问请求')
    return
  }
  try {
    // 获取位置
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        // 存储经纬度
        userLocation.value = { latitude, longitude }
      },
      (error) => {
        // 忽略错误，用户可能拒绝了位置权限
        console.log('无法获取位置:', error.message)
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    )
  } catch (error) {
    console.log('获取位置时发生错误:', error)
  }
}

onMounted(() => {
  lockAssessmentHistory()
  window.addEventListener('popstate', handleAssessmentBack)
  getUserLocation()
})

const resultShareUrl = computed(() => {
  if (!result.value?.shareId) return ''
  return `${window.location.origin}/assessment/share/${result.value.shareId}`
})

const assessmentShareUrl = computed(() => resultShareUrl.value || `${window.location.origin}/assessment`)

useHead(
  computed(() => {
    const isShare = Boolean(route.params.shareId)
    const canonical = isShare
      ? `https://nextifyos.com/assessment/share/${route.params.shareId}`
      : 'https://nextifyos.com/assessment'
    const title = 'Aether Valuation 人间估值 — NEXTIFY'
    const description = '基于多维度特征与 AI 对话分析的个人价值评估实验，生成可分享的专属估值报告。'
    return {
      title,
      link: [{ rel: 'canonical', href: canonical }],
      meta: [
        { name: 'description', content: description },
        { name: 'robots', content: isShare ? 'noindex, follow' : 'index, follow' },
        { property: 'og:title', content: title },
        { property: 'og:description', content: description },
        { property: 'og:url', content: canonical },
        { property: 'og:type', content: 'website' },
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: title },
        { name: 'twitter:description', content: description },
      ],
    }
  }),
)

const assessmentShareTitle = computed(() => (result.value?.shareId ? '我刚生成了一份人间估值报告' : '人间估值'))

const assessmentShareText = computed(() => `${assessmentShareTitle.value}｜快来市场测试一下吧\n${assessmentShareUrl.value}`)

const isWechatBrowser = () => /micromessenger/i.test(window.navigator.userAgent)

const isMobileBrowser = () => /android|iphone|ipad|ipod|mobile/i.test(window.navigator.userAgent)

const closeShareMenu = () => {
  isShareMenuOpen.value = false
}

const writeClipboardText = async (text: string) => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }

  const input = document.createElement('textarea')
  input.value = text
  input.setAttribute('readonly', '')
  input.style.position = 'fixed'
  input.style.opacity = '0'
  document.body.appendChild(input)
  input.select()
  document.execCommand('copy')
  document.body.removeChild(input)
}

// 打赏功能
// 打赏弹窗状态 
const isDonateOpen = ref(false)
const donateQrCanvasRef = ref<HTMLCanvasElement | null>(null)

// 你的支付宝收款链接（替换成你自己的）
const ALIPAY_URL = 'https://qr.alipay.com/fkx15570bli95fl5zczgq60'

// 检测是否手机端
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

// 点击打赏按钮
const openDonate = async () => {
  if (isMobile()) {
    window.open(ALIPAY_URL, '_blank')
  } else {
    isDonateOpen.value = true
    await nextTick()
    if (donateQrCanvasRef.value) {
      await QRCode.toCanvas(donateQrCanvasRef.value, ALIPAY_URL, {
        width: 188,
        margin: 2,
        color: { dark: '#0f172a', light: '#ffffff' }
      })
    }
  }
}

const copyShareLink = async () => {
  if (!assessmentShareUrl.value) return
    try {
    await writeClipboardText(assessmentShareText.value)
    toast('分享文案已复制到剪贴板, 去惊艳朋友圈吧', 'success')
  } catch (error) {
    console.error('复制分享链接失败:', error)
    toast('复制失败，请手动复制分享文案', 'error')
  } finally {
    closeShareMenu()
    isWechatShareOpen.value = false
  }
}

const copyAssessmentInviteLink = async () => {
  const inviteText = `人间估值｜快来市场测试一下吧\n${window.location.origin}/assessment`
    try {
      await writeClipboardText(inviteText)
      toast('测试邀请已复制到剪贴板', 'success')
    } catch (error) {
      console.error('复制测试邀请失败:', error)
      toast('复制失败，请手动复制测试邀请', 'error')
  }
}

const renderWechatQrCode = async () => {
  if (!wechatQrCanvasRef.value || !assessmentShareUrl.value) return
  try {
    await QRCode.toCanvas(wechatQrCanvasRef.value, assessmentShareUrl.value, {
      width: 188,
      margin: 2,
      color: { dark: '#111827', light: '#ffffff' }
    })
  } catch (error) {
    console.error('生成微信分享二维码失败:', error)
  }
}

const openWechatShare = async () => {
  if (!assessmentShareUrl.value) return

  closeShareMenu()

  if (!isWechatBrowser() && isMobileBrowser() && navigator.share) {
    try {
      await navigator.share({
        title: assessmentShareTitle.value,
        text: '快来市场测试一下吧',
        url: assessmentShareUrl.value
      })
      return
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return
      console.error('系统分享失败:', error)
    }
  }

  isWechatShareOpen.value = true
  await nextTick()
  await renderWechatQrCode()
}

// 扫码分享评估页面
const currentShareUrl = computed(() => {
  if (!result.value?.shareId) return ''
  return `${window.location.origin}/assessment`
})

const hexAngle = (i: number) => (Math.PI / 180) * (i * 60 - 90)

const hexPoints = (cx: number, cy: number, r: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const a = hexAngle(i)
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
  }).join(' ')

const hexAxis = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = hexAngle(i)
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
  })

const RADAR_ORDER = ['assets', 'biological', 'aesthetic', 'emotional', 'social', 'maintenance'] as const

const radarPolygon = (cx: number, cy: number, r: number): string =>
  RADAR_ORDER.map((key, i) => {
    const item = radarItems.value.find(d => d.key === key)
    const ratio = (item?.value ?? 0) / 100
    const a = hexAngle(i)
    return `${cx + r * ratio * Math.cos(a)},${cy + r * ratio * Math.sin(a)}`
  }).join(' ')

const radarDots = (cx: number, cy: number, r: number) =>
  RADAR_ORDER.map((key, i) => {
    const item = radarItems.value.find(d => d.key === key)
    const ratio = (item?.value ?? 0) / 100
    const a = hexAngle(i)
    return { x: cx + r * ratio * Math.cos(a), y: cy + r * ratio * Math.sin(a) }
  })

const RADAR_LABELS = ['生存资源', '生物属性', '审美溢价', '情绪带宽', '社交博弈', '维护成本']
const radarLabelPositions = (cx: number, cy: number, r: number) =>
  RADAR_LABELS.map((label, i) => {
    const a = hexAngle(i)
    return { label, x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
  })

// 4. 生成 Apple 质感海报
const savePoster = async () => {
  if (!posterRef.value) {
    console.error('posterRef 为空，DOM 未挂载')
    toast('海报容器未找到，请稍后重试', 'error')
    return
  }
  isGenerating.value = true

  try {
    await nextTick()
    await new Promise(resolve => setTimeout(resolve, 100))

    if (currentShareUrl.value) {
      const tempCanvas = document.createElement('canvas')
      tempCanvas.width = 56
      tempCanvas.height = 56

      try {
        await QRCode.toCanvas(tempCanvas, currentShareUrl.value, {
          width: 56,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' }
        })
        const qrContainer = posterRef.value.querySelector('.qr-code')
        if (qrContainer) {
          qrContainer.innerHTML = ''
          qrContainer.appendChild(tempCanvas)
        }
        await nextTick()
        await new Promise(resolve => setTimeout(resolve, 300))
      } catch (error) {
        console.error('生成二维码失败:', error)
      }
    }

    const canvas = await html2canvas(posterRef.value, {
      scale: 3,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff'
    }).catch(error => {
      console.error('html2canvas 错误:', error)
      toast('海报生成失败：' + (error?.message || '未知错误'), 'error')
      return null
    })
    if (!canvas) return
    const link = document.createElement('a')
    link.download = `Aether-Valuation-${result.value?.score}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  } finally {
    isGenerating.value = false
  }
}

type GenderModel = 'MALE' | 'FEMALE'

interface AssessmentForm {
  gender: GenderModel
  age: number
  height: number
  visualHeight: number
  weight: number
  annualIncome: number
  hairStatus: number
  eyeStatus: number
  workStability: number
  houseStatus: number
  carLevel: number
  parentPension: number
  familyStructure: number
  geneticRisk: boolean
  aestheticStyle: number
  photoSkill: number
  cookingSkill: number
  travelPlanning: number
  houseworkLevel: number
  extraSkills: number
  petType: number
  consumptionView: number
  fashionInvestment: number
  talkBreadth: number
  stubbornness: number
  emotionalStability: number
  replyLatency: number
  exBonding: number
  socialFilters: number
  controlDesire: number
  sharingDesire: number
  relationshipGoal: number
  coldViolenceProb: number
  empathyLevel: number
}

interface AssessmentRadar {
  assets: number
  biological: number
  aesthetic: number
  emotional: number
  social: number
  maintenance: number
}

interface AssessmentResult {
  score: number
  marketLevel: string
  report: string
  radar: AssessmentRadar
  beautyScore?: number
  visualImageUrl?: string
  lieFactor?: number
  advice?: string[]
  shareId?: string
  inputSnapshot?: {
    age?: number
    annualIncome?: number
    height?: number
    visualHeight?: number
  }
}

const router = useRouter()
const step = ref<AssessmentStep>(route.params.shareId || route.query.id ? 'loading' : 'intro')
const loadingMsg = ref('正在校对输入指标...')
const errorMessage = ref('')
const result = ref<AssessmentResult | null>(null)
const lastInputSnapshot = ref<AssessmentResult['inputSnapshot'] | null>(null)
const isAnalysisRunning = ref(false)
let chart: echarts.ECharts | null = null
let loadingTimer: number | undefined

const form = reactive<AssessmentForm>({
  gender: 'MALE',
  age: 28,
  height: 170,
  visualHeight: 170,
  weight: 68,
  annualIncome: 150000,
  hairStatus: 2,
  eyeStatus: 1,
  workStability: 3,
  houseStatus: 1,
  carLevel: 1,
  parentPension: 2,
  familyStructure: 1,
  geneticRisk: false,
  aestheticStyle: 3,
  photoSkill: 3,
  cookingSkill: 2,
  travelPlanning: 2,
  houseworkLevel: 3,
  extraSkills: 2,
  petType: 0,
  consumptionView: 2,
  fashionInvestment: 12,
  talkBreadth: 3,
  stubbornness: 5,
  emotionalStability: 3,
  replyLatency: 2,
  exBonding: 2,
  socialFilters: 3,
  controlDesire: 3,
  sharingDesire: 3,
  relationshipGoal: 3,
  coldViolenceProb: 2,
  empathyLevel: 4
})

const loadingMessages = [
  '正在整理这份不太严肃的样本...',
  '正在把输入项放进玩笑过滤器...',
  '正在校准情绪缓冲区...',
  '正在生成一份轻拿轻放的报告...',
  '都说了让你不要急, 别再点了',
  '....'
]

const rangeFields = [
  { key: 'workStability', label: '职业稳定性', hint: '1 到 5，越高越稳定', min: 1, max: 5 },
  { key: 'aestheticStyle', label: '审美风格', hint: '1 到 5，从随缘穿搭到人形 Lookbook', min: 1, max: 5 },
  { key: 'photoSkill', label: '摄影水平', hint: '1 到 5，决定朋友圈素材能否抢救', min: 1, max: 5 },
  { key: 'cookingSkill', label: '厨艺', hint: '1 到 4，从泡面工程到厨房 MVP', min: 1, max: 4 },
  { key: 'travelPlanning', label: '旅行规划', hint: '1 到 3，从随缘出发到行程 PM', min: 1, max: 3 },
  { key: 'houseworkLevel', label: '家务参与', hint: '1 到 4，生活自理模块加载程度', min: 1, max: 4 },
  { key: 'consumptionView', label: '消费观', hint: '1 到 4，花钱姿势是否优雅落地', min: 1, max: 4 },
  { key: 'talkBreadth', label: '知识面 / 接梗能力', hint: '1 到 5，聊天频道宽度', min: 1, max: 5 },
  { key: 'stubbornness', label: '任性值', hint: '1 到 10，别太满，满了像锁死配置', min: 1, max: 10 },
  { key: 'emotionalStability', label: '情绪稳态', hint: '1 到 5， 值越大情绪越稳定 ', min: 1, max: 5 },
  { key: 'replyLatency', label: '回消延迟', hint: '1 秒回，4 轮回', min: 1, max: 4 },
  { key: 'exBonding', label: '前任纠缠度', hint: '1 到 5， 纠缠越深', min: 1, max: 5 },
  { key: 'socialFilters', label: '朋友圈美化率', hint: '1 到 5，滤镜浓度检测', min: 1, max: 5 },
  { key: 'controlDesire', label: '控制欲', hint: '1 到 5，  控制欲逐递增', min: 1, max: 5 },
  { key: 'sharingDesire', label: '分享欲', hint: '1 到 5， 分享欲逐渐递增', min: 1, max: 5 },
  { key: 'relationshipGoal', label: '恋爱目的', hint: '1 纯爱，4 结婚，路线越清晰越好沟通', min: 1, max: 4 },
  { key: 'coldViolenceProb', label: '冷暴力倾向', hint: '1 到 5，静音模式触发概率', min: 1, max: 5 },
  { key: 'empathyLevel', label: '同理心', hint: '1 到 5， 共情力递增', min: 1, max: 5 }
] as const

type InputMode = 'chat' | 'form'
const inputMode = ref<InputMode>('chat')

const selectMode = async (mode: InputMode) => {
  inputMode.value = mode
  errorMessage.value = ''
  if (route.name !== 'assessment-evaluate') {
    await router.push({ name: 'assessment-evaluate' })
    return
  }
  if (mode === 'chat') {
    step.value = 'chat'
    initChatWithForm()
  } else {
    step.value = 'input'
  }
}

// [修复] 补全语法并移除冗余函数
const handleChatAnswer = async (value: any) => {
  const currentQ = getCurrentQuestion.value
  if (!currentQ) return
  
  // [修复] 如果是图像采样步骤，跳过表单字段自动映射逻辑，由 valuationImage 独立管理
  if (currentQ.inputType === 'image') {
    return await chatHandleAnswer(value, form, startAnalysis)
  }

  let val = value
  if (currentQ.field) {
    const field = currentQ.field as keyof AssessmentForm
    if (typeof form[field] === 'number') {
      val = Number(value)
    } else if (typeof form[field] === 'boolean') {
      val = value === 'true' || value === true
    }
    // @ts-ignore
    form[field] = val
  }
  await chatHandleAnswer(val, form, startAnalysis)    
}

const initChatWithForm = async () => {
  await chatInitChat(form)
}

const returnToIntroFromChat = () => {
  step.value = 'intro'
  router.push({ name: 'assessment-home' })
}

const bindChatContainerRef = (el: unknown) => {
  chatContainerRef.value = el instanceof HTMLElement ? el : null
}

// 监听当前问题，初始化滑块值
watch(chatCurrentQuestionId, () => {
  initSliderValue(form)
})

const canSubmit = computed(() => {
  return form.age >= 18 && form.height > 0 && form.visualHeight > 0 && form.weight > 0 && form.annualIncome >= 0 && !isUploadingValuationImage.value
})

const assetPreview = computed(() => {
  const snapshot = result.value?.inputSnapshot || lastInputSnapshot.value
  if (result.value) {
    if (!snapshot && isSharedReport.value) {
      return [
        { label: 'Asset', value: result.value.radar.assets },
        { label: 'Lie factor', value: typeof result.value.lieFactor === 'number' ? result.value.lieFactor : '已生成' },
        { label: 'Mode', value: result.value.marketLevel || 'Play' }
      ]
    }

    return [
      { label: 'Age', value: typeof snapshot?.age === 'number' ? snapshot.age : '已生成' },
      { label: 'Income', value: typeof snapshot?.annualIncome === 'number' ? formatCurrency(snapshot.annualIncome) : '已生成' },
      {
        label: 'Visual delta',
        value: typeof snapshot?.height === 'number' && typeof snapshot?.visualHeight === 'number'
          ? `${snapshot.visualHeight - snapshot.height >= 0 ? '+' : ''}${snapshot.visualHeight - snapshot.height}cm`
          : '已生成'
      },
    ]
  }

  return [
    { label: 'Age', value: form.age },
    { label: 'Income', value: formatCurrency(form.annualIncome) },
    { label: 'Visual delta', value: `${form.visualHeight - form.height >= 0 ? '+' : ''}${form.visualHeight - form.height}cm` }
  ]
})

const previewPanelTitle = computed(() => 'LIVE PREVIEW')

const previewPanelNote = computed(() => (
  result.value
    ? 'Loaded from the shared report. This snapshot follows the generated result.'
    : 'Private by design. Sent only when you submit.'
))

const radarItems = computed(() => {
  if (!result.value) {
    return []
  }

  return [
    { key: 'assets', label: '生存资源', value: result.value.radar.assets, quip: '钱包呼吸感' },
    { key: 'biological', label: '生物属性', value: result.value.radar.biological, quip: '身体电量' },
    { key: 'aesthetic', label: '审美溢价', value: result.value.radar.aesthetic, quip: '出片概率' },
    { key: 'emotional', label: '情绪带宽', value: result.value.radar.emotional, quip: '内存占用' },
    { key: 'social', label: '社交博弈', value: result.value.radar.social, quip: '组队能力' },
    { key: 'maintenance', label: '维护成本', value: result.value.radar.maintenance, quip: '售后复杂度' }
  ]
})

const strongestRadarItem = computed(() => {
  return [...radarItems.value].sort((a, b) => b.value - a.value)[0]
})

const resultVisualImage = computed(() => result.value?.visualImageUrl || valuationImage.value || '')

const visualPanelStats = computed(() => {
  const aesthetic = result.value?.radar.aesthetic ?? 0
  const biological = result.value?.radar.biological ?? 0
  const beautyScore = result.value?.beautyScore

  return [
    { label: '审美溢价', value: aesthetic },
    { label: '生物属性', value: biological },
    { label: '颜值采样', value: typeof beautyScore === 'number' ? beautyScore : 'N/A' }
  ]
})

const playfulVerdict = computed(() => {
  const score = result.value?.score ?? 0
  let themeColor = ''

  if (score >= 90) {
    themeColor = '#10b981' // emerald-500 - 最高等级绿色
  } else if (score >= 75) {
    themeColor = '#2563eb' // blue-600 - 高等级蓝色
  } else if (score >= 55) {
    themeColor = '#8b5cf6' // violet-500 - 中等级紫色
  } else if (score >= 30) {
    themeColor = '#f59e0b' // amber-500 - 中低等级橙色
  } else {
    themeColor = '#ef4444' // red-500 - 低等级红色
  }
  if (score >= 90) {
    return {
      title: '稀有皮肤，建议低调',
      subtitle: '拥有让人眼前一亮的魅力值，简直是行走的惊喜',
      badge: '夯',
      color: themeColor
    }
  }

  if (score >= 75) {
    return {
      title: '品质在线，值得信赖',
      subtitle: '各方面都表现不错，是那种让人觉得很舒服的存在',
      badge: '顶级',
      color: themeColor

    }
  }

  if (score >= 55) {
    return {
      title: '潜力股选手',
      subtitle: '已经很棒了，再打磨一下就是精品',
      badge: '人上人',
      color: themeColor

    }
  }

  if (score >= 30) {
    return {
      title: '成长型选手',
      subtitle: '基础不错，还有很大提升空间，未来可期。',
      badge: 'NPC',
      color: themeColor

    }
  }

  return {
    title: '原生态宝藏',
    subtitle: '先别急着破防，每个人都有自己的闪光点，这份报告只是记录当下的状态',
    badge: '拉完了',
    color: themeColor

  }
})

const funFacts = computed(() => {
  const strongest = strongestRadarItem.value
  return [
    {
      label: '本局高光',
      value: strongest ? strongest.label : '等待生成',
      text: strongest ? `${strongest.quip} 达到 ${strongest.value} 分，属于系统偷偷加星标的模块。` : '雷达图加载后会自动点亮。'
    },
    {
      label: '免责声明',
      value: '娱乐模式',
      text: '这不是身价评估，也不是人格审判，只是一张带点梗味的自我观察卡。'
    },
    {
      label: '建议心态',
      value: '轻拿轻放',
      text: '分数可以看看，别往心里搬家。真正的人不应该被 0 到 100 装进盒子。'
    }
  ]
})

const resultChips = computed(() => {
  const score = result.value?.score ?? 0
  const chips = [
    { label: '报告性质', value: '娱乐观测' },
    { label: '心理负担', value: score >= 60 ? '轻量级' : '请勿当真' },
    { label: '推荐动作', value: '笑一下再看' }
  ]

  if (result.value?.beautyScore !== undefined) {
    chips.splice(1, 0, { label: '颜值评估', value: `${result.value.beautyScore} pts` })
  }
  return chips
})

function buildAssessmentPayload() {
  const payload = {   
    gender: form.gender,
    age: form.age,
    height: form.height,
    visualHeight: form.visualHeight,
    weight: form.weight,
    hairStatus: form.hairStatus,
    eyeStatus: form.eyeStatus,
    annualIncome: Math.round(form.annualIncome * 100),
    workStability: form.workStability,
    houseStatus: form.houseStatus,
    carLevel: form.carLevel,
    parentPension: form.parentPension,
    familyStructure: form.familyStructure,
    geneticRisk: form.geneticRisk,
    aestheticStyle: form.aestheticStyle,
    photoSkill: form.photoSkill,
    cookingSkill: form.cookingSkill,
    travelPlanning: form.travelPlanning,
    houseworkLevel: form.houseworkLevel,
    extraSkills: form.extraSkills,
    petType: form.petType,
    consumptionView: form.consumptionView,
    fashionInvestment: form.fashionInvestment,
    talkBreadth: form.talkBreadth,
    stubbornness: form.stubbornness,
    emotionalStability: form.emotionalStability,
    replyLatency: form.replyLatency,
    exBonding: form.exBonding,
    socialFilters: form.socialFilters,
    controlDesire: form.controlDesire,
    sharingDesire: form.sharingDesire,
    relationshipGoal: form.relationshipGoal,
    coldViolenceProb: form.coldViolenceProb,
    empathyLevel: form.empathyLevel
  }
  if (userLocation.value) {
    Object.assign(payload, {
      latitude: userLocation.value.latitude,
      longitude: userLocation.value.longitude
    })
  }

  // 如果已有上传成功的图片 name，则将其作为 imageUrl 传递给评估接口
  if (valuationImageServerName.value) {
    Object.assign(payload, { imageUrl: valuationImageServerName.value })
  }
  return payload
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(value)
}

function normalizeScore(value: unknown, fallback = 0) {
  const numberValue = Number(value ?? fallback)
  if (Number.isNaN(numberValue)) {
    return fallback
  }
  return Math.max(0, Math.min(100, Math.round(numberValue)))
}

function normalizeResult(payload: any): AssessmentResult {
  const source = (payload || {}) as any
  const radar = (source.radar || {}) as any
  const inputSnapshot = source.inputSnapshot || source.input || source.form || source.request || null
  const annualIncome = inputSnapshot?.annualIncome
  const normalizedAnnualIncome = typeof annualIncome === 'number'
    ? annualIncome > 10000000 ? Math.round(annualIncome / 100) : annualIncome
    : undefined

  return {
    score: normalizeScore(source.score),
    marketLevel: source.marketLevel || '评估完成',
    report: source.report || '暂无详细报告内容...',
    lieFactor: typeof source.lieFactor === 'number' ? source.lieFactor : undefined,
    beautyScore: typeof source.beautyScore === 'number' ? source.beautyScore : undefined,
    visualImageUrl: source.visualImageUrl || source.imageUrl || source.photoUrl || source.image || undefined,
    shareId: source.shareId,     inputSnapshot: inputSnapshot
      ? {
          annualIncome: normalizedAnnualIncome,
          age: typeof inputSnapshot.age === 'number' ? inputSnapshot.age : undefined,
          height: typeof inputSnapshot.height === 'number' ? inputSnapshot.height : undefined,
          visualHeight: typeof inputSnapshot.visualHeight === 'number' ? inputSnapshot.visualHeight : undefined
        }
      : undefined,
    radar: {
      assets: normalizeScore(radar.assets),
      biological: normalizeScore(radar.biological),
      aesthetic: normalizeScore(radar.aesthetic),
      emotional: normalizeScore(radar.emotional),
      social: normalizeScore(radar.social),
      maintenance: normalizeScore(radar.maintenance)
    },
    advice: Array.isArray(source.advice) ? source.advice : []
  }
}

function startLoadingMessages() {
  let index = 0
  loadingMsg.value = loadingMessages[index]
  loadingTimer = window.setInterval(() => {
    index += 1
    loadingMsg.value = loadingMessages[index % loadingMessages.length]
  }, 900)
} 

function stopLoadingMessages() {
  if (loadingTimer) {
    window.clearInterval(loadingTimer)
    loadingTimer = undefined
  }
}

async function loadSharedAssessment(shareId: string) {
  if (activeShareId === shareId && result.value) {
    step.value = 'result'
    isSharedReport.value = true
    await nextTick()
    renderRadar()
    return
  }

  activeShareId = shareId
  isSharedReport.value = true
  loadingMsg.value = '正在从尘埃中恢复报告...'
  errorMessage.value = ''
  result.value = null
  lastInputSnapshot.value = null
  step.value = 'loading'

  try {
    result.value = normalizeResult(await fetchAssessmentShare(shareId))
    step.value = 'result'
    await nextTick()
    renderRadar()
  } catch (e) {
    activeShareId = ''
    errorMessage.value = '报告已过期或不存在'
    isSharedReport.value = false
    step.value = 'intro'
    router.replace({ name: 'assessment-home' })
  }
}

async function syncAssessmentRoute() {
  const legacyShareId = typeof route.query.id === 'string' ? route.query.id : ''
  if (legacyShareId) {
    await router.replace({ name: 'assessment-share', params: { shareId: legacyShareId } })
    return
  }

  if (route.name === 'assessment-share') {
    const shareId = String(route.params.shareId || '')
    if (shareId) {
      await loadSharedAssessment(shareId)
      return
    }
    router.replace({ name: 'assessment-home' })
    return
  }

  if (route.name === 'assessment-evaluate') {
    isSharedReport.value = false
    errorMessage.value = ''
    
    // 👇 根据当前的 inputMode 决定给 step 赋予 'chat' 还是 'input' 
    // 即区分是对话模式还是快速模式
    if (inputMode.value === 'chat') {
      step.value = 'chat'
      initChatWithForm()
    } else {
      step.value = 'input'
    }
    return
  }

  if (route.name === 'assessment-result') {
    if (!result.value) {
      router.replace({ name: 'assessment-home' })
      return
    }
    step.value = 'result'
    await nextTick()
    renderRadar()
    return
  }

  if (route.name === 'assessment-processing') {
    if (!isAnalysisRunning.value && !result.value) {
      router.replace({ name: 'assessment-evaluate' })
      return
    }
    step.value = 'loading'
    return
  }

  activeShareId = ''
  isSharedReport.value = false
  result.value = null
  lastInputSnapshot.value = null
  errorMessage.value = ''
  step.value = 'intro'
}

watch(() => route.fullPath, () => {
  void syncAssessmentRoute()
}, { immediate: true })

function startOwnAssessmentFromShare() {
  result.value = null
  lastInputSnapshot.value = null
  errorMessage.value = ''
  isSharedReport.value = false
  step.value = 'intro'
  router.push({ name: 'assessment-home' })
}

async function startAnalysis() {
  if (!canSubmit.value) {
    errorMessage.value = '请确认年龄不低于 18，收入、资产和负债不能为负数。'
    return
  }

  errorMessage.value = ''
  result.value = null
  lastInputSnapshot.value = {
    age: form.age,
    annualIncome: form.annualIncome,
    height: form.height,
    visualHeight: form.visualHeight
  }
  isAnalysisRunning.value = true
  step.value = 'loading'
  startLoadingMessages()
  await router.push({ name: 'assessment-processing' })

  try {
    result.value = normalizeResult(await evaluateAssessment(buildAssessmentPayload(), form.gender))
  } catch (error) {
    step.value = 'input'
    if (route.name !== 'assessment-evaluate') {
      router.replace({ name: 'assessment-evaluate' })
    }
    errorMessage.value = axios.isAxiosError(error) && error.response?.data?.message
      ? error.response.data.message
      : error instanceof Error
        ? error.message
        : '访问人数太多啦，评估功能暂不可用呢，WWWW'
    return
  } finally {
    isAnalysisRunning.value = false
    stopLoadingMessages()
  }

  step.value = 'result'
  if (route.name !== 'assessment-result') {
    await router.push({ name: 'assessment-result' })
  }

  await nextTick()
  try {
    renderRadar()
  } catch (error) {
    console.warn('雷达图渲染失败:', error)
  }
}

function resetAssessment() {
  result.value = null
  lastInputSnapshot.value = null
  errorMessage.value = ''
  valuationImage.value = null // [修复] 重置评估时清空采样图
  valuationImageServerName.value = null // 清空图片名称
  step.value = 'input'
  chart?.dispose()
  chart = null
  router.push({ name: 'assessment-evaluate' })
}

function renderRadar() {
  const chartElement = document.getElementById('radar-chart')
  if (!chartElement || !result.value) {
    return
  }

  chart?.dispose()
  chart = echarts.init(chartElement)
  const radar = result.value.radar

  chart.setOption({
    backgroundColor: 'transparent',
    radar: {
      radius: '68%',
      indicator: [
        { name: '生存资源', max: 100 },
        { name: '生物属性', max: 100 },
        { name: '审美溢价', max: 100 },
        { name: '情绪带宽', max: 100 },
        { name: '社交博弈', max: 100 },
        { name: '维护成本', max: 100 }
      ],
      axisName: { color: '#475569', fontSize: 12 },
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.35)' } },
      splitArea: { areaStyle: { color: ['rgba(248, 250, 252, 0.92)', 'rgba(239, 246, 255, 0.82)'] } },
      axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.45)' } }
    },
    series: [{
      type: 'radar',
      data: [{
        value: [radar.assets, radar.biological, radar.aesthetic, radar.emotional, radar.social, radar.maintenance],
        areaStyle: { color: 'rgba(37, 99, 235, 0.2)' },
        lineStyle: { color: '#2563eb', width: 2 },
        itemStyle: { color: '#10b981' },
        symbolSize: 5
      }]
    }]
  })

  window.addEventListener('resize', resizeChart)
}

function resizeChart() {
  chart?.resize()
}

onUnmounted(() => {
  stopLoadingMessages()
  window.removeEventListener('popstate', handleAssessmentBack)
  window.removeEventListener('resize', resizeChart)
  chart?.dispose()
})

const navShowUserMenu = ref(false)
const navIsDark = ref(false)

function handleNavigate(sectionId: string) {
  const target =
    sectionId === 'posts' ? 'blog'
    : sectionId === 'assessment' ? 'assessment-home'
    : sectionId === 'guestbook' ? 'blog-guestbook'
    : sectionId
  router.push({ name: target })
}

function handleNavOpenLogin() {
  router.push({ name: 'home' })
}

function handleNavOpenProfile() { router.push({ name: 'profile' }) }
function handleNavOpenDashboard() { router.push({ name: 'dashboard' }) }
function handleNavOpenQuantLab() { router.push({ name: 'quant-lab' }) }
function handleNavOpenSystem() { router.push({ name: 'system-user' }) }
function handleNavOpenSearch() {}
function handleNavOpenAiAssistant() {}
function handleNavLogout() {
  localStorage.removeItem('authToken')
  location.reload()
}
function handleNavToggleDark() { navIsDark.value = !navIsDark.value }
function handleNavCloseUserMenu() { navShowUserMenu.value = false }
function handleNavToggleStatus() {}
</script>

<template>
  <main class="assessment-root" :class="{ 'is-chat-root': step === 'chat' }">
    <AppNavbar
      v-if="step !== 'chat'"
      :is-logged-in="hasAuthToken()"
      :login-user="loginUser"
      :show-user-menu="navShowUserMenu"
      :is-dark="navIsDark"
      @navigate="handleNavigate"
      @open-profile="handleNavOpenProfile"
      @open-dashboard="handleNavOpenDashboard"
      @open-system="handleNavOpenSystem"
      @open-quant-lab="handleNavOpenQuantLab"
      @open-login="handleNavOpenLogin"
      @toggle-status="handleNavToggleStatus"
      @open-search="handleNavOpenSearch"
      @logout="handleNavLogout"
      @toggle-dark="handleNavToggleDark"
      @close-user-menu="handleNavCloseUserMenu"
      @open-ai-assistant="handleNavOpenAiAssistant"
    />

    <section v-if="step === 'intro'" class="intro-stage animate-fade-in">
      <!-- 文案放在左侧 -->
      <div class="intro-copy">
        <span class="eyebrow">DIGITAL MIRROR / ALGORITHMIC SOUL</span>
        <h1 class="art-title">
          数字洪流中<br />
          重构你的<span class="text-gradient">感性画像</span>
        </h1>
        <p class="art-desc">捕捉潜意识里的逻辑碎屑，通过算法推演出你在“人间市场”的估值。这不仅是一场关于参数的校准，更是一次关于自我的感性解码。</p>
        <div class="intro-warning">
          <span>进入测试后，表单里的数据只是默认初始值。请改成你自己的情况，再生成报告。</span>
        </div>

        <div class="intro-helper-links">
          <span class="helper-label">还没准备好性格参数？</span>
          <a href="https://www.16personalities.com/ch" target="_blank" rel="noopener">
            <span class="helper-icon">🧩</span>
            16Personalities (MBTI) 测试
            <ExternalLink :size="12" />
          </a>
        </div>
        
        <div class="mode-selection">
          <div class="mode-cards">
            <div class="mode-card recommended" @click="selectMode('chat')">
              <div class="mode-badge">推荐</div>
              <div class="mode-icon">
                <Sparkles :size="32" />
              </div>
              <h4 class="mode-name">🤖 正式填写</h4>
              <ul class="mode-features">
                <li>• 与估值助手对话互动</li>
                <li>• 趣味问答，轻松有趣</li>
                <li>• 个性化问题路径</li>
                <li>• 预计耗时 3-4 分钟</li>
              </ul>
              <button class="mode-button primary">
                <Sparkles :size="18" />
                <span>✨ 开始探索</span>
              </button>
            </div>
            <div class="mode-card" @click="selectMode('form')">
              <div class="mode-icon">
                <Zap :size="32" />
              </div>
              <h4 class="mode-name">⚡ 快速模式</h4>
              <ul class="mode-features">
                <li>• 传统表单填写</li>
                <li>• 高效直接，一目了然</li>
                <li>• 适合老用户或赶时间</li>
                <li>• 预计耗时 1-2 分钟</li>
              </ul>
              <button class="mode-button secondary">
                <Zap :size="18" />
                <span>🚀 快速开始</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 预览面板放在右侧 -->
      <aside class="intro-preview" aria-label="报告预览">
        <!-- 预览面板的 HTML 结构保持不变，因为之前已经调整过样式 -->
        <div class="preview-bg-deco" aria-hidden="true">
          <div class="p-orb p-orb-1"></div>
          <div class="p-orb p-orb-2"></div>
        </div>

        <div class="preview-content">
          <div class="intro-preview-top">
            <span class="panel-kicker">REPORT PREVIEW</span>
            <div class="preview-status-pill">
              <Sparkles :size="12" />
              <span>Awaiting Logic</span>
            </div>
          </div>

          <div class="intro-preview-score-card">
            <div class="score-card-label">预估指数</div>
            <div class="score-card-value">
              <span class="score-placeholder">??</span>
              <span class="score-unit">PTS</span>
            </div>
            <div class="score-card-glow"></div>
          </div>

          <div class="intro-preview-metrics">
            <div class="metric-item" style="--val: 74%">
              <div class="metric-label"><span>生存资源</span><b>S-74</b></div>
              <div class="metric-track"><div class="metric-fill"></div></div>
            </div>
            <div class="metric-item" style="--val: 58%">
              <div class="metric-label"><span>情绪带宽</span><b>E-58</b></div>
              <div class="metric-track"><div class="metric-fill"></div></div>
            </div>
            <div class="metric-item" style="--val: 86%">
              <div class="metric-label"><span>审美溢价</span><b>A-86</b></div>
              <div class="metric-track"><div class="metric-fill"></div></div>
            </div>
          </div>
          <p class="preview-hint">报告包含六维画像映射、深度带梗解读及一份极具审美力的数字海报。</p>
        </div>
      </aside>

      <div class="intro-points" aria-label="测试亮点">
        <div>
          <strong>先调数据</strong>
          <span>默认值只是起点，改成自己的才有意思。</span>
        </div>
        <div>
          <strong>再看报告</strong>
          <span>系统会把输入转成六维画像和带梗解读。</span>
        </div>
        <div>
          <strong>最后分享</strong>
          <span>生成海报或分享链接，看看朋友怎么接梗。</span>
        </div>
      </div>
    </section>

    <section v-if="shouldShowHero" class="assessment-hero">      <div class="hero-copy">
        <span class="eyebrow">SATIRE FIRST / DATA SECOND</span>
        <h1>人间估值</h1>
        <p>轻松填写，静静欣赏。这会是一份有趣的报告，但它永远不会定义真实的你。</p>

      </div>
      <aside class="hero-panel" aria-label="当前输入摘要">
        <span class="panel-kicker">{{ previewPanelTitle }}</span>
        <div class="preview-grid">
          <div v-for="item in assetPreview" :key="item.label">
            <span>{{ item.label }}</span>
            <strong>{{ item.value }}</strong>
          </div>
        </div>
        <p class="preview-note">{{ previewPanelNote }}</p>
      </aside>
    </section>

    <!-- [新增] 聊天式填写界面 -->
    <section v-if="step === 'chat'" class="chat-stage animate-fade-in">
      <div class="chat-ambient chat-ambient-left" aria-hidden="true">
        <span>01</span>
        <strong>PROFILE SCAN</strong>
        <i></i>
        <i></i>
        <i></i>
      </div>
      <div class="chat-container">
        <!-- 顶部进度条 -->
        <div class="chat-header">
          <button class="chat-back-btn" type="button" @click="returnToIntroFromChat" aria-label="返回">
            <ChevronLeft :size="20" />
          </button>
          <div class="chat-progress-info">
            <span class="chat-stage-name">{{ stageNames[currentStage] }}</span>
            <span class="chat-step-indicator">
              {{ currentQuestionNumber ? `Question ${currentQuestionNumber}/${totalQuestions}` : `Ready / ${totalQuestions}` }}
            </span>
          </div>
          <div class="chat-progress-bar">
            <div class="chat-progress-fill" :style="{ width: stageProgress + '%' }"></div>
          </div>
        </div>
        
        <!-- 对话区域 -->
        <div :ref="bindChatContainerRef" class="chat-messages">
          <div 
            v-for="msg in chatMessages" 
            :key="msg.id"
            class="chat-message"
            :class="[msg.type, { 'is-active-question': msg.questionId === chatCurrentQuestionId }]"
          >
            <div class="chat-avatar" v-if="msg.type === 'bot'">
              <div class="avatar-robot">🤖</div>
            </div>
            <div class="chat-bubble">
              <div class="bubble-content">{{ msg.content }}</div>
              
              <!-- 选项按钮 -->
              <div v-if="msg.options && msg.type === 'bot' && msg.questionId === chatCurrentQuestionId" class="bubble-options">
                <button 
                  v-for="opt in msg.options" 
                  :key="opt.label"
                  class="option-btn"
                  type="button"
                  @click="handleChatAnswer(opt.value)"
                >
                  {{ opt.label }}
                </button>
              </div>
              
              <!-- 滑块输入 -->
              <div v-if="msg.questionId === chatCurrentQuestionId && getCurrentQuestion?.inputType === 'slider'">
                <div class="bubble-control">
                  <div class="slider-display">
                    <span class="slider-value">{{ sliderValue }}</span>
                    <span class="slider-unit">{{ getCurrentQuestion.hint }}</span>
                  </div>
                  <input 
                    type="range" 
                    :min="getCurrentQuestion.range?.min" 
                    :max="getCurrentQuestion.range?.max" 
                    :step="getCurrentQuestion.range?.step || 1"
                    v-model.number="sliderValue"
                    class="slider-input"
                  />
                  <button class="slider-confirm" type="button" @click="handleChatAnswer(sliderValue)">
                    <Send :size="16" />
                    <span>确认</span>
                  </button>
                </div>
              </div>
              
              <!-- 数字输入 -->
              <div v-if="msg.questionId === chatCurrentQuestionId && getCurrentQuestion?.inputType === 'number'">
                <div class="bubble-input">
                  <input 
                    type="number" 
                    v-model.number="userInput"
                    :placeholder="getCurrentQuestion.hint"
                    class="text-input"
                    @keyup.enter="handleChatAnswer(userInput)"
                  />
                  <button class="input-confirm" type="button" @click="handleChatAnswer(userInput)">
                    <Send :size="16" />
                  </button>
                </div>
              </div>

              <!-- [新增] 对话模式下的视觉采样组件 -->
              <div v-if="msg.questionId === chatCurrentQuestionId && getCurrentQuestion?.inputType === 'image'">
                <div class="bubble-upload-zone" :class="{ 'has-image': valuationImage }">
                  <div v-if="!valuationImage" class="upload-placeholder" @click="triggerImageUpload">
                    <div class="scan-line"></div>
                    <Camera :size="24" />
                    <span>点击开启视觉特征扫描</span>
                    <small>解析审美溢价与皮肤特质</small>
                  </div>
                  <div v-else class="upload-preview-wrap">
                    <img :src="valuationImage" class="upload-preview" alt="Biometric Sample" />
                    <div class="scan-overlay"></div>
                    <button class="re-upload-btn" @click="triggerImageUpload">
                      <X :size="14" />
                    </button>
                  </div>
                  <button 
                    v-if="valuationImage" 
                    class="chat-confirm-btn" 
                    type="button"
                    :disabled="isUploadingValuationImage"
                    @click="handleChatAnswer('IMAGE_SAMPLED')"
                  >
                    {{ isUploadingValuationImage ? '正在上传视觉样本...' : '确认采样数据并继续' }}
                  </button>
                  <button 
                    v-else 
                    class="chat-skip-btn" 
                    @click="handleChatAnswer('SKIPPED')"
                  >跳过此步骤</button>
                </div>
              </div>
            </div>
            <div class="chat-avatar" v-if="msg.type === 'user'">
              <div class="avatar-user">👤</div>
            </div>
          </div>
          
          <!-- 正在输入指示器 -->
          <div v-if="isTyping" class="chat-message bot">
            <div class="chat-avatar">
              <div class="avatar-robot">🤖</div>
            </div>
            <div class="chat-bubble typing">
              <div class="typing-dots">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="chat-ambient chat-ambient-right" aria-hidden="true">
        <span>33</span>
        <strong>MARKET SIGNALS</strong>
        <i></i>
        <i></i>
        <i></i>
      </div>
    </section>

    <section v-if="step === 'input'" class="assessment-layout animate-fade-in">
      <form class="input-panel" @submit.prevent="startAnalysis">
        <!-- [新增] 快速模式下的顶部采样位 -->
        <div class="form-visual-sampler">
          <div class="sampler-info">
            <span class="panel-kicker">OPTIONAL SCAN</span>
            <h3>视觉特征采样</h3>
            <p>上传一张照片以激活算法对“审美溢价”维度的加成校验。</p>
          </div>
          <div
            class="sampler-box"
            :class="{ 'has-img': valuationImage, uploading: isUploadingValuationImage }"
            @click="triggerImageUpload"
          >
            <div v-if="!valuationImage" class="sampler-empty">
               <span class="sampler-orbit" aria-hidden="true">
                 <Sparkles :size="22" />
               </span>
               <strong>{{ isUploadingValuationImage ? 'SCANNING' : 'START SCAN' }}</strong>
               <small>点击上传照片</small>
            </div>
            <template v-else>
              <img :src="valuationImage" class="sampler-img" />
              <div class="sampler-scan-line"></div>
              <div class="sampler-mask">
                <span>{{ isUploadingValuationImage ? 'UPLOADING' : 'REPLACE' }}</span>
              </div>
            </template>
          </div>
        </div>

        <div class="input-note">
            <div class="note-header">
                <span class="note-emoji">🎭</span>
                <strong>开始你的表演吧</strong>
            </div>
            <p class="note-content">
                这是一份纯娱乐的估值报告，数据仅用于生成带梗的画像。<br>
                <strong>分数不构成任何真实评价，笑一笑就行～</strong>
            </p>
        </div>

        <div class="form-section-title">          
          <strong>基础建模与资信评估</strong>
        </div>
        <div class="form-grid">
          <div class="field field-wide">
            <label>评估模型</label>
            <div class="model-picker">
              <button type="button" @click="form.gender = 'MALE'" :class="{ active: form.gender === 'MALE' }">男性模型</button>
              <button type="button" @click="form.gender = 'FEMALE'" :class="{ active: form.gender === 'FEMALE' }">女性模型</button>
            </div>
          </div>

          <label class="field">
            <span>年龄</span>
            <input v-model.number="form.age" type="number" min="18" max="100" />
          </label>

          <label class="field">
            <span>净身高 cm</span>
            <input v-model.number="form.height" type="number" min="120" max="230" />
          </label>

          <label class="field">
            <span>视觉身高 cm</span>
            <input v-model.number="form.visualHeight" type="number" min="120" max="240" />
          </label>

          <label class="field">
            <span>体重 kg</span>
            <input v-model.number="form.weight" type="number" min="35" max="180" step="0.1" />
          </label>

          <label class="field">
            <span>年薪 CNY（页面填元，提交自动转分）</span>
            <input v-model.number="form.annualIncome" type="number" min="0" step="1000" />
          </label>

          <label class="field">
            <span>发量状态</span>
            <select v-model.number="form.hairStatus">
              <option :value="0">秃</option>
              <option :value="1">稀</option>
              <option :value="2">平</option>
              <option :value="3">茂</option>
            </select>
          </label>

          <label class="field">
            <span>视力 / 美化习惯</span>
            <select v-model.number="form.eyeStatus">
              <option :value="0">框架</option>
              <option :value="1">素颜</option>
              <option :value="2">美瞳</option>
            </select>
          </label>

          <label class="field">
            <span>房产</span>
            <select v-model.number="form.houseStatus">
              <option :value="0">租</option>
              <option :value="1">有房有贷</option>
              <option :value="2">红本在手</option>
            </select>
          </label>

          <label class="field">
            <span>车辆</span>
            <select v-model.number="form.carLevel">
              <option :value="0">无车</option>
              <option :value="1">代步车</option>
              <option :value="2">中高端</option>
              <option :value="3">豪华</option>
            </select>
          </label>

          <label class="field">
            <span>父母养老</span>
            <select v-model.number="form.parentPension">
              <option :value="0">压力较大</option>
              <option :value="1">普通</option>
              <option :value="2">较稳</option>
              <option :value="3">无压力</option>
            </select>
          </label>

          <label class="field">
            <span>家庭结构</span>
            <select v-model.number="form.familyStructure">
              <option :value="0">多子</option>
              <option :value="1">独生</option>
            </select>
          </label>

          <label class="field">
            <span>遗传风险</span>
            <select v-model="form.geneticRisk">
              <option :value="false">无明显风险</option>
              <option :value="true">存在风险</option>
            </select>
          </label>

          <label class="field">
            <span>技能特长数量</span>
            <input v-model.number="form.extraSkills" type="number" min="0" max="20" />
          </label>

          <label class="field">
            <span>宠物类型</span>
            <select v-model.number="form.petType">
              <option :value="0">无宠物</option>
              <option :value="1">猫</option>
              <option :value="2">狗</option>
              <option :value="3">猫狗双全</option>
              <option :value="4">其他</option>
            </select>
          </label>

          <label class="field">
            <span>穿搭预算占比 %</span>
            <input v-model.number="form.fashionInvestment" type="number" min="0" max="100" step="0.1" />
          </label>
        </div>

        <div class="form-section-title spaced">
          
          <strong>软性标签与心理溢价</strong>
        </div>
        <div class="range-grid">
          <label v-for="field in rangeFields" :key="field.key" class="range-field">
            <div>
              <span>{{ field.label }}</span>
              <small>{{ field.hint }}</small>
            </div>
            <strong>{{ form[field.key] }}</strong>
            <input v-model.number="form[field.key]" type="range" :min="field.min" :max="field.max" />
          </label>
        </div>

        <p v-if="errorMessage" class="error-banner">{{ errorMessage }}</p>
        <button class="submit-button" type="submit" :disabled="!canSubmit">生成报告</button>
      </form>
    </section>

    <section v-else-if="step === 'loading'" class="loading-panel">
      <div class="scanner"></div>
      <p>{{ loadingMsg }}</p>
    </section>

    <section v-else-if="result" class="result-stage animate-zoom-in">
      <div class="result-hero-card" :style="{ '--verdict-color': playfulVerdict.color }">
        <div class="result-copy">
          <div class="result-meta-rail">
            <span>REPORT READY</span>
            <span>{{ result.marketLevel }}</span>
            <span v-if="resultVisualImage">VISUAL SAMPLED</span>
          </div>
          <h2>{{ playfulVerdict.title }}</h2>
          <p>{{ playfulVerdict.subtitle }}</p>
          <div class="result-chip-row">
            <div v-for="chip in resultChips" :key="chip.label">
              <span>{{ chip.label }}</span>
              <strong>{{ chip.value }}</strong>
            </div>
          </div>
          <div class="soft-warning">娱乐报告，不构成任何人生、情感、婚恋或经济建议。请把它当成一张会开玩笑的镜子。</div>
        </div>

        <aside class="result-visual-panel">
          <div class="visual-sample-card" :class="{ empty: !resultVisualImage }">
            <img v-if="resultVisualImage" :src="resultVisualImage" alt="Visual Sample" />
            <div v-else class="visual-sample-empty">
              <Sparkles :size="28" />
              <span>NO VISUAL SAMPLE</span>
            </div>
            <div class="visual-sample-caption">
              <span>VISUAL SIGNAL</span>
              <strong>{{ resultVisualImage ? '样本已纳入估值' : '未启用图像采样' }}</strong>
            </div>
          </div>

          <div class="score-orb">
            <div class="score-ring-label">AETHER SCORE</div>
            <span class="badge-highlight">{{ playfulVerdict.badge }}</span>
            <strong>{{ result.score }}</strong>
            <em>{{ result.marketLevel }}</em>
          </div>

          <div class="visual-stat-grid">
            <div v-for="stat in visualPanelStats" :key="stat.label">
              <span>{{ stat.label }}</span>
              <strong>{{ stat.value }}</strong>
            </div>
          </div>
        </aside>
      </div>

      <div class="result-grid">
        <section class="insight-card">
          <div class="panel-heading compact-heading">
            <span>SNAPSHOT</span>
            <h2>报告快照</h2>
          </div>

          <div class="insight-layout">
            <div v-if="resultVisualImage" class="visual-analysis-mini">
              <img :src="resultVisualImage" alt="Visual Sample Detail" />
              <div>
                <span>VISUAL SAMPLE</span>
                <strong>图像已参与本次娱乐估值</strong>
                <p>作为审美溢价与生物属性的辅助信号，不代表真实颜值判断。</p>
              </div>
            </div>

            <div class="fun-list compact">
              <div v-for="fact in funFacts" :key="fact.label">
                <span>{{ fact.label }}</span>
                <strong>{{ fact.value }}</strong>
                <p>{{ fact.text }}</p>
              </div>
            </div>

            <div class="dimension-list compact">
              <div v-for="item in radarItems" :key="item.key" class="dimension-item">
                <div>
                  <strong>{{ item.label }}</strong>
                  <span>{{ item.quip }}</span>
                </div>
                <div class="mini-meter" :style="{ '--meter': `${item.value}%` }">
                  <i></i>
                </div>
                <b>{{ item.value }}</b>
              </div>
            </div>
          </div>
        </section>

        <section class="chart-card">
          <div class="panel-heading compact-heading">
            <span>RADAR</span>
            <h2>六维画像</h2>
          </div>
          <div id="radar-chart" class="radar-chart"></div>

          <div class="radar-report-panel">
            <div class="radar-report-heading">
              <span>REPORT</span>
              <strong>报告解读</strong>
            </div>
            <div class="memo-toolbar">
              <i></i>
              <i></i>
              <i></i>
              <span>Generated-by-Nextify</span>
            </div>
            <p>{{ result.report }}</p>
          </div>
        </section>

        <section v-if="result.advice?.length" class="advice-card">
          <span class="panel-kicker">PATCH NOTES</span>
          <h3>下个版本可以更新这些</h3>
          <div class="advice-grid">
            <div v-for="item in result.advice" :key="item">{{ item }}</div>
          </div>
        </section>
      </div>

      
       <template v-if="!isSharedReport">
        <div class="result-actions animate-fade-in">
          <button class="submit-button gold-action" @click="savePoster" :disabled="isGenerating">
            {{ isGenerating ? '正在渲染...' : '生成估值海报' }}
          </button>
          <div class="share-action-wrap">
            <button class="secondary-button share-trigger" @click="isShareMenuOpen = !isShareMenuOpen">
              <Share2 :size="18" />
              <span>分享</span>
            </button>
            <div v-if="isShareMenuOpen" class="share-menu">
              <button type="button" @click="copyShareLink">
                <Link :size="18" />
                <span>复制分享链接</span>
              </button>
              <button type="button" @click="openWechatShare">
                <MessageCircle :size="18" />
                <span>分享到微信</span>
              </button>
            </div>
          </div>
          <button class="secondary-button donate-button" @click="openDonate">
             ☕ 请作者喝杯咖啡
          </button>
          <button class="secondary-button" @click="resetAssessment">重新评估</button>
        </div>
      </template>
      <template v-else>
        <div class="shared-report-actions animate-fade-in">
          <div class="shared-action-copy">
            <span class="panel-kicker">YOUR TURN</span>
            <strong>看完这份报告，也给自己跑一次估值</strong>
            <p>这是一份娱乐测试，进入后记得把默认初始值改成自己的情况。</p>
          </div>
          <div class="shared-action-buttons">
            <button class="submit-button shared-primary-action" type="button" @click="startOwnAssessmentFromShare">
              我也测测
            </button>
            <button class="secondary-button shared-secondary-action" type="button" @click="copyAssessmentInviteLink">
              复制测试链接
            </button>
          </div>
        </div>
      </template>

       <Teleport to="body">
          <div v-if="isDonateOpen" class="wechat-share-layer" @click.self="isDonateOpen = false">
            <div class="wechat-share-dialog">
              <button class="wechat-share-close" type="button" @click="isDonateOpen = false">
                <X :size="18" />
              </button>
              <div class="wechat-share-icon">☕</div>
              <h3>请作者喝杯咖啡</h3>
              <p>扫码支付宝转账，感谢支持 🙏</p>
              <div class="wechat-qr-box">
                <canvas ref="donateQrCanvasRef" width="188" height="188"></canvas>
              </div>
              <p style="font-size:12px;color:#94a3b8;margin-top:8px;">手机端点击按钮可直接跳转支付宝</p>
            </div>
        </div>
        <div v-if="isWechatShareOpen" class="wechat-share-layer" @click.self="isWechatShareOpen = false">
          <div class="wechat-share-dialog">
            <button class="wechat-share-close" type="button" aria-label="关闭" @click="isWechatShareOpen = false">
              <X :size="18" />
            </button>
            <div class="wechat-share-icon">
              <MessageCircle :size="28" />
            </div>
            <h3>分享到微信</h3>
            <div class="wechat-share-copy">{{ assessmentShareTitle }}｜快来市场测试一下吧</div>
            <p v-if="isWechatBrowser()">请点击微信右上角菜单，将这份报告发送给朋友或分享到朋友圈。</p>
            <p v-else>用微信扫描二维码，打开后即可发送给朋友或分享到朋友圈。</p>
            <div class="wechat-qr-box">
              <canvas ref="wechatQrCanvasRef" width="188" height="188"></canvas>
            </div>
            <button class="secondary-button wechat-copy-link" type="button" @click="copyShareLink">
              <Link :size="17" />
              <span>复制链接</span>
            </button>
          </div>
        </div>
      </Teleport>
 
      <div ref="posterRef" class="poster-canvas">

        <!-- ① 顶部色条 -->
        <div class="poster-accent-bar" :style="{ background: playfulVerdict.color }"></div>

        <div class="poster-inner">

          <!-- ② 品牌行 -->
          <div class="poster-brand-row">
            <div class="poster-brand-dot" :style="{ background: playfulVerdict.color }"></div>
            <span class="poster-brand-name">Aether Valuation</span>
            <span class="poster-brand-ver">人间估值</span>
          </div>

          <!-- ③ HERO 区 -->
          <div class="poster-hero">
            <div class="poster-hero-grid"></div>

            <!-- 数字行：inline-flex，数字左，badge右上角自然跟随 -->
            <div class="poster-hero-num-row">
              <span class="poster-score-num" :style="{ color: playfulVerdict.color }">{{ result.score }}</span>
              <div class="poster-hero-badge" :style="{ background: playfulVerdict.color }">{{ playfulVerdict.badge }}</div>
            </div>

            <!-- 市场级别：独占一行，不挤数字 -->
            <div class="poster-hero-market" :style="{ color: playfulVerdict.color }">{{ result.marketLevel }}</div>

            <!-- 英文小字装饰 -->
            <div class="poster-hero-en">
              <span>{{ result.marketLevel.toUpperCase() }} · {{ playfulVerdict.title.toUpperCase() }}</span>
            </div>
          </div>

          <!-- ⑤ 六维雷达：视觉中心区块，独立背景 -->
          <div class="poster-radar-section">
            <p class="poster-section-label">六维画像</p>
            <div class="poster-radar-body">
              <svg class="poster-radar-svg" viewBox="-20 -20 220 220" xmlns="http://www.w3.org/2000/svg">
                <polygon v-for="r in [0.25, 0.5, 0.75, 1.0]" :key="r"
                  :points="hexPoints(90, 90, 72 * r)"
                  fill="none" stroke="#e2e8f0" stroke-width="1"/>
                <line v-for="(pt, i) in hexAxis(90, 90, 72)" :key="'ax'+i"
                  x1="90" y1="90" :x2="pt.x" :y2="pt.y"
                  stroke="#e2e8f0" stroke-width="1"/>
                <polygon
                  :points="radarPolygon(90, 90, 72)"
                  :fill="playfulVerdict.color"
                  fill-opacity="0.15"
                  :stroke="playfulVerdict.color"
                  stroke-width="1.5"
                  stroke-linejoin="round"/>
                <circle v-for="(pt, i) in radarDots(90, 90, 72)" :key="'dot'+i"
                  :cx="pt.x" :cy="pt.y" r="2.5"
                  :fill="playfulVerdict.color"/>
                <text v-for="(item, i) in radarLabelPositions(90, 90, 84)" :key="'lbl'+i"
                  :x="item.x" :y="item.y"
                  text-anchor="middle" dominant-baseline="middle"
                  font-size="10" fill="#64748b"
                  font-family="PingFang SC, system-ui, sans-serif">{{ item.label }}</text>
              </svg>

              <div class="poster-radar-list">
                <div v-for="item in radarItems" :key="item.key" class="poster-radar-row">
                  <span class="poster-radar-label">{{ item.label }}</span>
                  <div class="poster-radar-bar-wrap">
                    <div class="poster-radar-bar-fill"
                      :style="{ width: item.value + '%', background: playfulVerdict.color }"></div>
                  </div>
                  <span class="poster-radar-val">{{ item.value }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- ⑦ 报告摘要 -->
          <p class="poster-report-text">{{ result.report }}</p>

          <!-- ⑧ 页脚 -->
          <div class="poster-footer">
            <div class="poster-footer-left">
              <p class="poster-footer-tip">扫码测测你的人间估值</p>
              <p class="poster-footer-sub">真正的你，不被任何数字定义</p>
            </div>
            <div class="poster-qr-wrap">
              <div v-if="currentShareUrl" class="qr-code"></div>
              <div v-else class="poster-qr-placeholder">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5">
                  <rect x="3" y="3" width="7" height="7" rx="1"/>
                  <rect x="14" y="3" width="7" height="7" rx="1"/>
                  <rect x="3" y="14" width="7" height="7" rx="1"/>
                  <circle cx="17.5" cy="17.5" r="2.5"/>
                </svg>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>

    <Teleport to="body">
      <div v-if="isLocationPromptOpen" class="location-permission-layer" @click.self="resolveLocationPrompt(false)">
        <section class="location-permission-dialog" role="dialog" aria-modal="true" aria-labelledby="location-permission-title">
          <button class="location-permission-close" type="button" aria-label="关闭" @click="resolveLocationPrompt(false)">
            <X :size="18" />
          </button>
          <div class="location-permission-icon">
            <MapPin :size="28" />
          </div>
          <span class="panel-kicker">OPTIONAL SIGNAL</span>
          <h3 id="location-permission-title">允许使用大致位置？</h3>
          <p>用于给报告增加一点地区参数。不会展示精确地址，拒绝结果偏差会较大。</p>
          <div class="location-permission-note">
            <ShieldCheck :size="16" />
            <span>该信息有助于精确评估您的个体特征，不会泄露您的真实位置。</span>
          </div>
          <div class="location-permission-actions">
            <button class="secondary-button" type="button" @click="resolveLocationPrompt(false)">暂时不用</button>
            <button class="submit-button" type="button" @click="resolveLocationPrompt(true)">允许定位</button>
          </div>
        </section>
      </div>
    </Teleport>

    <!-- 隐藏的文件上传控件：放在根部确保全局可用 -->
    <input 
      type="file" 
      ref="valuationImageInput" 
      class="hidden-input" 
      accept="image/*" 
      style="display: none;"
      @change="handleImageUpload" 
    />
  </main>
</template>

<style scoped>

.note-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.note-header .note-emoji {
  font-size: 28px;
}

.note-header strong {
  font-size: 22px;
  font-weight: 800;
  color: #111827;
  letter-spacing: -0.02em;
}

.note-content {
  margin: 0;
  color: #475569;
  font-size: 15.5px;
  line-height: 1.75;
}

.note-content strong {
  color: #334155;
  font-weight: 700;
}

.assessment-root {
  min-height: 100vh;
  background: #ffffff;
  color: #111827;
  font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  padding: 5.5rem 1.25rem 2rem;
  box-sizing: border-box;
}

.assessment-root.is-chat-root {
  display: grid;
  align-items: center;
  padding: 5.5rem 28px 28px;
  background:
    linear-gradient(115deg, rgba(239, 246, 255, 0.92), rgba(248, 250, 252, 0.98) 48%, rgba(236, 253, 245, 0.88)),
    #f8fafc;
  overflow: hidden;
}

.assessment-nav {
  width: min(1140px, 100%);
  max-width: 1140px;
  margin: 0 auto 32px;  
  padding: 0 32px;
  height: 78px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(226, 232, 240, 0.95);
  box-shadow: 0 22px 70px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(20px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  
}

.nav-home-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.9rem;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 8px;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease, transform 0.2s ease;
  text-transform: uppercase;
}

.nav-home-btn:hover {
  background: rgba(15, 23, 42, 0.1);
  color: #0f172a;
  transform: translateY(-1px);
}

.brand-button,
.nav-meta button {
  border: 0;
  background: transparent;
  cursor: pointer;
}

.brand-button {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: #111827;
  font-weight: 900;
  font-size: 18px;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.brand-mark {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #111827;
  color: #f8fafc;
  font-weight: 900;
  font-size: 20px;
}

.diagnostic-text {
  color: #64748b;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.nav-meta {
  display: inline-flex;
  align-items: center;
  
}

.nav-meta span {
  color: #94a3b8;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.18em;
}

.nav-meta button {
  min-height: 42px;
  padding: 0 18px;
  border-radius: 999px;
  background: #2563eb;
  color: white;
  font-weight: 800;
}

.intro-stage,
.assessment-hero,
.assessment-layout,
.result-stage,
.loading-panel {
  width: 100%;
  max-width: 1070px;
  margin-left: auto;
  margin-right: auto;
  box-sizing: border-box;
}

.intro-stage {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(330px, 0.72fr);
  gap: 18px;
  align-items: stretch;
}

.assessment-hero {
  display: grid;
  grid-template-columns: 1.35fr 0.65fr;
  gap: 28px;
  margin-bottom: 32px;
}

.intro-copy,
.intro-preview,
.hero-copy,
.hero-panel,
.input-panel,
.score-card,
.chart-card,
.report-card,
.result-hero-card,
.dimension-card,
.fun-card,
.advice-card,
.loading-panel {
  border-radius: 1.75rem;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid rgba(226, 232, 240, 0.86);
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.78);
}

.intro-copy {
  position: relative;
  overflow: hidden;
  min-height: 520px;
  padding: 64px;
  background:
    radial-gradient(circle at 0% 0%, rgba(99, 102, 241, 0.12) 0%, transparent 50%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.9));
}

.art-title {
  position: relative;
  z-index: 1;
  max-width: 800px;
  margin: 24px 0;
  color: #111827;
  font-size: clamp(42px, 5.5vw, 72px);
  line-height: 1.1;
  font-weight: 900;
  letter-spacing: -0.04em;
}

.text-gradient {
  background: linear-gradient(135deg, #4f46e5, #10b981);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  display: inline-block;
}

.art-desc {
  position: relative;
  z-index: 1;
  max-width: 620px;
  margin: 0;
  color: #64748b;
  font-size: 17px;
  line-height: 1.85;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.intro-warning {
  position: relative;
  z-index: 1;
  display: inline-flex;
  max-width: 580px;
  margin-top: 32px;
  padding: 12px 20px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.5);
  border: 1px solid rgba(226, 232, 240, 0.8);
  backdrop-filter: blur(8px);
}

.intro-warning span {
  color: #94a3b8;
  font-size: 13px;
  line-height: 1.5;
  font-weight: 600;
}
/* 伪元素做装饰：加个微弱的亮点 */
.intro-warning::before {
  content: '✦';
  margin-right: 8px;
  color: #4f46e5;
  font-size: 12px;
}

.intro-actions {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 30px;
}

.intro-actions > span {
  color: #64748b;
  font-size: 13px;
  font-weight: 900;
}

.intro-start-button {
  width: auto;
  min-width: 180px;
  margin-top: 0;
  padding: 0 34px;
  border-radius: 999px;
}

.intro-preview {
  position: relative;
  overflow: hidden;
  min-height: 540px;
  padding: 40px 32px;
  background: #0f172a;
  color: #ffffff;
  display: flex;
  flex-direction: column;
  border: none !important;
}

.preview-bg-deco {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.p-orb {
  position: absolute;
  border-radius: 50%;
  filter: blur(40px);
}

.p-orb-1 {
  width: 200px; height: 200px;
  top: -50px; right: -50px;
  background: rgba(79, 70, 229, 0.3);
}

.p-orb-2 {
  width: 150px; height: 150px;
  bottom: -30px; left: -30px;
  background: rgba(16, 185, 129, 0.2);
}

.preview-content {
  position: relative;
  z-index: 1;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 32px;
}

.intro-preview-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.preview-status-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  color: #94a3b8;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.intro-preview-score-card {
  position: relative;
  padding: 32px 24px;
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 20px;
  overflow: hidden;
  text-align: center;
}

.score-card-label {
  font-size: 12px;
  font-weight: 800;
  color: #64748b;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  margin-bottom: 12px;
}

.score-card-value {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
}

.score-placeholder {
  font-size: 64px;
  font-weight: 950;
  color: #f8fafc;
  line-height: 1;
  font-family: "SF Pro Display", system-ui;
}

.score-unit {
  font-size: 14px;
  font-weight: 900;
  color: #4f46e5;
}

.score-card-glow {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 50% 50%, rgba(79, 70, 229, 0.15) 0%, transparent 70%);
  pointer-events: none;
}

.intro-preview-metrics {
  display: grid;
  gap: 20px;
}

.metric-item {
  display: grid;
  gap: 8px;
}

.metric-label {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.metric-label span {
  font-size: 13px;
  font-weight: 800;
  color: #cbd5e1;
}

.metric-label b {
  font-size: 10px;
  font-weight: 900;
  color: #4f46e5;
  letter-spacing: 0.1em;
}

.metric-track {
  height: 6px;
  background: rgba(255, 255, 255, 0.06);
  border-radius: 999px;
  overflow: hidden;
}

.metric-fill {
  height: 100%;
  width: var(--val);
  background: linear-gradient(90deg, #4f46e5, #10b981);
  border-radius: inherit;
  box-shadow: 0 0 10px rgba(79, 70, 229, 0.3);
}

.preview-hint {
  margin-top: auto;
  font-size: 13px;
  line-height: 1.7;
  color: #64748b;
  font-weight: 600;
  padding-top: 12px;
}

.intro-helper-links {
  position: relative;
  z-index: 1;
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  color: #94a3b8;
  font-weight: 500;
}
.intro-helper-links a {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 18px;
  background: rgba(255, 255, 255, 0.6);
  border: 1.5px solid rgba(79, 70, 229, 0.2);
  border-radius: 12px;
  color: #312e81;
  text-decoration: none;
  font-weight: 700;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  animation: subtle-glow 2.5s infinite ease-in-out;
  backdrop-filter: blur(8px);
}
.intro-helper-links a:hover {
  background: #ffffff;
  border-color: #4f46e5;
  color: #4f46e5;
  transform: translateY(-2px);
  box-shadow: 0 8px 25px rgba(79, 70, 229, 0.15);
}

@keyframes subtle-glow {
  0%, 100% { box-shadow: 0 0 0 0px rgba(79, 70, 229, 0.15); }
  50% { box-shadow: 0 0 0 5px rgba(79, 70, 229, 0.08); }
}

.mode-card {
  padding: 24px !important;
}

.mode-button {
  min-height: 54px !important;
  font-size: 16px !important;
  font-weight: 800 !important;
  border-radius: 14px !important;
  letter-spacing: 0.02em;
}

.mode-features {
  margin-bottom: 24px !important;
}

.intro-points {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.intro-points div {
  min-height: 128px;
  padding: 20px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.88);
  border: 1px solid #e2e8f0;
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.06);
}

.intro-points strong,
.intro-points span {
  display: block;
}

.intro-points strong {
  color: #111827;
  font-size: 16px;
}

.intro-points span {
  margin-top: 6px;
  color: #64748b;
  font-size: 13px;
  line-height: 1.55;
  font-weight: 700;
}

.hero-copy {
  padding: 48px;
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(circle at 100% 0%, rgba(37, 99, 235, 0.1), transparent 34%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.9)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
}

.hero-copy::before,
.hero-panel::before,
.input-panel::before {
  content: "";
  position: absolute;
  inset: 16px;
  border-radius: 18px;
  border: 1px solid rgba(226, 232, 240, 0.64);
  pointer-events: none;
}

.eyebrow,
.panel-kicker,
.panel-heading span {
  color: #2563eb;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.18em;
}

.hero-copy h1 {
  max-width: 780px;
  margin: 18px 0 18px;
  font-size: clamp(44px, 7vw, 92px);
  line-height: 0.96;
  font-weight: 950;
  letter-spacing: 0;
}

.hero-copy p {
  max-width: 680px;
  margin: 0;
  color: #64748b;
  font-size: 18px;
  line-height: 1.8;
}

.hero-panel {
  position: relative;
  overflow: hidden;
  padding: 28px;
  align-self: stretch;
  display: grid;
  align-content: space-between;
  min-height: 260px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(248, 250, 252, 0.84)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
}

.preview-grid {
  display: grid;
  gap: 12px;
}

.preview-grid div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
  padding: 0 14px;
  border-radius: 14px;
  border: 1px solid rgba(203, 213, 225, 0.86);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.9), rgba(248, 250, 252, 0.78)),
    #ffffff;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.035);
}

.preview-grid span {
  color: #64748b;
  font-weight: 700;
}

.preview-grid strong {
  color: #0f172a;
  font-size: 24px;
  font-weight: 950;
}

.assessment-layout {
  display: block;
}

.input-panel,
.chart-card,
.report-card {
  padding: 28px;
}

.input-panel {
  position: relative;
  overflow: hidden;
  width: 100%;
  padding: 48px 48px; /* 增加内边距 */
  max-width: 1070px;
  margin: 0 auto;
  box-sizing: border-box;
  border-radius: 24px;
  background:
    radial-gradient(circle at 100% 0%, rgba(37, 99, 235, 0.08), transparent 34%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.9)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
  box-shadow: 0 28px 82px rgba(15, 23, 42, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.88);
}

.panel-heading {
  margin-bottom: 20px;
}

.panel-heading h2 {
  margin: 8px 0 0;
  font-size: 26px;
}

.input-note {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: -4px 0 22px;
  padding: 16px 18px;
  border-radius: 16px;
  background:
    linear-gradient(90deg, rgba(239, 246, 255, 0.74), rgba(255, 255, 255, 0.9)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.88);
  color: #64748b;
  box-shadow: inset 4px 0 0 #2563eb, 0 14px 32px rgba(15, 23, 42, 0.045);
}

.input-note strong {
  color: #111827;
  white-space: nowrap;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.form-section-title {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 28px 0 16px;
  color: #0f172a;
}

.form-section-title::before {
  content: "";
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 5px rgba(16, 185, 129, 0.12);
}

.form-section-title::after {
  content: "";
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, rgba(203, 213, 225, 0.9), transparent);
}

.form-section-title strong {
  font-size: 18px;
  font-weight: 950;
  letter-spacing: 0.02em;
}

.form-section-title.spaced {
  margin-top: 34px;
}

.field {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  border-radius: 16px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(248, 250, 252, 0.78)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.86);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.035);
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.field:focus-within {
  transform: translateY(-1px);
  border-color: rgba(37, 99, 235, 0.38);
  box-shadow: 0 16px 34px rgba(37, 99, 235, 0.08);
}

.field-wide {
  grid-column: 1 / -1;
  margin-top: 16px;
}

.field label,
.field span,
.range-field span {
  color: #334155;
  font-size: 13px;
  font-weight: 900;
}

.field input,
.field select {
  width: 100%;
  box-sizing: border-box;
  min-height: 48px;
  border-radius: 12px;
  border: 1px solid rgba(219, 227, 239, 0.95);
  background: rgba(248, 250, 252, 0.82);
  color: #111827;
  padding: 0 14px;
  outline: none;
  font-weight: 800;
}

.field input:focus,
.field select:focus {
  border-color: #2563eb;
  box-shadow: 0 0 0 4px rgba(37, 99, 235, 0.12);
}

.model-picker {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.model-picker button {
  min-height: 48px;
  border-radius: 12px;
  border: 1px solid rgba(219, 227, 239, 0.95);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.9), rgba(248, 250, 252, 0.82)),
    #ffffff;
  color: #64748b;
  cursor: pointer;
  font-weight: 900;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.model-picker button.active {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  border-color: #2563eb;
  color: #ffffff;
  box-shadow: 0 12px 26px rgba(37, 99, 235, 0.22);
}

.model-picker button:hover {
  transform: translateY(-1px);
}

.range-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.range-field {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px 14px;
  padding: 16px;
  border-radius: 16px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(248, 250, 252, 0.78)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.86);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.035);
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
}

.range-field:hover {
  transform: translateY(-1px);
  border-color: rgba(37, 99, 235, 0.3);
  box-shadow: 0 16px 34px rgba(15, 23, 42, 0.07);
}

.range-field small {
  display: block;
  margin-top: 4px;
  color: #94a3b8;
  line-height: 1.45;
}

.range-field strong {
  min-width: 42px;
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  color: #047857;
  background: rgba(209, 250, 229, 0.78);
  border: 1px solid rgba(16, 185, 129, 0.18);
  font-size: 20px;
}

.range-field input {
  grid-column: 1 / -1;
  width: 100%;
  accent-color: #2563eb;
}

.submit-button {
  width: 100%;
  min-height: 62px;
  margin-top: 26px;
  border: 0;
  border-radius: 16px;
  background:
    linear-gradient(135deg, #0f172a, #111827 62%, #1e293b);
  color: #ffffff;
  cursor: pointer;
  font-weight: 900;
  font-size: 15px;
  box-shadow: 0 14px 34px rgba(17, 24, 39, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  transition: transform 0.18s ease, box-shadow 0.18s ease;
}

.submit-button:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 18px 44px rgba(17, 24, 39, 0.22);
}

.submit-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.error-banner {
  margin: 18px 0 0;
  padding: 14px 16px;
  border-radius: 14px;
  background: #fff1f2;
  border: 1px solid #fecdd3;
  color: #be123c;
  font-weight: 700;
}

.loading-panel {
  min-height: 460px;
  display: grid;
  place-items: center;
  align-content: center;
  gap: 20px;
  position: relative;
  overflow: hidden;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.97), rgba(248, 250, 252, 0.88)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
}

.scanner {
  width: 104px;
  height: 104px;
  border-radius: 50%;
  border: 2px solid #dbe3ef;
  border-top-color: #2563eb;
  border-right-color: #10b981;
  animation: spin 0.9s linear infinite;
  box-shadow: 0 18px 44px rgba(37, 99, 235, 0.14);
}

.loading-panel p {
  color: #475569;
  font-weight: 900;
}

.result-stage {
  display: grid;
  gap: 22px;
}

.result-hero-card {
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(340px, 420px);
  gap: clamp(28px, 4vw, 54px);
  padding: clamp(30px, 4vw, 54px);
  align-items: stretch;
  overflow: hidden;
  position: relative;
  background:
    radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--verdict-color, #2563eb) 12%, transparent) 0%, transparent 36%),
    linear-gradient(135deg, rgba(255, 255, 255, 0.99), rgba(248, 250, 252, 0.92) 54%, color-mix(in srgb, var(--verdict-color, #2563eb) 7%, #ffffff)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.92);
  box-shadow: 0 28px 82px rgba(15, 23, 42, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.88);
}

.result-hero-card::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(148, 163, 184, 0.12) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.12) 1px, transparent 1px);
  background-size: 34px 34px;
  mask-image: linear-gradient(110deg, transparent 18%, #000 48%, transparent 86%);
  opacity: 0.38;
  pointer-events: none;
}

.result-hero-card::before {
  content: "";
  position: absolute;
  inset: 18px;
  border-radius: 18px;
  border: 1px solid rgba(226, 232, 240, 0.68);
  pointer-events: none;
}

.result-copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
}

.result-meta-rail {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 22px;
}

.result-meta-rail span {
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  padding: 0 11px;
  border-radius: 999px;
  background: rgba(248, 250, 252, 0.82);
  border: 1px solid rgba(226, 232, 240, 0.92);
  color: #64748b;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.16em;
}

.result-meta-rail span:first-child {
  color: color-mix(in srgb, var(--verdict-color, #2563eb) 82%, #0f172a);
  background: color-mix(in srgb, var(--verdict-color, #2563eb) 10%, #ffffff);
  border-color: color-mix(in srgb, var(--verdict-color, #2563eb) 22%, #e2e8f0);
}

.result-copy h2 {
  max-width: 760px;
  margin: 0;
  font-size: clamp(44px, 5.2vw, 82px);
  line-height: 0.98;
  font-weight: 950;
  letter-spacing: 0;
  color: #0f172a;
}

.result-copy p {
  max-width: 700px;
  margin: 22px 0 0;
  color: #64748b;
  font-size: 19px;
  line-height: 1.75;
  font-weight: 760;
}

.result-chip-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0;
  max-width: 760px;
  margin-top: 30px;
  border-top: 1px solid rgba(203, 213, 225, 0.82);
  border-bottom: 1px solid rgba(203, 213, 225, 0.82);
}

.result-chip-row div {
  position: relative;
  overflow: hidden;
  padding: 16px 18px 17px 0;
  background: transparent;
  border-right: 1px solid rgba(203, 213, 225, 0.7);
  box-shadow: none;
}

.result-chip-row div::before {
  display: none;
}

.result-chip-row div:not(:first-child) {
  padding-left: 18px;
}

.result-chip-row div:last-child {
  border-right: 0;
}

.result-chip-row span {
  display: block;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 900;
}

.result-chip-row strong {
  display: block;
  margin-top: 6px;
  color: #111827;
  font-size: 20px;
  line-height: 1.2;
}

.soft-warning {
  display: inline-flex;
  max-width: 720px;
  margin-top: 24px;
  padding: 2px 0 2px 14px;
  border-radius: 0;
  background: transparent;
  border: 0;
  color: #475569;
  font-size: 13px;
  font-weight: 800;
  box-shadow: inset 3px 0 0 color-mix(in srgb, var(--verdict-color, #2563eb) 72%, #94a3b8);
}

.result-visual-panel {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-rows: auto auto auto;
  gap: 14px;
  min-width: 0;
  align-self: start;
}

.visual-sample-card {
  width: 100%;
  height: 280px;
  max-height: 280px;
  aspect-ratio: 4 / 3;
  position: relative;
  overflow: hidden;
  border-radius: 18px;
  background: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.12);
  box-shadow: 0 28px 70px rgba(15, 23, 42, 0.18);
}

.visual-sample-card img {
  width: 100%;
  height: 100%;
  max-height: inherit;
  object-fit: cover;
  display: block;
  filter: saturate(0.98) contrast(1.04);
}

.visual-sample-card::after {
  content: "";
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, transparent 46%, rgba(15, 23, 42, 0.72)),
    linear-gradient(90deg, color-mix(in srgb, var(--verdict-color, #2563eb) 18%, transparent), transparent 42%);
  pointer-events: none;
}

.visual-sample-card.empty {
  display: grid;
  place-items: center;
  background:
    linear-gradient(135deg, #0f172a, #1e293b),
    #0f172a;
}

.visual-sample-empty {
  display: grid;
  gap: 10px;
  place-items: center;
  color: #cbd5e1;
  font-size: 12px;
  font-weight: 950;
  letter-spacing: 0.16em;
}

.visual-sample-caption {
  position: absolute;
  left: 18px;
  right: 18px;
  bottom: 16px;
  z-index: 1;
}

.visual-sample-caption span,
.visual-stat-grid span {
  display: block;
  color: #94a3b8;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.14em;
}

.visual-sample-caption strong {
  display: block;
  margin-top: 5px;
  color: #ffffff;
  font-size: 18px;
  line-height: 1.25;
}

.score-orb {
  position: relative;
  min-height: 168px;
  max-height: 168px;
  width: 100%;
  border-radius: 18px;
  background:
    linear-gradient(180deg, rgba(15, 23, 42, 0.98), rgba(30, 41, 59, 0.96)),
    #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.92);
  box-shadow: 
    0 30px 80px rgba(15, 23, 42, 0.24),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
  display: grid;
  place-items: center;
  align-content: center;
  text-align: center;
  padding: 18px 22px;
  overflow: hidden;
}

.score-orb::before {
  content: "";
  position: absolute;
  inset: 18px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: color-mix(in srgb, var(--verdict-color, #2563eb) 12%, transparent);
}

.score-orb::after {
  content: "";
  position: absolute;
  left: 28px;
  right: 28px;
  bottom: 28px;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.28), transparent);
}

.score-ring-label {
  position: relative;
  z-index: 1;
  color: #94a3b8;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.22em;
  margin-bottom: 12px;
}

.badge-highlight {
  position: relative;
  z-index: 1;
  display: inline-block;
  color: #ffffff;
  font-size: 13px;
  font-weight: 900;
  letter-spacing: 0.12em;
  padding: 7px 12px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--verdict-color, #2563eb) 72%, #0f172a);
  box-shadow: 0 12px 28px color-mix(in srgb, var(--verdict-color, #2563eb) 28%, transparent);
}

.badge-highlight::after {
  display: none;
}

.score-orb span {
  color: #ffffff;
  font-size: 13px;
  font-weight: 950;
  letter-spacing: 0.18em;
}

/* 强化分数数字 */
.score-orb strong {
  position: relative;
  z-index: 1;
  font-size: clamp(58px, 5vw, 78px);
  line-height: 0.85;
  font-weight: 950;
  color: #f8fafc;
  margin: 12px 0 8px;
  text-shadow: 0 18px 42px rgba(0, 0, 0, 0.32);
}

.score-orb em {
  position: relative;
  z-index: 1;
  font-size: 15px;
  font-style: normal;
  font-weight: 900;
  color: #cbd5e1;
  letter-spacing: 0.02em;
}

.visual-stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0;
  padding-top: 12px;
  border-top: 1px solid rgba(203, 213, 225, 0.78);
}

.visual-stat-grid div {
  min-width: 0;
  padding: 2px 12px;
  background: transparent;
  border-right: 1px solid rgba(203, 213, 225, 0.72);
  box-shadow: none;
}

.visual-stat-grid div:first-child {
  padding-left: 0;
}

.visual-stat-grid div:last-child {
  border-right: 0;
  padding-right: 0;
}

.visual-stat-grid strong {
  display: block;
  margin-top: 6px;
  color: #0f172a;
  font-size: 20px;
  line-height: 1;
}

.result-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(380px, 0.78fr);
  gap: 18px;
  align-items: start;
}

.insight-card {
  position: relative;
  overflow: hidden;
  padding: 24px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.9)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
}

.insight-card::before,
.advice-card::before {
  display: none;
}

.insight-layout {
  display: grid;
  gap: 14px;
}

.visual-analysis-mini {
  display: grid;
  grid-template-columns: 86px minmax(0, 1fr);
  gap: 14px;
  align-items: center;
  padding: 0 0 16px;
  border-radius: 0;
  background: transparent;
  border: 0;
  border-bottom: 1px solid rgba(203, 213, 225, 0.78);
  box-shadow: none;
}

.visual-analysis-mini img {
  width: 86px;
  height: 86px;
  object-fit: cover;
  border-radius: 12px;
  box-shadow: 0 12px 26px rgba(15, 23, 42, 0.12);
}

.visual-analysis-mini span,
.fun-list span {
  color: #2563eb;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.12em;
}

.visual-analysis-mini strong {
  display: block;
  margin-top: 4px;
  color: #111827;
  font-size: 17px;
  line-height: 1.25;
}

.visual-analysis-mini p {
  margin: 5px 0 0;
  color: #475569;
  font-size: 13px;
  line-height: 1.55;
  font-weight: 720;
}

.dimension-card,
.fun-card,
.advice-card {
  padding: 24px;
}

.chart-card {
  min-height: 100%;
  padding: 24px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.94), rgba(248, 250, 252, 0.88)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.9);
  display: grid;
  align-content: start;
  gap: 14px;
}

.compact-heading {
  margin-bottom: 12px;
}

.dimension-list,
.fun-list {
  display: grid;
  gap: 0;
}

.fun-list.compact {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid rgba(203, 213, 225, 0.78);
  border-bottom: 1px solid rgba(203, 213, 225, 0.78);
}

.dimension-item {
  display: grid;
  grid-template-columns: 1fr 96px 36px;
  align-items: center;
  gap: 10px;
  padding: 13px 0;
  border-radius: 0;
  background: transparent;
  border: 0;
  border-bottom: 1px solid rgba(203, 213, 225, 0.68);
  box-shadow: none;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.dimension-item:last-child {
  border-bottom: 0;
}

.dimension-item:hover {
  transform: none;
  border-color: rgba(203, 213, 225, 0.68);
  box-shadow: none;
}

.dimension-item strong,
.fun-list strong,
.report-card h3,
.fun-card h3,
.advice-card h3 {
  color: #111827;
}

.dimension-item span {
  display: block;
  margin-top: 2px;
  color: #94a3b8;
  font-size: 11px;
  font-weight: 800;
}

.mini-meter {
  height: 8px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.08);
}

.mini-meter i {
  display: block;
  width: var(--meter);
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--verdict-color, #2563eb) 82%, #60a5fa), #10b981);
}

.dimension-item b {
  text-align: right;
  color: #2563eb;
}

.radar-chart {
  width: 100%;
  height: 292px;
}

.report-card {
  grid-column: 1 / -1;
  padding: 24px;
  background:
    linear-gradient(145deg, #0f172a, #111827 60%, #1e293b);
  color: #f8fafc;
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.14);
}

.report-card .panel-kicker,
.report-card h3 {
  color: #f8fafc;
}

.radar-report-panel {
  margin-top: 4px;
  overflow: hidden;
  border-radius: 14px;
  background:
    linear-gradient(145deg, #0f172a, #111827 62%, #1e293b);
  border: 1px solid rgba(15, 23, 42, 0.12);
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.14);
}

.radar-report-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px 2px;
}

.radar-report-heading span {
  color: #93c5fd;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.18em;
}

.radar-report-heading strong {
  color: #f8fafc;
  font-size: 18px;
  font-weight: 900;
}

.memo-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 12px 18px 0;
  padding: 10px 12px;
  border-radius: 8px 8px 0 0;
  background: rgba(31, 41, 55, 0.86);
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-bottom: 0;
}

.memo-toolbar i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #64748b;
}

.memo-toolbar i:first-child {
  background: #f87171;
}

.memo-toolbar i:nth-child(2) {
  background: #facc15;
}

.memo-toolbar i:nth-child(3) {
  background: #34d399;
}

.memo-toolbar span {
  margin-left: 8px;
  color: #94a3b8;
  font-size: 12px;
  font-weight: 800;
}

.report-card p {
  margin: 0;
  padding: 18px;
  color: #e5e7eb;
  background: rgba(2, 6, 23, 0.42);
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 0 0 8px 8px;
  line-height: 1.75;
  font-size: 15px;
}

.radar-report-panel p {
  margin: 0 18px 18px;
  padding: 16px;
  color: #e5e7eb;
  background: rgba(2, 6, 23, 0.42);
  border: 1px solid rgba(148, 163, 184, 0.22);
  border-radius: 0 0 8px 8px;
  line-height: 1.72;
  font-size: 14px;
  font-weight: 700;
}

.fun-card {
  display: grid;
  align-content: start;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.95), rgba(248, 250, 252, 0.88)),
    #ffffff;
}

.fun-card h3,
.report-card h3,
.advice-card h3 {
  margin: 6px 0 12px;
  font-size: 22px;
}

.fun-list div {
  position: relative;
  overflow: hidden;
  padding: 14px 16px;
  border-radius: 0;
  background: transparent;
  border: 0;
  border-right: 1px solid rgba(203, 213, 225, 0.68);
  box-shadow: none;
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.fun-list div::after {
  display: none;
}

.fun-list div:first-child {
  padding-left: 0;
}

.fun-list div:last-child {
  border-right: 0;
  padding-right: 0;
}

.fun-list div:hover {
  transform: none;
  border-color: rgba(203, 213, 225, 0.68);
  box-shadow: none;
}

.fun-list strong {
  display: block;
  margin-top: 5px;
  font-size: 18px;
}

.fun-list p {
  margin: 6px 0 0;
  color: #64748b;
  font-size: 13px;
  line-height: 1.55;
}

.advice-card {
  position: relative;
  overflow: hidden;
  grid-column: 1 / -1;
  background:
    radial-gradient(circle at 100% 0%, color-mix(in srgb, var(--verdict-color, #2563eb) 10%, transparent) 0%, transparent 34%),
    linear-gradient(135deg, rgba(239, 246, 255, 0.72), rgba(255, 255, 255, 0.95)),
    #ffffff;
  border-color: rgba(203, 213, 225, 0.88);
}

.advice-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0;
  margin-top: 18px;
  counter-reset: advice;
  border-top: 1px solid rgba(203, 213, 225, 0.82);
  border-bottom: 1px solid rgba(203, 213, 225, 0.82);
}

.advice-grid div {
  position: relative;
  counter-increment: advice;
  padding: 18px 0 18px 48px;
  border-radius: 0;
  background: transparent;
  border: 0;
  border-bottom: 1px solid rgba(203, 213, 225, 0.68);
  color: #475569;
  line-height: 1.6;
  font-weight: 700;
  box-shadow: none;
}

.advice-grid div:last-child {
  border-bottom: 0;
}

.advice-grid div::before {
  content: counter(advice, decimal-leading-zero);
  position: absolute;
  left: 0;
  top: 18px;
  width: 30px;
  color: color-mix(in srgb, var(--verdict-color, #2563eb) 82%, #0f172a);
  font-size: 13px;
  font-weight: 950;
  letter-spacing: 0.08em;
  background: transparent;
}

.result-actions {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr;
  grid-template-rows: auto auto;
  gap: 12px;
  margin-top: 32px;
  padding: 14px;
  border-radius: 24px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.92), rgba(248, 250, 252, 0.76)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.88);
  box-shadow: 0 20px 54px rgba(15, 23, 42, 0.08);
}

.result-actions .submit-button.gold-action {
  grid-column: 1;
  grid-row: 1 / 3;
  align-self: stretch;
}

.result-actions .share-action-wrap {
  grid-column: 2;
  grid-row: 1;
}

.result-actions .donate-button {
  grid-column: 3;
  grid-row: 1;
}

.result-actions > .secondary-button:last-of-type {
  grid-column: 2 / 4;
  grid-row: 2;
}

/* ── 分享下拉菜单 ── */
.share-action-wrap {
  position: relative;
  min-width: 0;
}

.secondary-button {
  min-height: 56px;
  border-radius: 8px;
  border: 1px solid #dbe3ef;
  background: rgba(255, 255, 255, 0.86);
  color: #111827;
  cursor: pointer;
  font-weight: 900;
}

.share-action-wrap {
  position: relative;
  min-width: 0;
}

.share-trigger,
.share-menu button,
.wechat-copy-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.share-trigger svg,
.share-menu svg,
.wechat-copy-link svg {
  flex: 0 0 auto;
}

.share-menu {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(100% + 10px);
  z-index: 20;
  display: grid;
  gap: 6px;
  padding: 8px;
  border-radius: 12px;
  border: 1px solid rgba(219, 227, 239, 0.95);
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.16);
}

.share-menu button {
  min-height: 46px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #111827;
  cursor: pointer;
  font-weight: 900;
}

.share-menu button:hover {
  background: #f1f5f9;
}

/* ── 弹窗遮罩 ── */
.wechat-share-layer {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(8px);
}

.wechat-share-dialog {
  position: relative;
  width: min(360px, 100%);
  padding: 28px;
  border-radius: 18px;
  border: 1px solid rgba(219, 227, 239, 0.98);
  background: #ffffff;
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.22);
  text-align: center;
}

.wechat-share-close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid #e2e8f0;
  border-radius: 999px;
  background: #ffffff;
  color: #475569;
  cursor: pointer;
}

.wechat-share-icon {
  display: inline-grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 18px;
  background: #dcfce7;
  color: #16a34a;
}

.wechat-share-dialog h3 {
  margin: 16px 0 8px;
  color: #111827;
  font-size: 22px;
}

.wechat-share-copy {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #111827;
  font-size: 14px;
  font-weight: 900;
}

.wechat-share-dialog p {
  margin: 0;
  color: #64748b;
  font-size: 14px;
  line-height: 1.65;
  font-weight: 700;
}

.wechat-qr-box {
  display: grid;
  place-items: center;
  width: 212px;
  height: 212px;
  margin: 20px auto;
  border-radius: 16px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
}

.wechat-copy-link {
  min-height: 48px;
}

.location-permission-layer {
  position: fixed;
  inset: 0;
  z-index: 90;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.46);
  backdrop-filter: blur(10px);
}

.location-permission-dialog {
  position: relative;
  width: min(420px, 100%);
  padding: 28px;
  border-radius: 8px;
  border: 1px solid rgba(226, 232, 240, 0.96);
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.22);
}

.location-permission-close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #ffffff;
  color: #475569;
  cursor: pointer;
}

.location-permission-icon {
  display: inline-grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin-bottom: 18px;
  border-radius: 8px;
  background: #eff6ff;
  color: #2563eb;
}

.location-permission-dialog h3 {
  margin: 10px 0 10px;
  color: #111827;
  font-size: 24px;
  line-height: 1.2;
}

.location-permission-dialog p {
  margin: 0;
  color: #64748b;
  font-size: 15px;
  line-height: 1.7;
  font-weight: 700;
}

.location-permission-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 18px;
  padding: 12px;
  border-radius: 8px;
  background: #f8fafc;
  color: #475569;
  font-size: 13px;
  line-height: 1.55;
  font-weight: 800;
}

.location-permission-note svg {
  flex: 0 0 auto;
  margin-top: 2px;
  color: #059669;
}

.location-permission-actions {
  display: grid;
  grid-template-columns: 1fr 1.25fr;
  gap: 12px;
  margin-top: 22px;
}

.location-permission-actions .submit-button,
.location-permission-actions .secondary-button {
  min-height: 50px;
  margin-top: 0;
}

.gold-theme {
  background: linear-gradient(135deg, #FFD700 0%, #FFA500 100%) !important;
  color: #000 !important;
  border: none !important;
  box-shadow: 0 8px 20px rgba(255, 165, 0, 0.3);
}

/* ════════════════════════════════════════
   视觉特征采样组件样式 (Apple Style)
   ════════════════════════════════════════ */

/* 快速模式顶层容器 */
.form-visual-sampler {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(210px, 0.34fr);
  align-items: center;
  gap: 22px;
  padding: 24px 28px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.94), rgba(248, 250, 252, 0.78)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.86);
  border-radius: 18px;
  margin-bottom: 28px;
  backdrop-filter: blur(10px);
  box-shadow: 0 18px 44px rgba(15, 23, 42, 0.06);
}

.sampler-info h3 { margin: 8px 0 8px; font-size: 28px; font-weight: 900; color: #0f172a; letter-spacing: 0; }
.sampler-info p { max-width: 620px; margin: 0; font-size: 15px; color: #64748b; font-weight: 750; line-height: 1.65; }

.sampler-box {
  width: 100%;
  height: 132px;
  min-height: 0;
  border: 1.5px dashed rgba(37, 99, 235, 0.34);
  border-radius: 18px;
  display: grid;
  place-items: center;
  cursor: pointer;
  position: relative;
  overflow: hidden;
  background:
    linear-gradient(135deg, rgba(239, 246, 255, 0.86), rgba(255, 255, 255, 0.94)),
    repeating-linear-gradient(90deg, rgba(148, 163, 184, 0.12) 0 1px, transparent 1px 34px);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.sampler-box::before {
  content: '';
  position: absolute;
  inset: 12px;
  border-radius: 14px;
  border: 1px solid rgba(37, 99, 235, 0.12);
  pointer-events: none;
}

.sampler-box:hover {
  border-color: #2563eb;
  transform: translateY(-2px);
  box-shadow: 0 20px 42px rgba(37, 99, 235, 0.14);
}

.sampler-box.has-img {
  border-style: solid;
  border-color: rgba(37, 99, 235, 0.72);
  box-shadow: 0 18px 38px rgba(37, 99, 235, 0.16);
}

.sampler-box.uploading {
  pointer-events: none;
}

.sampler-empty {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: #64748b;
  text-align: center;
}

.sampler-orbit {
  width: 48px;
  height: 48px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: #ffffff;
  color: #2563eb;
  box-shadow: 0 12px 26px rgba(37, 99, 235, 0.16);
}

.sampler-empty strong {
  color: #1e40af;
  font-size: 13px;
  font-weight: 950;
  letter-spacing: 0.12em;
}

.sampler-empty small {
  color: #94a3b8;
  font-size: 12px;
  font-weight: 800;
}

.sampler-img {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: cover;
  object-position: center;
}

.sampler-scan-line {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 3px;
  background: linear-gradient(90deg, transparent, #60a5fa, #10b981, #60a5fa, transparent);
  box-shadow: 0 0 18px rgba(37, 99, 235, 0.55);
  animation: scanMove 3.2s infinite ease-in-out;
  pointer-events: none;
}

.sampler-mask {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.12), rgba(15, 23, 42, 0.62));
  display: grid;
  place-items: end center;
  padding: 18px;
  opacity: 0;
  transition: 0.25s;
  backdrop-filter: blur(2px);
}

.sampler-box:hover .sampler-mask,
.sampler-box.uploading .sampler-mask {
  opacity: 1;
}

.sampler-mask span {
  min-height: 32px;
  display: inline-flex;
  align-items: center;
  padding: 0 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #1e40af;
  font-size: 11px;
  font-weight: 950;
  letter-spacing: 0.1em;
}

/* 对话模式采样组件 */
.bubble-upload-zone { margin-top: 18px; width: 100%; }
.upload-placeholder {
  aspect-ratio: 16/10; border: 1.5px dashed rgba(37, 99, 235, 0.3); border-radius: 14px;
  background: linear-gradient(135deg, rgba(239, 246, 255, 0.5), rgba(255, 255, 255, 0.8));
  display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 10px;
  cursor: pointer; position: relative; overflow: hidden;
  transition: all 0.3s ease;
}
.upload-placeholder:hover { border-color: #2563eb; background: rgba(239, 246, 255, 0.8); }

/* 激光扫描动画 */
.scan-line {
  position: absolute; top: 0; left: 0; width: 100%; height: 3px;
  background: linear-gradient(90deg, transparent, #2563eb, #10b981, #2563eb, transparent);
  box-shadow: 0 0 15px rgba(37, 99, 235, 0.6);
  animation: scanMove 3.5s infinite ease-in-out;
  z-index: 2;
}
@keyframes scanMove { 
  0%, 100% { top: 0; opacity: 0; } 
  5%, 95% { opacity: 1; }
  50% { top: 100%; } 
}

.upload-placeholder span { font-size: 15px; font-weight: 850; color: #1e40af; }
.upload-placeholder small { font-size: 12px; color: #94a3b8; font-weight: 500; }

.upload-preview-wrap {
  position: relative; border-radius: 14px; overflow: hidden;
  aspect-ratio: 16/10; border: 1px solid #e2e8f0;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.1);
}
.upload-preview { width: 100%; height: 100%; object-fit: cover; }
.scan-overlay {
  position: absolute; inset: 0;
  background: linear-gradient(rgba(37, 99, 235, 0.05) 50%, rgba(37, 99, 235, 0.1) 50%);
  background-size: 100% 4px;
  pointer-events: none;
}

.re-upload-btn {
  position: absolute; top: 12px; right: 12px; width: 30px; height: 30px;
  background: rgba(255, 255, 255, 0.9); border: 1px solid #e2e8f0; border-radius: 50%;
  display: grid; place-items: center; cursor: pointer; color: #64748b;
  transition: all 0.2s ease;
}
.re-upload-btn:hover { background: #fff; color: #ef4444; transform: rotate(90deg); }

.chat-confirm-btn {
  width: 100%; margin-top: 14px; height: 50px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: white; border: none; border-radius: 10px;
  font-weight: 850; font-size: 15px; cursor: pointer;
  box-shadow: 0 8px 20px rgba(37, 99, 235, 0.25);
  transition: all 0.3s ease;
}
.chat-confirm-btn:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(37, 99, 235, 0.35); }

.chat-skip-btn {
  width: 100%; margin-top: 10px; height: 36px;
  background: transparent; color: #94a3b8; border: none;
  font-size: 13px; font-weight: 700; text-decoration: none; cursor: pointer;
  opacity: 0.8; transition: opacity 0.2s;
}
.chat-skip-btn:hover { opacity: 1; color: #64748b; }

/* 隐藏输入框 */
.hidden-input {
  position: absolute;
  width: 1px; height: 1px;
  padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); border: 0;
}

.poster-score {
  font-size: 72px;
  font-weight: 900;
  margin: 20px 0 10px;
}

/* ════════════════════════════════════════
   海报样式 — Apple 设计哲学重构版
   宽度 420px，三段布局：顶部/中部/底部
   ════════════════════════════════════════ */

.poster-canvas {
  position: absolute;
  top: 0;
  left: -9999px;
  width: 420px;
  background: #ffffff;
  font-family: "PingFang SC", "SF Pro Display", -apple-system, system-ui, sans-serif;
  overflow: hidden;
  box-sizing: border-box;
}

/* 顶部 4px 主题色条 */
.poster-accent-bar {
  height: 4px;
  width: 100%;
}

.poster-inner {
  padding: 0 0 36px;
}

/* 品牌行单独加横向 padding */
.poster-brand-row {
  padding: 24px 28px 0;
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 0;
}

/* HERO 以下区块横向 padding */
.poster-divider,
.poster-footer {
  padding-left: 28px;
  padding-right: 28px;
  box-sizing: border-box;
  width: 100%;
}

/* brand-row 样式已在上方合并 */

.poster-brand-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}

.poster-brand-name {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
  letter-spacing: 0.02em;
}

.poster-brand-ver {
  font-size: 11px;
  color: #94a3b8;
  font-weight: 400;
  margin-left: auto;
  letter-spacing: 0.04em;
}

/* ══ HERO 区 ══ */
.poster-hero {
  position: relative;
  padding: 20px 28px 20px;
  overflow: hidden;
  text-align: center;
}

.poster-hero-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(148,163,184,0.18) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148,163,184,0.18) 1px, transparent 1px);
  background-size: 22px 22px;
  z-index: 0;
}

/* 数字行：数字 + badge 水平排列，垂直居中对齐 */
.poster-hero-num-row {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 14px;
  line-height: 1;
}

/* 分数 */
.poster-score-num {
  font-size: 80px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.05em;
  display: block;
  text-shadow:
    0 2px 0 rgba(255,255,255,0.4),
    0 6px 20px rgba(0,0,0,0.1);
}

/* badge：与数字垂直居中，圆角矩形胶囊 */
.poster-hero-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 20px;
  border-radius: 16px;
  color: #fff;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.04em;
  flex-shrink: 0;
  box-shadow:
    0 4px 14px rgba(0,0,0,0.18),
    inset 0 1px 0 rgba(255,255,255,0.3),
    inset 0 -1px 0 rgba(0,0,0,0.1);
}

/* 市场级别：独占行，数字下方，留够间距 */
.poster-hero-market {
  position: relative;
  z-index: 1;
  display: block;
  font-size: 32px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.2;
  margin-top: 10px;
  margin-bottom: 12px;
}

/* 英文装饰一行 */
.poster-hero-en {
  position: relative;
  z-index: 1;
}

.poster-hero-en span {
  font-size: 10px;
  font-weight: 600;
  color: #94a3b8;
  letter-spacing: 0.2em;
  line-height: 1.6;
}

/* ── 分割线 ── */
.poster-divider {
  height: 1px;
  background: #f1f5f9;
  margin: 0 0 20px;
}

/* ── 六维画像 ── */
.poster-radar-section {
  margin-bottom: 0;
  padding: 24px 28px 30px;
  background: #fafbfc;
  border-top: 1px solid #f1f5f9;
  border-bottom: 1px solid #f1f5f9;
}

.poster-section-label {
  font-size: 11px;
  font-weight: 700;
  color: #64748b;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  margin: 0 0 16px;
}

.poster-radar-body {
  display: flex;
  align-items: center;
  gap: 20px;
}

.poster-radar-svg {
  width: 210px;
  height: 210px;
  flex-shrink: 0;
}

.poster-radar-list {
  flex: 1;
  display: grid;
  gap: 11px;
}

.poster-radar-row {
  display: grid;
  grid-template-columns: 52px 1fr 26px;
  align-items: center;
  gap: 7px;
}

.poster-radar-label {
  font-size: 11px;
  color: #64748b;
  font-weight: 500;
  white-space: nowrap;
}

.poster-radar-bar-wrap {
  height: 4px;
  background: #e8eef4;
  border-radius: 999px;
  overflow: hidden;
}

.poster-radar-bar-fill {
  height: 100%;
  border-radius: 999px;
}

.poster-radar-val {
  font-size: 11px;
  color: #0f172a;
  font-weight: 700;
  text-align: right;
}

/* ── 报告摘要 ── */
.poster-report-text {
  font-size: 12px;
  line-height: 1.75;
  color: #475569;
  margin: 0;
  padding: 20px 28px 20px;
  box-sizing: border-box;
  width: 100%;
  text-align: left;
  word-break: break-all;
  letter-spacing: 0.01em;
}

/* ── 页脚 ── */
.poster-footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #f1f5f9;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.poster-footer-left {
  flex: 1;
}

.poster-footer-tip {
  font-size: 12px;
  font-weight: 600;
  color: #0f172a;
  margin: 0 0 3px;
}

.poster-footer-sub {
  font-size: 10px;
  color: #94a3b8;
  margin: 0;
  line-height: 1.5;
}

.poster-qr-wrap {
  flex-shrink: 0;
  width: 64px;
  height: 64px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.qr-code {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.qr-code canvas {
  width: 56px !important;
  height: 56px !important;
}

.poster-qr-placeholder {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ─── 按钮 ─── */
.result-actions .submit-button {
  margin-top: 0;
  min-height: 62px;
  padding: 0 48px;
  font-size: 16px;
  font-weight: 900;
  border-radius: 16px;
  background:
    linear-gradient(135deg, #0f172a, #111827 62%, #1e293b);
  box-shadow: 0 14px 34px rgba(17, 24, 39, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12);
  transition: all 0.2s ease;
}

.result-actions .submit-button:hover {
  transform: translateY(-2px);
  box-shadow: 0 16px 40px rgba(17, 24, 39, 0.2);
}

.result-actions .secondary-button,
.result-actions .donate-button,
.result-actions .share-trigger {
  min-height: 62px;
  border-radius: 16px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(248, 250, 252, 0.82)),
    #ffffff;
  border: 1px solid rgba(203, 213, 225, 0.9);
  color: #0f172a;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.045);
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.result-actions .secondary-button:hover,
.result-actions .donate-button:hover,
.result-actions .share-trigger:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--verdict-color, #2563eb) 28%, #cbd5e1);
  box-shadow: 0 16px 34px rgba(15, 23, 42, 0.08);
}

.shared-report-actions {
  width: 100%;
  max-width: 1070px;
  margin: 32px auto 0;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 24px;
  align-items: center;
  padding: 24px;
  border-radius: 18px;
  border: 1px solid rgba(191, 219, 254, 0.95);
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.96), rgba(239, 246, 255, 0.92)),
    radial-gradient(circle at 90% 20%, rgba(37, 99, 235, 0.14), transparent 34%);
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.09);
}

.shared-action-copy strong {
  display: block;
  margin-top: 8px;
  color: #111827;
  font-size: 24px;
  line-height: 1.25;
}

.shared-action-copy p {
  max-width: 620px;
  margin: 8px 0 0;
  color: #64748b;
  font-size: 14px;
  line-height: 1.65;
  font-weight: 800;
}

.shared-action-buttons {
  display: flex;
  align-items: center;
  gap: 12px;
}

.shared-primary-action,
.shared-secondary-action {
  width: auto;
  min-width: 148px;
  margin-top: 0;
  padding: 0 28px;
}

.shared-primary-action {
  border-radius: 999px;
  box-shadow: 0 14px 34px rgba(17, 24, 39, 0.16);
}

.shared-secondary-action {
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
}

/* [新增] 模式选择卡片样式 - Apple 设计风格 */
.mode-selection {
  position: relative;
  z-index: 1;
  margin-top: 40px;
}

.mode-title {
  font-size: 20px;
  font-weight: 700;
  color: #1f2937;
  margin-bottom: 24px;
  text-align: center;
}

.mode-cards {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
  max-width: 760px;
  margin: 0 auto;
}

.mode-card {
  position: relative;
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  min-height: 292px;
  padding: 24px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid rgba(226, 232, 240, 0.95);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.06);
  overflow: visible;
}

.mode-card::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(180deg, rgba(37, 99, 235, 0.06), rgba(255, 255, 255, 0));
  opacity: 0;
  transition: opacity 0.2s ease;
  pointer-events: none;
}

.mode-card > * {
  position: relative;
  z-index: 1;
}

.mode-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 18px 42px rgba(15, 23, 42, 0.1);
  border-color: rgba(37, 99, 235, 0.36);
}

.mode-card:hover::before {
  opacity: 1;
}

.mode-card.recommended {
  border-color: rgba(16, 185, 129, 0.42);
  background:
    linear-gradient(180deg, rgba(236, 253, 245, 0.88), rgba(255, 255, 255, 0.96));
}

.mode-card.recommended:hover {
  border-color: rgba(16, 185, 129, 0.64);
  box-shadow: 0 18px 42px rgba(16, 185, 129, 0.14);
}

.mode-badge {
  position: absolute;
  top: -12px;
  right: 18px;
  padding: 5px 12px;
  background: #059669;
  color: white;
  font-size: 12px;
  font-weight: 800;
  border-radius: 999px;
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.mode-icon {
  width: 48px;
  height: 48px;
  margin: 0 0 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #f0f9ff, #e0f2fe);
  border-radius: 14px;
  color: #2563eb;
  transition: all 0.3s ease;
}

.mode-card.recommended .mode-icon {
  background: linear-gradient(135deg, #ecfdf5, #d1fae5);
  color: #10b981;
}

.mode-card:hover .mode-icon {
  transform: translateY(-1px);
}

.mode-name {
  font-size: 20px;
  font-weight: 800;
  color: #1f2937;
  margin: 0 0 12px;
  text-align: left;
  letter-spacing: 0;
}

.mode-features {
  list-style: none;
  padding: 0;
  margin: 0 0 22px;
  color: #6b7280;
  font-size: 14px;
  line-height: 1.65;
}

.mode-features li {
  padding: 3px 0;
}

.mode-button {
  width: 100%;
  min-height: 48px;
  padding: 0 16px;
  border: none;
  border-radius: 14px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  position: relative;
  z-index: 1;
}

.mode-button.primary {
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: white;
  box-shadow: 0 4px 16px rgba(37, 99, 235, 0.3);
}

.mode-button.primary:hover {
  transform: translateY(-1px);
  box-shadow: 0 8px 24px rgba(37, 99, 235, 0.4);
}

.mode-button.secondary {
  background: linear-gradient(135deg, #f3f4f6, #e5e7eb);
  color: #374151;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.mode-button.secondary:hover {
  background: linear-gradient(135deg, #e5e7eb, #d1d5db);
  transform: translateY(-1px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
}

/* [新增] 聊天界面样式 - Apple 设计风格 */
.chat-stage {
  width: 100%;
  max-width: 1440px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(150px, 0.82fr) minmax(720px, 900px) minmax(150px, 0.82fr);
  gap: clamp(18px, 3vw, 42px);
  align-items: center;
}

.chat-container {
  background:
    radial-gradient(circle at 100% 0%, rgba(37, 99, 235, 0.08), transparent 34%),
    linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.94));
  border-radius: 24px;
  box-shadow:
    0 28px 80px rgba(15, 23, 42, 0.14),
    0 2px 10px rgba(15, 23, 42, 0.04),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  overflow: hidden;
  backdrop-filter: blur(20px);
  border: 1px solid rgba(203, 213, 225, 0.86);
  min-height: min(760px, calc(100vh - 56px));
  display: flex;
  flex-direction: column;
  position: relative;
  z-index: 2;
}

.chat-container::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 4px;
  background: linear-gradient(90deg, #2563eb, #10b981, #f59e0b);
  opacity: 0.92;
  z-index: 12;
}

.chat-header {
  padding: 28px 32px 24px 92px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.94), rgba(248, 250, 252, 0.84));
  border-bottom: 1px solid rgba(226, 232, 240, 0.78);
  position: sticky;
  top: 0;
  z-index: 10;
}

.chat-back-btn {
  position: absolute;
  left: 24px;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  border: 1px solid rgba(226, 232, 240, 0.9);
  background: rgba(255, 255, 255, 0.92);
  border-radius: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6b7280;
  transition: all 0.2s ease;
  box-shadow: 0 8px 18px rgba(15, 23, 42, 0.08);
}

.chat-back-btn:hover {
  background: white;
  color: #2563eb;
  transform: translateY(-50%) scale(1.05);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.chat-progress-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  gap: 16px;
}

.chat-stage-name {
  font-size: 20px;
  font-weight: 850;
  color: #1f2937;
  letter-spacing: 0;
}

.chat-step-indicator {
  font-size: 14px;
  font-weight: 800;
  color: #334155;
  background: rgba(241, 245, 249, 0.92);
  border: 1px solid rgba(226, 232, 240, 0.9);
  padding: 7px 14px;
  border-radius: 999px;
  white-space: nowrap;
}

.chat-progress-bar {
  height: 8px;
  background: rgba(226, 232, 240, 0.78);
  border-radius: 999px;
  overflow: hidden;
  box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.08);
}

.chat-progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #2563eb, #10b981);
  border-radius: 999px;
  transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 0 18px rgba(37, 99, 235, 0.28);
}

.chat-messages {
  flex: 1;
  padding: 34px 36px;
  overflow-y: auto;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  max-height: calc(100vh - 210px);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.58), rgba(248, 250, 252, 0.78)),
    linear-gradient(90deg, rgba(226, 232, 240, 0.36) 1px, transparent 1px),
    linear-gradient(180deg, rgba(226, 232, 240, 0.28) 1px, transparent 1px);
  background-size: auto, 44px 44px, 44px 44px;
}

.chat-message {
  display: flex;
  gap: 14px;
  margin-bottom: 26px;
  animation: messageSlideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

@keyframes messageSlideIn {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.chat-message.user {
  flex-direction: row-reverse;
}

.chat-avatar {
  flex-shrink: 0;
}

.avatar-robot,
.avatar-user {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
  border: 1px solid rgba(255, 255, 255, 0.72);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.1);
}

.avatar-robot {
  background: linear-gradient(135deg, #dbeafe, #bfdbfe 52%, #ecfdf5);
}

.avatar-user {
  background: linear-gradient(135deg, #d1fae5, #a7f3d0 54%, #dbeafe);
}

.chat-bubble {
  max-width: min(72%, 680px);
  padding: 20px 22px;
  background: rgba(255, 255, 255, 0.96);
  border-radius: 18px;
  box-shadow: 0 18px 42px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(203, 213, 225, 0.72);
  position: relative;
}

.chat-message.bot.is-active-question .chat-bubble {
  border-color: rgba(37, 99, 235, 0.26);
  box-shadow:
    0 22px 50px rgba(37, 99, 235, 0.11),
    0 8px 24px rgba(15, 23, 42, 0.06),
    inset 3px 0 0 rgba(37, 99, 235, 0.78);
}

.chat-message.user .chat-bubble {
  background: linear-gradient(135deg, #2563eb, #1d4ed8 62%, #1e40af);
  color: white;
  border: none;
  box-shadow: 0 18px 42px rgba(37, 99, 235, 0.22);
}

.bubble-content {
  font-size: 16px;
  line-height: 1.82;
  color: #334155;
  white-space: pre-line;
  font-weight: 760;
}

.chat-message.user .bubble-content {
  color: white;
}

.bubble-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 20px;
}

.option-btn {
  min-height: 44px;
  padding: 0 18px;
  background: rgba(239, 246, 255, 0.86);
  border: 1px solid rgba(147, 197, 253, 0.7);
  border-radius: 14px;
  font-size: 14px;
  font-weight: 850;
  color: #1d4ed8;
  cursor: pointer;
  transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease;
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.08);
}

.option-btn:hover {
  background: #ffffff;
  border-color: rgba(37, 99, 235, 0.48);
  transform: translateY(-2px);
  box-shadow: 0 14px 30px rgba(37, 99, 235, 0.16);
}

.bubble-control {
  margin-top: 20px;
  padding: 18px;
  background: rgba(248, 250, 252, 0.86);
  border: 1px solid rgba(203, 213, 225, 0.78);
  border-radius: 16px;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.82);
}

.slider-display {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 16px;
}

.slider-value {
  font-size: 36px;
  font-weight: 900;
  color: #2563eb;
  line-height: 1;
}

.slider-unit {
  font-size: 14px;
  color: #6b7280;
}

.slider-input {
  width: 100%;
  height: 8px;
  -webkit-appearance: none;
  appearance: none;
  background: linear-gradient(90deg, #bfdbfe, #dbeafe 48%, #e5e7eb);
  border-radius: 999px;
  outline: none;
  margin-bottom: 18px;
}

.slider-input::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 24px;
  height: 24px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  border-radius: 50%;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);
  transition: all 0.2s ease;
}

.slider-input::-webkit-slider-thumb:hover {
  transform: scale(1.15);
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.4);
}

.slider-confirm {
  width: 100%;
  min-height: 46px;
  padding: 0 14px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8 58%, #1e40af);
  color: white;
  border: none;
  border-radius: 14px;
  font-size: 15px;
  font-weight: 850;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.2s ease;
  box-shadow: 0 12px 28px rgba(37, 99, 235, 0.22);
}

.slider-confirm:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(37, 99, 235, 0.35);
}

.bubble-input {
  margin-top: 20px;
  display: flex;
  gap: 10px;
  padding: 12px;
  border-radius: 16px;
  border: 1px solid rgba(203, 213, 225, 0.78);
  background: rgba(248, 250, 252, 0.88);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.82);
}

.text-input {
  flex: 1;
  min-width: 0;
  padding: 13px 16px;
  background: white;
  border: 1.5px solid rgba(226, 232, 240, 0.8);
  border-radius: 12px;
  font-size: 15px;
  outline: none;
  transition: all 0.2s ease;
}

.text-input:focus {
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.1);
}

.input-confirm {
  min-width: 48px;
  padding: 0 16px;
  background: linear-gradient(135deg, #2563eb, #1d4ed8);
  color: white;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
}

.input-confirm:hover {
  transform: scale(1.05);
  box-shadow: 0 6px 16px rgba(37, 99, 235, 0.35);
}

.typing-dots {
  display: flex;
  gap: 6px;
}

.typing-dots span {
  width: 8px;
  height: 8px;
  background: linear-gradient(135deg, #9ca3af, #6b7280);
  border-radius: 50%;
  animation: typingBounce 1.4s infinite ease-in-out;
}

.typing-dots span:nth-child(1) {
  animation-delay: 0s;
}

.typing-dots span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-dots span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes typingBounce {
  0%, 60%, 100% {
    transform: translateY(0);
    opacity: 0.5;
  }
  30% {
    transform: translateY(-8px);
    opacity: 1;
  }
}

.chat-ambient {
  position: relative;
  min-height: min(680px, calc(100vh - 96px));
  padding: 28px;
  border: 1px solid rgba(226, 232, 240, 0.72);
  border-radius: 8px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.72), rgba(255, 255, 255, 0.32)),
    repeating-linear-gradient(90deg, rgba(148, 163, 184, 0.12) 0 1px, transparent 1px 42px);
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

.chat-ambient::before,
.chat-ambient::after {
  content: '';
  position: absolute;
  border-radius: 999px;
  filter: blur(1px);
  opacity: 0.76;
  animation: ambientFloat 8s ease-in-out infinite alternate;
}

.chat-ambient::before {
  width: 170px;
  height: 170px;
  left: -70px;
  top: 18%;
  background: rgba(37, 99, 235, 0.12);
}

.chat-ambient::after {
  width: 210px;
  height: 210px;
  right: -94px;
  bottom: 12%;
  background: rgba(16, 185, 129, 0.14);
  animation-delay: -2s;
}

.chat-ambient span,
.chat-ambient strong {
  position: relative;
  z-index: 1;
  display: block;
}

.chat-ambient span {
  color: #2563eb;
  font-size: clamp(42px, 5vw, 72px);
  line-height: 1;
  font-weight: 950;
}

.chat-ambient strong {
  margin-top: 12px;
  color: #475569;
  font-size: 12px;
  letter-spacing: 0.18em;
}

.chat-ambient i {
  position: relative;
  z-index: 1;
  display: block;
  height: 8px;
  margin-top: 22px;
  border-radius: 999px;
  background: linear-gradient(90deg, rgba(37, 99, 235, 0.55), rgba(16, 185, 129, 0.18));
  animation: ambientPulse 2.8s ease-in-out infinite;
}

.chat-ambient i:nth-of-type(2) {
  width: 72%;
  animation-delay: -0.8s;
}

.chat-ambient i:nth-of-type(3) {
  width: 48%;
  animation-delay: -1.6s;
}

.chat-ambient-right {
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.68), rgba(255, 255, 255, 0.28)),
    repeating-linear-gradient(0deg, rgba(148, 163, 184, 0.12) 0 1px, transparent 1px 44px);
}

@keyframes ambientFloat {
  to {
    transform: translate3d(18px, -22px, 0) scale(1.05);
  }
}

@keyframes ambientPulse {
  0%, 100% {
    opacity: 0.38;
    transform: scaleX(0.72);
    transform-origin: left center;
  }
  50% {
    opacity: 0.9;
    transform: scaleX(1);
  }
}

.wechat-share-dialog h3 {
  margin: 16px 0 8px;
  color: #111827;
  font-size: 22px;
}

.wechat-share-copy {
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #111827;
  font-size: 14px;
  font-weight: 900;
}

.wechat-share-dialog p {
  margin: 0;
  color: #64748b;
  font-size: 14px;
  line-height: 1.65;
  font-weight: 700;
}

.wechat-qr-box {
  display: grid;
  place-items: center;
  width: 212px;
  height: 212px;
  margin: 20px auto;
  border-radius: 16px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
}

.wechat-copy-link {
  min-height: 48px;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(18px);
  }
}

@keyframes zoomIn {
  from {
    opacity: 0;
    transform: scale(0.98);
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.animate-fade-in {
  animation: fadeIn 0.45s ease-out forwards;
}

.animate-zoom-in {
  animation: zoomIn 0.35s ease-out forwards;
}

@media (max-width: 960px) {
  .assessment-root {
    padding: 5rem 14px 14px;
  }

  .assessment-root.is-chat-root {
    padding: 5rem 14px 14px;
  }

  .assessment-nav,
  .intro-stage,
  .intro-points,
  .assessment-hero,
  .assessment-layout,
  .result-hero-card,
  .result-grid,
  .result-actions,
  .shared-report-actions {
    grid-template-columns: 1fr;
  }

  .assessment-nav {
    border-radius: 24px;
    margin: 0 auto 32px;
  }

  .intro-copy,
  .hero-copy {
    padding: 28px;
  }

  .intro-copy,
  .intro-preview {
    min-height: auto;
  }

  .intro-copy::after {
    display: none;
  }

  .result-visual-panel {
    grid-template-rows: auto auto auto;
  }

  .visual-sample-card {
    height: 260px;
    max-height: 260px;
  }

  .score-orb {
    width: 100%;
    min-height: 168px;
    max-height: 168px;
    justify-self: stretch;
  }

  .visual-analysis-body {
    grid-template-columns: 1fr;
  }

  .visual-analysis-body > img {
    max-height: 420px;
  }

  .shared-action-buttons {
    display: grid;
    grid-template-columns: 1fr;
  }

  .shared-primary-action,
  .shared-secondary-action {
    width: 100%;
  }
  
  /* [新增] 聊天界面响应式 */
  .mode-cards {
    grid-template-columns: 1fr;
  }

  .mode-card {
    min-height: auto;
    padding: 22px;
  }
  
  .chat-container {
    max-height: calc(100vh - 120px);
    border-radius: 8px;
  }

  .chat-stage {
    grid-template-columns: 1fr;
  }

  .chat-ambient {
    display: none;
  }

  .chat-header {
    padding: 18px 18px 18px 68px;
  }
  
  .chat-messages {
    padding: 18px;
  }
  
  .chat-bubble {
    max-width: 85%;
  }
}

@media (max-width: 680px) {
  .assessment-nav,
  .nav-meta,
  .form-grid,
  .range-grid,
  .advice-grid,
  .dimension-item {
    grid-template-columns: 1fr;
  }

  .assessment-nav,
  .nav-meta {
    display: grid;
  }

  .hero-copy h1 {
    font-size: 42px;
  }

  .intro-copy h1 {
    font-size: 42px;
  }

  .intro-preview {
    padding: 22px;
  }

  .intro-preview-score {
    min-height: 112px;
  }

  .intro-preview-score b {
    font-size: 26px;
  }

  .intro-points div {
    min-height: auto;
  }

  .input-panel,
  .chart-card,
  .report-card {
    padding: 18px;
  }

  .form-visual-sampler {
    grid-template-columns: 1fr;
    padding: 20px;
  }

  .sampler-info h3 {
    font-size: 24px;
  }

  .sampler-box {
    height: 150px;
    min-height: 0;
  }

  .sampler-img {
    min-height: 0;
  }

  .input-note {
    align-items: flex-start;
    display: grid;
  }

  .radar-chart {
    height: 310px;
  }

  .soft-warning {
    border-radius: 8px;
  }

  .dimension-item b {
    text-align: left;
  }

  .share-menu {
    left: 0;
    right: 0;
    bottom: calc(100% + 8px);
  }

  .result-actions {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
  }

  .result-actions .submit-button.gold-action,
  .result-actions .share-action-wrap,
  .result-actions .donate-button,
  .result-actions > .secondary-button:last-of-type {
    grid-column: 1;
    grid-row: auto;
    align-self: auto;
  }

  .wechat-share-dialog {
    padding: 24px;
  }
}
</style>