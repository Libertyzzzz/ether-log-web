<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlertTriangle, ChevronDown, ChevronUp, Globe2, RefreshCw } from 'lucide-vue-next'
import type {
  IndexCardSnapshot,
  MarketCode,
  MarketOverviewResponse,
  OverviewRange,
} from '../../api'

const props = defineProps<{
  selectedSymbol: string
  overview: MarketOverviewResponse | null
  loading: boolean
  range: OverviewRange
  errorMessage: string | null
  refreshingSymbols?: Record<string, boolean>
  autoRefresh?: boolean
  autoRefreshActive?: boolean
}>()

const emit = defineEmits<{
  select: [symbol: string]
  changeRange: [range: OverviewRange]
  refresh: []
  refreshCard: [symbol: string]
  toggleAutoRefresh: []
}>()

type MarketFilter = 'ALL' | MarketCode
const marketFilter = ref<MarketFilter>('ALL')
const isCollapsed = ref(false)

const filterTabs: Array<{ key: MarketFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'CN', label: 'A-Shares' },
  { key: 'HK', label: 'HK Tech' },
  { key: 'US', label: 'US Equities' },
  { key: 'VN', label: 'Vietnam' },
  { key: 'GOLD', label: 'Gold' },
  { key: 'CRYPTO', label: 'Bitcoin' },
  { key: 'MACRO', label: 'Rates & Macro' },
]

const rangeTabs: Array<{ key: OverviewRange; label: string }> = [
  { key: '1d', label: 'Intraday' },
  { key: '1m', label: '1M' },
  { key: '1y', label: '1Y' },
]

const SVG_W = 260
const SVG_H = 108
const PAD_TOP = 6
const PAD_BOTTOM = 6

const marketLabels: Record<MarketCode, string> = {
  CN: 'CN',
  HK: 'HK Tech',
  US: 'US',
  VN: 'VN',
  GLOBAL: 'Global',
  GOLD: 'Gold',
  CRYPTO: 'Crypto',
  MACRO: 'Macro',
}

const SYMBOL_DISPLAY_NAMES: Record<string, string> = {
  SH000001: 'SSE Composite',
  SZ399006: 'ChiNext',
  SH000300: 'CSI 300',
  SH000688: 'STAR 50',
  CSI930955: 'Dividend Low Vol 100',
  HSTECH: 'Hang Seng Tech',
  IXIC: 'Nasdaq Composite',
  NDX: 'Nasdaq 100',
  SPX: 'S&P 500',
  VNINDEX: 'VN-Index',
  US10Y: 'US 10Y Treasury Yield',
  SHGOLD: 'Shanghai Gold Au99.99',
  XAUUSD: 'Spot Gold XAU/USD',
  BTCUSD: 'Bitcoin CME',
  FNG: 'Fear & Greed Index',
  VIX: 'VIX Volatility Index',
  SH000905: 'CSI 500',
}

const UNIT_DISPLAY_MAP: Record<string, string> = {
  '元/克': 'CNY/g',
  '美元/盎司': 'USD/oz',
  '美元': 'USD',
}

const SESSION_LABEL_MAP: Record<string, string> = {
  '近30日': '30D',
  '中性 50': 'Neutral 50',
  '最新': 'Latest',
}

const STATUS_LABEL_MAP: Record<string, string> = {
  '交易中': 'Live',
  '盘中': 'Live',
  '休市': 'Closed',
  '已收盘': 'Closed',
  '收盘': 'Closed',
  '未开盘': 'Pre-Market',
  '盘前': 'Pre-Market',
  '盘后': 'After-Hours',
  '午间休市': 'Midday Break',
}

function getDisplayName(item: IndexCardSnapshot): string {
  return SYMBOL_DISPLAY_NAMES[item.symbol] || item.name
}

function getDisplayUnit(unit?: string | null): string {
  if (!unit) return ''
  return UNIT_DISPLAY_MAP[unit] || unit
}

function getDisplaySessionLabel(label: string): string {
  return SESSION_LABEL_MAP[label] || label
}

