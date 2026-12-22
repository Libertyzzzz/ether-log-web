<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Flame,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  createXhsCheckin,
  deleteXhsCheckin,
  fetchXhsSentimentOverview,
  type XhsAssetHeat,
  type XhsAssetKey,
  type XhsCheckinCreateRequest,
  type XhsDimensionBreakdown,
  type XhsHotTopic,
  type XhsOverviewResponse,
  type XhsPolarity,
  type XhsZone,
} from '../../api'
import { toast } from '../../utils/toast'

const props = defineProps<{
  isLoggedIn: boolean
}>()

const emit = defineEmits<{
  openLogin: []
  openSwcs: []
}>()

const loading = ref(true)
const refreshing = ref(false)
const submitting = ref(false)
const deletingId = ref<number | null>(null)
const errorMessage = ref<string | null>(null)
const overview = ref<XhsOverviewResponse | null>(null)
const feedTab = ref<'topics' | 'checkins'>('topics')
const topicRegion = ref<'ALL' | 'CN' | 'GLOBAL'>('ALL')

const radarChartRef = ref<HTMLDivElement | null>(null)
const trendChartRef = ref<HTMLDivElement | null>(null)
let radarChart: echarts.ECharts | null = null
let trendChart: echarts.ECharts | null = null

const checkinDialogRef = ref<HTMLDialogElement | null>(null)
const infoDialogRef = ref<HTMLDialogElement | null>(null)
const dialogCleanupFns: Array<() => void> = []

const checkinForm = reactive<XhsCheckinCreateRequest>({
  assetKey: 'ALL',
  heatLevel: 3,
  observation: '',
  tags: [],
})

const assetOptions: ReadonlyArray<{ key: XhsAssetKey; label: string }> = [
  { key: 'ALL', label: 'Broad Market' },
  { key: 'US', label: 'US Tech' },
  { key: 'GOLD', label: 'Gold' },
  { key: 'CRYPTO', label: 'Bitcoin' },
  { key: 'CN', label: 'CN Tech' },
  { key: 'HK', label: 'HK Tech' },
]

const heatScaleOptions: ReadonlyArray<{ level: number; label: string }> = [
  { level: 1, label: 'Capitulation' },
  { level: 2, label: 'Cautious Cold' },
  { level: 3, label: 'Rational Debate' },
  { level: 4, label: 'KOL Hype' },
  { level: 5, label: 'Viral Mania' },
]

const presetTags: readonly string[] = [
  'Influencers flexing P&L',
  'Friends asking to open accounts',
  'Gold fever trending',
  'Capitulation in comments',
  'Zero retail buzz',
]

const zoneToneMap: Record<XhsZone, { slug: string; color: string; label: string; shortAction: string }> = {
  '冰点冷清': { slug: 'cold', color: '#059669', label: 'Freezing Calm', shortAction: 'Left-side value zone' },
  '理性温和': { slug: 'mild', color: '#0284c7', label: 'Rational & Mild', shortAction: 'Hold with discipline' },
  '破圈升温': { slug: 'warm', color: '#d97706', label: 'Heating Up', shortAction: 'Local froth · Do not chase' },
  '擦鞋童警报': { slug: 'hot', color: '#e11d48', label: 'Shoeshine Alert', shortAction: 'Euphoria peak · Trim into strength' },
}

const dimensionShortNameMap: Record<XhsDimensionBreakdown['key'], string> = {
  etf_premium: 'ETF Premium',
  market_stretch: 'Trend Stretch',
  social_buzz: 'Social Buzz',
  global_sentiment: 'Global Greed',
}

const polarityLabelMap: Record<XhsPolarity, string> = {
  euphoria: 'Euphoria',
  neutral: 'Active',
  panic: 'Cooling',
}

const platformShortMap: Record<XhsHotTopic['platform'], string> = {
  '微博热搜': 'Weibo',
  '百度热搜': 'Baidu',
  '头条热榜': 'Toutiao',
  'Google US': 'Google',
  'Google 财经': 'G-Fin',
  'Hacker News': 'HN',
  CoinGecko: 'CG',
  'App Store US': 'AppStore US',
  'App Store CN': 'AppStore CN',
  ApeWisdom: 'Reddit',
  Wikipedia: 'Wiki',
}

const filteredHotTopics = computed(() => {
  const list = overview.value?.hotTopics ?? []
  if (topicRegion.value === 'ALL') return list
  return list.filter((item) => (item.region || 'CN') === topicRegion.value)
})

// ── 220° Gauge SVG Geometry ──
const GAUGE_CX = 120
const GAUGE_CY = 110
const GAUGE_R = 82
const START_DEG = 160
const SWEEP_DEG = 220

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  }
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, startAngle)
  const end = polarToCartesian(cx, cy, r, endAngle)
  const largeArc = endAngle - startAngle > 180 ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

const gaugeTrackPath = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, START_DEG + SWEEP_DEG)

const gaugeTicks = Array.from({ length: 11 }, (_, idx) => {
  const deg = START_DEG + (idx / 10) * SWEEP_DEG
  const major = idx % 2 === 0
  const p1 = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - (major ? 14 : 11), deg)
  const p2 = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R - 7, deg)
  return {
    x1: p1.x.toFixed(2),
    y1: p1.y.toFixed(2),
    x2: p2.x.toFixed(2),
    y2: p2.y.toFixed(2),
    major,
  }
})

const compositeScore = computed(() => overview.value?.compositeScore ?? 0)
const currentZone = computed<XhsZone>(() => overview.value?.zone ?? '理性温和')
const currentTone = computed(() => zoneToneMap[currentZone.value])

const gaugeActivePath = computed(() => {
  const score = Math.max(1, Math.min(100, compositeScore.value || 1))
  return describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, START_DEG + (score / 100) * SWEEP_DEG)
})

const gaugePointer = computed(() => {
  const score = Math.max(0, Math.min(100, compositeScore.value))
  return polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG + (score / 100) * SWEEP_DEG)
})

const headerSignalText = computed(() => {
  const ov = overview.value
  if (!ov) return ''
  const hottest = ov.assets[0]
  if (!hottest) return currentTone.value.shortAction
  if (hottest.etfPremiumPct !== null && hottest.etfPremiumPct !== undefined) {
    return `${hottest.name} Prem ${hottest.etfPremiumPct >= 0 ? '+' : ''}${hottest.etfPremiumPct.toFixed(1)}% · ${currentTone.value.shortAction}`
  }
  return `${hottest.name} ${hottest.score.toFixed(0)}pts · ${currentTone.value.shortAction}`
})

