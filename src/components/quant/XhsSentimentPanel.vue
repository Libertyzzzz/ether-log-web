<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  ChevronDown,
  Flame,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-vue-next'
import {
  createXhsCheckin,
  deleteXhsCheckin,
  fetchXhsSentimentOverview,
  type XhsAssetHeat,
  type XhsAssetKey,
  type XhsCheckinCreateRequest,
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

const chartRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null

const checkinForm = reactive<XhsCheckinCreateRequest>({
  assetKey: 'ALL',
  heatLevel: 3,
  observation: '',
  tags: [],
})

const assetOptions: ReadonlyArray<{ key: XhsAssetKey; label: string }> = [
  { key: 'ALL', label: '全市场' },
  { key: 'US', label: '美股科技' },
  { key: 'GOLD', label: '黄金' },
  { key: 'CRYPTO', label: '比特币' },
  { key: 'CN', label: 'A股科技' },
  { key: 'HK', label: '恒生科技' },
]

const heatScaleOptions: ReadonlyArray<{ level: number; score: number; label: string; hint: string }> = [
  { level: 1, score: 14, label: '冰点割肉', hint: '无人讨论 / 情绪绝望' },
  { level: 2, score: 34, label: '偏冷观望', hint: '偶见讨论 / 缺乏热情' },
  { level: 3, score: 54, label: '理性讨论', hint: '仅财经圈理性交流' },
  { level: 4, score: 78, label: '博主力推', hint: '泛财经与生活博主频繁推荐' },
  { level: 5, score: 95, label: '跨界刷屏', hint: '非财经颜值博主集体晒收益' },
]

const presetTags: readonly string[] = [
  '颜值博主晒收益',
  '身边人问开户',
  '热搜刷屏买金',
  '评论区全在骂',
  '无人问津',
]

const zoneToneMap: Record<XhsZone, { slug: string; color: string; pillLabel: string }> = {
  '冰点冷清': { slug: 'cold', color: '#059669', pillLabel: '逆向潜伏期' },
  '理性温和': { slug: 'mild', color: '#0284c7', pillLabel: '均衡常态期' },
  '破圈升温': { slug: 'warm', color: '#d97706', pillLabel: '局部过热预警' },
  '擦鞋童警报': { slug: 'hot', color: '#e11d48', pillLabel: '擦鞋童见顶警报' },
}

const polarityLabelMap: Record<XhsPolarity, string> = {
  euphoria: '狂热破圈',
  neutral: '中性热议',
  panic: '恐慌退潮',
}

// ── Gauge SVG geometry (220deg clockwise arc: 160deg -> 380deg) ──
const GAUGE_CX = 120
const GAUGE_CY = 114
const GAUGE_R = 84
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
  const pct = idx / 10
  const deg = START_DEG + pct * SWEEP_DEG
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
  const endAngle = START_DEG + (score / 100) * SWEEP_DEG
  return describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, START_DEG, endAngle)
})

const gaugePointer = computed(() => {
  const score = Math.max(0, Math.min(100, compositeScore.value))
  const angle = START_DEG + (score / 100) * SWEEP_DEG
  return polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R, angle)
})

const activeHeatMeta = computed(
  () => heatScaleOptions.find((h) => h.level === checkinForm.heatLevel) ?? heatScaleOptions[2],
)

const selectedAssetHeat = computed<XhsAssetHeat | null>(() => {
  if (!overview.value?.assets.length || checkinForm.assetKey === 'ALL') return null
  return overview.value.assets.find((a) => a.assetKey === checkinForm.assetKey) ?? null
})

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

function getDimensionToneClass(score: number): string {
  if (score < 30) return 'tone-cold'
  if (score < 55) return 'tone-mild'
  if (score < 75) return 'tone-warm'
  return 'tone-hot'
}

function toggleTag(tag: string) {
  const idx = checkinForm.tags.indexOf(tag)
  if (idx >= 0) {
    checkinForm.tags.splice(idx, 1)
  } else if (checkinForm.tags.length < 5) {
    checkinForm.tags.push(tag)
  } else {
    toast('最多选择 5 个风向标标签', 'info')
  }
}

function selectAssetCard(assetKey: XhsAssetHeat['assetKey']) {
  checkinForm.assetKey = assetKey
}