function getDisplayStatusLabel(label?: string | null): string {
  if (!label) return ''
  return STATUS_LABEL_MAP[label] || label
}

const filteredIndices = computed<IndexCardSnapshot[]>(() => {
  const list = props.overview?.indices ?? []
  if (marketFilter.value === 'ALL') return list
  return list.filter(item => item.market === marketFilter.value)
})

const unavailableList = computed(() => {
  const list = props.overview?.indices ?? []
  return list.filter(item => !item.available)
})

function formatNum(val?: number | null): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatPriceWithUnit(item: IndexCardSnapshot): string {
  const base = formatNum(item.price)
  if (base === '—') return base
  if (item.unit === '%' || item.unit === '/100') {
    return `${base}${item.unit}`
  }
  return base
}

function getToneClass(change?: number | null): string {
  if (change === null || change === undefined || change === 0) return 'tone-flat'
  return change > 0 ? 'tone-up' : 'tone-down'
}

function getStrokeColor(item: IndexCardSnapshot): string {
  if (item.change === null || item.change === undefined || item.change === 0) {
    return '#2563eb'
  }
  return item.change > 0 ? '#dc2626' : '#16a34a'
}

function getArrow(change?: number | null): string {
  if (change === null || change === undefined || change === 0) return ''
  return change > 0 ? '▲' : '▼'
}

function formatSigned(val?: number | null, suffix = ''): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val > 0 ? '+' : ''
  return `${sign}${val.toFixed(2)}${suffix}`
}

interface ChartGeometry {
  minY: number
  maxY: number
  midLabel: number
  prevY: number
  pricePoints: string
  avgPoints: string
  areaPoints: string
  gradId: string
  strokeColor: string
}

function buildChartGeometry(item: IndexCardSnapshot): ChartGeometry | null {
  const pts = item.points || []
  if (!item.available || pts.length < 2) return null

  const allValues: number[] = []
  for (const pt of pts) {
    allValues.push(pt.price)
    if (pt.avg !== null && pt.avg !== undefined) {
      allValues.push(pt.avg)
    }
  }
  const prev = item.prevClose ?? pts[0].price
  allValues.push(prev)

  let rawMin: number
  let rawMax: number
  let baseLineVal: number

  if (item.fixedRange && item.fixedRange.length === 2) {
    rawMin = item.fixedRange[0]
    rawMax = item.fixedRange[1]
    baseLineVal = (rawMin + rawMax) / 2
  } else {
    rawMin = Math.min(...allValues)
    rawMax = Math.max(...allValues)
    baseLineVal = prev

    if (props.range === '1d') {
      const halfSpan = Math.max(Math.abs(rawMax - prev), Math.abs(prev - rawMin), prev * 0.002) * 1.12
      rawMin = prev - halfSpan
      rawMax = prev + halfSpan
    } else {
      const pad = Math.max((rawMax - rawMin) * 0.1, prev * 0.005)
      rawMin -= pad
      rawMax += pad
    }
  }

  const span = Math.max(rawMax - rawMin, 1e-6)
  const plotH = SVG_H - PAD_TOP - PAD_BOTTOM
  const toY = (val: number) => PAD_TOP + ((rawMax - val) / span) * plotH
  const toX = (idx: number) => (pts.length === 1 ? SVG_W / 2 : (idx / (pts.length - 1)) * SVG_W)

  const priceCoords = pts.map((pt, idx) => `${toX(idx).toFixed(1)},${toY(pt.price).toFixed(1)}`)
  const avgCoords = pts
    .map((pt, idx) => {
      if (pt.avg === null || pt.avg === undefined) return null
      return `${toX(idx).toFixed(1)},${toY(pt.avg).toFixed(1)}`
    })
    .filter((v): v is string => v !== null)

  const areaCoords = [
    `0,${SVG_H}`,
    ...priceCoords,
    `${SVG_W},${SVG_H}`,
  ]

  return {
    minY: rawMin,
    maxY: rawMax,
    midLabel: baseLineVal,
    prevY: toY(baseLineVal),
    pricePoints: priceCoords.join(' '),
    avgPoints: avgCoords.join(' '),
    areaPoints: areaCoords.join(' '),
    gradId: `spark-grad-${item.symbol}`,
    strokeColor: getStrokeColor(item),
  }
}