const activeHeatMeta = computed(
  () => heatScaleOptions.find((h) => h.level === checkinForm.heatLevel) ?? heatScaleOptions[2],
)

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getZoneSlug(zone: XhsZone): string {
  return zoneToneMap[zone]?.slug ?? 'mild'
}

function getDimShortName(dim: XhsDimensionBreakdown): string {
  return dimensionShortNameMap[dim.key] ?? dim.label
}

function getDimShortMetric(dim: XhsDimensionBreakdown): string {
  if (dim.key === 'etf_premium') {
    const m = dim.detail.match(/峰值\s*([^\s]+)\s*([+-]?\d+\.\d+%)/)
    if (m) return `Peak ${m[2]}`
    const avg = dim.detail.match(/均溢价\s*([+-]?\d+\.\d+%)/)
    return avg ? `Avg ${avg[1]}` : 'Premium'
  }
  if (dim.key === 'market_stretch') {
    const m = dim.detail.match(/MA20\s*([+-]?\d+\.\d+%)/)
    return m ? `MA20 ${m[1]}` : 'Stretch'
  }
  if (dim.key === 'social_buzz') {
    const m = dim.detail.match(/命中\s*(\d+)\s*条/)
    return m ? `${m[1]} hits` : 'Calm'
  }
  const fng = dim.detail.match(/CNN F&G\s*(\d+)/)
  return fng ? `CNN ${fng[1]}` : dim.source
}

function getAssetPrimaryMetric(asset: XhsAssetHeat): string {
  if (asset.etfPremiumPct !== null && asset.etfPremiumPct !== undefined) {
    return `Prem ${asset.etfPremiumPct >= 0 ? '+' : ''}${asset.etfPremiumPct.toFixed(1)}%`
  }
  if (asset.assetKey === 'CRYPTO') {
    const fngDriver = asset.drivers.find((d) => d.includes('F&G'))
    if (fngDriver) return fngDriver
  }
  if (asset.momentumStretchPct !== null && asset.momentumStretchPct !== undefined) {
    return `MA20 ${asset.momentumStretchPct >= 0 ? '+' : ''}${asset.momentumStretchPct.toFixed(1)}%`
  }
  return asset.drivers[0] || 'Live feed'
}

function renderRadarChart() {
  if (!radarChartRef.value || !overview.value?.dimensions?.length) return
  radarChart ||= echarts.init(radarChartRef.value)

  const dims = overview.value.dimensions
  const accent = currentTone.value.color
  const values = dims.map((d) => Number(d.score.toFixed(1)))

  const option: echarts.EChartsOption = {
    animation: true,
    animationDuration: 420,
    tooltip: {
      trigger: 'item',
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: () =>
        dims
          .map(
            (d) =>
              `<div><b>${escapeHtml(getDimShortName(d))}</b>: ${d.score.toFixed(1)} <span style="color:#94a3b8;">(${Math.round(d.weight * 100)}%)</span></div>`,
          )
          .join(''),
    },
    radar: {
      center: ['50%', '52%'],
      radius: '55%',
      axisNameGap: 8,
      splitNumber: 4,
      indicator: dims.map((d) => ({ name: getDimShortName(d), max: 100 })),
      axisName: {
        color: '#475569',
        fontSize: 11,
        fontWeight: 650,
      },
      splitLine: { lineStyle: { color: 'rgba(15, 23, 42, 0.08)' } },
      splitArea: { areaStyle: { color: ['rgba(248, 250, 252, 0.7)', 'rgba(255, 255, 255, 0.9)'] } },
      axisLine: { lineStyle: { color: 'rgba(15, 23, 42, 0.1)' } },
    },
    series: [
      {
        type: 'radar',
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: accent },
        itemStyle: { color: accent },
        areaStyle: { color: accent, opacity: 0.18 },
        data: [{ value: values, name: '4-Axis Sentiment Structure' }],
      },
    ],
  }

  radarChart.setOption(option, true)
}

function renderTrendChart() {
  if (!trendChartRef.value || !overview.value?.history?.length) return
  trendChart ||= echarts.init(trendChartRef.value)

  const hist = overview.value.history
  const dates = hist.map((p) => p.date.slice(5))
  const objSeries = hist.map((p) => p.objectiveScore)
  const compSeries = hist.map((p) => p.compositeScore)
  const checkinMarkers = hist
    .map((p, idx) =>
      p.checkinScore !== null && p.checkinScore !== undefined
        ? {
            value: [idx, p.checkinScore],
            note: p.checkinNote || '',
          }
        : null,
    )
    .filter((item): item is { value: [number, number]; note: string } => item !== null)

  const option: echarts.EChartsOption = {
    animation: true,
    animationDuration: 420,
    grid: { left: 36, right: 14, top: 30, bottom: 26 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.18)',
      borderWidth: 1,
      padding: [9, 12],
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: any) => {
        const rows = Array.isArray(params) ? params : [params]
        if (!rows.length) return ''
        const pt = hist[rows[0].dataIndex]
        if (!pt) return ''
        const lines = [
          `<div style="font-weight:700;margin-bottom:3px;">${escapeHtml(pt.date)}</div>`,
          `<div>Composite Index: <b>${pt.compositeScore.toFixed(1)}</b></div>`,
          `<div style="color:#cbd5e1;">Objective Base: ${pt.objectiveScore.toFixed(1)}</div>`,
        ]
        if (pt.checkinScore !== null && pt.checkinScore !== undefined) {
          lines.push(
            `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.12);color:#fda4af;">`
              + `Signal Check-in (${pt.checkinScore.toFixed(0)}): ${escapeHtml(pt.checkinNote || '')}</div>`,
          )
        }
        return lines.join('')
      },
    },
    legend: {
      top: 0,
      right: 6,
      itemWidth: 12,
      itemHeight: 7,
      textStyle: { color: '#64748b', fontSize: 11 },
      data: ['Composite', 'Objective Base', 'Check-ins'],
    },
    xAxis: {
      type: 'category',
      data: dates,
      boundaryGap: false,
      axisLine: { lineStyle: { color: '#e2e8f0' } },
      axisLabel: { color: '#64748b', fontSize: 10 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: 25,
      axisLabel: { color: '#94a3b8', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.14)' } },
    },
    series: [
      {
        name: 'Composite',
        type: 'line',
        data: compSeries,
        smooth: 0.32,
        showSymbol: false,
        lineStyle: { width: 2.4, color: '#0f172a' },
        itemStyle: { color: '#0f172a' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(15, 23, 42, 0.10)' },
            { offset: 1, color: 'rgba(15, 23, 42, 0.01)' },
          ]),
        },
        markArea: {
          silent: true,
          data: [
            [{ yAxis: 75, itemStyle: { color: 'rgba(225, 29, 72, 0.05)' } }, { yAxis: 100 }],
            [{ yAxis: 0, itemStyle: { color: 'rgba(5, 150, 105, 0.04)' } }, { yAxis: 30 }],
          ],
        },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', width: 1, color: 'rgba(225, 29, 72, 0.32)' },
          label: { show: true, position: 'insideEndTop', formatter: '75 Alert Line', color: '#e11d48', fontSize: 10 },
          data: [{ yAxis: 75 }],
        },
      },
      {
        name: 'Objective Base',
        type: 'line',
        data: objSeries,
        smooth: 0.32,
        showSymbol: false,
        lineStyle: { width: 1.4, type: 'dashed', color: '#94a3b8' },
        itemStyle: { color: '#94a3b8' },
      },
      {
        name: 'Check-ins',
        type: 'scatter',
        data: checkinMarkers,
        symbol: 'diamond',
        symbolSize: 10,
        itemStyle: { color: '#e11d48', borderColor: '#ffffff', borderWidth: 2 },
        z: 5,
      },
    ],
  }

  trendChart.setOption(option, true)
}