function renderTrendChart() {
  if (!chartRef.value || !overview.value?.history?.length) return
  chart ||= echarts.init(chartRef.value)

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
            date: p.date,
          }
        : null,
    )
    .filter((item): item is { value: [number, number]; note: string; date: string } => item !== null)

  const option: echarts.EChartsOption = {
    animation: true,
    animationDuration: 420,
    grid: { left: 42, right: 16, top: 34, bottom: 28 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.18)',
      borderWidth: 1,
      padding: [10, 12],
      textStyle: { color: '#f8fafc', fontSize: 12 },
      formatter: (params: any) => {
        const rows = Array.isArray(params) ? params : [params]
        if (!rows.length) return ''
        const idx = rows[0].dataIndex
        const pt = hist[idx]
        if (!pt) return ''
        const lines = [
          `<div style="font-weight:700;margin-bottom:4px;">${escapeHtml(pt.date)}</div>`,
          `<div>综合指数：<b>${pt.compositeScore.toFixed(1)}</b></div>`,
          `<div style="color:#cbd5e1;">客观底座：${pt.objectiveScore.toFixed(1)}</div>`,
        ]
        if (pt.etfPremiumAvg !== null && pt.etfPremiumAvg !== undefined) {
          lines.push(`<div style="color:#93c5fd;">ETF均溢价：${pt.etfPremiumAvg >= 0 ? '+' : ''}${pt.etfPremiumAvg.toFixed(2)}%</div>`)
        }
        if (pt.cnnFng !== null && pt.cnnFng !== undefined) {
          lines.push(`<div style="color:#fde68a;">CNN F&G：${pt.cnnFng.toFixed(0)}</div>`)
        }
        if (pt.checkinScore !== null && pt.checkinScore !== undefined) {
          lines.push(
            `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.12);color:#fda4af;">`
              + `风向标打卡 (${pt.checkinScore.toFixed(0)}分)：${escapeHtml(pt.checkinNote || '')}</div>`,
          )
        }
        return lines.join('')
      },
    },
    legend: {
      top: 2,
      right: 10,
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: '#475569', fontSize: 11 },
      data: ['综合破圈指数', '客观量化底座', '风向标打卡'],
    },
    xAxis: {
      type: 'category',
      data: dates,
      boundaryGap: false,
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisLabel: { color: '#64748b', fontSize: 10 },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      interval: 25,
      axisLabel: { color: '#64748b', fontSize: 10 },
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.16)' } },
    },
    series: [
      {
        name: '综合破圈指数',
        type: 'line',
        data: compSeries,
        smooth: 0.3,
        showSymbol: false,
        lineStyle: { width: 2.5, color: '#0f172a' },
        itemStyle: { color: '#0f172a' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(15, 23, 42, 0.12)' },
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
          lineStyle: { type: 'dashed', width: 1, color: 'rgba(225, 29, 72, 0.35)' },
          label: { show: true, position: 'insideEndTop', formatter: '警报线 75', color: '#e11d48', fontSize: 10 },
          data: [{ yAxis: 75 }],
        },
      },
      {
        name: '客观量化底座',
        type: 'line',
        data: objSeries,
        smooth: 0.3,
        showSymbol: false,
        lineStyle: { width: 1.5, type: 'dashed', color: '#64748b' },
        itemStyle: { color: '#64748b' },
      },
      {
        name: '风向标打卡',
        type: 'scatter',
        data: checkinMarkers,
        symbol: 'diamond',
        symbolSize: 11,
        itemStyle: {
          color: '#e11d48',
          borderColor: '#ffffff',
          borderWidth: 2,
        },
        z: 5,
      },
    ],
  }

  chart.setOption(option, true)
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
    renderTrendChart()
  } catch (err: any) {
    errorMessage.value = err?.message || '小红书破圈情绪雷达加载失败'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function handleSubmitCheckin() {
  if (!props.isLoggedIn) {
    emit('openLogin')
    return
  }
  const cleanObs = checkinForm.observation.trim()
  if (cleanObs.length < 2) {
    toast('请填写至少 2 个字的观察笔记', 'info')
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
    toast('风向标打卡已记录，综合指数已重新校准', 'success')
    await loadOverview(true)
  } catch (err: any) {
    toast(err?.message || '打卡提交失败', 'error')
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
    toast('已移除该条风向标记录', 'info')
    await loadOverview(true)
  } catch (err: any) {
    toast(err?.message || '删除失败', 'error')
  } finally {
    deletingId.value = null
  }
}

function handleResize() {
  chart?.resize()
}

watch(
  () => overview.value?.history,
  () => nextTick(renderTrendChart),
)

onMounted(() => {
  void loadOverview(false)
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  chart = null
})
</script>

<template>
  <section class="xhs-shell" aria-label="小红书破圈情绪雷达">
    <!-- Loading State -->
    <div v-if="loading && !overview" class="xhs-skeleton-grid">
      <div class="xhs-card sk-hero"></div>
      <div class="xhs-card sk-matrix"></div>
    </div>

    <!-- Error State -->
    <div v-else-if="errorMessage && !overview" class="xhs-card xhs-error-state" role="alert">
      <AlertTriangle :size="20" />
      <p>{{ errorMessage }}</p>
      <button type="button" class="studio-btn" @click="loadOverview(true)">重试连接</button>
    </div>

    <template v-else-if="overview">
      <!-- 1. Editorial Hero Stage: 220° Gauge + 4-Factor Telemetry & SWCS Linkage -->
      <div class="xhs-hero-grid">
        <article class="xhs-card gauge-card" :class="`zone-${currentTone.slug}`">
          <div class="gauge-ambient" aria-hidden="true"></div>
          <div class="card-top-row">
            <div class="title-cluster">
              <span class="eyebrow">SHOE-SHINE CONTRARIAN RADAR</span>
              <h2>小红书破圈指数</h2>
            </div>
            <button
              type="button"
              class="icon-action-btn"
              :disabled="refreshing"
              title="刷新实时多源因子"
              @click="loadOverview(true)"
            >
              <RefreshCw :size="14" :class="{ spinning: refreshing }" />
              <span>{{ refreshing ? '采集中' : '刷新' }}</span>
            </button>
          </div>

          <div class="gauge-stage">
            <svg class="gauge-svg" viewBox="0 0 240 164" role="img" :aria-label="`小红书破圈指数 ${compositeScore.toFixed(1)} 分，当前处于${currentZone}`">
              <defs>
                <linearGradient id="xhsThermalGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#059669" />
                  <stop offset="38%" stop-color="#0284c7" />
                  <stop offset="72%" stop-color="#d97706" />
                  <stop offset="100%" stop-color="#e11d48" />
                </linearGradient>
              </defs>

              <g class="gauge-ticks" aria-hidden="true">
                <line
                  v-for="(tick, idx) in gaugeTicks"
                  :key="idx"
                  :x1="tick.x1"
                  :y1="tick.y1"
                  :x2="tick.x2"
                  :y2="tick.y2"
                  :stroke="tick.major ? 'rgba(15, 23, 42, 0.28)' : 'rgba(15, 23, 42, 0.12)'"
                  :stroke-width="tick.major ? 1.5 : 1"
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
                class="gauge-active-arc"
                :d="gaugeActivePath"
                fill="none"
                stroke="url(#xhsThermalGrad)"
                stroke-width="10"
                stroke-linecap="round"
              />
              <circle
                class="gauge-pointer-halo"
                :cx="gaugePointer.x"
                :cy="gaugePointer.y"
                r="7.5"
                fill="#ffffff"
                :stroke="currentTone.color"
                stroke-width="3"
              />
            </svg>

            <div class="gauge-readout">
              <div class="gauge-score-row">
                <strong class="gauge-score">{{ compositeScore.toFixed(1) }}</strong>
                <span class="gauge-scale">/ 100</span>
              </div>
              <span class="zone-pill" :class="`zone-${currentTone.slug}`">
                {{ currentZone }} · {{ currentTone.pillLabel }}
              </span>
            </div>
          </div>

          <div class="anchor-split">
            <div class="anchor-cell">
              <span class="anchor-k">客观量化底座</span>
              <strong class="anchor-v">{{ overview.objectiveScore.toFixed(1) }}</strong>
              <small>权重 {{ Math.round((1 - overview.subjectiveWeight) * 100) }}%</small>
            </div>
            <div class="anchor-divider" aria-hidden="true"></div>
            <div class="anchor-cell">
              <span class="anchor-k">主观风向标 (7D)</span>
              <strong class="anchor-v">
                {{ overview.subjectiveScore !== null && overview.subjectiveScore !== undefined ? overview.subjectiveScore.toFixed(1) : '未打卡' }}
              </strong>
              <small>{{ overview.subjectiveWeight > 0 ? `校准权重 ${Math.round(overview.subjectiveWeight * 100)}%` : '待你记录' }}</small>
            </div>
          </div>

          <details class="method-details">
            <summary>
              <span>测算逻辑与数据源说明</span>
              <ChevronDown :size="14" class="chev" />
            </summary>
            <p class="method-copy">
              付鹏“小红书指数”反映非专业圈层盲目涌入带来的见顶拥挤风险。本雷达以 <strong>QDII/热门 ETF 场内溢价(35%)</strong>、<strong>主流资产 MA20/RSI 超买偏离(25%)</strong>、<strong>全网热搜破圈度(20%)</strong> 与 <strong>CNN/加密贪婪指数(20%)</strong> 构建客观底座，再叠加你记录的近 7 日主观“擦鞋童时刻”（最高 20% 指数衰减权重）。
            </p>
            <div class="method-sources">
              <span>数据源：{{ overview.sources.join(' · ') }}</span>
              <span>更新于 {{ overview.updatedAt.slice(11, 16) }}</span>
            </div>
          </details>
        </article>

        <article class="xhs-card telemetry-card">
          <div class="contrarian-callout" :class="`zone-${currentTone.slug}`">
            <div class="callout-head">
              <span class="callout-label">
                <Radio :size="14" />
                逆向交易姿态
              </span>
              <span class="updated-meta">{{ overview.updatedAt }}</span>
            </div>
            <p class="callout-text">{{ overview.contrarianAction }}</p>
            <div class="swcs-linkage">
              <div class="swcs-linkage-copy">
                <ShieldCheck :size="15" />
                <span>{{ overview.swcsHint }}</span>
              </div>
              <button type="button" class="swcs-jump-btn" @click="emit('openSwcs')">
                <span>前往 SWCS 校准</span>
                <ArrowRight :size="13" />
              </button>
            </div>
          </div>

          <div class="dimensions-grid">
            <div
              v-for="dim in overview.dimensions"
              :key="dim.key"
              class="dim-row"
              :class="getDimensionToneClass(dim.score)"
            >
              <div class="dim-head">
                <div class="dim-title-wrap">
                  <span class="dim-label">{{ dim.label }}</span>
                  <span class="dim-weight">{{ Math.round(dim.weight * 100) }}%</span>
                </div>
                <strong class="dim-score">{{ dim.score.toFixed(1) }}</strong>
              </div>
              <progress
                class="dim-progress"
                max="100"
                :value="dim.score"
                :aria-label="`${dim.label} ${dim.score.toFixed(1)} 分`"
              ></progress>
              <div class="dim-foot">
                <span class="dim-detail">{{ dim.detail }}</span>
                <span class="dim-source">{{ dim.source }}</span>
              </div>
            </div>
          </div>
        </article>
      </div>

      <!-- 2. 5-Asset 破圈温度矩阵 -->
      <section class="xhs-card matrix-section" aria-label="分资产破圈温度矩阵">
        <div class="section-head">
          <div class="section-title">
            <Flame :size="16" />
            <h3>分资产破圈温度雷达</h3>
            <span class="section-sub">按当前散户抢筹与偏离热度排序，点击卡片可快速切入右侧风向标打卡</span>
          </div>
        </div>

        <div class="asset-matrix">
          <button
            v-for="asset in overview.assets"
            :key="asset.assetKey"
            type="button"
            class="asset-tile"
            :class="[`zone-${getZoneSlug(asset.zone)}`, { selected: checkinForm.assetKey === asset.assetKey }]"
            @click="selectAssetCard(asset.assetKey)"
          >
            <div class="asset-top">
              <div class="asset-name-group">
                <strong>{{ asset.name }}</strong>
                <span v-if="asset.etfCode" class="etf-chip">{{ asset.etfCode }}</span>
                <span v-else class="etf-chip">{{ asset.symbol }}</span>
              </div>
              <span class="asset-zone-tag">{{ asset.zone }}</span>
            </div>

            <div class="asset-score-row">
              <strong class="asset-score">{{ asset.score.toFixed(1) }}</strong>
              <span
                v-if="asset.etfPremiumPct !== null && asset.etfPremiumPct !== undefined"
                class="premium-pill"
                :class="{ elevated: asset.etfPremiumPct >= 3 }"
              >
                溢价 {{ asset.etfPremiumPct >= 0 ? '+' : '' }}{{ asset.etfPremiumPct.toFixed(2) }}%
              </span>
            </div>

            <div class="asset-bar-track" aria-hidden="true">
              <div class="asset-bar-fill" :style="{ width: `${Math.min(100, Math.max(4, asset.score))}%` }"></div>
            </div>

            <div class="asset-drivers">
              <span v-for="(drv, idx) in asset.drivers" :key="idx" class="driver-chip">
                {{ drv }}
              </span>
            </div>
          </button>
        </div>
      </section>

      <!-- 3. Lower Main Split: 45D Trajectory & Hot Topics | Subjective Field Log -->
      <div class="xhs-lower-grid">
        <!-- Left Column -->
        <div class="lower-left-col">
          <article class="xhs-card chart-card">
            <div class="section-head">
              <div class="section-title">
                <Activity :size="16" />
                <h3>近 45 日情绪轨迹与风向标锚点</h3>
              </div>
              <span class="legend-note">75 以上警戒区 · 30 以下冷静区</span>
            </div>
            <div ref="chartRef" class="xhs-trend-chart"></div>
          </article>

          <article class="xhs-card topics-card">
            <div class="section-head">
              <div class="section-title">
                <Sparkles :size="16" />
                <h3>全网大众热搜破圈捕获</h3>
              </div>
              <span class="section-sub">实时扫描微博 / 百度 / 头条公开热榜</span>
            </div>

            <div v-if="overview.hotTopics.length" class="topics-list">
              <div v-for="(topic, idx) in overview.hotTopics" :key="idx" class="topic-row">
                <span class="topic-rank">#{{ topic.rank }}</span>
                <span class="topic-platform">{{ topic.platform }}</span>
                <span class="topic-title">{{ topic.title }}</span>
                <span class="topic-asset">{{ topic.matchedAsset }}</span>
                <span class="topic-polarity" :class="`pol-${topic.polarity}`">
                  {{ polarityLabelMap[topic.polarity] }}
                </span>
              </div>
            </div>
            <div v-else class="topics-calm">
              <span>当前微博 / 百度 / 头条实时热搜榜暂未出现黄金、美股、币圈或大盘暴涨暴跌类刷屏话题，大众关注度处于相对冷静期。</span>
            </div>
          </article>
        </div>

        <!-- Right Column: Scheme C Subjective Field Log -->
        <aside class="xhs-card checkin-card" aria-label="小红书风向标主观打卡台">
          <div class="section-head">
            <div class="section-title">
              <BookmarkCheck :size="16" />
              <h3>小红书风向标打卡</h3>
            </div>
            <span class="cap-badge">近7日衰减加权 ≤20%</span>
          </div>

          <form class="checkin-form" @submit.prevent="handleSubmitCheckin">
            <div class="form-block">
              <span class="block-label">
                观察标的
                <em v-if="selectedAssetHeat" class="asset-ctx-hint">
                  当前客观 {{ selectedAssetHeat.score.toFixed(0) }} 分
                </em>
              </span>
              <div class="chip-group" role="group" aria-label="选择观察标的">
                <button
                  v-for="opt in assetOptions"
                  :key="opt.key"
                  type="button"
                  class="choice-chip"
                  :class="{ active: checkinForm.assetKey === opt.key }"
                  @click="checkinForm.assetKey = opt.key"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>

            <div class="form-block">
              <div class="slider-header">
                <label class="block-label" for="xhs-heat-slider">体感破圈烈度</label>
                <span class="heat-readout" :class="`lvl-${checkinForm.heatLevel}`">
                  Lv.{{ checkinForm.heatLevel }} · {{ activeHeatMeta.label }}
                </span>
              </div>

              <input
                id="xhs-heat-slider"
                v-model.number="checkinForm.heatLevel"
                class="heat-slider"
                type="range"
                min="1"
                max="5"
                step="1"
                :style="{ '--control-value': String(checkinForm.heatLevel) }"
                :aria-valuetext="`等级 ${checkinForm.heatLevel}，${activeHeatMeta.label}：${activeHeatMeta.hint}`"
              />

              <div class="heat-scale-marks">
                <button
                  v-for="item in heatScaleOptions"
                  :key="item.level"
                  type="button"
                  class="scale-mark-btn"
                  :class="{ active: checkinForm.heatLevel === item.level }"
                  @click="checkinForm.heatLevel = item.level"
                >
                  {{ item.level }} {{ item.label }}
                </button>
              </div>
            </div>

            <div class="form-block">
              <span class="block-label">典型特征（可选多选）</span>
              <div class="chip-group">
                <button
                  v-for="tag in presetTags"
                  :key="tag"
                  type="button"
                  class="tag-chip"
                  :class="{ active: checkinForm.tags.includes(tag) }"
                  @click="toggleTag(tag)"
                >
                  {{ tag }}
                </button>
              </div>
            </div>

            <div class="form-block">
              <label class="block-label" for="xhs-obs-input">擦鞋童现场笔记</label>
              <textarea
                id="xhs-obs-input"
                v-model="checkinForm.observation"
                class="obs-textarea"
                rows="2"
                maxlength="280"
                :disabled="!isLoggedIn"
                placeholder="例如：今天刷小红书连续 4 条穿搭/美妆号在聊买黄金和纳指定投…"
              ></textarea>
            </div>

            <button
              v-if="isLoggedIn"
              type="submit"
              class="submit-checkin-btn"
              :disabled="submitting || checkinForm.observation.trim().length < 2"
            >
              {{ submitting ? '写入并校准中…' : '记录风向标并校准指数' }}
            </button>
            <button v-else type="button" class="login-checkin-btn" @click="emit('openLogin')">
              <Lock :size="14" />
              <span>登录后记录主观风向标</span>
            </button>
          </form>

          <div class="checkin-timeline">
            <div class="timeline-head">
              <span>近期田野观察</span>
              <small>{{ overview.checkins.length }} 条</small>
            </div>

            <div v-if="overview.checkins.length" class="timeline-list">
              <article v-for="ck in overview.checkins" :key="ck.id" class="timeline-item">
                <div class="tl-top">
                  <div class="tl-meta">
                    <span class="tl-date">{{ ck.createdAt.slice(5, 16) }}</span>
                    <span class="tl-asset">{{ ck.assetLabel }}</span>
                    <span class="tl-heat" :class="`lvl-${ck.heatLevel}`">
                      Lv.{{ ck.heatLevel }} ({{ ck.score.toFixed(0) }})
                    </span>
                  </div>
                  <button
                    v-if="isLoggedIn"
                    type="button"
                    class="tl-delete-btn"
                    :disabled="deletingId === ck.id"
                    title="删除该条记录"
                    aria-label="删除该条风向标记录"
                    @click="handleDeleteCheckin(ck.id)"
                  >
                    <Trash2 :size="13" />
                  </button>
                </div>
                <p class="tl-obs">{{ ck.observation }}</p>
                <div v-if="ck.tags.length || ck.objectiveScoreAtTime !== null" class="tl-foot">
                  <div class="tl-tags">
                    <span v-for="t in ck.tags" :key="t" class="tl-tag">{{ t }}</span>
                  </div>
                  <span v-if="ck.objectiveScoreAtTime !== null && ck.objectiveScoreAtTime !== undefined" class="tl-obj">
                    当时客观 {{ ck.objectiveScoreAtTime.toFixed(1) }}
                  </span>
                </div>
              </article>
            </div>
            <div v-else class="timeline-empty">
              <span>暂无人工风向标打卡。目前综合指数由 4 项全网客观数据独立驱动；当你感觉到圈外明显狂热或冰点时，可随时在此落笔记录。</span>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </section>
</template>

<style scoped>
.xhs-shell {
  container: xhs-panel / inline-size;
  display: grid;
  gap: 1.05rem;
}

.xhs-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1.2rem 1.3rem;
}