const chartGeometryMap = computed<Record<string, ChartGeometry | null>>(() => {
  const map: Record<string, ChartGeometry | null> = {}
  for (const item of filteredIndices.value) {
    map[item.symbol] = buildChartGeometry(item)
  }
  return map
})

function onRangeKeydown(event: KeyboardEvent, currentIdx: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const dir = event.key === 'ArrowRight' ? 1 : -1
  const nextIdx = (currentIdx + dir + rangeTabs.length) % rangeTabs.length
  emit('changeRange', rangeTabs[nextIdx].key)
}
</script>

<template>
  <section class="market-grid-section" aria-label="Global Market Overview">
    <div class="market-grid-header">
      <div class="market-title-row">
        <Globe2 :size="17" class="title-icon" />
        <h2>Global Market Overview</h2>
        <span v-if="overview?.updatedAt" class="updated-badge">
          {{ overview.updatedAt }}
        </span>
      </div>

      <div class="market-controls">
        <div class="filter-pills" role="group" aria-label="Market filter">
          <button
            v-for="tab in filterTabs"
            :key="tab.key"
            type="button"
            class="pill-btn"
            :aria-pressed="marketFilter === tab.key"
            :class="{ active: marketFilter === tab.key }"
            @click="marketFilter = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="range-pills" role="tablist" aria-label="Market range">
          <button
            v-for="(r, idx) in rangeTabs"
            :key="r.key"
            type="button"
            role="tab"
            :aria-selected="range === r.key"
            :tabindex="range === r.key ? 0 : -1"
            class="pill-btn"
            :class="{ active: range === r.key }"
            @click="emit('changeRange', r.key)"
            @keydown="onRangeKeydown($event, idx)"
          >
            {{ r.label }}
          </button>
        </div>

        <div class="action-cluster">
          <button
            type="button"
            class="icon-pill-btn live-toggle-btn"
            :class="{
              armed: Boolean(autoRefresh),
              live: Boolean(autoRefresh && range === '1d'),
            }"
            :aria-pressed="Boolean(autoRefresh)"
            :title="
              autoRefresh
                ? range === '1d'
                  ? '60s live auto-refresh enabled while tab is visible (Intraday only)'
                  : '60s auto-refresh armed (resumes automatically when switched to Intraday)'
                : 'Enable 60s foreground intraday auto-refresh'
            "
            @click="emit('toggleAutoRefresh')"
          >
            <span class="live-dot" :class="{ pulsing: Boolean(autoRefreshActive) }" aria-hidden="true"></span>
            <span>{{ autoRefresh ? (range === '1d' ? '60s Live' : '60s Armed') : 'Auto' }}</span>
          </button>

          <button
            type="button"
            class="icon-pill-btn"
            :disabled="loading"
            title="Refresh market quotes"
            aria-label="Refresh market quotes"
            @click="emit('refresh')"
          >
            <RefreshCw :size="14" :class="{ spinning: loading }" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            class="icon-pill-btn"
            :aria-expanded="!isCollapsed"
            @click="isCollapsed = !isCollapsed"
          >
            <ChevronDown v-if="isCollapsed" :size="14" />
            <ChevronUp v-else :size="14" />
            <span>{{ isCollapsed ? 'Expand' : 'Collapse' }}</span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="errorMessage" class="market-alert" role="alert">
      <AlertTriangle :size="16" />
      <span>{{ errorMessage }}</span>
    </div>

    <div v-else-if="unavailableList.length" class="market-alert" role="status">
      <AlertTriangle :size="16" />
      <span>
        Temporarily unavailable:
        <strong>{{ unavailableList.map(i => `${getDisplayName(i)} (${i.symbol})`).join(', ') }}</strong>
      </span>
    </div>

    <!-- 收起模式：紧凑单行实时行情条 -->
    <div v-if="isCollapsed" class="ticker-strip" role="list" aria-label="Quick instrument switcher">
      <button
        v-for="item in filteredIndices"
        :key="item.symbol"
        type="button"
        class="ticker-chip"
        :class="{ active: item.symbol === selectedSymbol, unavailable: !item.available }"
        @click="emit('select', item.symbol)"
      >
        <span class="tc-name">{{ getDisplayName(item) }}</span>
        <strong v-if="item.available" class="tc-price">{{ formatPriceWithUnit(item) }}</strong>
        <span v-if="item.available" class="tc-pct" :class="getToneClass(item.change)">
          {{ formatSigned(item.changePct, '%') }}
        </span>
        <span v-else class="tc-pct tone-flat">N/A</span>
      </button>
    </div>

    <!-- 展开模式：网格卡片 -->
    <template v-else>
      <div v-if="loading && !overview" class="cards-grid">
        <div v-for="n in 8" :key="n" class="index-card skeleton-card">
          <div class="sk-line sk-title"></div>
          <div class="sk-box"></div>
          <div class="sk-line sk-foot"></div>
        </div>
      </div>

      <div v-else class="cards-grid">
        <article
          v-for="item in filteredIndices"
          :key="item.symbol"
          role="button"
          tabindex="0"
          class="index-card"
          :class="{
            active: item.symbol === selectedSymbol,
            unavailable: !item.available,
            'is-refreshing': Boolean(refreshingSymbols?.[item.symbol]),
          }"
          @click="emit('select', item.symbol)"
          @keydown.enter.prevent="emit('select', item.symbol)"
          @keydown.space.prevent="emit('select', item.symbol)"
        >
          <div class="card-head">
            <div class="card-name-wrap">
              <strong class="card-name">{{ getDisplayName(item) }}</strong>
              <span class="market-tag">{{ marketLabels[item.market] }}</span>
              <span v-if="item.statusLabel" class="status-tag">{{ getDisplayStatusLabel(item.statusLabel) }}</span>
            </div>
            <div v-if="item.available" class="card-quote" :class="getToneClass(item.change)">
              <span class="quote-price">{{ formatPriceWithUnit(item) }}</span>
              <span class="quote-delta">
                {{ getArrow(item.change) }}{{ formatSigned(item.change) }}
                ({{ formatSigned(item.changePct, '%') }})
              </span>
            </div>
            <div v-else class="card-quote tone-flat">
              <span class="quote-unavailable">No Data</span>
            </div>
          </div>

          <div v-if="item.available" class="spark-stage">
            <template v-if="chartGeometryMap[item.symbol]">
              <svg
                class="spark-svg"
                :viewBox="`0 0 ${SVG_W} ${SVG_H}`"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient :id="chartGeometryMap[item.symbol]!.gradId" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" :stop-color="chartGeometryMap[item.symbol]!.strokeColor" stop-opacity="0.16" />
                    <stop offset="100%" :stop-color="chartGeometryMap[item.symbol]!.strokeColor" stop-opacity="0.01" />
                  </linearGradient>
                </defs>
                <line
                  x1="0"
                  :y1="chartGeometryMap[item.symbol]!.prevY"
                  :x2="SVG_W"
                  :y2="chartGeometryMap[item.symbol]!.prevY"
                  stroke="#cbd5e1"
                  stroke-width="1"
                  stroke-dasharray="3 3"
                  vector-effect="non-scaling-stroke"
                />
                <line
                  :x1="SVG_W / 2"
                  y1="0"
                  :x2="SVG_W / 2"
                  :y2="SVG_H"
                  stroke="#e2e8f0"
                  stroke-width="1"
                  stroke-dasharray="3 3"
                  vector-effect="non-scaling-stroke"
                />
                <polygon
                  :points="chartGeometryMap[item.symbol]!.areaPoints"
                  :fill="`url(#${chartGeometryMap[item.symbol]!.gradId})`"
                />
                <polyline
                  v-if="chartGeometryMap[item.symbol]!.avgPoints"
                  :points="chartGeometryMap[item.symbol]!.avgPoints"
                  fill="none"
                  stroke="#eab308"
                  stroke-width="1.2"
                  vector-effect="non-scaling-stroke"
                />
                <polyline
                  :points="chartGeometryMap[item.symbol]!.pricePoints"
                  fill="none"
                  :stroke="chartGeometryMap[item.symbol]!.strokeColor"
                  stroke-width="1.65"
                  vector-effect="non-scaling-stroke"
                />
              </svg>

              <div class="axis-y-labels" aria-hidden="true">
                <span class="y-top">{{ formatNum(chartGeometryMap[item.symbol]!.maxY) }}</span>
                <span class="y-mid">{{ formatNum(chartGeometryMap[item.symbol]!.midLabel) }}</span>
                <span class="y-bot">{{ formatNum(chartGeometryMap[item.symbol]!.minY) }}</span>
              </div>
            </template>
          </div>

          <div v-else class="spark-empty">
            <AlertTriangle :size="18" />
            <span>{{ item.error || 'No public market feed available' }}</span>
          </div>

          <div v-if="item.available" class="axis-x-labels">
            <span v-for="(lbl, idx) in item.sessionLabels" :key="idx">{{ getDisplaySessionLabel(lbl) }}</span>
          </div>

          <div class="card-foot">
            <template v-if="item.available">
              <span>H {{ formatNum(item.high) }}</span>
              <span>L {{ formatNum(item.low) }}</span>
              <span v-if="item.unit && item.unit !== '%' && item.unit !== '/100'">{{ getDisplayUnit(item.unit) }}</span>
              <span v-else>Amp {{ item.amplitude?.toFixed(2) ?? '0.00' }}%</span>
            </template>
            <template v-else>
              <span>{{ item.symbol }} · Unavailable</span>
            </template>

            <div class="foot-right">
              <span v-if="item.available" class="foot-source">{{ item.tradeDate?.slice(5) }} · {{ item.source }}</span>
              <button
                type="button"
                class="card-refresh-btn"
                :disabled="Boolean(refreshingSymbols?.[item.symbol])"
                :title="`Refresh ${getDisplayName(item)} quote`"
                :aria-label="`Refresh ${getDisplayName(item)} quote`"
                @click.stop="emit('refreshCard', item.symbol)"
                @keydown.enter.stop
                @keydown.space.stop
              >
                <RefreshCw :size="11" :class="{ spinning: Boolean(refreshingSymbols?.[item.symbol]) }" />
                <span>{{ refreshingSymbols?.[item.symbol] ? 'Syncing' : 'Refresh' }}</span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </template>
  </section>