function attachDialogLightDismiss(dialog: HTMLDialogElement | null) {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return
  const isOutside = (e: PointerEvent) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  let pressedOutside = false
  const onDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e)
  }
  const onUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e) && dialog.open) {
      dialog.close()
    }
    pressedOutside = false
  }
  dialog.addEventListener('pointerdown', onDown)
  dialog.addEventListener('pointerup', onUp)
  dialogCleanupFns.push(() => {
    dialog.removeEventListener('pointerdown', onDown)
    dialog.removeEventListener('pointerup', onUp)
  })
}

function openCheckinModal(presetAsset?: XhsAssetKey) {
  if (presetAsset) {
    checkinForm.assetKey = presetAsset
  }
  if (!props.isLoggedIn) {
    emit('openLogin')
    return
  }
  checkinDialogRef.value?.showModal()
}

function closeCheckinModal() {
  checkinDialogRef.value?.close()
}

function openInfoModal() {
  infoDialogRef.value?.showModal()
}

function closeInfoModal() {
  infoDialogRef.value?.close()
}

function toggleTag(tag: string) {
  const idx = checkinForm.tags.indexOf(tag)
  if (idx >= 0) {
    checkinForm.tags.splice(idx, 1)
  } else if (checkinForm.tags.length < 5) {
    checkinForm.tags.push(tag)
  } else {
    toast('Select up to 5 tags', 'info')
  }
}