/* ── Hero Grid ── */
.xhs-hero-grid {
  display: grid;
  grid-template-columns: minmax(300px, 0.92fr) minmax(0, 1.38fr);
  gap: 1rem;
  align-items: stretch;
}

.gauge-card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.gauge-ambient {
  position: absolute;
  inset: -30% -20% auto;
  height: 220px;
  pointer-events: none;
  opacity: 0.55;
  filter: blur(26px);
  background: radial-gradient(circle at 50% 45%, rgba(2, 132, 199, 0.14), transparent 70%);
}

.gauge-card.zone-cold .gauge-ambient {
  background: radial-gradient(circle at 50% 45%, rgba(5, 150, 105, 0.14), transparent 70%);
}

.gauge-card.zone-warm .gauge-ambient {
  background: radial-gradient(circle at 50% 45%, rgba(217, 119, 6, 0.16), transparent 70%);
}

.gauge-card.zone-hot .gauge-ambient {
  background: radial-gradient(circle at 50% 45%, rgba(225, 29, 72, 0.18), transparent 70%);
}

.card-top-row {
  position: relative;
  z-index: 1;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.65rem;
}

.title-cluster {
  display: grid;
  gap: 0.15rem;
}

.eyebrow {
  font-size: 0.66rem;
  font-weight: 750;
  letter-spacing: 0.1em;
  color: #64748b;
}

