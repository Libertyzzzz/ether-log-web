<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import html2canvas from 'html2canvas'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  CheckSquare,
  CloudSun,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Undo2,
  Utensils,
  Wallet,
  X,
} from 'lucide-vue-next'
import TripPosterCanvas from './TripPosterCanvas.vue'
import { useAuth } from '../../composables/useAuth'
import {
  createTripShare,
  fetchTripQuota,
  fetchTripShare,
  generateTripPlan,
  insertTripStop,
  replaceTripStop,
  searchTripHotels,
} from '../../api'
import {
  CITY_INSPIRATION_CARDS,
  COMPANION_OPTIONS,
  HOTEL_TIER_OPTIONS,
  INTEREST_OPTIONS,
  PACE_OPTIONS,
  POSTER_THEMES,
} from './tripPresets'
import { FEATURED_TRIP_GUIDE_SLUGS, TRIP_GUIDES_CATALOG } from './tripGuidesCatalog'
import type {
  SavedTripRecord,
  TripHotelSearchVO,
  TripHotelVO,
  TripPlanRequest,
  TripPlanVO,
  TripQuotaVO,
  TripThemeId,
} from './tripTypes'

const HISTORY_STORAGE_KEY = 'nextify_trip_history_v3_en'
const MAX_HISTORY_ITEMS = 5

const LOADING_STEPS = [
  'Fetching global destination forecast & city grid',
  'Calculating stop distances around your anchor hotel',
  'Clustering daily highlights with zero backtracking',
  'Balancing hotel cost share & local travel tips',
]

function getDefaultStartDate(): string {
  const d = new Date()
  d.setDate(d.getDate() + 3)
  return d.toISOString().slice(0, 10)
}

const route = useRoute()
const router = useRouter()
const { isLoggedIn } = useAuth()

type StudioStep = 'start' | 'hotel' | 'plan'

const step = ref<StudioStep>('start')
const showBookedHotelInput = ref(false)
const showStyleTuner = ref(false)
const customBookedHotel = ref('')

const form = reactive<TripPlanRequest>({
  destination: '',
  startDate: getDefaultStartDate(),
  days: 3,
  companions: 'couple',
  budgetLevel: 'comfort',
  hotelTier: 'comfort',
  hotelName: '',
  hotelArea: '',
  hotelLocation: '',
  hotelNightlyPrice: 0,
  pace: 'relaxed',
  interests: ['food', 'citywalk'],
  notes: '',
})

const hotelResult = ref<TripHotelSearchVO | null>(null)
const selectedHotel = ref<TripHotelVO | null>(null)
const currentPlan = ref<TripPlanVO | null>(null)
const activeTab = ref<string>('day-1')

const posterTheme = ref<TripThemeId>('cream')
const quota = ref<TripQuotaVO>({
  mode: 'guest',
  dailyLimit: 5,
  used: 0,
  remaining: 5,
  refineDailyLimit: 15,
  refineUsed: 0,
  refineRemaining: 15,
})
const historyList = ref<SavedTripRecord[]>([])

const isSearchingHotels = ref(false)
const isGenerating = ref(false)
const loadingStepIdx = ref(0)
let loadingTimer: ReturnType<typeof setInterval> | null = null

const isExporting = ref(false)
const showPosterPreview = ref(false)
const showExportSheet = ref(false)
const exportedImageUrl = ref('')
const canNativeShareFile = ref(false)
const copyDone = ref(false)
const exportDone = ref(false)
const errorMessage = ref('')
const checkedPacking = ref<Record<string, boolean>>({})
const posterRef = ref<HTMLElement | null>(null)

// 分享短链状态
const isSharedView = ref(false)
const activeShareId = ref('')
const isLoadingShare = ref(false)
const shareLoadError = ref('')
const isCreatingShare = ref(false)
const shareCopied = ref(false)
const shareShortUrl = ref('')

// 单点替换 + 插入行程微调状态
const replacingStopKey = ref<string | null>(null)
const excludedStopNames = ref<string[]>([])
const showInsertBar = ref(false)
const insertPlaceInput = ref('')
const insertTargetDay = ref<number>(0)
const isInserting = ref(false)
const previousPlanSnapshot = ref<TripPlanVO | null>(null)
const lastAdjustmentNote = ref('')
const highlightedStopName = ref('')

const activeThemeMeta = computed(
  () => POSTER_THEMES.find((t) => t.id === posterTheme.value) || POSTER_THEMES[0],
)

const nightsCount = computed(() => Math.max(1, (form.days || 3) - 1))

const tunerSummaryText = computed(() => {
  const comp = COMPANION_OPTIONS.find((c) => c.value === form.companions)?.label || 'Couple'
  const pace = PACE_OPTIONS.find((p) => p.value === form.pace)?.label || 'Balanced'
  return form.interests.length > 0 ? `${comp} · ${pace} · ${form.interests.length} interests` : `${comp} · ${pace}`
})

const activeDayObj = computed(() => {
  if (!currentPlan.value?.itinerary?.length) return null
  if (!activeTab.value.startsWith('day-')) return null
  const num = Number(activeTab.value.replace('day-', ''))
  return currentPlan.value.itinerary.find((d) => d.day === num) || currentPlan.value.itinerary[0]
})

const firstWeatherTip = computed(() => {
  const first = currentPlan.value?.weatherForecasts?.[0]
  if (!first) return ''
  return `${first.dayWeather} ${first.tempRange}`
})

const isGuestQuota = computed(() => !quota.value.mode || quota.value.mode === 'guest')

const quotaDisplayText = computed(() => {
  const q = quota.value
  return `${q.remaining}/${q.dailyLimit} free runs left today`
})

const refineQuotaDisplayText = computed(() => {
  const q = quota.value
  return `${q.refineRemaining ?? 15}/${q.refineDailyLimit ?? 15} route edits left today`
})

async function refreshQuota() {
  try {
    quota.value = await fetchTripQuota()
  } catch {
    // keep current
  }
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      historyList.value = parsed.slice(0, MAX_HISTORY_ITEMS)
    }
  } catch {
    historyList.value = []
  }
}

function saveToHistory(req: TripPlanRequest, plan: TripPlanVO) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const entry: SavedTripRecord = {
    id,
    createdAt: plan.generatedAt || new Date().toLocaleDateString('en-US'),
    request: { ...req, interests: [...req.interests] },
    plan,
  }
  const filtered = historyList.value.filter(
    (item) =>
      !(
        item.request.destination === req.destination &&
        item.request.days === req.days &&
        item.request.hotelName === req.hotelName
      ),
  )
  const next = [entry, ...filtered].slice(0, MAX_HISTORY_ITEMS)
  historyList.value = next
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage errors
  }
}

function openHistoryRecord(item: SavedTripRecord) {
  form.destination = item.request.destination
  form.startDate = item.request.startDate || getDefaultStartDate()
  form.days = item.request.days
  form.companions = item.request.companions
  form.budgetLevel = item.request.budgetLevel
  form.hotelTier = item.request.hotelTier
  form.hotelName = item.request.hotelName || ''
  form.hotelArea = item.request.hotelArea || ''
  form.hotelLocation = item.request.hotelLocation || ''
  form.hotelNightlyPrice = item.request.hotelNightlyPrice || 0
  form.pace = item.request.pace
  form.interests = [...(item.request.interests || [])]
  currentPlan.value = item.plan
  selectedHotel.value = item.plan.anchorHotel || null
  activeTab.value = 'day-1'
  checkedPacking.value = {}
  errorMessage.value = ''
  step.value = 'plan'
}