async function loadOverview(force = false) {
  if (force) {
    refreshing.value = true
  } else {
    loading.value = true
  }
  errorMessage.value = null
  try {
    overview.value = await fetchXhsSentimentOverview(force)
    await nextTick()
    renderRadarChart()
    renderTrendChart()
  } catch (err: any) {
    errorMessage.value = err?.message || 'Failed to load retail sentiment radar'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function handleSubmitCheckin() {
  if (!props.isLoggedIn) {
    closeCheckinModal()
    emit('openLogin')
    return
  }
  const cleanObs = checkinForm.observation.trim()
  if (cleanObs.length < 2) {
    toast('Please enter at least 2 characters for observation notes', 'info')
    return
  }
  submitting.value = true
  try {
    await createXhsCheckin({
      assetKey: checkinForm.assetKey,
      heatLevel: checkinForm.heatLevel,
      observation: cleanObs,
      tags: [...checkinForm.tags],
    })
    checkinForm.observation = ''
    checkinForm.tags = []
    closeCheckinModal()
    feedTab.value = 'checkins'
    toast('Check-in logged and composite index recalibrated', 'success')
    await loadOverview(true)
  } catch (err: any) {
    toast(err?.message || 'Failed to submit check-in', 'error')
  } finally {
    submitting.value = false
  }
}

async function handleDeleteCheckin(id: number) {
  if (!props.isLoggedIn) {
    emit('openLogin')
    return
  }
  deletingId.value = id
  try {
    await deleteXhsCheckin(id)
    toast('Check-in removed', 'info')
    await loadOverview(true)
  } catch (err: any) {
    toast(err?.message || 'Delete failed', 'error')
  } finally {
    deletingId.value = null
  }
}

function handleResize() {
  radarChart?.resize()
  trendChart?.resize()
}

watch(overview, () => {
  void nextTick(() => {
    renderRadarChart()
    renderTrendChart()
  })
})

onMounted(() => {
  attachDialogLightDismiss(checkinDialogRef.value)
  attachDialogLightDismiss(infoDialogRef.value)
  void loadOverview(false)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  while (dialogCleanupFns.length) {
    dialogCleanupFns.pop()?.()
  }
  radarChart?.dispose()
  trendChart?.dispose()
  radarChart = null
  trendChart = null
})
</script>

<template>
  <section class="xhs-cockpit" aria-label="Retail Breakout Sentiment Radar">
    <div v-if="loading && !overview" class="xhs-skeleton">
      <div class="sk-card sk-top"></div>
      <div class="sk-card sk-strip"></div>
      <div class="sk-card sk-bottom"></div>
    </div>

    <div v-else-if="errorMessage && !overview" class="studio-card xhs-error" role="alert">
      <AlertTriangle :size="20" />
      <p>{{ errorMessage }}</p>
      <button type="button" class="primary-pill-btn" @click="loadOverview(true)">Retry Connection</button>
    </div>

    <template v-else-if="overview">
      <!-- Slim Top Bar: 1-line posture + high-frequency actions -->
      <header class="cockpit-bar">
        <div class="bar-left">
          <span class="bar-title">
            <Flame :size="15" />
            Retail Breakout Index
          </span>
          <span class="signal-pill" :class="`zone-${currentTone.slug}`">
            {{ headerSignalText }}
          </span>
          <button type="button" class="link-pill-btn" @click="emit('openSwcs')">
            <span>SWCS</span>
            <ArrowRight :size="12" />
          </button>
        </div>

        <div class="bar-actions">
          <button
            type="button"
            class="icon-btn"
            title="Methodology and contrarian decision guide"
            aria-label="View methodology and contrarian decision guide"
            @click="openInfoModal"
          >
            <Info :size="14" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :disabled="refreshing"
            title="Refresh live factors"
            aria-label="Refresh live factors"
            @click="loadOverview(true)"
          >
            <RefreshCw :size="14" :class="{ spinning: refreshing }" />
          </button>
          <button type="button" class="primary-pill-btn" @click="openCheckinModal()">
            <Plus :size="14" />
            <span>Log Signal</span>
          </button>
        </div>
      </header>

      <!-- Layer 1: Visual Dual-Core (Gauge + 4-Axis Radar & Compact Metric Tiles) -->
      <div class="dual-core-grid">
        <article class="studio-card gauge-card" :class="`zone-${currentTone.slug}`">
          <div class="gauge-glow" aria-hidden="true"></div>
          <div class="gauge-wrap">
            <svg
              class="gauge-svg"
              viewBox="0 0 240 160"
              role="img"
              :aria-label="`Retail Breakout Index ${compositeScore.toFixed(1)}, Zone: ${currentTone.label}`"
            >
              <defs>
                <linearGradient id="xhsGaugeArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#059669" />
                  <stop offset="38%" stop-color="#0284c7" />
                  <stop offset="72%" stop-color="#d97706" />
                  <stop offset="100%" stop-color="#e11d48" />
                </linearGradient>
              </defs>

              <g aria-hidden="true">
                <line
                  v-for="(tick, idx) in gaugeTicks"
                  :key="idx"
                  :x1="tick.x1"
                  :y1="tick.y1"
                  :x2="tick.x2"
                  :y2="tick.y2"
                  :stroke="tick.major ? 'rgba(15, 23, 42, 0.25)' : 'rgba(15, 23, 42, 0.1)'"
                  :stroke-width="tick.major ? 1.4 : 1"
                  stroke-linecap="round"
                />
              </g>

              <path
                :d="gaugeTrackPath"
                fill="none"
                stroke="rgba(15, 23, 42, 0.08)"
                stroke-width="10"
                stroke-linecap="round"
              />
              <path
                class="gauge-arc-active"
                :d="gaugeActivePath"
                fill="none"
                stroke="url(#xhsGaugeArcGrad)"
                stroke-width="10"
                stroke-linecap="round"
              />
              <circle
                class="gauge-dot"
                :cx="gaugePointer.x"
                :cy="gaugePointer.y"
                r="7.5"
                fill="#ffffff"
                :stroke="currentTone.color"
                stroke-width="3"
              />
            </svg>

            <div class="gauge-center">
              <strong class="gauge-value">{{ compositeScore.toFixed(1) }}</strong>
              <span class="zone-badge" :class="`zone-${currentTone.slug}`">{{ currentTone.label }}</span>
            </div>
          </div>

          <div class="gauge-caption">
            <span>Objective {{ overview.objectiveScore.toFixed(1) }}</span>
            <span class="dot-sep">·</span>
            <span>
              Subjective
              {{
                overview.subjectiveScore !== null && overview.subjectiveScore !== undefined
                  ? `${overview.subjectiveScore.toFixed(1)} (${Math.round(overview.subjectiveWeight * 100)}%)`
                  : 'None'
              }}
            </span>
          </div>
        </article>

        <article class="studio-card radar-card">
          <div class="radar-canvas-box">
            <div ref="radarChartRef" class="radar-echarts"></div>
          </div>

          <div class="mini-dims-grid">
            <div
              v-for="dim in overview.dimensions"
              :key="dim.key"
              class="mini-dim-tile"
              :title="`${getDimShortName(dim)} (${Math.round(dim.weight * 100)}% weight): ${dim.detail}`"
            >
              <div class="mini-dim-top">
                <span class="mini-dim-name">{{ getDimShortName(dim) }}</span>
                <span class="mini-dim-weight">{{ Math.round(dim.weight * 100) }}%</span>
              </div>
              <strong class="mini-dim-val">{{ dim.score.toFixed(1) }}</strong>
              <span class="mini-dim-metric">{{ getDimShortMetric(dim) }}</span>
            </div>
          </div>
        </article>
      </div>

      <!-- Layer 2: 5-Asset Minimal Thermal Strip (3 visual anchors per card) -->
      <section class="asset-strip" aria-label="Five-Asset Heat Strip">
        <button
          v-for="asset in overview.assets"
          :key="asset.assetKey"
          type="button"
          class="asset-kpi"
          :class="`zone-${getZoneSlug(asset.zone)}`"
          :title="`${asset.name}: ${asset.drivers.join(' · ')} (click to log check-in)`"
          @click="openCheckinModal(asset.assetKey)"
        >
          <div class="asset-kpi-top">
            <span class="asset-kpi-name">{{ asset.name }}</span>
            <span class="thermal-dot" aria-hidden="true"></span>
          </div>

          <strong class="asset-kpi-score">{{ asset.score.toFixed(1) }}</strong>

          <div class="asset-kpi-bar" aria-hidden="true">
            <div
              class="asset-kpi-fill"
              :style="{ width: `${Math.min(100, Math.max(5, asset.score))}%` }"
            ></div>
          </div>

          <span class="asset-kpi-metric">{{ getAssetPrimaryMetric(asset) }}</span>
        </button>
      </section>

      <!-- Layer 3: Wide 45D Trend Chart + Compact Tabbed Feed -->
      <div class="lower-visual-grid">
        <article class="studio-card trend-card">
          <div class="subcard-head">
            <div class="subcard-title">
              <Activity :size="15" />
              <h3>45-Day Sentiment Trajectory</h3>
            </div>
            <span class="subcard-meta">Updated {{ overview.updatedAt.slice(5, 16) }}</span>
          </div>
          <div ref="trendChartRef" class="trend-echarts"></div>
        </article>

        <aside class="studio-card feed-card">
          <div class="feed-tabs" role="tablist" aria-label="Hot topics and check-ins">
            <button
              type="button"
              role="tab"
              :aria-selected="feedTab === 'topics'"
              class="feed-tab-btn"
              :class="{ active: feedTab === 'topics' }"
              @click="feedTab = 'topics'"
            >
              Buzz Tracker ({{ overview.hotTopics.length }})
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="feedTab === 'checkins'"
              class="feed-tab-btn"
              :class="{ active: feedTab === 'checkins' }"
              @click="feedTab = 'checkins'"
            >
              Check-ins ({{ overview.checkins.length }})
            </button>
          </div>

          <div v-if="feedTab === 'topics'" class="feed-body">
            <div class="region-filter" role="group" aria-label="Hot topic region filter">
              <button
                type="button"
                class="region-btn"
                :class="{ active: topicRegion === 'ALL' }"
                @click="topicRegion = 'ALL'"
              >
                All
              </button>
              <button
                type="button"
                class="region-btn"
                :class="{ active: topicRegion === 'CN' }"
                @click="topicRegion = 'CN'"
              >
                China
              </button>
              <button
                type="button"
                class="region-btn"
                :class="{ active: topicRegion === 'GLOBAL' }"
                @click="topicRegion = 'GLOBAL'"
              >
                Global
              </button>
            </div>

            <div v-if="filteredHotTopics.length" class="compact-list">
              <div
                v-for="(topic, idx) in filteredHotTopics"
                :key="idx"
                class="compact-row"
                :title="`${topic.platform} #${topic.rank} · ${topic.matchedAsset}`"
              >
                <span class="row-platform" :class="{ global: topic.region === 'GLOBAL' }">
                  {{ platformShortMap[topic.platform] || topic.platform }}
                </span>
                <span class="row-title">{{ topic.title }}</span>
                <span class="pol-badge" :class="`pol-${topic.polarity}`">
                  {{ polarityLabelMap[topic.polarity] }}
                </span>
              </div>
            </div>
            <div v-else class="feed-empty">
              <span>No viral finance topics in this region · Market sentiment is calm</span>
            </div>
          </div>

          <div v-else class="feed-body">
            <div v-if="overview.checkins.length" class="compact-list">
              <div v-for="ck in overview.checkins" :key="ck.id" class="checkin-row">
                <div class="ck-row-top">
                  <span class="ck-badge" :class="`lvl-${ck.heatLevel}`">Lv.{{ ck.heatLevel }}</span>
                  <span class="ck-asset">{{ ck.assetLabel }}</span>
                  <span class="ck-date">{{ ck.createdAt.slice(5, 10) }}</span>
                  <button
                    v-if="isLoggedIn"
                    type="button"
                    class="ck-del-btn"
                    :disabled="deletingId === ck.id"
                    aria-label="Delete check-in"
                    @click="handleDeleteCheckin(ck.id)"
                  >
                    <Trash2 :size="12" />
                  </button>
                </div>
                <p class="ck-note">{{ ck.observation }}</p>
              </div>
            </div>
            <div v-else class="feed-empty">
              <span>No subjective check-ins yet</span>
              <button type="button" class="mini-trigger-btn" @click="openCheckinModal()">
                <Plus :size="12" />
                <span>Log One</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </template>

    <!-- Native Modal 1: Check-in Composer (<dialog closedby="any">) -->
    <dialog
      ref="checkinDialogRef"
      v-bind="{ closedby: 'any' }"
      class="studio-dialog"
      aria-labelledby="xhs-checkin-title"
    >
      <div class="dialog-panel">
        <div class="dialog-head">
          <h1 id="xhs-checkin-title">Log Retail Sentiment Signal</h1>
          <button
            type="button"
            class="dialog-close-btn"
            aria-label="Close modal"
            @click="closeCheckinModal"
          >
            <X :size="16" />
          </button>
        </div>

        <form class="dialog-form" @submit.prevent="handleSubmitCheckin">
          <div class="form-group">
            <span class="form-label">Target Asset</span>
            <div class="pill-wrap">
              <button
                v-for="opt in assetOptions"
                :key="opt.key"
                type="button"
                class="pick-pill"
                :class="{ active: checkinForm.assetKey === opt.key }"
                @click="checkinForm.assetKey = opt.key"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div class="form-group">
            <div class="slider-top">
              <label class="form-label" for="xhs-dialog-slider">Perceived Retail Heat</label>
              <span class="lvl-pill" :class="`lvl-${checkinForm.heatLevel}`">
                Lv.{{ checkinForm.heatLevel }} · {{ activeHeatMeta.label }}
              </span>
            </div>
            <input
              id="xhs-dialog-slider"
              v-model.number="checkinForm.heatLevel"
              class="heat-slider"
              type="range"
              min="1"
              max="5"
              step="1"
              :style="{ '--control-value': String(checkinForm.heatLevel) }"
              :aria-valuetext="`Level ${checkinForm.heatLevel}, ${activeHeatMeta.label}`"
            />
            <div class="scale-labels">
              <button
                v-for="s in heatScaleOptions"
                :key="s.level"
                type="button"
                class="scale-btn"
                :class="{ active: checkinForm.heatLevel === s.level }"
                @click="checkinForm.heatLevel = s.level"
              >
                {{ s.level }} {{ s.label }}
              </button>
            </div>
          </div>

          <div class="form-group">
            <span class="form-label">Tags (optional)</span>
            <div class="pill-wrap">
              <button
                v-for="tag in presetTags"
                :key="tag"
                type="button"
                class="tag-pill"
                :class="{ active: checkinForm.tags.includes(tag) }"
                @click="toggleTag(tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="xhs-dialog-note">Observation Note</label>
            <textarea
              id="xhs-dialog-note"
              v-model="checkinForm.observation"
              class="dialog-textarea"
              rows="3"
              maxlength="280"
              autofocus
              placeholder="e.g. Lifestyle creators posting Nasdaq returns or gold bar haul reels..."
            ></textarea>
          </div>

          <div class="dialog-foot">
            <button type="button" class="ghost-btn" @click="closeCheckinModal">Cancel</button>
            <button
              v-if="isLoggedIn"
              type="submit"
              class="submit-btn"
              :disabled="submitting || checkinForm.observation.trim().length < 2"
            >
              {{ submitting ? 'Saving…' : 'Save &amp; Recalibrate' }}
            </button>
            <button
              v-else
              type="button"
              class="submit-btn"
              @click="closeCheckinModal(); emit('openLogin')"
            >
              <Lock :size="13" />
              <span>Sign In</span>
            </button>
          </div>
        </form>
      </div>
    </dialog>

    <!-- Native Modal 2: Methodology & Strategy Advice (<dialog closedby="any">) -->
    <dialog
      ref="infoDialogRef"
      v-bind="{ closedby: 'any' }"
      class="studio-dialog"
      aria-labelledby="xhs-info-title"
    >
      <div v-if="overview" class="dialog-panel">
        <div class="dialog-head">
          <h1 id="xhs-info-title">Methodology &amp; Contrarian Playbook</h1>
          <button
            type="button"
            class="dialog-close-btn"
            autofocus
            aria-label="Close modal"
            @click="closeInfoModal"
          >
            <X :size="16" />
          </button>
        </div>

        <div class="info-sections">
          <div class="info-block">
            <span class="info-k">Current Posture ({{ currentTone.label }})</span>
            <p class="info-v">{{ overview.contrarianAction }}</p>
          </div>

          <div class="info-block">
            <span class="info-k">SWCS Allocation Guidance</span>
            <p class="info-v">{{ overview.swcsHint }}</p>
          </div>

          <div class="info-block">
            <span class="info-k">4 Objective Dimensions</span>
            <ul class="info-dim-list">
              <li v-for="d in overview.dimensions" :key="d.key">
                <strong>{{ getDimShortName(d) }} ({{ Math.round(d.weight * 100) }}%)</strong>
                <span>{{ d.detail }}</span>
              </li>
            </ul>
          </div>

          <p class="info-footnote">
            Subjective check-ins decay exponentially with a 3-day half-life (capped at 20% composite weight). Sources: {{ overview.sources.join(' · ') }}.
          </p>
        </div>
      </div>
    </dialog>
  </section>
</template>

<style scoped>
.xhs-cockpit {
  container: xhs-cockpit / inline-size;
  display: grid;
  gap: 0.95rem;
}

.studio-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1.15rem 1.25rem;
}

/* ── Top Header Strip ── */
.cockpit-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.bar-left,
.bar-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.bar-title {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
  font-size: 0.94rem;
  font-weight: 800;
  color: #0f172a;
}

.signal-pill {
  padding: 0.22rem 0.68rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.signal-pill.zone-cold,
.zone-badge.zone-cold {
  background: #ecfdf5;
  color: #047857;
}

.signal-pill.zone-mild,
.zone-badge.zone-mild {
  background: #f0f9ff;
  color: #0369a1;
}

.signal-pill.zone-warm,
.zone-badge.zone-warm {
  background: #fffbeb;
  color: #b45309;
}

.signal-pill.zone-hot,
.zone-badge.zone-hot {
  background: #fff1f2;
  color: #be123c;
}

.link-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.24rem;
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #475569;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease;
}

.link-pill-btn:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  cursor: pointer;
  transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;
}