.title-cluster h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: #0f172a;
}

.icon-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.34rem 0.72rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.icon-action-btn:hover:not(:disabled) {
  border-color: #0f172a;
  background: #f8fafc;
}

.icon-action-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.gauge-stage {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  padding-top: 0.2rem;
}

.gauge-svg {
  width: 100%;
  max-width: 248px;
  height: auto;
  display: block;
}

.gauge-active-arc,
.gauge-pointer-halo {
  transition: all 480ms cubic-bezier(0.22, 1, 0.36, 1);
}

.gauge-readout {
  margin-top: -54px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.38rem;
}

.gauge-score-row {
  display: inline-flex;
  align-items: baseline;
  gap: 0.22rem;
  font-variant-numeric: tabular-nums;
}

.gauge-score {
  font-size: 2.35rem;
  line-height: 1;
  font-weight: 850;
  letter-spacing: -0.03em;
  color: #0f172a;
}

.gauge-scale {
  font-size: 0.78rem;
  font-weight: 650;
  color: #94a3b8;
}

.zone-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.68rem;
  border-radius: 999px;
  font-size: 0.73rem;
  font-weight: 700;
  border: 1px solid transparent;
}

.zone-pill.zone-cold {
  background: #ecfdf5;
  color: #047857;
  border-color: #a7f3d0;
}