</template>

<style scoped>
.market-grid-section {
  container: market-grid / inline-size;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  padding: 1.15rem 1.25rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  max-width: 100%;
  gap: 0.9rem;
}

.market-grid-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.market-title-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.title-icon {
  color: #0f172a;
}

.market-title-row h2 {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 750;
  color: #0f172a;
}

.updated-badge {
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 0.7rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.market-controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  min-inline-size: 0;
}

.filter-pills,
.range-pills {
  display: inline-flex;
  padding: 0.18rem;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  gap: 0.12rem;
  max-inline-size: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}

.filter-pills::-webkit-scrollbar,
.range-pills::-webkit-scrollbar,
.ticker-strip::-webkit-scrollbar {
  display: none;
}

.pill-btn {
  flex: none;
  border: 0;
  background: transparent;
  color: #475569;
  padding: 0.3rem 0.68rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease;
}

.pill-btn:hover {
  color: #0f172a;
}

.pill-btn.active {
  background: #0f172a;
  color: #ffffff;
}

.action-cluster {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.icon-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.36rem 0.72rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.icon-pill-btn:hover:not(:disabled) {
  border-color: #0f172a;
  background: #f8fafc;
}

.icon-pill-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.pill-btn:focus-visible,
.icon-pill-btn:focus-visible,
.ticker-chip:focus-visible,
.index-card:focus-visible,
.card-refresh-btn:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.live-toggle-btn {
  gap: 0.36rem;
}

.live-toggle-btn.armed {
  border-color: rgba(245, 158, 11, 0.38);
  background: #fffbeb;
  color: #b45309;
}

.live-toggle-btn.armed.live {
  border-color: rgba(16, 185, 129, 0.38);
  background: #ecfdf5;
  color: #047857;
}

.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #94a3b8;
  flex: none;
}