.icon-btn:hover:not(:disabled) {
  border-color: #0f172a;
  color: #0f172a;
  background: #f8fafc;
}

.icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.primary-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.42rem 0.86rem;
  border-radius: 999px;
  border: 0;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.14s ease;
}

.primary-pill-btn:hover {
  opacity: 0.9;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* ── Layer 1: Dual Core ── */
.dual-core-grid {
  display: grid;
  grid-template-columns: minmax(270px, 0.88fr) minmax(0, 1.32fr);
  gap: 0.95rem;
  align-items: stretch;
}

.gauge-card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
}

.gauge-glow {
  position: absolute;
  inset: -25% -15% auto;
  height: 200px;
  pointer-events: none;
  filter: blur(28px);
  background: radial-gradient(circle at 50% 45%, rgba(2, 132, 199, 0.12), transparent 68%);
}

.gauge-card.zone-cold .gauge-glow {
  background: radial-gradient(circle at 50% 45%, rgba(5, 150, 105, 0.14), transparent 68%);
}

.gauge-card.zone-warm .gauge-glow {
  background: radial-gradient(circle at 50% 45%, rgba(217, 119, 6, 0.16), transparent 68%);
}

.gauge-card.zone-hot .gauge-glow {
  background: radial-gradient(circle at 50% 45%, rgba(225, 29, 72, 0.18), transparent 68%);
}