.zone-pill.zone-mild {
  background: #f0f9ff;
  color: #0369a1;
  border-color: #bae6fd;
}

.zone-pill.zone-warm {
  background: #fffbeb;
  color: #b45309;
  border-color: #fde68a;
}

.zone-pill.zone-hot {
  background: #fff1f2;
  color: #be123c;
  border-color: #fecdd3;
}

.anchor-split {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 0.7rem 0.85rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
  gap: 0.6rem;
}

.anchor-cell {
  display: grid;
  justify-items: center;
  gap: 0.1rem;
  font-variant-numeric: tabular-nums;
}

.anchor-k {
  font-size: 0.7rem;
  color: #64748b;
  font-weight: 600;
}

.anchor-v {
  font-size: 1.05rem;
  font-weight: 800;
  color: #0f172a;
}

.anchor-cell small {
  font-size: 0.68rem;
  color: #64748b;
}

.anchor-divider {
  width: 1px;
  height: 30px;
  background: rgba(15, 23, 42, 0.09);
}

.method-details {
  position: relative;
  z-index: 1;
  margin-top: auto;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  padding-top: 0.65rem;
}

.method-details summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.75rem;
  font-weight: 650;
  color: #475569;
  cursor: pointer;
}

.method-details summary::-webkit-details-marker {
  display: none;
}