function clearHistory() {
  historyList.value = []
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function stepDays(delta: number) {
  form.days = Math.max(1, Math.min(7, (form.days || 3) + delta))
}

function selectHotelTier(tier: TripPlanRequest['hotelTier']) {
  form.hotelTier = tier
  const matched = HOTEL_TIER_OPTIONS.find((item) => item.value === tier)
  if (matched) {
    form.budgetLevel = matched.budgetMap
  }
}

function toggleInterest(key: string) {
  const idx = form.interests.indexOf(key)
  if (idx >= 0) {
    form.interests.splice(idx, 1)
    return
  }
  if (form.interests.length >= 3) {
    form.interests.shift()
  }
  form.interests.push(key)
}

function startLoadingProgress() {
  stopLoadingProgress()
  loadingStepIdx.value = 0
  loadingTimer = setInterval(() => {
    if (loadingStepIdx.value < LOADING_STEPS.length - 1) {
      loadingStepIdx.value += 1
    }
  }, 2400)
}

function stopLoadingProgress() {
  if (loadingTimer) {
    clearInterval(loadingTimer)
    loadingTimer = null
  }
}

async function handleQuickCity(city: string) {
  form.destination = city
  await goFindHotels()
}

async function goFindHotels(customKeyword?: string) {
  const destination = form.destination.trim()
  if (!destination) {
    errorMessage.value = 'Please enter a destination city first'
    return
  }
  errorMessage.value = ''
  isSearchingHotels.value = true

  try {
    const res = await searchTripHotels({
      destination,
      startDate: form.startDate || getDefaultStartDate(),
      days: form.days,
      hotelTier: form.hotelTier,
      hotelKeyword: customKeyword?.trim() || undefined,
    })
    hotelResult.value = res
    step.value = 'hotel'
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err: any) {
    errorMessage.value = err?.message || 'Could not load hotels. Please try again shortly.'
  } finally {
    isSearchingHotels.value = false
  }
}

async function generateWithBookedHotelDirect() {
  const destination = form.destination.trim()
  const hotelKw = customBookedHotel.value.trim()
  if (!destination) {
    errorMessage.value = 'Please enter a destination city first'
    return
  }
  if (!hotelKw) {
    await goFindHotels()
    return
  }
  errorMessage.value = ''
  isGenerating.value = true
  startLoadingProgress()
  try {
    const res = await searchTripHotels({
      destination,
      startDate: form.startDate || getDefaultStartDate(),
      days: form.days,
      hotelTier: form.hotelTier,
      hotelKeyword: hotelKw,
    })
    const topHotel = res.hotels?.[0]
    if (topHotel) {
      await chooseHotelAndGenerate(topHotel)
    } else {
      await generateWithHotelFields(hotelKw, `${destination} · Selected Stay`, '', undefined)
    }
  } catch (err: any) {
    errorMessage.value = err?.message || 'Failed to generate itinerary. Please try again.'
    stopLoadingProgress()
    isGenerating.value = false
  }
}

async function chooseHotelAndGenerate(hotel: TripHotelVO) {
  selectedHotel.value = hotel
  await generateWithHotelFields(
    hotel.name,
    hotel.area,
    hotel.location || '',
    hotel.predictedPricePerNight,
  )
}

async function generateWithHotelFields(
  hotelName: string,
  hotelArea: string,
  hotelLocation: string,
  hotelNightlyPrice?: number,
) {
  errorMessage.value = ''
  isGenerating.value = true
  startLoadingProgress()

  try {
    const payload: TripPlanRequest = {
      destination: form.destination.trim(),
      startDate: form.startDate || getDefaultStartDate(),
      days: form.days,
      companions: form.companions,
      budgetLevel: form.budgetLevel,
      hotelTier: form.hotelTier,
      hotelName,
      hotelArea,
      hotelLocation,
      hotelNightlyPrice,
      pace: form.pace,
      interests: [...form.interests],
      notes: form.notes?.trim() || '',
    }
    const plan = await generateTripPlan(payload)
    currentPlan.value = plan
    selectedHotel.value = plan.anchorHotel || selectedHotel.value
    activeTab.value = 'day-1'
    checkedPacking.value = {}
    if (plan.quota) {
      quota.value = plan.quota
    } else if (typeof plan.remainingQuota === 'number') {
      quota.value = {
        ...quota.value,
        remaining: plan.remainingQuota,
        used: Math.max(0, quota.value.dailyLimit - plan.remainingQuota),
      }
    }
    saveToHistory(payload, plan)
    step.value = 'plan'
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err: any) {
    errorMessage.value = err?.message || 'Network error while generating your route. Please try again.'
  } finally {
    stopLoadingProgress()
    isGenerating.value = false
  }
}

function isCnRegion(region?: string | null, currency?: string | null): boolean {
  return region === 'cn' || currency === 'CNY'
}

function currencySymbol(currency?: string | null, region?: string | null): string {
  return isCnRegion(region, currency) ? '¥' : '$'
}

function getSpotMapUrl(
  destination: string,
  spotName: string,
  region?: string | null,
  currency?: string | null,
): string {
  if (isCnRegion(region, currency)) {
    const q = `${destination} ${spotName}`.trim()
    return `https://uri.amap.com/search?keyword=${encodeURIComponent(q)}`
  }
  const q = `${spotName}, ${destination}`.trim()
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`
}

function togglePackingItem(item: string) {
  checkedPacking.value[item] = !checkedPacking.value[item]
  if (activeShareId.value) {
    try {
      localStorage.setItem(`nextify_trip_pack_${activeShareId.value}`, JSON.stringify(checkedPacking.value))
    } catch {
      // ignore
    }
  }
}

function collectCurrentStopNames(plan: TripPlanVO | null): string[] {
  if (!plan?.itinerary) return []
  const names: string[] = []
  for (const d of plan.itinerary) {
    for (const s of d.stops || []) {
      if (s.name) names.push(s.name)
    }
  }
  return names
}

function syncPlanToHistory(updatedPlan: TripPlanVO) {
  const idx = historyList.value.findIndex(
    (item) =>
      item.plan.destination === updatedPlan.destination &&
      item.plan.days === updatedPlan.days &&
      item.plan.anchorHotel?.name === updatedPlan.anchorHotel?.name,
  )
  if (idx >= 0) {
    historyList.value[idx] = { ...historyList.value[idx], plan: updatedPlan }
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyList.value))
    } catch {
      // ignore
    }
  }
}

async function handleReplaceStop(dayNum: number, dayArea: string, stopIdx: number, stopPeriod: string, currentStopName: string) {
  if (!currentPlan.value || replacingStopKey.value || isInserting.value) return
  const key = `${dayNum}-${stopIdx}`
  replacingStopKey.value = key
  errorMessage.value = ''

  const excludes = Array.from(new Set([...collectCurrentStopNames(currentPlan.value), ...excludedStopNames.value]))
  try {
    const res = await replaceTripStop({
      destination: currentPlan.value.destination,
      day: dayNum,
      dayArea,
      period: stopPeriod,
      currentStopName,
      excludeNames: excludes,
      hotelName: currentPlan.value.anchorHotel?.name || '',
      hotelArea: currentPlan.value.anchorHotel?.area || currentPlan.value.stayArea,
      hotelLocation: currentPlan.value.anchorHotel?.location || null,
      companions: form.companions,
      pace: form.pace,
      weatherHint: firstWeatherTip.value || undefined,
    })

    const targetDayObj = currentPlan.value.itinerary.find((d) => d.day === dayNum)
    if (targetDayObj && targetDayObj.stops[stopIdx]) {
      excludedStopNames.value.push(currentStopName)
      targetDayObj.stops[stopIdx] = res.stop
      if (res.quota) {
        quota.value = res.quota
      } else if (typeof res.remainingRefineQuota === 'number') {
        quota.value = { ...quota.value, refineRemaining: res.remainingRefineQuota }
      }
      shareShortUrl.value = ''
      syncPlanToHistory(currentPlan.value)
    }
  } catch (err: any) {
    errorMessage.value = err?.message || 'Could not replace stop. Please try again.'
  } finally {
    replacingStopKey.value = null
  }
}

async function handleInsertStop() {
  if (!currentPlan.value || isInserting.value) return
  const place = insertPlaceInput.value.trim()
  if (!place) {
    errorMessage.value = 'Enter a landmark, restaurant, or neighborhood you want to add'
    return
  }

  errorMessage.value = ''
  previousPlanSnapshot.value = JSON.parse(JSON.stringify(currentPlan.value))
  isInserting.value = true

  try {
    const res = await insertTripStop({
      currentPlan: currentPlan.value,
      desiredPlace: place,
      targetDay: insertTargetDay.value,
      companions: form.companions,
      pace: form.pace,
    })

    currentPlan.value = res.plan
    activeTab.value = `day-${res.insertedDay}`
    highlightedStopName.value = res.insertedStopName
    lastAdjustmentNote.value = res.adjustmentNote
    insertPlaceInput.value = ''
    showInsertBar.value = false
    shareShortUrl.value = ''
    if (res.quota) {
      quota.value = res.quota
    } else if (typeof res.remainingRefineQuota === 'number') {
      quota.value = { ...quota.value, refineRemaining: res.remainingRefineQuota }
    }
    syncPlanToHistory(res.plan)
  } catch (err: any) {
    previousPlanSnapshot.value = null
    errorMessage.value = err?.message || 'Could not merge stop into itinerary. Please try again.'
  } finally {
    isInserting.value = false
  }
}

function undoLastInsert() {
  if (!previousPlanSnapshot.value) return
  currentPlan.value = previousPlanSnapshot.value
  previousPlanSnapshot.value = null
  lastAdjustmentNote.value = ''
  highlightedStopName.value = ''
  syncPlanToHistory(currentPlan.value)
}

function isTouchMobile(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(max-width: 768px)').matches ||
    /iPhone|iPad|iPod|Android|MicroMessenger/i.test(navigator.userAgent)
  )
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // fallback below
    }
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.select()
    ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

async function handleSharePlan() {
  if (!currentPlan.value || isCreatingShare.value) return
  isCreatingShare.value = true
  errorMessage.value = ''
  try {
    const res = await createTripShare(currentPlan.value)
    shareShortUrl.value = res.shareUrl
    if (await copyTextSafe(res.shareUrl)) {
      shareCopied.value = true
      setTimeout(() => {
        shareCopied.value = false
      }, 2400)
    }
  } catch (err: any) {
    errorMessage.value = err?.message || 'Could not create share link. Please try again.'
  } finally {
    isCreatingShare.value = false
  }
}

async function copyShortUrlDirectly() {
  if (!shareShortUrl.value) return
  if (await copyTextSafe(shareShortUrl.value)) {
    shareCopied.value = true
    setTimeout(() => {
      shareCopied.value = false
    }, 2200)
  }
}

function enterEditFromShared() {
  isSharedView.value = false
  activeShareId.value = ''
  shareShortUrl.value = ''
  router.replace({ name: 'trip' })
}

function goPlanOwnTrip() {
  isSharedView.value = false
  activeShareId.value = ''
  shareLoadError.value = ''
  shareShortUrl.value = ''
  step.value = 'start'
  router.push({ name: 'trip' })
}

async function loadSharedTrip(shareId: string) {
  if (!shareId) return
  isLoadingShare.value = true
  shareLoadError.value = ''
  errorMessage.value = ''
  try {
    const res = await fetchTripShare(shareId)
    currentPlan.value = res.plan
    form.destination = res.plan.destination
    form.startDate = res.plan.startDate || getDefaultStartDate()
    form.days = res.plan.days
    selectedHotel.value = res.plan.anchorHotel || null
    isSharedView.value = true
    activeShareId.value = res.shareId
    shareShortUrl.value = res.shareUrl
    activeTab.value = 'day-1'
    step.value = 'plan'
    try {
      const savedPack = localStorage.getItem(`nextify_trip_pack_${res.shareId}`)
      checkedPacking.value = savedPack ? JSON.parse(savedPack) : {}
    } catch {
      checkedPacking.value = {}
    }
  } catch (err: any) {
    shareLoadError.value = err?.message || 'This share link does not exist or has expired (30-day limit).'
  } finally {
    isLoadingShare.value = false
  }
}

async function copyAsPlainText() {
  const p = currentPlan.value
  if (!p) return
  const sym = currencySymbol(p.currency, p.region)
  const lines: string[] = [
    `[${p.destination} · ${p.days}D/${p.nights || Math.max(1, p.days - 1)}N Route Journal]`,
    p.tagline,
    p.anchorHotel?.name
      ? `Anchor Hotel: ${p.anchorHotel.name} (~${sym}${p.anchorHotel.predictedPricePerNight}/night × ${p.anchorHotel.nights} nights)`
      : `Stay Area: ${p.stayArea}`,
    `Est. Budget: ${p.budgetSummary}`,
    '',
  ]

  for (const day of p.itinerary || []) {
    lines.push(`Day ${day.day} · ${day.title} (${day.area})`)
    for (const stop of day.stops || []) {
      const dist = stop.distanceFromHotel ? ` [${stop.distanceFromHotel}]` : ''
      lines.push(`- ${stop.period} | ${stop.name}${dist}: ${stop.highlight}`)
      if (stop.foodTip) lines.push(`  Eat: ${stop.foodTip}`)
    }
    lines.push('')
  }

  if (p.pitfalls?.length) {
    lines.push('Local Tips & Pitfalls:')
    p.pitfalls.forEach((tip, i) => lines.push(`${i + 1}. ${tip}`))
  }
  lines.push('')
  lines.push('Generated by NEXTIFY Trip · nextifyos.com/trip')

  if (await copyTextSafe(lines.join('\n'))) {
    copyDone.value = true
    setTimeout(() => {
      copyDone.value = false
    }, 2000)
  } else {
    errorMessage.value = 'Clipboard permission blocked. Use Export Poster instead.'
  }
}

function downloadExportedImage() {
  if (!exportedImageUrl.value || !currentPlan.value) return
  const link = document.createElement('a')
  const safeName = (currentPlan.value.destination || 'trip').replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-')
  link.download = `nextify-trip-${safeName}-${currentPlan.value.days}d.png`
  link.href = exportedImageUrl.value
  link.click()
  exportDone.value = true
  setTimeout(() => {
    exportDone.value = false
  }, 2200)
}

async function shareExportedImage() {
  if (!exportedImageUrl.value || !currentPlan.value) return
  try {
    const resp = await fetch(exportedImageUrl.value)
    const blob = await resp.blob()
    const safeName = (currentPlan.value.destination || 'trip').replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-')
    const file = new File([blob], `nextify-trip-${safeName}-${currentPlan.value.days}d.png`, { type: 'image/png' })
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: `${currentPlan.value.destination} ${currentPlan.value.days}-Day Route Journal`,
      })
      return
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return
  }
  downloadExportedImage()
}

async function exportPosterPng() {
  if (!currentPlan.value || isExporting.value) return
  isExporting.value = true
  errorMessage.value = ''

  try {
    await nextTick()
    if (!posterRef.value) throw new Error('poster container missing')
    const canvas = await html2canvas(posterRef.value, {
      scale: 2,
      useCORS: true,
      backgroundColor: activeThemeMeta.value.bg,
      logging: false,
    })
    const dataUrl = canvas.toDataURL('image/png')
    if (isTouchMobile()) {
      exportedImageUrl.value = dataUrl
      canNativeShareFile.value =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function'
      showPosterPreview.value = false
      showExportSheet.value = true
      exportDone.value = true
      setTimeout(() => {
        exportDone.value = false
      }, 2200)
      return
    }
    const link = document.createElement('a')
    const safeName = (currentPlan.value.destination || 'trip').replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-')
    link.download = `nextify-trip-${safeName}-${currentPlan.value.days}d.png`
    link.href = dataUrl
    link.click()
    exportDone.value = true
    setTimeout(() => {
      exportDone.value = false
    }, 2200)
  } catch {
    errorMessage.value = 'Poster export failed. Please retry or copy plain text.'
  } finally {
    isExporting.value = false
  }
}

watch(step, () => {
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
})

watch(
  () => route.params.shareId,
  (newId) => {
    if (typeof newId === 'string' && newId.trim()) {
      void loadSharedTrip(newId.trim())
    }
  },
)

watch(isLoggedIn, () => {
  void refreshQuota()
})

const featuredGuides = computed(() =>
  TRIP_GUIDES_CATALOG.filter((g) => FEATURED_TRIP_GUIDE_SLUGS.includes(g.slug)),
)
const compactMoreGuides = computed(() =>
  TRIP_GUIDES_CATALOG.filter((g) => !FEATURED_TRIP_GUIDE_SLUGS.includes(g.slug)),
)

function applyQueryPrefill() {
  const qCity = typeof route.query.city === 'string' ? route.query.city.trim() : ''
  const qDaysRaw = typeof route.query.days === 'string' ? Number(route.query.days) : NaN
  const qHotel = typeof route.query.hotel === 'string' ? route.query.hotel.trim() : ''
  if (qCity) {
    form.destination = qCity.slice(0, 40)
  }
  if (Number.isFinite(qDaysRaw) && qDaysRaw >= 1 && qDaysRaw <= 7) {
    form.days = Math.round(qDaysRaw)
  }
  if (qHotel) {
    showBookedHotelInput.value = true
    customBookedHotel.value = qHotel.slice(0, 60)
  }
}

watch(
  () => route.query,
  () => {
    if (step.value === 'start') {
      applyQueryPrefill()
    }
  },
)

onMounted(async () => {
  loadHistory()
  const shareId = typeof route.params.shareId === 'string' ? route.params.shareId.trim() : ''
  if (shareId) {
    void loadSharedTrip(shareId)
  } else {
    applyQueryPrefill()
  }
  await refreshQuota()
})

onUnmounted(() => {
  stopLoadingProgress()
})
</script>

<template>
  <main class="trip-page">
    <!-- Loading or Error view for /trip/s/:shareId -->
    <div v-if="isLoadingShare" class="generating-backdrop" role="status">
      <div class="generating-modal">
        <div class="gen-spinner">
          <Loader2 :size="24" class="spin-icon" />
        </div>
        <h3>Opening shared itinerary…</h3>
      </div>
    </div>

    <section v-if="shareLoadError" class="step-start-shell">
      <div class="share-error-card">
        <AlertTriangle :size="28" />
        <h2>Could Not Open Shared Itinerary</h2>
        <p>{{ shareLoadError }}</p>
        <button type="button" class="primary-start-btn" @click="goPlanOwnTrip">
          Plan My Own Trip
        </button>
      </div>
    </section>

    <!-- Loading Modal during LLM itinerary generation -->
    <div v-if="isGenerating" class="generating-backdrop" role="status" aria-live="polite">
      <div class="generating-modal">
        <div class="gen-spinner">
          <Loader2 :size="24" class="spin-icon" />
        </div>
        <h3>Routing around "{{ selectedHotel?.name || customBookedHotel || form.destination }}"</h3>
        <ul class="gen-steps">
          <li
            v-for="(txt, idx) in LOADING_STEPS"
            :key="txt"
            :class="{ done: idx < loadingStepIdx, active: idx === loadingStepIdx }"
          >
            <span class="gen-dot"></span>
            <span>{{ txt }}</span>
          </li>
        </ul>
      </div>
    </div>

    <!-- ========================================================= -->
    <!-- STEP 1: Minimal Airbnb-like Start View (< 30 words)        -->
    <!-- ========================================================= -->
    <section v-if="step === 'start' && !shareLoadError" class="step-start-shell">
      <div class="start-head">
        <span class="start-eyebrow">
          <Sparkles :size="13" />
          NEXTIFY TRIP
        </span>
        <h1 class="start-title">Where to next?</h1>
        <p class="start-sub">Pick your hotel &amp; rate first, then plan zero-backtracking routes around it</p>
      </div>

      <div class="start-bar-card">
        <div class="bar-grid">
          <div class="bar-cell dest-cell">
            <label for="start-city">Destination</label>
            <input
              id="start-city"
              v-model="form.destination"
              type="text"
              maxlength="40"
              placeholder="City, e.g. Kyoto / Paris / Tokyo"
              @keydown.enter.prevent="goFindHotels()"
            />
          </div>

          <div class="bar-cell date-cell">
            <label for="start-date">Check-in</label>
            <input id="start-date" v-model="form.startDate" type="date" />
          </div>

          <div class="bar-cell days-cell">
            <label>Duration</label>
            <div class="compact-stepper">
              <button type="button" :disabled="form.days <= 1" aria-label="Decrease days" @click="stepDays(-1)">
                <Minus :size="13" />
              </button>
              <span>{{ form.days }}D / {{ nightsCount }}N</span>
              <button type="button" :disabled="form.days >= 7" aria-label="Increase days" @click="stepDays(1)">
                <Plus :size="13" />
              </button>
            </div>
          </div>

          <div class="bar-cell tier-cell">
            <label>Hotel Tier</label>
            <div class="tier-pills" role="radiogroup" aria-label="Hotel budget tier">
              <button
                v-for="t in HOTEL_TIER_OPTIONS"
                :key="t.value"
                type="button"
                role="radio"
                :aria-checked="form.hotelTier === t.value"
                :class="{ active: form.hotelTier === t.value }"
                @click="selectHotelTier(t.value)"
              >
                {{ t.label }}
              </button>
            </div>
          </div>
        </div>

        <div class="bar-actions">
          <button
            type="button"
            class="primary-start-btn"
            :disabled="isSearchingHotels"
            @click="goFindHotels()"
          >
            <Loader2 v-if="isSearchingHotels" :size="16" class="spin-icon" />
            <span v-else>Check Rates &amp; Hotels</span>
            <ArrowRight v-if="!isSearchingHotels" :size="16" />
          </button>
        </div>
      </div>

      <!-- Quiet toggle for users who already booked a hotel -->
      <div class="booked-hotel-row">
        <button
          type="button"
          class="booked-toggle-link"
          @click="showBookedHotelInput = !showBookedHotelInput"
        >
          <BedDouble :size="14" />
          <span>Already booked a hotel? Enter its name to route around it</span>
        </button>

        <div v-if="showBookedHotelInput" class="booked-inline-box">
          <input
            v-model="customBookedHotel"
            type="text"
            maxlength="60"
            placeholder="Enter booked hotel name (e.g. Ace Hotel Kyoto)"
            @keydown.enter.prevent="generateWithBookedHotelDirect"
          />
          <button type="button" class="booked-go-btn" @click="generateWithBookedHotelDirect">
            Generate Route
          </button>
        </div>
      </div>

      <p v-if="errorMessage" class="inline-error" role="alert">
        <AlertTriangle :size="14" />
        <span>{{ errorMessage }}</span>
      </p>

      <!-- 6 Crisp Visual City Inspiration Tiles -->
      <div class="inspiration-section">
        <div class="inspiration-head">
          <span>Popular Destinations · Tap to Check Rates</span>
          <span v-if="isGuestQuota" class="quota-mini">{{ quotaDisplayText }}</span>
        </div>
        <div class="inspiration-grid">
          <button
            v-for="item in CITY_INSPIRATION_CARDS"
            :key="item.city"
            type="button"
            class="city-tile"
            :style="{ background: item.accentBg, color: item.accentInk }"
            @click="handleQuickCity(item.city)"
          >
            <div class="city-tile-top">
              <strong>{{ item.city }}</strong>
              <span>{{ item.tag }}</span>
            </div>
            <div class="city-tile-price">{{ item.priceHint }}</div>
          </button>
        </div>
      </div>

      <!-- Ready-Made Hotel-Anchored City Guides (All 18 Static Routes) -->
      <div class="guides-showcase">
        <div class="inspiration-head">
          <span>Ready-Made Hotel-Anchored Guides · Read Full Routes</span>
          <span class="guides-count-mini">{{ TRIP_GUIDES_CATALOG.length }} Curated Cities</span>
        </div>

        <div class="inspiration-grid">
          <RouterLink
            v-for="g in featuredGuides"
            :key="g.slug"
            :to="`/trip/guides/${g.slug}`"
            class="city-tile guide-preview-card"
          >
            <div class="city-tile-top">
              <strong>{{ g.city }} · {{ g.days }}D</strong>
              <span>{{ g.country }}</span>
            </div>
            <div class="guide-card-base">{{ g.bestBaseArea }}</div>
            <div class="city-tile-price">{{ g.dailyBudget }}</div>
          </RouterLink>
        </div>

        <div class="guides-pill-row">
          <RouterLink
            v-for="g in compactMoreGuides"
            :key="g.slug"
            :to="`/trip/guides/${g.slug}`"
            class="guide-pill-link"
          >
            {{ g.city }} {{ g.days }}D
          </RouterLink>
        </div>
      </div>

      <!-- Optional Compact Recent Trips Strip -->
      <div v-if="historyList.length > 0" class="start-history">
        <span class="hist-label">Recent:</span>
        <div class="hist-pills">
          <button
            v-for="item in historyList"
            :key="item.id"
            type="button"
            class="hist-pill"
            @click="openHistoryRecord(item)"
          >
            {{ item.request.destination }} · {{ item.request.days }}D
          </button>
          <button type="button" class="hist-clear" title="Clear history" @click="clearHistory">
            <Trash2 :size="12" />
          </button>
        </div>
      </div>
    </section>

    <!-- ========================================================= -->
    <!-- STEP 2: Hotel Anchor + Real-time Seasonal Price Prediction -->
    <!-- ========================================================= -->
    <section v-else-if="step === 'hotel' && hotelResult" class="step-hotel-shell">
      <!-- Tier 1: Slim Context Bar -->
      <header class="hotel-context-bar">
        <div class="hotel-context-left">
          <button type="button" class="ghost-back-link" @click="step = 'start'">
            <ArrowLeft :size="15" />
            <span>Change City</span>
          </button>
          <span class="ctx-divider" aria-hidden="true"></span>
          <div class="hotel-summary-meta">
            <span class="meta-city">{{ hotelResult.destination }}</span>
            <span class="meta-sep">·</span>
            <span>{{ hotelResult.startDate }} · {{ hotelResult.days }}D / {{ hotelResult.nights }}N</span>
            <span class="season-badge" :class="`tone-${hotelResult.seasonTone}`">
              {{ hotelResult.seasonBadge }}
            </span>
          </div>
        </div>

        <button
          type="button"
          class="tuner-toggle-pill"
          :class="{ open: showStyleTuner }"
          :aria-expanded="showStyleTuner"
          @click="showStyleTuner = !showStyleTuner"
        >
          <SlidersHorizontal :size="13" />
          <span>Style: {{ tunerSummaryText }}</span>
        </button>
      </header>

      <!-- Tier 2: Editorial Title + Integrated Spotlight Search Pill -->
      <div class="hotel-spotlight-row">
        <div>
          <h2>Choose Your Anchor Hotel</h2>
          <p>{{ hotelResult.priceNote }}</p>
        </div>

        <div class="spotlight-search-pill">
          <Search :size="14" class="spotlight-icon" />
          <input
            v-model="customBookedHotel"
            type="text"
            maxlength="50"
            placeholder="Search a specific hotel name…"
            @keydown.enter.prevent="goFindHotels(customBookedHotel)"
          />
          <button
            type="button"
            class="spotlight-submit-btn"
            :disabled="isSearchingHotels"
            @click="goFindHotels(customBookedHotel)"
          >
            {{ isSearchingHotels ? 'Searching…' : 'Search' }}
          </button>
        </div>
      </div>

      <!-- Collapsible Preference Drawer (hidden by default to keep cards above fold) -->
      <div v-if="showStyleTuner" class="style-tuner-drawer">
        <div class="tuner-group">
          <span class="tuner-label">Group</span>
          <div class="tuner-chips">
            <button
              v-for="c in COMPANION_OPTIONS"
              :key="c.value"
              type="button"
              :class="{ active: form.companions === c.value }"
              @click="form.companions = c.value"
            >
              {{ c.label }}
            </button>
          </div>
        </div>
        <div class="tuner-group">
          <span class="tuner-label">Pace</span>
          <div class="tuner-chips">
            <button
              v-for="p in PACE_OPTIONS"
              :key="p.value"
              type="button"
              :class="{ active: form.pace === p.value }"
              @click="form.pace = p.value"
            >
              {{ p.label }}
            </button>
          </div>
        </div>
        <div class="tuner-group">
          <span class="tuner-label">Vibe</span>
          <div class="tuner-chips">
            <button
              v-for="i in INTEREST_OPTIONS"
              :key="i.value"
              type="button"
              :class="{ active: form.interests.includes(i.value) }"
              @click="toggleInterest(i.value)"
            >
              {{ i.label }}
            </button>
          </div>
        </div>
      </div>

      <p v-if="errorMessage" class="inline-error" role="alert">
        <AlertTriangle :size="14" />
        <span>{{ errorMessage }}</span>
      </p>

      <!-- 3 Clean Hotel Candidate Cards -->
      <div class="hotel-cards-grid">
        <article
          v-for="hotel in hotelResult.hotels"
          :key="hotel.id"
          class="hotel-card"
        >
          <div class="hotel-card-top">
            <div class="hotel-area-row">
              <span class="hotel-area-chip">{{ hotel.area }}</span>
              <span v-if="hotel.rating" class="hotel-rating">
                <Star :size="12" />
                {{ hotel.rating }}
              </span>
            </div>
            <h3 class="hotel-name">{{ hotel.name }}</h3>
            <p class="hotel-reason">{{ hotel.reason }}</p>
          </div>

          <div class="hotel-price-block">
            <div class="price-main-row">
              <div>
                <span class="price-currency">{{ currencySymbol(hotel.currency, hotel.region) }}</span>
                <strong class="price-num">{{ hotel.predictedPricePerNight }}</strong>
                <span class="price-unit">/night est.</span>
              </div>
              <span class="season-badge small" :class="`tone-${hotel.priceLevelTone || 'calm'}`">
                {{ hotel.priceLevelLabel || 'Estimated' }}
              </span>
            </div>
            <div class="price-total-note">
              Est. {{ hotel.nights }}-night stay total: <strong>{{ currencySymbol(hotel.currency, hotel.region) }}{{ hotel.totalHotelCost }}</strong>
            </div>
          </div>

          <div class="hotel-card-actions">
            <div class="hotel-ext-links">
              <a
                v-if="isCnRegion(hotel.region, hotel.currency) ? hotel.amapUrl : (hotel.googleMapsUrl || hotel.amapUrl)"
                :href="(isCnRegion(hotel.region, hotel.currency) ? hotel.amapUrl : (hotel.googleMapsUrl || hotel.amapUrl)) || undefined"
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPin :size="12" /> {{ isCnRegion(hotel.region, hotel.currency) ? 'Amap' : 'Google Maps' }}
              </a>
              <a
                v-if="isCnRegion(hotel.region, hotel.currency) ? hotel.ctripUrl : (hotel.bookingUrl || hotel.ctripUrl)"
                :href="(isCnRegion(hotel.region, hotel.currency) ? hotel.ctripUrl : (hotel.bookingUrl || hotel.ctripUrl)) || undefined"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink :size="12" /> {{ isCnRegion(hotel.region, hotel.currency) ? 'Ctrip' : 'Booking.com' }}
              </a>
            </div>
            <button
              type="button"
              class="select-hotel-btn"
              @click="chooseHotelAndGenerate(hotel)"
            >
              <span>Stay Here · Plan</span>
              <ArrowRight :size="15" />
            </button>
          </div>
        </article>
      </div>
    </section>

    <!-- ========================================================= -->
    <!-- STEP 3: Restrained Editorial View + Unified Metric Rail     -->
    <!-- ========================================================= -->
    <section v-else-if="step === 'plan' && currentPlan && !shareLoadError" class="step-plan-shell">
      <!-- Sleek Top Action Bar -->
      <div class="plan-topbar">
        <div class="plan-topbar-left">
          <button
            v-if="isSharedView"
            type="button"
            class="ghost-back-link"
            @click="goPlanOwnTrip"
          >
            <ArrowLeft :size="15" />
            <span>Plan My Own</span>
          </button>
          <button
            v-else
            type="button"
            class="ghost-back-link"
            @click="step = hotelResult ? 'hotel' : 'start'"
          >
            <ArrowLeft :size="15" />
            <span>{{ hotelResult ? 'Switch Hotel' : 'Start Over' }}</span>
          </button>

          <template v-if="isSharedView">
            <span class="plan-cache-pill shared">Shared Trip</span>
            <button type="button" class="toolbar-ghost-link" @click="enterEditFromShared">
              Customize This Route
            </button>
          </template>
        </div>

        <div class="plan-topbar-right">
          <div class="segmented-utility-bar">
            <button
              type="button"
              class="utility-seg-btn"
              :disabled="isCreatingShare"
              @click="handleSharePlan"
            >
              <Loader2 v-if="isCreatingShare" :size="14" class="spin-icon" />
              <Check v-else-if="shareCopied" :size="14" />
              <Share2 v-else :size="14" />
              <span>{{ shareCopied ? 'Link Copied' : 'Share' }}</span>
            </button>
            <span class="seg-sep" aria-hidden="true"></span>
            <button type="button" class="utility-seg-btn" @click="showPosterPreview = true">
              <Eye :size="14" />
              <span>Preview</span>
            </button>
            <span class="seg-sep" aria-hidden="true"></span>
            <button type="button" class="utility-seg-btn" @click="copyAsPlainText">
              <Check v-if="copyDone" :size="14" />
              <Copy v-else :size="14" />
              <span>{{ copyDone ? 'Copied' : 'Copy' }}</span>
            </button>
          </div>

          <button
            type="button"
            class="toolbar-btn primary"
            :disabled="isExporting"
            @click="exportPosterPng"
          >
            <Loader2 v-if="isExporting" :size="14" class="spin-icon" />
            <Check v-else-if="exportDone" :size="14" />
            <Download v-else :size="14" />
            <span>{{ isExporting ? 'Rendering…' : exportDone ? 'Saved' : 'Export Poster' }}</span>
          </button>
        </div>
      </div>

      <!-- Created Short Share Link Banner -->
      <div v-if="shareShortUrl" class="share-url-banner">
        <span class="share-url-badge">Share link ready (valid 30 days)</span>
        <code class="share-url-code">{{ shareShortUrl }}</code>
        <button type="button" class="share-copy-mini" @click="copyShortUrlDirectly">
          {{ shareCopied ? 'Copied' : 'Copy Link' }}
        </button>
      </div>

      <p v-if="errorMessage" class="inline-error" role="alert">
        <AlertTriangle :size="14" />
        <span>{{ errorMessage }}</span>
      </p>

      <!-- Open Editorial Title + Single Unified 3-Column Metric Rail -->
      <header class="plan-hero-open">
        <div class="anchor-eyebrow">
          <span>Depart {{ currentPlan.startDate || form.startDate }}</span>
          <span>·</span>
          <span>{{ currentPlan.days }}D / {{ currentPlan.nights || nightsCount }}N</span>
          <span v-if="firstWeatherTip" class="anchor-weather-chip">
            <CloudSun :size="12" /> {{ firstWeatherTip }}
          </span>
        </div>
        <h1 class="anchor-city-title">{{ currentPlan.destination }}</h1>
        <p class="anchor-tagline">{{ currentPlan.tagline }}</p>

        <div class="anchor-metric-rail">
          <div class="metric-rail-cell hotel">
            <div class="metric-rail-label">
              <BedDouble :size="13" />
              <span>Anchor Hotel</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ currentPlan.anchorHotel?.name || currentPlan.stayArea }}</strong>
              <span v-if="currentPlan.anchorHotel?.predictedPricePerNight" class="metric-sub-price">
                {{ currencySymbol(currentPlan.currency, currentPlan.region) }}{{ currentPlan.anchorHotel.predictedPricePerNight }} × {{ currentPlan.anchorHotel.nights }}N
              </span>
            </div>
          </div>

          <div class="metric-rail-cell">
            <div class="metric-rail-label">
              <Wallet :size="13" />
              <span>Est. Budget / Person</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ currentPlan.budgetSummary }}</strong>
            </div>
          </div>

          <div class="metric-rail-cell">
            <div class="metric-rail-label">
              <Compass :size="13" />
              <span>Walking Pace</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ currentPlan.walkingIntensity }}</strong>
            </div>
          </div>
        </div>
      </header>

      <!-- Horizontal Day Tabs + "+ Add Must-Visit" Toggle -->
      <div class="day-tabs-wrap">
        <div class="day-tabs-bar" role="tablist" aria-label="Itinerary day tabs">
          <button
            v-for="day in currentPlan.itinerary"
            :key="day.day"
            type="button"
            role="tab"
            :aria-selected="activeTab === `day-${day.day}`"
            class="day-tab-btn"
            :class="{ active: activeTab === `day-${day.day}` }"
            @click="activeTab = `day-${day.day}`"
          >
            <span class="tab-day-num">Day {{ day.day }}</span>
            <span class="tab-day-area">{{ day.area }}</span>
          </button>

          <button
            type="button"
            role="tab"
            :aria-selected="activeTab === 'extras'"
            class="day-tab-btn"
            :class="{ active: activeTab === 'extras' }"
            @click="activeTab = 'extras'"
          >
            <span class="tab-day-num">Budget &amp; Tips</span>
            <span class="tab-day-area">Hotel share + packing</span>
          </button>
        </div>

        <button
          v-if="!isSharedView"
          type="button"
          class="insert-toggle-btn"
          :class="{ active: showInsertBar }"
          @click="showInsertBar = !showInsertBar"
        >
          <PlusCircle :size="14" />
          <span>Add Stop</span>
        </button>
      </div>

      <!-- Compact Inline AI Route Insertion Bar -->
      <div v-if="showInsertBar && !isSharedView" class="insert-bar-panel">
        <div class="insert-input-row">
          <input
            v-model="insertPlaceInput"
            type="text"
            maxlength="60"
            placeholder="Add a landmark, cafe, or neighborhood (e.g. Fushimi Inari, Borough Market)"
            @keydown.enter.prevent="handleInsertStop"
          />
          <div class="insert-day-pills">
            <button
              type="button"
              :class="{ active: insertTargetDay === 0 }"
              @click="insertTargetDay = 0"
            >
              Best Fit
            </button>
            <button
              v-for="d in currentPlan.itinerary"
              :key="`ins-${d.day}`"
              type="button"
              :class="{ active: insertTargetDay === d.day }"
              @click="insertTargetDay = d.day"
            >
              Day {{ d.day }}
            </button>
          </div>
          <button
            type="button"
            class="insert-submit-btn"
            :disabled="isInserting"
            @click="handleInsertStop"
          >
            <Loader2 v-if="isInserting" :size="14" class="spin-icon" />
            <span>{{ isInserting ? 'Rebalancing…' : 'Insert Into Route' }}</span>
          </button>
        </div>
        <div class="insert-meta-note">
          <span>Auto-clusters around your anchor hotel<template v-if="isGuestQuota"> · {{ refineQuotaDisplayText }}</template></span>
        </div>
      </div>

      <!-- AI Adjustment Note + One-Click Undo Banner -->
      <div v-if="lastAdjustmentNote" class="adjustment-banner">
        <div class="adjustment-copy">
          <Sparkles :size="14" />
          <span>{{ lastAdjustmentNote }}</span>
        </div>
        <div class="adjustment-actions">
          <button v-if="previousPlanSnapshot" type="button" class="undo-btn" @click="undoLastInsert">
            <Undo2 :size="13" />
            <span>Undo</span>
          </button>
          <button type="button" class="dismiss-adj-btn" aria-label="Dismiss notice" @click="lastAdjustmentNote = ''">
            <X :size="13" />
          </button>
        </div>
      </div>

      <!-- Active Single-Day View -->
      <div v-if="activeDayObj" class="single-day-panel">
        <div class="single-day-head">
          <div>
            <span class="single-day-area">{{ activeDayObj.area }}</span>
            <h2>Day {{ activeDayObj.day }} · {{ activeDayObj.title }}</h2>
          </div>
          <p>{{ activeDayObj.summary }}</p>
        </div>

        <div class="single-stops-grid">
          <article
            v-for="(stop, idx) in activeDayObj.stops"
            :key="`${activeDayObj.day}-${idx}`"
            class="clean-stop-card"
            :class="{
              'is-highlighted': highlightedStopName && stop.name === highlightedStopName,
              'is-replacing': replacingStopKey === `${activeDayObj.day}-${idx}`,
            }"
          >
            <div class="clean-stop-top">
              <div class="clean-stop-badges">
                <span class="clean-period">{{ stop.period }}</span>
                <span v-if="highlightedStopName && stop.name === highlightedStopName" class="new-stop-badge">
                  Added
                </span>
              </div>
              <span v-if="stop.distanceFromHotel" class="clean-dist">
                <Compass :size="12" />
                {{ stop.distanceFromHotel }}
              </span>
            </div>

            <h3 class="clean-stop-name">{{ stop.name }}</h3>
            <p class="clean-stop-highlight">{{ stop.highlight }}</p>

            <div class="clean-stop-footer">
              <span v-if="stop.foodTip" class="clean-food">
                <Utensils :size="12" /> {{ stop.foodTip }}
              </span>
              <div class="stop-footer-actions">
                <button
                  v-if="!isSharedView"
                  type="button"
                  class="clean-replace-btn"
                  :disabled="Boolean(replacingStopKey) || isInserting"
                  @click="handleReplaceStop(activeDayObj.day, activeDayObj.area, idx, stop.period, stop.name)"
                >
                  <Loader2
                    v-if="replacingStopKey === `${activeDayObj.day}-${idx}`"
                    :size="11"
                    class="spin-icon"
                  />
                  <RefreshCw v-else :size="11" />
                  <span>{{ replacingStopKey === `${activeDayObj.day}-${idx}` ? 'Swapping…' : 'Swap' }}</span>
                </button>
                <a
                  class="clean-nav-btn"
                  :href="getSpotMapUrl(currentPlan.destination, stop.name, currentPlan.region, currentPlan.currency)"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation :size="12" />
                  <span>{{ isCnRegion(currentPlan.region, currentPlan.currency) ? 'Amap' : 'Google Maps' }}</span>
                </a>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- Budget & Pitfalls Tab View -->
      <div v-else-if="activeTab === 'extras'" class="extras-panel">
        <div class="extras-grid">
          <div class="extras-card">
            <h3>
              <Wallet :size="15" />
              <span>Budget Breakdown (Anchor Hotel Included)</span>
            </h3>
            <div class="budget-list">
              <div v-for="item in currentPlan.budgetBreakdown" :key="item.category" class="budget-item">
                <div class="budget-row-top">
                  <strong>{{ item.category }}</strong>
                  <span>{{ item.amount }} ({{ item.percent }}%)</span>
                </div>
                <div class="budget-track">
                  <div class="budget-fill" :style="{ width: `${Math.min(100, Math.max(6, item.percent))}%` }"></div>
                </div>
                <p class="budget-note">{{ item.note }}</p>
              </div>
            </div>
          </div>

          <div class="extras-side">
            <div class="extras-card warn-card">
              <h3>
                <AlertTriangle :size="15" />
                <span>3 Local Pitfalls</span>
              </h3>
              <div class="pitfalls-list-clean">
                <div v-for="(tip, i) in currentPlan.pitfalls" :key="i" class="pitfall-clean-row">
                  <span class="pitfall-clean-idx">0{{ i + 1 }}</span>
                  <p>{{ tip }}</p>
                </div>
              </div>
            </div>

            <div class="extras-card">
              <h3>
                <CalendarDays :size="15" />
                <span>Packing Essentials</span>
              </h3>
              <div class="pack-grid">
                <button
                  v-for="item in currentPlan.packingList"
                  :key="item"
                  type="button"
                  class="pack-btn"
                  :class="{ checked: checkedPacking[item] }"
                  @click="togglePackingItem(item)"
                >
                  <CheckSquare v-if="checkedPacking[item]" :size="13" />
                  <Square v-else :size="13" />
                  <span>{{ item }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Live Poster Preview Modal -->
      <div v-if="showPosterPreview" class="poster-preview-backdrop" @click.self="showPosterPreview = false">
        <div class="poster-preview-dialog">
          <div class="poster-preview-bar">
            <div class="theme-switcher" role="group" aria-label="Poster theme">
              <button
                v-for="t in POSTER_THEMES"
                :key="t.id"
                type="button"
                class="theme-chip"
                :class="{ active: posterTheme === t.id }"
                @click="posterTheme = t.id"
              >
                <span class="theme-dot" :style="{ backgroundColor: t.swatch }"></span>
                <span>{{ t.label }}</span>
              </button>
            </div>
            <div class="poster-preview-actions">
              <button
                type="button"
                class="toolbar-btn primary"
                :disabled="isExporting"
                @click="exportPosterPng"
              >
                <Loader2 v-if="isExporting" :size="14" class="spin-icon" />
                <Download v-else :size="14" />
                <span>{{ isExporting ? 'Saving…' : 'Save PNG Poster' }}</span>
              </button>
              <button type="button" class="preview-close-btn" aria-label="Close preview" @click="showPosterPreview = false">
                <X :size="16" />
              </button>
            </div>
          </div>

          <div class="poster-preview-scroll">
            <TripPosterCanvas
              :plan="currentPlan"
              :theme="posterTheme"
              :start-date="currentPlan.startDate || form.startDate || ''"
              :nights-count="nightsCount"
              :weather-tip="firstWeatherTip"
            />
          </div>
        </div>
      </div>

      <!-- Mobile Sticky Thumb Dock (<= 640px) -->
      <div class="mobile-plan-dock" aria-label="Quick trip actions">
        <button
          type="button"
          class="dock-icon-btn"
          :disabled="isCreatingShare"
          @click="handleSharePlan"
        >
          <Loader2 v-if="isCreatingShare" :size="16" class="spin-icon" />
          <Check v-else-if="shareCopied" :size="16" />
          <Share2 v-else :size="16" />
          <span>{{ shareCopied ? 'Copied' : 'Share' }}</span>
        </button>
        <button
          type="button"
          class="dock-icon-btn"
          @click="copyAsPlainText"
        >
          <Check v-if="copyDone" :size="16" />
          <Copy v-else :size="16" />
          <span>{{ copyDone ? 'Copied' : 'Copy' }}</span>
        </button>
        <button
          type="button"
          class="dock-icon-btn"
          @click="showPosterPreview = true"
        >
          <Eye :size="16" />
          <span>Poster</span>
        </button>
        <button
          type="button"
          class="dock-primary-btn"
          :disabled="isExporting"
          @click="exportPosterPng"
        >
          <Loader2 v-if="isExporting" :size="16" class="spin-icon" />
          <Check v-else-if="exportDone" :size="16" />
          <Download v-else :size="16" />
          <span>{{ isExporting ? 'Rendering…' : exportDone ? 'Saved' : 'Export' }}</span>
        </button>
      </div>

      <!-- Mobile Long-Image Result Sheet (WeChat / iOS long-press friendly) -->
      <div
        v-if="showExportSheet && exportedImageUrl"
        class="poster-preview-backdrop export-sheet-backdrop"
        @click.self="showExportSheet = false"
      >
        <div class="poster-preview-dialog export-sheet-dialog">
          <div class="poster-preview-bar">
            <div class="export-sheet-title">
              <strong>Itinerary Poster Ready</strong>
              <span>Press and hold the image below to save to Photos</span>
            </div>
            <button type="button" class="preview-close-btn" aria-label="Close export sheet" @click="showExportSheet = false">
              <X :size="16" />
            </button>
          </div>

          <div class="poster-preview-scroll export-sheet-scroll">
            <img
              :src="exportedImageUrl"
              :alt="`${currentPlan.destination} itinerary poster`"
              class="exported-poster-img"
            />
          </div>

          <div class="export-sheet-footer">
            <button
              type="button"
              class="toolbar-btn"
              @click="showExportSheet = false; showPosterPreview = true"
            >
              Change Theme
            </button>
            <button
              type="button"
              class="toolbar-btn primary export-sheet-save"
              @click="canNativeShareFile ? shareExportedImage() : downloadExportedImage()"
            >
              <Download :size="14" />
              <span>{{ canNativeShareFile ? 'Save / Share Image' : 'Download Image' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- ========================================================= -->
      <!-- Off-Screen Full Vertical Long-Image Poster for html2canvas -->
      <!-- ========================================================= -->
      <div class="offscreen-export-stage" aria-hidden="true">
        <div ref="posterRef" class="offscreen-poster-capture">
          <TripPosterCanvas
            :plan="currentPlan"
            :theme="posterTheme"
            :start-date="currentPlan.startDate || form.startDate || ''"
            :nights-count="nightsCount"
            :weather-tip="firstWeatherTip"
          />
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.trip-page {
  min-height: 100vh;
  padding: 6.2rem 0 4.5rem;
  background: radial-gradient(circle at 50% 0%, rgba(217, 159, 89, 0.08), transparent 45%), #f8fafc;
}

/* Loading Modal */
.generating-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
}

.generating-modal {
  width: 100%;
  max-width: 420px;
  background: #ffffff;
  border-radius: 20px;
  padding: 1.85rem;
  box-shadow: 0 25px 60px rgba(15, 23, 42, 0.2);
  text-align: center;
}

.gen-spinner {
  width: 48px;
  height: 48px;
  margin: 0 auto 1rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #0f172a;
  display: flex;
  align-items: center;
  justify-content: center;
}

.generating-modal h3 {
  margin: 0 0 1.15rem;
  font-size: 0.98rem;
  color: #0f172a;
  line-height: 1.45;
}

.gen-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  text-align: left;
  display: grid;
  gap: 0.55rem;
}

.gen-steps li {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.82rem;
  color: #94a3b8;
}

.gen-steps li.active {
  color: #0f172a;
  font-weight: 700;
}

.gen-steps li.done {
  color: #10b981;
}

.gen-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: currentColor;
  flex-shrink: 0;
}

/* STEP 1: Minimal Entry */
.step-start-shell {
  max-width: 900px;
  margin: 0 auto;
  padding: 2rem 1.5rem 0;
}

.start-head {
  text-align: center;
  margin-bottom: 2rem;
}

.start-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.72rem;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.05);
  color: #475569;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
}

.start-title {
  margin: 0.75rem 0 0.45rem;
  font-size: clamp(2rem, 4.4vw, 2.9rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  color: #0f172a;
}

.start-sub {
  margin: 0;
  font-size: 0.96rem;
  color: #64748b;
}

.start-bar-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 22px;
  padding: 1.15rem;
  box-shadow: 0 20px 48px rgba(15, 23, 42, 0.06);
}

.bar-grid {
  display: grid;
  grid-template-columns: 1.25fr 1fr 0.85fr 1.35fr;
  gap: 0.75rem;
}

.bar-cell {
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.07);
  border-radius: 14px;
  padding: 0.65rem 0.85rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.3rem;
}

.bar-cell label {
  font-size: 0.7rem;
  font-weight: 700;
  color: #64748b;
}

.bar-cell input {
  border: none;
  background: transparent;
  color: #0f172a;
  font-size: 0.9rem;
  font-weight: 700;
  padding: 0;
  width: 100%;
}

.bar-cell input:focus {
  outline: none;
}

.compact-stepper {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.35rem;
}

.compact-stepper button {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.compact-stepper button:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.compact-stepper span {
  font-size: 0.84rem;
  font-weight: 800;
  color: #0f172a;
}

.tier-pills {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.25rem;
}

.tier-pills button {
  padding: 0.34rem 0.2rem;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
}

.tier-pills button.active {
  background: #0f172a;
  color: #ffffff;
}

.bar-actions {
  margin-top: 0.9rem;
  display: flex;
  justify-content: flex-end;
}

.primary-start-btn {
  width: 100%;
  padding: 0.85rem 1.4rem;
  border-radius: 14px;
  border: none;
  background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
  color: #ffffff;
  font-size: 0.94rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  cursor: pointer;
  box-shadow: 0 12px 26px rgba(15, 23, 42, 0.16);
}

.booked-hotel-row {
  margin-top: 0.95rem;
  text-align: center;
}

.booked-toggle-link {
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.8rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  cursor: pointer;
}

.booked-toggle-link:hover {
  color: #0f172a;
}

.booked-inline-box {
  margin: 0.65rem auto 0;
  max-width: 520px;
  display: flex;
  gap: 0.5rem;
}

.booked-inline-box input {
  flex: 1;
  padding: 0.58rem 0.85rem;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #ffffff;
  font-size: 0.84rem;
}

.booked-go-btn {
  padding: 0.58rem 1rem;
  border-radius: 11px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.inline-error {
  margin: 0.9rem auto 0;
  max-width: 560px;
  padding: 0.58rem 0.9rem;
  border-radius: 11px;
  background: #fef2f2;
  border: 1px solid rgba(239, 68, 68, 0.25);
  color: #b91c1c;
  font-size: 0.8rem;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.inspiration-section {
  margin-top: 2.3rem;
}

.inspiration-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
  font-weight: 700;
  color: #64748b;
  margin-bottom: 0.75rem;
}

.quota-mini {
  color: #0f172a;
}

.inspiration-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.city-tile {
  border: 1px solid rgba(15, 23, 42, 0.06);
  border-radius: 16px;
  padding: 1rem 1.1rem;
  text-align: left;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.city-tile:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 24px rgba(15, 23, 42, 0.07);
}

.city-tile-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.city-tile-top strong {
  font-size: 1.05rem;
  font-weight: 800;
}

.city-tile-top span {
  font-size: 0.74rem;
  opacity: 0.8;
  font-weight: 600;
}

.city-tile-price {
  margin-top: 0.45rem;
  font-size: 0.78rem;
  font-weight: 700;
  opacity: 0.9;
}

.guides-showcase {
  margin-top: 1.9rem;
}

.guides-count-mini {
  font-size: 0.74rem;
  color: #9f5d1e;
}

.guide-preview-card {
  display: block;
  text-decoration: none;
  background: #ffffff;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.guide-preview-card .city-tile-top span {
  color: #64748b;
  opacity: 1;
}

.guide-card-base {
  margin-top: 0.3rem;
  font-size: 0.75rem;
  color: #475569;
  font-weight: 500;
}

.guide-preview-card .city-tile-price {
  color: #9f5d1e;
  opacity: 1;
}

.guides-pill-row {
  margin-top: 0.85rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.guide-pill-link {
  padding: 0.32rem 0.72rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #334155;
  font-size: 0.75rem;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.guide-pill-link:hover {
  border-color: #0f172a;
  color: #0f172a;
  background: #f8fafc;
}

.start-history {
  margin-top: 1.5rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
}

.hist-label {
  font-size: 0.75rem;
  color: #94a3b8;
}

.hist-pills {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.hist-pill {
  padding: 0.28rem 0.68rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #334155;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.hist-clear {
  border: none;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
}

/* STEP 2: Hotel Anchor Step (Sleek 2-tier Header + Collapsible Tuner) */
.step-hotel-shell,
.step-plan-shell {
  max-width: 1080px;
  margin: 0 auto;
  padding: 0 1.5rem;
}

.hotel-context-bar,
.plan-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.2rem;
}

.hotel-context-left {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
}

.ghost-back-link {
  border: none;
  background: transparent;
  padding: 0.28rem 0.15rem;
  color: #475569;
  font-size: 0.82rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  cursor: pointer;
  transition: color 0.16s ease;
}

.ghost-back-link:hover {
  color: #0f172a;
}

.ctx-divider {
  width: 1px;
  height: 14px;
  background: rgba(15, 23, 42, 0.14);
}

.hotel-summary-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.83rem;
  color: #475569;
  font-weight: 600;
}

.meta-city {
  font-size: 0.96rem;
  font-weight: 800;
  color: #0f172a;
}

.tuner-toggle-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  padding: 0.38rem 0.82rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #334155;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.16s ease;
}

.tuner-toggle-pill:hover,
.tuner-toggle-pill.open {
  border-color: #0f172a;
  color: #0f172a;
}

.season-badge {
  padding: 0.18rem 0.56rem;
  border-radius: 999px;
  font-size: 0.71rem;
  font-weight: 800;
}

.season-badge.small {
  font-size: 0.68rem;
}

.season-badge.tone-calm {
  background: rgba(16, 185, 129, 0.13);
  color: #047857;
}

.season-badge.tone-warm {
  background: rgba(245, 158, 11, 0.15);
  color: #b45309;
}

.season-badge.tone-high {
  background: rgba(239, 68, 68, 0.14);
  color: #b91c1c;
}

.hotel-spotlight-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem 1.5rem;
  margin-bottom: 1.35rem;
}

.hotel-spotlight-row h2 {
  margin: 0;
  font-size: clamp(1.5rem, 2.5vw, 1.85rem);
  font-weight: 900;
  letter-spacing: -0.02em;
  color: #0f172a;
}

.hotel-spotlight-row p {
  margin: 0.25rem 0 0;
  font-size: 0.86rem;
  color: #64748b;
}

.spotlight-search-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.3rem 0.3rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.04);
  min-width: 280px;
}

.spotlight-icon {
  color: #94a3b8;
  flex-shrink: 0;
}

.spotlight-search-pill input {
  border: none;
  background: transparent;
  color: #0f172a;
  font-size: 0.82rem;
  font-weight: 500;
  flex: 1;
  min-width: 140px;
}

.spotlight-search-pill input:focus {
  outline: none;
}

.spotlight-submit-btn {
  padding: 0.38rem 0.82rem;
  border-radius: 999px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.spotlight-submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.style-tuner-drawer {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 0.85rem 1.05rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.35rem;
  margin-bottom: 1.25rem;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.04);
}

.tuner-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.tuner-label {
  font-size: 0.73rem;
  font-weight: 800;
  color: #64748b;
}

.tuner-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.tuner-chips button {
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.73rem;
  font-weight: 600;
  cursor: pointer;
}

.tuner-chips button.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.hotel-cards-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.15rem;
}

.hotel-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 18px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1.1rem;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.04);
}

.hotel-area-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.55rem;
}

.hotel-area-chip {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #334155;
  font-size: 0.7rem;
  font-weight: 700;
}

.hotel-rating {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  font-size: 0.76rem;
  font-weight: 800;
  color: #d97706;
}

.hotel-name {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
}

.hotel-reason {
  margin: 0.35rem 0 0;
  font-size: 0.8rem;
  color: #64748b;
}

.hotel-price-block {
  padding: 0.82rem 0.9rem;
  border-radius: 12px;
  background: #fbf7f0;
  border: 1px solid rgba(183, 119, 56, 0.16);
}

.price-main-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.price-currency {
  font-size: 0.86rem;
  font-weight: 800;
  color: #9f5d1e;
}

.price-num {
  font-size: 1.55rem;
  font-weight: 900;
  color: #9f5d1e;
  letter-spacing: -0.02em;
}

.price-unit {
  font-size: 0.72rem;
  color: #7c5b32;
  margin-left: 0.15rem;
}

.price-total-note {
  margin-top: 0.28rem;
  font-size: 0.74rem;
  color: #7c5b32;
}

.hotel-card-actions {
  display: flex;
  flex-direction: column;
  gap: 0.68rem;
}

.hotel-ext-links {
  display: flex;
  align-items: center;
  gap: 0.9rem;
}

.hotel-ext-links a {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: #64748b;
  text-decoration: none;
}

.hotel-ext-links a:hover {
  color: #0f172a;
}

.select-hotel-btn {
  width: 100%;
  padding: 0.72rem 1rem;
  border-radius: 12px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.86rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  cursor: pointer;
}

/* STEP 3: Restrained Topbar + Open Editorial Hero + Unified Metric Rail */
.plan-topbar-left,
.plan-topbar-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.plan-cache-pill {
  font-size: 0.73rem;
  font-weight: 700;
  color: #047857;
  background: rgba(16, 185, 129, 0.12);
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
}

.toolbar-ghost-link {
  border: none;
  background: transparent;
  color: #2563eb;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0.2rem 0.4rem;
}

.segmented-utility-bar {
  display: inline-flex;
  align-items: center;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 11px;
  padding: 0.2rem;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.03);
}

.utility-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.34rem 0.7rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #334155;
  font-size: 0.77rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.utility-seg-btn:hover:not(:disabled) {
  background: #f1f5f9;
  color: #0f172a;
}

.utility-seg-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.seg-sep {
  width: 1px;
  height: 14px;
  background: rgba(15, 23, 42, 0.1);
}

.theme-switcher {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  padding: 0.18rem;
}

.theme-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.26rem 0.56rem;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
}

.theme-chip.active {
  background: #0f172a;
  color: #ffffff;
}

.theme-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.46rem 0.95rem;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.79rem;
  font-weight: 700;
  cursor: pointer;
}

.toolbar-btn.primary {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.14);
}

.plan-hero-open {
  padding: 0.4rem 0 1.45rem;
}

.anchor-eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: #64748b;
}

.anchor-weather-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.09);
  color: #1d4ed8;
}

.anchor-city-title {
  margin: 0.4rem 0 0.25rem;
  font-size: clamp(2rem, 3.8vw, 2.75rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  color: #0f172a;
  line-height: 1.1;
}

.anchor-tagline {
  margin: 0 0 1.15rem;
  font-size: 0.94rem;
  color: #64748b;
}

.anchor-metric-rail {
  display: grid;
  grid-template-columns: 1.55fr 1.1fr 0.9fr;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.04);
  overflow: hidden;
}

.metric-rail-cell {
  padding: 0.9rem 1.2rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.32rem;
  border-left: 1px solid rgba(15, 23, 42, 0.07);
}

.metric-rail-cell:first-child {
  border-left: none;
}

.metric-rail-cell.hotel {
  background: linear-gradient(90deg, rgba(251, 247, 240, 0.72) 0%, rgba(255, 255, 255, 0.95) 100%);
}

.metric-rail-label {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  font-size: 0.71rem;
  font-weight: 700;
  color: #64748b;
}

.metric-rail-cell.hotel .metric-rail-label {
  color: #9f5d1e;
}

.metric-rail-val {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.5rem;
}

.metric-rail-val strong {
  font-size: 0.86rem;
  font-weight: 800;
  color: #0f172a;
}

.metric-sub-price {
  font-size: 0.75rem;
  font-weight: 700;
  color: #9f5d1e;
}

/* Horizontal Day Tabs */
.day-tabs-bar {
  display: flex;
  gap: 0.6rem;
  overflow-x: auto;
  padding-bottom: 0.35rem;
  margin-bottom: 1.15rem;
}

.day-tab-btn {
  padding: 0.65rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background: #ffffff;
  color: #475569;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.12rem;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.day-tab-btn.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.tab-day-num {
  font-size: 0.84rem;
  font-weight: 800;
}

.tab-day-area {
  font-size: 0.69rem;
  opacity: 0.74;
}

/* Single Day Spacious Cards */
.single-day-panel {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 20px;
  padding: 1.5rem;
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.04);
}

.single-day-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.5rem 1.2rem;
  padding-bottom: 1.1rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px dashed rgba(15, 23, 42, 0.1);
}

.single-day-area {
  display: inline-block;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: #fbf7f0;
  color: #9f5d1e;
  font-size: 0.72rem;
  font-weight: 700;
  margin-bottom: 0.35rem;
}

.single-day-head h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 800;
  color: #0f172a;
}

.single-day-head p {
  margin: 0;
  font-size: 0.84rem;
  color: #64748b;
}

.single-stops-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.clean-stop-card {
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #f8fafc;
  border-radius: 16px;
  padding: 1.1rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.65rem;
}

.clean-stop-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.clean-period {
  padding: 0.18rem 0.55rem;
  border-radius: 8px;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 800;
}

.clean-dist {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  font-size: 0.7rem;
  font-weight: 700;
  color: #9f5d1e;
}

.clean-stop-name {
  margin: 0;
  font-size: 1.04rem;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.3;
}

.clean-stop-highlight {
  margin: 0;
  font-size: 0.84rem;
  color: #475569;
  line-height: 1.5;
}

.clean-stop-footer {
  margin-top: auto;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.clean-food {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: #9f5d1e;
}

.clean-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.22rem 0.56rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.12);
  color: #0f172a;
  font-size: 0.72rem;
  font-weight: 700;
  text-decoration: none;
}

/* Extras Tab */
.extras-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.1rem;
}

.extras-side {
  display: grid;
  gap: 1.1rem;
}

.extras-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.3rem;
}

.extras-card.warn-card {
  background: #fff7f7;
  border-color: rgba(239, 68, 68, 0.18);
}

.extras-card h3 {
  margin: 0 0 1rem;
  display: flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.92rem;
  font-weight: 800;
  color: #0f172a;
}

.budget-list {
  display: grid;
  gap: 0.85rem;
}

.budget-row-top {
  display: flex;
  justify-content: space-between;
  font-size: 0.8rem;
  margin-bottom: 0.28rem;
}

.budget-row-top span {
  font-weight: 700;
  color: #9f5d1e;
}

.budget-track {
  height: 7px;
  border-radius: 999px;
  background: #f1f5f9;
  overflow: hidden;
}

.budget-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #d4a36a 0%, #9f5d1e 100%);
}

.budget-note {
  margin: 0.22rem 0 0;
  font-size: 0.72rem;
  color: #64748b;
}

.pitfalls-list-clean {
  display: grid;
  gap: 0.6rem;
}

.pitfall-clean-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 0.55rem;
  align-items: start;
}

.pitfall-clean-idx {
  display: inline-block;
  width: 24px;
  padding: 2px 0;
  border-radius: 6px;
  background: #dc2626;
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 800;
  text-align: center;
}

.pitfall-clean-row p {
  margin: 0;
  font-size: 0.82rem;
  color: #7f1d1d;
  line-height: 1.5;
}

.pack-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
}

.pack-btn {
  padding: 0.42rem 0.55rem;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #0f172a;
  font-size: 0.76rem;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  text-align: left;
}

.pack-btn.checked {
  opacity: 0.5;
  text-decoration: line-through;
}

/* Live Poster Preview Modal */
.poster-preview-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1250;
  background: rgba(15, 23, 42, 0.62);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
}

.poster-preview-dialog {
  width: 100%;
  max-width: 720px;
  max-height: 90vh;
  background: #ffffff;
  border-radius: 20px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: 0 28px 70px rgba(15, 23, 42, 0.28);
}

.poster-preview-bar {
  padding: 0.85rem 1.15rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.poster-preview-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.preview-close-btn {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.poster-preview-scroll {
  overflow-y: auto;
  padding: 1.2rem;
  background: #e2e8f0;
}

/* Offscreen Full Poster Export Stage */
.offscreen-export-stage {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 680px;
  pointer-events: none;
}

.offscreen-poster-capture {
  width: 680px;
}

/* Share Short Link & Viewer Styles */
.share-error-card {
  max-width: 440px;
  margin: 3rem auto 0;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 20px;
  padding: 2.2rem 1.75rem;
  text-align: center;
  color: #b91c1c;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;
}

.share-error-card h2 {
  margin: 0;
  font-size: 1.18rem;
  color: #0f172a;
}

.share-error-card p {
  margin: 0 0 0.5rem;
  font-size: 0.86rem;
  color: #64748b;
}

.plan-cache-pill.shared {
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
}

.share-url-banner {
  margin-bottom: 0.9rem;
  padding: 0.62rem 0.9rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(37, 99, 235, 0.22);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}

.share-url-badge {
  font-size: 0.72rem;
  font-weight: 800;
  color: #1d4ed8;
  background: rgba(37, 99, 235, 0.1);
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
}

.share-url-code {
  font-size: 0.78rem;
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  flex: 1;
  min-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.share-copy-mini {
  padding: 0.26rem 0.68rem;
  border-radius: 8px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

/* Day Tabs + Insert Bar + Single-Stop Replace */
.day-tabs-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.05rem;
}

.day-tabs-wrap .day-tabs-bar {
  margin-bottom: 0;
  flex: 1;
}

.insert-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  padding: 0.62rem 0.95rem;
  border-radius: 12px;
  border: 1px dashed rgba(183, 119, 56, 0.55);
  background: #fbf7f0;
  color: #9f5d1e;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
}

.insert-toggle-btn.active {
  background: #9f5d1e;
  border-color: #9f5d1e;
  color: #ffffff;
}

.insert-bar-panel {
  background: #ffffff;
  border: 1px solid rgba(183, 119, 56, 0.25);
  border-radius: 16px;
  padding: 0.95rem 1.05rem;
  margin-bottom: 1rem;
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.04);
}

.insert-input-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.insert-input-row input {
  flex: 1;
  min-width: 220px;
  padding: 0.56rem 0.85rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #f8fafc;
  font-size: 0.84rem;
}

.insert-day-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.insert-day-pills button {
  padding: 0.32rem 0.62rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.73rem;
  font-weight: 700;
  cursor: pointer;
}

.insert-day-pills button.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.insert-submit-btn {
  padding: 0.56rem 1rem;
  border-radius: 10px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.8rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  cursor: pointer;
}

.insert-submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.insert-meta-note {
  margin-top: 0.5rem;
  font-size: 0.72rem;
  color: #64748b;
}

.adjustment-banner {
  margin-bottom: 1rem;
  padding: 0.68rem 0.95rem;
  border-radius: 12px;
  background: #ecfdf5;
  border: 1px solid rgba(16, 185, 129, 0.28);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
}

.adjustment-copy {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: #065f46;
}

.adjustment-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.undo-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.68rem;
  border-radius: 999px;
  border: 1px solid rgba(6, 95, 70, 0.25);
  background: #ffffff;
  color: #065f46;
  font-size: 0.73rem;
  font-weight: 700;
  cursor: pointer;
}

.dismiss-adj-btn {
  border: none;
  background: transparent;
  color: #047857;
  cursor: pointer;
  display: inline-flex;
}

.clean-stop-card.is-highlighted {
  border-color: rgba(183, 119, 56, 0.55);
  background: #fffcf7;
}

.clean-stop-card.is-replacing {
  opacity: 0.72;
}

.clean-stop-badges {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.new-stop-badge {
  padding: 0.14rem 0.48rem;
  border-radius: 6px;
  background: rgba(183, 119, 56, 0.16);
  color: #9f5d1e;
  font-size: 0.68rem;
  font-weight: 800;
}

.stop-footer-actions {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
}

.clean-replace-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.22rem 0.54rem;
  border-radius: 999px;
  background: transparent;
  border: 1px solid rgba(15, 23, 42, 0.12);
  color: #475569;
  font-size: 0.71rem;
  font-weight: 700;
  cursor: pointer;
}

.clean-replace-btn:hover:not(:disabled) {
  border-color: #0f172a;
  color: #0f172a;
}

.clean-replace-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.spin-icon {
  animation: trip-spin 1s linear infinite;
}

@keyframes trip-spin {
  to {
    transform: rotate(360deg);
  }
}

.mobile-plan-dock {
  display: none;
}

.export-sheet-title {
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
}

.export-sheet-title strong {
  font-size: 0.92rem;
  font-weight: 800;
  color: #0f172a;
}

.export-sheet-title span {
  font-size: 0.74rem;
  color: #64748b;
  font-weight: 600;
}

.export-sheet-scroll {
  display: flex;
  justify-content: center;
}

.exported-poster-img {
  display: block;
  width: 100%;
  max-width: 520px;
  height: auto;
  border-radius: 14px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
  -webkit-touch-callout: default;
  user-select: none;
}

.export-sheet-footer {
  padding: 0.85rem 1.15rem;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  background: #ffffff;
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.export-sheet-save {
  flex: 1;
  justify-content: center;
}

@media (max-width: 900px) {
  .bar-grid,
  .hotel-cards-grid,
  .single-stops-grid,
  .extras-grid,
  .anchor-metric-rail {
    grid-template-columns: 1fr;
  }

  .metric-rail-cell {
    border-left: none;
    border-top: 1px solid rgba(15, 23, 42, 0.07);
  }

  .metric-rail-cell:first-child {
    border-top: none;
  }

  .spotlight-search-pill {
    width: 100%;
    min-width: 0;
  }

  .inspiration-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  .trip-page input {
    font-size: 16px !important;
  }
}

@media (max-width: 640px) {
  .trip-page {
    padding: calc(56px + env(safe-area-inset-top, 0px) + 0.85rem) 0 calc(5.8rem + env(safe-area-inset-bottom, 0px));
  }

  .step-start-shell,
  .step-hotel-shell,
  .step-plan-shell {
    padding: 0 0.95rem;
  }

  /* Step 1: Mobile Start Card */
  .step-start-shell {
    padding-top: 0.35rem;
  }

  .start-head {
    margin-bottom: 1.25rem;
  }

  .start-title {
    font-size: 1.85rem;
  }

  .start-sub {
    font-size: 0.86rem;
  }

  .start-bar-card {
    padding: 0.85rem;
    border-radius: 18px;
  }

  .bar-grid {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
    gap: 0.6rem;
  }

  .bar-cell {
    min-width: 0;
    padding: 0.65rem 0.78rem;
    border-radius: 12px;
    background: #f8fafc;
    border-color: rgba(15, 23, 42, 0.06);
  }

  .trip-page button {
    outline: none;
    -webkit-tap-highlight-color: transparent;
  }

  .trip-page button:focus-visible {
    outline: 2px solid #0f172a;
    outline-offset: 2px;
  }

  .bar-cell input[type="date"] {
    min-width: 0;
    max-width: 100%;
    -webkit-appearance: none;
    min-height: 28px;
  }

  .bar-cell.dest-cell,
  .bar-cell.tier-cell {
    grid-column: 1 / -1;
  }

  .compact-stepper button {
    width: 32px;
    height: 32px;
  }

  .tier-pills button {
    min-height: 36px;
    font-size: 0.8rem;
  }

  .primary-start-btn {
    min-height: 48px;
    font-size: 0.96rem;
  }

  .booked-toggle-link {
    min-height: 36px;
    padding: 0.25rem 0.5rem;
  }

  .booked-inline-box {
    flex-direction: column;
  }

  .booked-inline-box input,
  .booked-go-btn {
    min-height: 44px;
  }

  .inspiration-section {
    margin-top: 1.75rem;
  }

  .guides-showcase {
    margin-top: 1.45rem;
  }

  .inspiration-grid {
    gap: 0.6rem;
  }

  .city-tile {
    padding: 0.85rem 0.9rem;
    border-radius: 14px;
  }

  .city-tile:active {
    transform: scale(0.98);
  }

  /* Step 2: Hotel Selection */
  .hotel-context-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 0.55rem;
  }

  .hotel-context-left {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.55rem;
  }

  .ctx-divider {
    display: none;
  }

  .hotel-summary-meta {
    width: 100%;
    padding: 0.55rem 0.75rem;
    border-radius: 12px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.08);
    font-size: 0.78rem;
  }

  .tuner-toggle-pill {
    width: 100%;
    min-height: 40px;
    justify-content: center;
    font-size: 0.8rem;
  }

  .spotlight-search-pill {
    min-height: 44px;
  }

  .spotlight-submit-btn {
    min-height: 36px;
    padding: 0 0.9rem;
  }

  .tuner-chips button {
    min-height: 34px;
    padding: 0.28rem 0.78rem;
    font-size: 0.78rem;
  }

  .hotel-card {
    padding: 1rem;
    border-radius: 16px;
    gap: 0.9rem;
  }

  .hotel-ext-links {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .hotel-ext-links a {
    min-height: 36px;
    justify-content: center;
    border-radius: 10px;
    background: #f8fafc;
    border: 1px solid rgba(15, 23, 42, 0.08);
    font-size: 0.78rem;
  }

  .select-hotel-btn {
    min-height: 46px;
    font-size: 0.9rem;
  }

  /* Step 3: Itinerary & Mobile Sticky Dock */
  .plan-topbar-right {
    display: none;
  }

  .anchor-city-title {
    font-size: 1.75rem;
  }

  .anchor-metric-rail {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .metric-rail-cell {
    padding: 0.78rem 0.88rem;
  }

  .metric-rail-cell.hotel {
    grid-column: 1 / -1;
    border-top: none;
  }

  .metric-rail-cell:not(.hotel):nth-child(3) {
    border-left: 1px solid rgba(15, 23, 42, 0.07);
  }

  .day-tabs-wrap {
    flex-direction: column;
    align-items: stretch;
    gap: 0.55rem;
  }

  .day-tabs-bar {
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .day-tabs-bar::-webkit-scrollbar {
    display: none;
  }

  .insert-toggle-btn {
    width: 100%;
    min-height: 40px;
    justify-content: center;
  }

  .insert-input-row {
    flex-direction: column;
    align-items: stretch;
  }

  .insert-input-row input {
    min-width: 0;
    width: 100%;
    min-height: 44px;
  }

  .insert-day-pills {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }

  .insert-day-pills::-webkit-scrollbar {
    display: none;
  }

  .insert-day-pills button {
    flex-shrink: 0;
    min-height: 32px;
  }

  .insert-submit-btn {
    width: 100%;
    min-height: 44px;
    justify-content: center;
  }

  .single-day-panel {
    padding: 1rem;
    border-radius: 16px;
  }

  .single-day-head h2 {
    font-size: 1.12rem;
  }

  .clean-stop-card {
    padding: 0.95rem;
    border-radius: 14px;
  }

  .clean-stop-footer {
    flex-direction: column;
    align-items: stretch;
    gap: 0.55rem;
  }

  .stop-footer-actions {
    width: 100%;
    display: flex;
    gap: 0.45rem;
  }

  .clean-replace-btn,
  .clean-nav-btn {
    flex: 1;
    min-height: 36px;
    justify-content: center;
    font-size: 0.76rem;
  }

  .share-url-code {
    min-width: 0;
    width: 100%;
  }

  .share-copy-mini {
    min-height: 36px;
    padding: 0.32rem 0.85rem;
  }

  .adjustment-banner {
    flex-direction: column;
    align-items: stretch;
  }

  .adjustment-actions {
    justify-content: flex-end;
  }

  .undo-btn {
    min-height: 34px;
  }

  .extras-card {
    padding: 1rem;
    border-radius: 15px;
  }

  .pack-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .pack-btn {
    min-height: 38px;
  }

  /* Bottom Sticky Thumb Dock */
  .mobile-plan-dock {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1005;
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.55rem 0.85rem calc(0.55rem + env(safe-area-inset-bottom, 0px));
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border-top: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 -10px 30px rgba(15, 23, 42, 0.08);
  }

  .dock-icon-btn {
    min-width: 52px;
    min-height: 44px;
    padding: 0.25rem 0.45rem;
    border-radius: 11px;
    border: 1px solid rgba(15, 23, 42, 0.08);
    background: #f8fafc;
    color: #334155;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.14rem;
    font-size: 0.66rem;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .dock-icon-btn:disabled {
    opacity: 0.55;
  }

  .dock-primary-btn {
    flex: 1;
    min-height: 44px;
    padding: 0 0.9rem;
    border-radius: 12px;
    border: none;
    background: #0f172a;
    color: #ffffff;
    font-size: 0.86rem;
    font-weight: 800;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    cursor: pointer;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.18);
  }

  .dock-primary-btn:disabled {
    opacity: 0.65;
  }

  /* Bottom Sheet Style for Poster Preview & Export Result */
  .poster-preview-backdrop {
    padding: 0;
    align-items: flex-end;
  }

  .poster-preview-dialog,
  .export-sheet-dialog {
    position: relative;
    max-width: 100%;
    max-height: 92dvh;
    border-radius: 20px 20px 0 0;
    padding-top: 0.5rem;
  }

  .poster-preview-dialog::before,
  .export-sheet-dialog::before {
    content: '';
    display: block;
    width: 36px;
    height: 4px;
    border-radius: 999px;
    background: #cbd5e1;
    margin: 0.2rem auto 0.25rem;
    flex-shrink: 0;
  }

  .poster-preview-bar {
    padding: 0.78rem 0.9rem;
    flex-direction: column;
    align-items: stretch;
    gap: 0.6rem;
  }

  .poster-preview-bar .theme-switcher {
    width: 100%;
    justify-content: space-between;
  }

  .poster-preview-bar .theme-chip {
    flex: 1;
    justify-content: center;
    min-height: 34px;
  }

  .poster-preview-actions {
    width: 100%;
  }

  .poster-preview-actions .toolbar-btn.primary {
    flex: 1;
    justify-content: center;
    min-height: 42px;
  }

  .preview-close-btn {
    width: 38px;
    height: 38px;
    flex-shrink: 0;
  }

  .poster-preview-scroll {
    padding: 0.75rem;
  }

  .export-sheet-footer {
    padding: 0.75rem 0.9rem calc(0.75rem + env(safe-area-inset-bottom, 0px));
  }

  .export-sheet-footer .toolbar-btn {
    min-height: 44px;
  }
}

@media (max-width: 390px) {
  .mobile-plan-dock {
    gap: 0.35rem;
    padding-left: 0.65rem;
    padding-right: 0.65rem;
  }

  .dock-icon-btn {
    min-width: 46px;
    padding: 0.25rem 0.3rem;
  }

  .pack-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 355px) {
  .bar-grid {
    grid-template-columns: 1fr;
  }
}
</style>