.gauge-wrap {
  position: relative;
  z-index: 1;
  width: 100%;
  display: grid;
  place-items: center;
}

.gauge-svg {
  width: 100%;
  max-width: 244px;
  height: auto;
  display: block;
}

.gauge-arc-active,
.gauge-dot {
  transition: all 480ms cubic-bezier(0.22, 1, 0.36, 1);
}

.gauge-center {
  margin-top: -54px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.38rem;
}

.gauge-value {
  font-size: 2.45rem;
  font-weight: 850;
  letter-spacing: -0.03em;
  line-height: 1;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.zone-badge {
  padding: 0.18rem 0.68rem;
  border-radius: 999px;
  font-size: 0.73rem;
  font-weight: 750;
}

.gauge-caption {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.dot-sep {
  color: #cbd5e1;
}

.radar-card {
  display: grid;
  grid-template-columns: minmax(210px, 1.05fr) minmax(190px, 0.95fr);
  gap: 0.85rem;
  align-items: center;
}

.radar-canvas-box {
  width: 100%;
  height: 215px;
}

.radar-echarts {
  width: 100%;
  height: 100%;
}

.mini-dims-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
}

.mini-dim-tile {
  padding: 0.72rem 0.8rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
  display: grid;
  gap: 0.24rem;
  cursor: help;
}

.mini-dim-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.25rem;
}

.mini-dim-name {
  font-size: 0.72rem;
  font-weight: 700;
  color: #475569;
}

.mini-dim-weight {
  font-size: 0.64rem;
  font-weight: 650;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.mini-dim-val {
  font-size: 1.32rem;
  font-weight: 840;
  line-height: 1.1;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.mini-dim-metric {
  font-size: 0.69rem;
  font-weight: 650;
  color: #64748b;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Layer 2: 5-Asset Minimal Thermal Strip ── */
.asset-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
}

.asset-kpi {
  text-align: left;
  padding: 0.88rem 0.95rem;
  border-radius: 14px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #ffffff;
  cursor: pointer;
  display: grid;
  gap: 0.45rem;
  transition: border-color 0.15s ease, transform 0.14s ease, box-shadow 0.15s ease;
}

.asset-kpi:hover {
  border-color: rgba(15, 23, 42, 0.28);
  transform: translateY(-1px);
  box-shadow: 0 8px 18px -12px rgba(15, 23, 42, 0.25);
}

.asset-kpi-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.35rem;
}

.asset-kpi-name {
  font-size: 0.8rem;
  font-weight: 750;
  color: #0f172a;
}

.thermal-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #0284c7;
  flex: none;
}