.method-details[open] .chev {
  transform: rotate(180deg);
}

.chev {
  transition: transform 0.2s ease;
}

.method-copy {
  margin: 0.55rem 0 0.45rem;
  font-size: 0.76rem;
  line-height: 1.55;
  color: #475569;
}

.method-sources {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.35rem;
  font-size: 0.69rem;
  color: #94a3b8;
}

/* ── Telemetry Card ── */
.telemetry-card {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
}

.contrarian-callout {
  padding: 0.9rem 1rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.07);
  border-left: 3px solid #0284c7;
  display: grid;
  gap: 0.5rem;
}

.contrarian-callout.zone-cold {
  border-left-color: #059669;
}

.contrarian-callout.zone-warm {
  border-left-color: #d97706;
}

.contrarian-callout.zone-hot {
  border-left-color: #e11d48;
  background: #fff9fa;
}

.callout-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.callout-label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  font-weight: 750;
  color: #0f172a;
}

.updated-meta {
  font-size: 0.7rem;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.callout-text {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.55;
  color: #1e293b;
  font-weight: 500;
}

.swcs-linkage {
  margin-top: 0.15rem;
  padding-top: 0.55rem;
  border-top: 1px dashed rgba(15, 23, 42, 0.1);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.swcs-linkage-copy {
  display: flex;
  align-items: flex-start;
  gap: 0.38rem;
  font-size: 0.76rem;
  line-height: 1.45;
  color: #475569;
  flex: 1 1 240px;
}

.swcs-linkage-copy svg {
  flex: none;
  margin-top: 2px;
  color: #059669;
}

.swcs-jump-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  padding: 0.34rem 0.74rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.swcs-jump-btn:hover {
  border-color: #0f172a;
  background: #0f172a;
  color: #ffffff;
}

.dimensions-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: auto;
}

.dim-row {
  padding: 0.72rem 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(15, 23, 42, 0.07);
  background: #ffffff;
  display: grid;
  gap: 0.42rem;
  --progress-bar-fill: #0284c7;
}

.dim-row.tone-cold {
  --progress-bar-fill: #059669;
}

.dim-row.tone-warm {
  --progress-bar-fill: #d97706;
}

.dim-row.tone-hot {
  --progress-bar-fill: #e11d48;
}

.dim-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

.dim-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.dim-label {
  font-size: 0.79rem;
  font-weight: 700;
  color: #0f172a;
}

.dim-weight {
  padding: 0.08rem 0.36rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 0.66rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.dim-score {
  font-size: 0.94rem;
  font-weight: 800;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

/* Native <progress> styling per Modern Web Guidance (separate vendor rules) */
progress.dim-progress {
  appearance: none;
  border: 0 solid;
  inline-size: 100%;
  block-size: 6px;
  border-radius: 999px;
  overflow: clip;
  background: #e2e8f0;
}

progress.dim-progress::-webkit-progress-bar {
  background: transparent;
}

progress.dim-progress::-webkit-progress-value {
  background: var(--progress-bar-fill);
  border-radius: 999px;
  transition: inline-size 0.35s ease;
}

progress.dim-progress::-moz-progress-bar {
  background: var(--progress-bar-fill);
  border-radius: 999px;
}

.dim-foot {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.4rem;
  font-size: 0.71rem;
  color: #64748b;
}

.dim-detail {
  line-height: 1.4;
}

.dim-source {
  flex: none;
  color: #94a3b8;
  font-size: 0.67rem;
}

/* ── Section Header ── */
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.section-title {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  flex-wrap: wrap;
}

.section-title h3 {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 780;
  color: #0f172a;
}

.section-sub,
.legend-note {
  font-size: 0.73rem;
  color: #64748b;
}

/* ── 5-Asset Heat Matrix ── */
.matrix-section {
  display: grid;
  gap: 0.85rem;
}

.asset-matrix {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
}

.asset-tile {
  text-align: left;
  padding: 0.85rem 0.9rem;
  border-radius: 13px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #fafafa;
  cursor: pointer;
  display: grid;
  gap: 0.55rem;
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.14s ease;
}

.asset-tile:hover {
  border-color: rgba(15, 23, 42, 0.25);
  background: #ffffff;
  transform: translateY(-1px);
}

.asset-tile.selected {
  border-color: #0f172a;
  background: #ffffff;
  box-shadow: 0 0 0 2px rgba(15, 23, 42, 0.1);
}

.asset-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.35rem;
}

.asset-name-group {
  display: flex;
  align-items: center;
  gap: 0.32rem;
  min-width: 0;
}

.asset-name-group strong {
  font-size: 0.84rem;
  font-weight: 760;
  color: #0f172a;
  white-space: nowrap;
}

.etf-chip {
  font-size: 0.64rem;
  font-weight: 650;
  padding: 0.06rem 0.32rem;
  border-radius: 5px;
  background: #f1f5f9;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.asset-zone-tag {
  font-size: 0.66rem;
  font-weight: 700;
  white-space: nowrap;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
}

.asset-tile.zone-cold .asset-zone-tag {
  background: #ecfdf5;
  color: #047857;
}

.asset-tile.zone-mild .asset-zone-tag {
  background: #f0f9ff;
  color: #0369a1;
}

.asset-tile.zone-warm .asset-zone-tag {
  background: #fffbeb;
  color: #b45309;
}

.asset-tile.zone-hot .asset-zone-tag {
  background: #fff1f2;
  color: #be123c;
}

.asset-score-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.35rem;
  font-variant-numeric: tabular-nums;
}

.asset-score {
  font-size: 1.48rem;
  font-weight: 840;
  color: #0f172a;
  line-height: 1;
}

.premium-pill {
  font-size: 0.69rem;
  font-weight: 700;
  color: #475569;
}

.premium-pill.elevated {
  color: #be123c;
}

.asset-bar-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  overflow: hidden;
}