.live-toggle-btn.armed .live-dot {
  background: #f59e0b;
}

.live-toggle-btn.armed.live .live-dot {
  background: #10b981;
}

.live-dot.pulsing {
  animation: livePulse 2.2s ease-in-out infinite;
}

@keyframes livePulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.45);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0);
  }
}

.spinning {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.market-alert {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.9rem;
  border-radius: 10px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 0.78rem;
  line-height: 1.45;
}

.ticker-strip {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding: 0.15rem 0.1rem;
  scrollbar-width: none;
}

.ticker-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.42rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #0f172a;
  font-size: 0.76rem;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.ticker-chip:hover {
  border-color: #0f172a;
}

.ticker-chip.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.ticker-chip.active .tc-pct.tone-up {
  color: #fca5a5;
}

.ticker-chip.active .tc-pct.tone-down {
  color: #86efac;
}

.ticker-chip.active .tc-pct.tone-flat {
  color: #cbd5e1;
}

.tc-name {
  font-weight: 700;
}

.tc-price {
  font-weight: 700;
}

.tc-pct {
  font-weight: 700;
  font-size: 0.72rem;
}

.cards-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.85rem;
}

.index-card {
  text-align: left;
  padding: 0;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  overflow: hidden;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  transition: border-color 0.18s ease, box-shadow 0.18s ease, transform 0.15s ease;
}