.asset-kpi.zone-cold .thermal-dot {
  background: #059669;
}

.asset-kpi.zone-warm .thermal-dot {
  background: #d97706;
}

.asset-kpi.zone-hot .thermal-dot {
  background: #e11d48;
}

.asset-kpi-score {
  font-size: 1.55rem;
  font-weight: 850;
  line-height: 1;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.asset-kpi-bar {
  height: 3px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.07);
  overflow: hidden;
}

.asset-kpi-fill {
  height: 100%;
  border-radius: 999px;
  background: #0284c7;
  transition: width 0.35s ease;
}

.asset-kpi.zone-cold .asset-kpi-fill {
  background: #059669;
}

.asset-kpi.zone-warm .asset-kpi-fill {
  background: #d97706;
}

.asset-kpi.zone-hot .asset-kpi-fill {
  background: #e11d48;
}

.asset-kpi-metric {
  font-size: 0.72rem;
  font-weight: 650;
  color: #64748b;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── Layer 3: Wide Trend + Compact Tabbed Feed ── */
.lower-visual-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.8fr) minmax(270px, 1fr);
  gap: 0.95rem;
  align-items: stretch;
}

.trend-card,
.feed-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.subcard-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.subcard-title {
  display: inline-flex;
  align-items: center;
  gap: 0.36rem;
}

.subcard-title h3 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 760;
  color: #0f172a;
}

.subcard-meta {
  font-size: 0.7rem;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.trend-echarts {
  width: 100%;
  height: 290px;
}

.feed-tabs {
  display: inline-flex;
  padding: 0.18rem;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  align-self: flex-start;
  gap: 0.15rem;
}

.feed-tab-btn {
  border: 0;
  background: transparent;
  color: #64748b;
  padding: 0.28rem 0.72rem;
  border-radius: 999px;
  font-size: 0.73rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}

.feed-tab-btn.active {
  background: #0f172a;
  color: #ffffff;
}

.feed-body {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.region-filter {
  display: inline-flex;
  gap: 0.25rem;
}

.region-btn {
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #ffffff;
  color: #64748b;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 650;
  cursor: pointer;
}

.region-btn.active {
  background: #f1f5f9;
  color: #0f172a;
  border-color: rgba(15, 23, 42, 0.2);
}

.compact-list {
  display: grid;
  gap: 0.42rem;
  max-height: 256px;
  overflow-y: auto;
}

.compact-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.44rem 0.62rem;
  border-radius: 9px;
  background: #f8fafc;
  font-size: 0.75rem;
}

.row-platform {
  flex: none;
  padding: 0.06rem 0.34rem;
  border-radius: 5px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #475569;
  font-size: 0.65rem;
  font-weight: 700;
}

.row-platform.global {
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1d4ed8;
}

.row-title {
  flex: 1 1 auto;
  min-width: 0;
  color: #0f172a;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pol-badge {
  flex: none;
  font-size: 0.66rem;
  font-weight: 700;
  padding: 0.08rem 0.38rem;
  border-radius: 999px;
}

.pol-badge.pol-euphoria {
  background: #fff1f2;
  color: #be123c;
}

.pol-badge.pol-neutral {
  background: #f1f5f9;
  color: #475569;
}

.pol-badge.pol-panic {
  background: #ecfdf5;
  color: #047857;
}

.checkin-row {
  padding: 0.52rem 0.66rem;
  border-radius: 9px;
  background: #f8fafc;
  display: grid;
  gap: 0.25rem;
}

.ck-row-top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.ck-badge {
  font-size: 0.65rem;
  font-weight: 750;
  padding: 0.06rem 0.38rem;
  border-radius: 999px;
}

.ck-badge.lvl-1,
.lvl-pill.lvl-1 {
  background: #ecfdf5;
  color: #047857;
}

.ck-badge.lvl-2,
.lvl-pill.lvl-2 {
  background: #f0f9ff;
  color: #0369a1;
}

.ck-badge.lvl-3,
.lvl-pill.lvl-3 {
  background: #f1f5f9;
  color: #334155;
}

.ck-badge.lvl-4,
.lvl-pill.lvl-4 {
  background: #fffbeb;
  color: #b45309;
}

.ck-badge.lvl-5,
.lvl-pill.lvl-5 {
  background: #fff1f2;
  color: #be123c;
}

.ck-asset {
  font-size: 0.7rem;
  font-weight: 700;
  color: #0f172a;
}

.ck-date {
  margin-left: auto;
  font-size: 0.68rem;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.ck-del-btn {
  border: 0;
  background: transparent;
  color: #94a3b8;
  padding: 0.15rem;
  border-radius: 5px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, color 0.14s ease;
}

.checkin-row:hover .ck-del-btn,
.checkin-row:focus-within .ck-del-btn {
  opacity: 1;
}

.ck-del-btn:hover {
  color: #e11d48;
}

.ck-note {
  margin: 0;
  font-size: 0.75rem;
  line-height: 1.42;
  color: #334155;
}

.feed-empty {
  flex: 1 1 auto;
  min-height: 160px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  text-align: center;
  color: #94a3b8;
  font-size: 0.76rem;
  background: #f8fafc;
  border-radius: 10px;
  padding: 1rem;
}

.mini-trigger-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.3rem 0.68rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

/* ── Native <dialog> Modals (per Modern Web Guidance) ── */
dialog.studio-dialog {
  margin: auto;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 18px;
  background: #ffffff;
  color: #0f172a;
  width: min(480px, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  overflow-y: auto;
  box-shadow: 0 24px 48px -16px rgba(15, 23, 42, 0.28);
}

dialog.studio-dialog:modal {
  overscroll-behavior: contain;
}

dialog.studio-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(4px);
}

.dialog-panel {
  padding: 1.25rem 1.35rem;
  display: grid;
  gap: 1rem;
}

.dialog-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.dialog-head h1 {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #0f172a;
}

.dialog-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  border: 0;
  background: #f1f5f9;
  color: #475569;
  cursor: pointer;
}

.dialog-close-btn:hover {
  background: #e2e8f0;
  color: #0f172a;
}

.dialog-form {
  display: grid;
  gap: 0.85rem;
}

.form-group {
  display: grid;
  gap: 0.38rem;
}

.form-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: #334155;
}