.asset-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: #0284c7;
  transition: width 0.35s ease;
}

.asset-tile.zone-cold .asset-bar-fill {
  background: #059669;
}

.asset-tile.zone-warm .asset-bar-fill {
  background: #d97706;
}

.asset-tile.zone-hot .asset-bar-fill {
  background: #e11d48;
}

.asset-drivers {
  display: flex;
  flex-wrap: wrap;
  gap: 0.28rem;
}

.driver-chip {
  font-size: 0.67rem;
  color: #475569;
  background: #f1f5f9;
  padding: 0.12rem 0.4rem;
  border-radius: 5px;
  font-variant-numeric: tabular-nums;
}

/* ── Lower Split ── */
.xhs-lower-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.42fr) minmax(320px, 1fr);
  gap: 1rem;
  align-items: start;
}

.lower-left-col {
  display: grid;
  gap: 1rem;
}

.chart-card,
.topics-card,
.checkin-card {
  display: grid;
  gap: 0.85rem;
}

.xhs-trend-chart {
  width: 100%;
  height: 295px;
}

.topics-list {
  display: grid;
  gap: 0.42rem;
}

.topic-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.46rem 0.65rem;
  border-radius: 9px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.05);
  font-size: 0.77rem;
}

.topic-rank {
  font-weight: 800;
  color: #64748b;
  font-variant-numeric: tabular-nums;
  min-width: 24px;
}

.topic-platform {
  flex: none;
  padding: 0.08rem 0.38rem;
  border-radius: 5px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #475569;
  font-size: 0.68rem;
  font-weight: 650;
}

.topic-title {
  flex: 1 1 auto;
  min-width: 0;
  color: #0f172a;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.topic-asset {
  flex: none;
  font-size: 0.68rem;
  color: #64748b;
}

.topic-polarity {
  flex: none;
  font-size: 0.67rem;
  font-weight: 700;
  padding: 0.08rem 0.4rem;
  border-radius: 999px;
}

.topic-polarity.pol-euphoria {
  background: #fff1f2;
  color: #be123c;
}

.topic-polarity.pol-neutral {
  background: #f1f5f9;
  color: #475569;
}

.topic-polarity.pol-panic {
  background: #ecfdf5;
  color: #047857;
}

.topics-calm {
  padding: 0.85rem 1rem;
  border-radius: 10px;
  background: #f8fafc;
  color: #64748b;
  font-size: 0.78rem;
  line-height: 1.55;
}

/* ── Check-in Form & Slider ── */
.cap-badge {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 0.69rem;
  font-weight: 650;
}