.index-card:hover {
  border-color: #2563eb;
  box-shadow: 0 8px 20px -10px rgba(37, 99, 235, 0.25);
  transform: translateY(-1px);
}

.index-card.active {
  border-color: #0f172a;
  box-shadow: 0 0 0 2px rgba(15, 23, 42, 0.14);
}

.index-card.unavailable {
  background: #fafafa;
  border-style: dashed;
}

.card-head {
  padding: 0.65rem 0.75rem 0.38rem;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.35rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.05);
}

.card-name-wrap {
  display: flex;
  align-items: center;
  gap: 0.28rem;
  min-width: 0;
  flex-wrap: wrap;
}

.card-name {
  font-size: 0.81rem;
  font-weight: 750;
  color: #0f172a;
  white-space: nowrap;
}

.market-tag {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 0.08rem 0.32rem;
  border-radius: 4px;
  background: #f1f5f9;
  color: #475569;
  white-space: nowrap;
}

.status-tag {
  font-size: 0.62rem;
  font-weight: 700;
  padding: 0.08rem 0.32rem;
  border-radius: 4px;
  background: #fef3c7;
  color: #92400e;
  white-space: nowrap;
}

.card-quote {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.08rem;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.quote-price {
  font-size: 0.86rem;
  font-weight: 800;
  line-height: 1.1;
}

.quote-delta {
  font-size: 0.67rem;
  font-weight: 700;
  white-space: nowrap;
}

.quote-unavailable {
  font-size: 0.72rem;
  font-weight: 700;
  color: #b45309;
}

.tone-up {
  color: #dc2626;
}

.tone-down {
  color: #16a34a;
}

.tone-flat {
  color: #64748b;
}

.spark-stage {
  position: relative;
  height: 108px;
  background: #ffffff;
}

.spark-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.axis-y-labels {
  position: absolute;
  inset: 4px auto 4px 6px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  pointer-events: none;
  font-size: 0.63rem;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 3px #ffffff, 0 0 3px #ffffff;
}

.y-top {
  color: #dc2626;
}

.y-mid {
  color: #475569;
}

.y-bot {
  color: #16a34a;
}

.axis-x-labels {
  display: flex;
  justify-content: space-between;
  padding: 0.18rem 0.6rem 0.3rem;
  font-size: 0.64rem;
  font-weight: 600;
  color: #64748b;
  border-top: 1px solid rgba(15, 23, 42, 0.05);
}

.spark-empty {
  height: 126px;
  padding: 0.85rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  text-align: center;
  color: #b45309;
  font-size: 0.74rem;
  line-height: 1.4;
}

.card-foot {
  margin-top: auto;
  padding: 0.36rem 0.65rem;
  background: #f8fafc;
  border-top: 1px solid rgba(15, 23, 42, 0.05);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.66rem;
  font-weight: 600;
  color: #475569;
  font-variant-numeric: tabular-nums;
  flex-wrap: wrap;
}

.foot-right {
  position: relative;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 20px;
  min-width: 54px;
}

.foot-source {
  color: #94a3b8;
  transition: opacity 0.16s ease;
}

.card-refresh-btn {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%) scale(0.94);
  opacity: 0;
  pointer-events: none;
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.14rem 0.44rem;
  border-radius: 999px;
  border: 1px solid rgba(37, 99, 235, 0.25);
  background: #ffffff;
  color: #1d4ed8;
  font-size: 0.64rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  transition: opacity 0.16s ease, transform 0.16s ease, border-color 0.15s ease, background 0.15s ease;
}