.pill-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
}

.pick-pill,
.tag-pill {
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
}

.pick-pill.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.tag-pill.active {
  background: #fff1f2;
  border-color: #fda4af;
  color: #be123c;
}

.slider-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.lvl-pill {
  padding: 0.12rem 0.52rem;
  border-radius: 999px;
  font-size: 0.71rem;
  font-weight: 750;
}

input[type='range'].heat-slider {
  --slider-track-size: 0.4rem;
  --slider-thumb-size: 1.05rem;
  --slider-track-radius: 999px;
  --slider-thumb-radius: 50%;
  --slider-track-color: #e2e8f0;
  --slider-fill-color: #0f172a;
  --slider-thumb-color: #0f172a;
  --attr-min: 1;
  --attr-max: 5;
  --slider-progress: calc((var(--control-value, 3) - var(--attr-min)) / (var(--attr-max) - var(--attr-min)) * 100%);

  appearance: none;
  inline-size: 100%;
  block-size: 1.8rem;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

input[type='range'].heat-slider::-webkit-slider-runnable-track {
  block-size: var(--slider-track-size);
  border: 0;
  border-radius: var(--slider-track-radius);
  background: linear-gradient(
    to right,
    var(--slider-fill-color) var(--slider-progress),
    var(--slider-track-color) var(--slider-progress)
  );
}

input[type='range'].heat-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  inline-size: var(--slider-thumb-size);
  block-size: var(--slider-thumb-size);
  margin-block-start: calc((var(--slider-track-size) - var(--slider-thumb-size)) / 2);
  border: 2px solid #ffffff;
  border-radius: var(--slider-thumb-radius);
  background: var(--slider-thumb-color);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.25);
}

input[type='range'].heat-slider::-moz-range-track {
  block-size: var(--slider-track-size);
  border: 0;
  border-radius: var(--slider-track-radius);
  background: var(--slider-track-color);
}

input[type='range'].heat-slider::-moz-range-progress {
  block-size: var(--slider-track-size);
  border-radius: var(--slider-track-radius);
  background: var(--slider-fill-color);
}

input[type='range'].heat-slider::-moz-range-thumb {
  inline-size: var(--slider-thumb-size);
  block-size: var(--slider-thumb-size);
  border: 2px solid #ffffff;
  border-radius: var(--slider-thumb-radius);
  background: var(--slider-thumb-color);
}

.scale-labels {
  display: flex;
  justify-content: space-between;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.scale-btn {
  border: 0;
  background: transparent;
  font-size: 0.66rem;
  font-weight: 600;
  color: #64748b;
  padding: 0.1rem 0.28rem;
  border-radius: 5px;
  cursor: pointer;
}

.scale-btn.active {
  color: #0f172a;
  font-weight: 750;
  background: #f1f5f9;
}

.dialog-textarea {
  width: 100%;
  box-sizing: border-box;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #f8fafc;
  padding: 0.55rem 0.72rem;
  font-size: 0.8rem;
  line-height: 1.45;
  color: #0f172a;
  resize: vertical;
  font-family: inherit;
}

.dialog-textarea:focus {
  outline: none;
  border-color: #2563eb;
  background: #ffffff;
}

.dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding-top: 0.2rem;
}

.ghost-btn,
.submit-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.48rem 0.92rem;
  border-radius: 9px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.ghost-btn {
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #475569;
}

.submit-btn {
  border: 0;
  background: #0f172a;
  color: #ffffff;
}

.submit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.info-sections {
  display: grid;
  gap: 0.75rem;
}

.info-block {
  padding: 0.72rem 0.85rem;
  border-radius: 10px;
  background: #f8fafc;
  display: grid;
  gap: 0.28rem;
}

.info-k {
  font-size: 0.72rem;
  font-weight: 750;
  color: #0f172a;
}

.info-v {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.55;
  color: #334155;
}

.info-dim-list {
  margin: 0;
  padding-left: 1rem;
  display: grid;
  gap: 0.32rem;
  font-size: 0.75rem;
  line-height: 1.45;
  color: #475569;
}

.info-dim-list li strong {
  color: #0f172a;
  margin-right: 0.35rem;
}

.info-footnote {
  margin: 0;
  font-size: 0.71rem;
  line-height: 1.5;
  color: #64748b;
}

/* ── Focus, Skeleton, Error & Responsive ── */
.icon-btn:focus-visible,
.link-pill-btn:focus-visible,
.primary-pill-btn:focus-visible,
.asset-kpi:focus-visible,
.feed-tab-btn:focus-visible,
.pick-pill:focus-visible,
.tag-pill:focus-visible,
.scale-btn:focus-visible,
.dialog-close-btn:focus-visible,
.ghost-btn:focus-visible,
.submit-btn:focus-visible,
.ck-del-btn:focus-visible,
input[type='range'].heat-slider:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.xhs-skeleton {
  display: grid;
  gap: 0.95rem;
}

.sk-card {
  border-radius: 16px;
  border: 1px solid rgba(15, 23, 42, 0.06);
  background: linear-gradient(90deg, #f8fafc 25%, #f1f5f9 50%, #f8fafc 75%);
  background-size: 200% 100%;
  animation: shimmer 1.3s infinite;
}

.sk-top {
  height: 240px;
}

.sk-strip {
  height: 108px;
}

.sk-bottom {
  height: 310px;
}

@keyframes shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.xhs-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  padding: 2.2rem 1rem;
  color: #b45309;
  text-align: center;
}

@media (hover: none) {
  .ck-del-btn {
    opacity: 0.8;
  }
}

@container xhs-cockpit (inline-size < 980px) {
  .dual-core-grid,
  .lower-visual-grid {
    grid-template-columns: 1fr;
  }
  .asset-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container xhs-cockpit (inline-size < 640px) {
  .radar-card {
    grid-template-columns: 1fr;
  }
  .asset-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container xhs-cockpit (inline-size < 420px) {
  .asset-strip {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gauge-arc-active,
  .gauge-dot,
  .asset-kpi,
  .asset-kpi-fill,
  .icon-btn,
  .link-pill-btn,
  .primary-pill-btn,
  .ck-del-btn {
    transition: none;
  }
  .spinning,
  .sk-card {
    animation: none;
  }
}
</style>