.checkin-form {
  display: grid;
  gap: 0.82rem;
  padding-bottom: 0.9rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.form-block {
  display: grid;
  gap: 0.4rem;
}

.block-label {
  font-size: 0.75rem;
  font-weight: 700;
  color: #334155;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.asset-ctx-hint {
  font-style: normal;
  font-size: 0.69rem;
  font-weight: 600;
  color: #64748b;
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 0.34rem;
}

.choice-chip,
.tag-chip {
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.choice-chip:hover,
.tag-chip:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.choice-chip.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.tag-chip.active {
  background: #fff1f2;
  border-color: #fda4af;
  color: #be123c;
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
}

.heat-readout {
  font-size: 0.73rem;
  font-weight: 750;
  padding: 0.14rem 0.52rem;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.heat-readout.lvl-1,
.tl-heat.lvl-1 {
  background: #ecfdf5;
  color: #047857;
}

.heat-readout.lvl-2,
.tl-heat.lvl-2 {
  background: #f0f9ff;
  color: #0369a1;
}

.heat-readout.lvl-3,
.tl-heat.lvl-3 {
  background: #f1f5f9;
  color: #334155;
}

.heat-readout.lvl-4,
.tl-heat.lvl-4 {
  background: #fffbeb;
  color: #b45309;
}

.heat-readout.lvl-5,
.tl-heat.lvl-5 {
  background: #fff1f2;
  color: #be123c;
}

/* Native <input type="range"> per Modern Web Guidance */
input[type='range'].heat-slider {
  --slider-track-size: 0.42rem;
  --slider-thumb-size: 1.08rem;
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
  block-size: 1.9rem;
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

.heat-scale-marks {
  display: flex;
  justify-content: space-between;
  gap: 0.2rem;
  flex-wrap: wrap;
}

.scale-mark-btn {
  border: 0;
  background: transparent;
  padding: 0.12rem 0.25rem;
  border-radius: 5px;
  font-size: 0.66rem;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}

.scale-mark-btn.active {
  color: #0f172a;
  font-weight: 750;
  background: #f1f5f9;
}

.obs-textarea {
  width: 100%;
  box-sizing: border-box;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  padding: 0.55rem 0.72rem;
  font-size: 0.8rem;
  line-height: 1.45;
  color: #0f172a;
  resize: vertical;
  font-family: inherit;
}

.obs-textarea:focus {
  outline: none;
  border-color: #2563eb;
  background: #ffffff;
}

.submit-checkin-btn,
.login-checkin-btn,
.studio-btn {
  width: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.38rem;
  padding: 0.58rem 0.9rem;
  border-radius: 10px;
  border: 0;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.81rem;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.12s ease;
}

.submit-checkin-btn:hover:not(:disabled),
.login-checkin-btn:hover,
.studio-btn:hover {
  opacity: 0.92;
}

.submit-checkin-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.login-checkin-btn {
  background: #f1f5f9;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.12);
}

/* ── Check-in Timeline ── */
.checkin-timeline {
  display: grid;
  gap: 0.65rem;
}

.timeline-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.77rem;
  font-weight: 750;
  color: #0f172a;
}

.timeline-head small {
  color: #94a3b8;
  font-weight: 600;
}

.timeline-list {
  display: grid;
  gap: 0.55rem;
  max-height: 310px;
  overflow-y: auto;
  padding-right: 0.15rem;
}

.timeline-item {
  padding: 0.65rem 0.78rem;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
  display: grid;
  gap: 0.35rem;
}

.tl-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.35rem;
}

.tl-meta {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.tl-date {
  font-size: 0.69rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.tl-asset {
  font-size: 0.68rem;
  font-weight: 700;
  color: #0f172a;
  background: #ffffff;
  padding: 0.06rem 0.38rem;
  border-radius: 5px;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.tl-heat {
  font-size: 0.67rem;
  font-weight: 750;
  padding: 0.06rem 0.42rem;
  border-radius: 999px;
}

.tl-delete-btn {
  border: 0;
  background: transparent;
  color: #94a3b8;
  padding: 0.2rem;
  border-radius: 6px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.14s ease, color 0.14s ease, background 0.14s ease;
}

.timeline-item:hover .tl-delete-btn,
.timeline-item:focus-within .tl-delete-btn {
  opacity: 1;
}

.tl-delete-btn:hover {
  color: #e11d48;
  background: #fff1f2;
}

@media (hover: none) {
  .tl-delete-btn {
    opacity: 0.8;
  }
}

.tl-obs {
  margin: 0;
  font-size: 0.78rem;
  line-height: 1.48;
  color: #1e293b;
}

.tl-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.tl-tags {
  display: flex;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.tl-tag {
  font-size: 0.65rem;
  color: #64748b;
  background: #ffffff;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
}

.tl-obj {
  font-size: 0.67rem;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.timeline-empty {
  padding: 0.85rem;
  border-radius: 10px;
  background: #f8fafc;
  color: #64748b;
  font-size: 0.76rem;
  line-height: 1.55;
}

/* ── Focus, Skeleton & Error ── */
.icon-action-btn:focus-visible,
.swcs-jump-btn:focus-visible,
.asset-tile:focus-visible,
.choice-chip:focus-visible,
.tag-chip:focus-visible,
.scale-mark-btn:focus-visible,
.submit-checkin-btn:focus-visible,
.login-checkin-btn:focus-visible,
.tl-delete-btn:focus-visible,
input[type='range'].heat-slider:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.xhs-skeleton-grid {
  display: grid;
  gap: 1rem;
}

.sk-hero {
  height: 320px;
  background: linear-gradient(90deg, #f8fafc 25%, #f1f5f9 50%, #f8fafc 75%);
  background-size: 200% 100%;
  animation: shimmer 1.3s infinite;
}

.sk-matrix {
  height: 170px;
  background: linear-gradient(90deg, #f8fafc 25%, #f1f5f9 50%, #f8fafc 75%);
  background-size: 200% 100%;
  animation: shimmer 1.3s infinite;
}

@keyframes shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.xhs-error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  padding: 2.2rem 1rem;
  color: #b45309;
  text-align: center;
}

.xhs-error-state .studio-btn {
  width: auto;
}

/* ── Container Queries ── */
@container xhs-panel (inline-size < 1020px) {
  .asset-matrix {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .xhs-lower-grid {
    grid-template-columns: 1fr;
  }
}

@container xhs-panel (inline-size < 840px) {
  .xhs-hero-grid {
    grid-template-columns: 1fr;
  }
}

@container xhs-panel (inline-size < 620px) {
  .dimensions-grid {
    grid-template-columns: 1fr;
  }
  .asset-matrix {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container xhs-panel (inline-size < 540px) {
  .xhs-card {
    padding: 0.95rem 0.9rem;
    border-radius: 14px;
  }
  .xhs-trend-chart {
    height: 220px;
  }
  .topic-row {
    flex-wrap: wrap;
    row-gap: 0.3rem;
    padding: 0.55rem 0.65rem;
  }
  .topic-title {
    flex: 1 1 100%;
    order: 10;
    white-space: normal;
    line-height: 1.45;
  }
  .swcs-jump-btn {
    width: 100%;
    justify-content: center;
  }
}

@container xhs-panel (inline-size < 430px) {
  .asset-matrix {
    grid-template-columns: 1fr;
  }
  .gauge-svg {
    max-width: 215px;
  }
  .gauge-readout {
    margin-top: -46px;
  }
  .gauge-score {
    font-size: 2rem;
  }
  .choice-chip,
  .tag-chip {
    padding: 0.34rem 0.68rem;
  }
}

@media (max-width: 640px) {
  .obs-textarea {
    font-size: 16px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .gauge-active-arc,
  .gauge-pointer-halo,
  .asset-tile,
  .asset-bar-fill,
  .icon-action-btn,
  .swcs-jump-btn,
  .tl-delete-btn,
  progress.dim-progress::-webkit-progress-value {
    transition: none;
  }
  .spinning,
  .sk-hero,
  .sk-matrix {
    animation: none;
  }
}
</style>