.card-refresh-btn:hover:not(:disabled) {
  background: #eff6ff;
  border-color: #2563eb;
}

.card-refresh-btn:disabled {
  opacity: 0.72;
  cursor: not-allowed;
}

.index-card:hover .foot-source,
.index-card:focus-within .foot-source,
.index-card.is-refreshing .foot-source {
  opacity: 0;
}

.index-card:hover .card-refresh-btn,
.index-card:focus-within .card-refresh-btn,
.index-card.is-refreshing .card-refresh-btn {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(-50%) scale(1);
}

.index-card.unavailable .card-refresh-btn {
  position: static;
  transform: none;
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .foot-right {
    gap: 0.35rem;
  }
  .card-refresh-btn {
    position: static;
    transform: none;
    opacity: 0.88;
    pointer-events: auto;
  }
  .index-card:hover .foot-source,
  .index-card:focus-within .foot-source,
  .index-card.is-refreshing .foot-source {
    opacity: 1;
  }
}

/* Skeleton */
.skeleton-card {
  padding: 0.75rem;
  gap: 0.6rem;
  cursor: default;
}

.sk-line,
.sk-box {
  border-radius: 6px;
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%;
  animation: shimmer 1.3s infinite;
}

.sk-title {
  height: 18px;
  width: 75%;
}

.sk-box {
  height: 108px;
  width: 100%;
}

.sk-foot {
  height: 14px;
  width: 90%;
}

@keyframes shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

@container market-grid (inline-size < 960px) {
  .cards-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@container market-grid (inline-size < 720px) {
  .cards-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container market-grid (inline-size < 540px) {
  .market-grid-section {
    padding: 0.9rem 0.85rem;
    border-radius: 14px;
  }
  .market-controls {
    width: 100%;
  }
  .action-cluster {
    flex-wrap: wrap;
  }
  .spark-stage {
    height: 92px;
  }
  .card-head {
    padding: 0.58rem 0.68rem 0.34rem;
  }
}

@container market-grid (inline-size < 460px) {
  .cards-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .market-grid-section {
    padding: 0.9rem 0.85rem;
    border-radius: 14px;
  }

  .market-grid-header,
  .market-controls {
    width: 100%;
    min-width: 0;
    max-width: 100%;
  }

  .filter-pills {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    padding-right: 1.4rem;
    -webkit-mask-image: linear-gradient(90deg, #000 88%, transparent 100%);
    mask-image: linear-gradient(90deg, #000 88%, transparent 100%);
  }

  .cards-grid {
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }

  .card-refresh-btn {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .index-card,
  .pill-btn,
  .icon-pill-btn,
  .foot-source,
  .card-refresh-btn {
    transition: none;
  }
  .spinning,
  .live-dot.pulsing,
  .sk-line,
  .sk-box {
    animation: none;
  }
}
</style>
