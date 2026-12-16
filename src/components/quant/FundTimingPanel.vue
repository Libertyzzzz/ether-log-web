<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Info,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-vue-next'
import {
  analyzeFundTiming,
  type FundSignalLevel,
  type FundTimingItem,
  type FundTimingResponse,
  type FundUserOverride,
  type PeakWindowMode,
  type TimingThresholdMode,
  type VolatilityTier,
} from '../../api'
import { toast } from '../../utils/toast'

const STORAGE_KEY = 'quant_fund_timing_prefs_v1'

const emit = defineEmits<{
  openKline: [symbol: string]
}>()

const loading = ref(true)
const refreshing = ref(false)
const errorMessage = ref<string | null>(null)
const data = ref<FundTimingResponse | null>(null)

const mode = ref<TimingThresholdMode>('adaptive')
const peakWindow = ref<PeakWindowMode>('smart_6_12m')
const sortBy = ref<'category' | 'odds'>('category')
const showAllDiscovery = ref(false)
const overridesMap = ref<Record<string, FundUserOverride>>({})

const infoDialogRef = ref<HTMLDialogElement | null>(null)
const editDialogRef = ref<HTMLDialogElement | null>(null)
const dialogCleanupFns: Array<() => void> = []

const editingFund = ref<FundTimingItem | null>(null)
const editForm = reactive<{
  holdingReturnPct: string
  buyDrawdownPct: string
  targetProfitMinPct: string
  targetProfitMaxPct: string
  maxToleratedDrawdownPct: string
}>({
  holdingReturnPct: '',
  buyDrawdownPct: '',
  targetProfitMinPct: '',
  targetProfitMaxPct: '',
  maxToleratedDrawdownPct: '',
})

const tierLabelMap: Record<VolatilityTier, string> = {
  high: 'High Vol',
  medium: 'Med Vol',
  low: 'Low Vol',
}

const signalLabelMap: Record<FundSignalLevel, string> = {
  strong_buy: 'Strong Buy',
  accumulate: 'Accumulate',
  hold: 'Hold',
  take_profit: 'Take Profit',
  exit_warn: 'Exit Warning',
}

const signalClassMap: Record<FundSignalLevel, string> = {
  strong_buy: 'sig-strong-buy',
  accumulate: 'sig-accumulate',
  hold: 'sig-hold',
  take_profit: 'sig-take-profit',
  exit_warn: 'sig-exit-warn',
}

function loadPrefs() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw)
    if (parsed.mode === 'adaptive' || parsed.mode === 'strict') mode.value = parsed.mode
    if (parsed.peakWindow === 'smart_6_12m' || parsed.peakWindow === '6m' || parsed.peakWindow === '12m') {
      peakWindow.value = parsed.peakWindow
    }
    if (parsed.sortBy === 'category' || parsed.sortBy === 'odds') sortBy.value = parsed.sortBy
    if (parsed.overrides && typeof parsed.overrides === 'object') {
      overridesMap.value = parsed.overrides
    }
  } catch {
    // 忽略本地存储解析异常
  }
}

function savePrefs() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        mode: mode.value,
        peakWindow: peakWindow.value,
        sortBy: sortBy.value,
        overrides: overridesMap.value,
      }),
    )
  } catch {
    // 忽略隐私模式存储限制
  }
}

const displayedFunds = computed<FundTimingItem[]>(() => {
  const list = [...(data.value?.funds ?? [])]
  if (sortBy.value === 'odds') {
    const priority: Record<FundSignalLevel, number> = {
      strong_buy: 5,
      accumulate: 4,
      exit_warn: 3,
      take_profit: 2,
      hold: 1,
    }
    return list.sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1
      const pa = priority[a.signal] || 0
      const pb = priority[b.signal] || 0
      if (pa !== pb) return pb - pa
      return b.oddsScore - a.oddsScore
    })
  }
  return list
})

function buildSparklinePoints(values: number[]): string {
  if (!values || values.length < 2) return ''
  const w = 104
  const h = 30
  const pad = 2
  const minVal = Math.min(...values)
  const maxVal = Math.max(...values)
  const span = maxVal - minVal || 1
  return values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * w
      const y = h - pad - ((val - minVal) / span) * (h - pad * 2)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function getSparkColor(signal: FundSignalLevel): string {
  if (signal === 'strong_buy') return '#059669'
  if (signal === 'accumulate') return '#0d9488'
  if (signal === 'take_profit') return '#d97706'
  if (signal === 'exit_warn') return '#e11d48'
  return '#475569'
}

function formatCompactPrice(val?: number | null): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return val >= 1000
    ? val.toLocaleString('en-US', { maximumFractionDigits: 0 })
    : val.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function hasCustomOverride(fundKey: string): boolean {
  const item = overridesMap.value[fundKey]
  if (!item) return false
  return (
    item.holdingReturnPct != null
    || item.buyDrawdownPct != null
    || item.targetProfitMinPct != null
    || item.targetProfitMaxPct != null
    || item.maxToleratedDrawdownPct != null
  )
}

async function fetchTimingData(force = false) {
  if (force || data.value) {
    refreshing.value = true
  } else {
    loading.value = true
  }
  errorMessage.value = null
  try {
    const overrides = Object.values(overridesMap.value)
    data.value = await analyzeFundTiming({
      mode: mode.value,
      peakWindow: peakWindow.value,
      strictBuyDrawdownPct: 30,
      targetProfitMinPct: 30,
      targetProfitMaxPct: 50,
      maxToleratedDrawdownPct: 30,
      overrides,
      force,
    })
  } catch (err: any) {
    errorMessage.value = err?.message || 'Failed to load off-exchange fund timing analysis'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function changeMode(nextMode: TimingThresholdMode) {
  if (mode.value === nextMode) return
  mode.value = nextMode
  savePrefs()
  void fetchTimingData(false)
}

function changePeakWindow(nextWindow: PeakWindowMode) {
  if (peakWindow.value === nextWindow) return
  peakWindow.value = nextWindow
  savePrefs()
  void fetchTimingData(false)
}

function toggleSort(nextSort: 'category' | 'odds') {
  sortBy.value = nextSort
  savePrefs()
}

function openInfoModal() {
  infoDialogRef.value?.showModal()
}

function closeInfoModal() {
  infoDialogRef.value?.close()
}

function openEditModal(fund: FundTimingItem) {
  editingFund.value = fund
  const existing = overridesMap.value[fund.fundKey]
  editForm.holdingReturnPct = existing?.holdingReturnPct != null ? String(existing.holdingReturnPct) : ''
  editForm.buyDrawdownPct = existing?.buyDrawdownPct != null ? String(existing.buyDrawdownPct) : ''
  editForm.targetProfitMinPct = existing?.targetProfitMinPct != null ? String(existing.targetProfitMinPct) : ''
  editForm.targetProfitMaxPct = existing?.targetProfitMaxPct != null ? String(existing.targetProfitMaxPct) : ''
  editForm.maxToleratedDrawdownPct = existing?.maxToleratedDrawdownPct != null ? String(existing.maxToleratedDrawdownPct) : ''
  editDialogRef.value?.showModal()
}

function closeEditModal() {
  editDialogRef.value?.close()
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

function submitEditModal() {
  if (!editingFund.value) return
  const key = editingFund.value.fundKey
  const nextOverride: FundUserOverride = {
    fundKey: key,
    holdingReturnPct: parseOptionalNumber(editForm.holdingReturnPct),
    buyDrawdownPct: parseOptionalNumber(editForm.buyDrawdownPct),
    targetProfitMinPct: parseOptionalNumber(editForm.targetProfitMinPct),
    targetProfitMaxPct: parseOptionalNumber(editForm.targetProfitMaxPct),
    maxToleratedDrawdownPct: parseOptionalNumber(editForm.maxToleratedDrawdownPct),
  }

  const isEmpty =
    nextOverride.holdingReturnPct === null
    && nextOverride.buyDrawdownPct === null
    && nextOverride.targetProfitMinPct === null
    && nextOverride.targetProfitMaxPct === null
    && nextOverride.maxToleratedDrawdownPct === null

  if (isEmpty) {
    delete overridesMap.value[key]
  } else {
    overridesMap.value[key] = nextOverride
  }

  savePrefs()
  closeEditModal()
  toast(`Updated parameters and position notes for ${editingFund.value.name}`, 'success')
  void fetchTimingData(false)
}

function resetSingleOverride() {
  if (!editingFund.value) return
  const key = editingFund.value.fundKey
  delete overridesMap.value[key]
  savePrefs()
  closeEditModal()
  toast(`Reset default thresholds for ${editingFund.value.name}`, 'info')
  void fetchTimingData(false)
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

onMounted(() => {
  loadPrefs()
  attachDialogLightDismiss(infoDialogRef.value)
  attachDialogLightDismiss(editDialogRef.value)
  void fetchTimingData(false)
})

onUnmounted(() => {
  while (dialogCleanupFns.length) {
    dialogCleanupFns.pop()?.()
  }
})
</script>

<template>
  <section class="fund-timing-cockpit" aria-label="Off-Exchange Fund Odds & Timing Radar">
    <!-- Top Decision Bar -->
    <header class="ft-topbar">
      <div class="ft-topbar-left">
        <div class="ft-title-row">
          <span class="ft-title">
            <Target :size="15" />
            Fund Odds &amp; Timing
          </span>
          <div v-if="data" class="ft-count-pills">
            <span class="count-pill is-buy">Buy {{ data.summary.buyCount }}</span>
            <span class="count-pill is-hold">Hold {{ data.summary.holdCount }}</span>
            <span class="count-pill is-sell">Take Profit / Exit {{ data.summary.takeProfitCount + data.summary.exitWarnCount }}</span>
          </div>
        </div>
        <p v-if="data" class="ft-headline">
          {{ data.summary.headline }}
          <span v-if="data.summary.hottestOpportunity" class="ft-hot-tag">
            · Top Odds: {{ data.summary.hottestOpportunity }}
          </span>
        </p>
      </div>

      <div class="ft-controls">
        <div class="seg-group" role="group" aria-label="Buy threshold mode">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: mode === 'adaptive' }"
            @click="changeMode('adaptive')"
          >
            Vol-Adaptive
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: mode === 'strict' }"
            @click="changeMode('strict')"
          >
            Strict -30%
          </button>
        </div>

        <div class="seg-group" role="group" aria-label="Peak lookback window">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: peakWindow === 'smart_6_12m' }"
            @click="changePeakWindow('smart_6_12m')"
          >
            6–12M Smart
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: peakWindow === '6m' }"
            @click="changePeakWindow('6m')"
          >
            6M
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: peakWindow === '12m' }"
            @click="changePeakWindow('12m')"
          >
            12M
          </button>
        </div>

        <div class="seg-group" role="group" aria-label="Sort order">
          <button
            type="button"
            class="seg-btn"
            :class="{ active: sortBy === 'category' }"
            @click="toggleSort('category')"
          >
            By Holding
          </button>
          <button
            type="button"
            class="seg-btn"
            :class="{ active: sortBy === 'odds' }"
            @click="toggleSort('odds')"
          >
            Top Odds
          </button>
        </div>

        <button
          type="button"
          class="ft-icon-btn"
          title="Timing model and threshold methodology"
          aria-label="View timing model and threshold methodology"
          @click="openInfoModal"
        >
          <Info :size="14" />
        </button>

        <button
          type="button"
          class="ft-icon-btn"
          :disabled="refreshing"
          title="Force refresh all 8 benchmark indices"
          aria-label="Refresh timing analysis"
          @click="fetchTimingData(true)"
        >
          <RefreshCw :size="14" :class="{ spinning: refreshing }" />
        </button>
      </div>
    </header>

    <!-- Loading Skeleton -->
    <div v-if="loading && !data" class="ft-skeleton-grid">
      <div v-for="i in 4" :key="i" class="ft-skeleton-card"></div>
    </div>

    <!-- Error State -->
    <div v-else-if="errorMessage && !data" class="ft-error-box" role="alert">
      <AlertTriangle :size="20" />
      <p>{{ errorMessage }}</p>
      <button type="button" class="ft-retry-btn" @click="fetchTimingData(true)">Recalculate</button>
    </div>

    <!-- Opportunity Radar (Discovery Pool + Policy Catalysts) -->
    <section
      v-if="data?.opportunityRadar"
      class="opp-radar-box"
      aria-label="Daily Opportunity Radar: Extended Watchlist"
    >
      <div class="opp-head">
        <div class="opp-title-group">
          <span class="opp-title">
            <Sparkles :size="14" />
            Opportunity Radar · Beyond Core Holdings
          </span>
          <span class="opp-sub">
            Scanned {{ data.opportunityRadar.allCandidates.length }} tracks · Matched {{ data.opportunityRadar.newsCount }} headlines
            <template v-if="data.opportunityRadar.newsSources.length">
              ({{ data.opportunityRadar.newsSources.join('/') }})
            </template>
            <template v-if="data.opportunityRadar.aiEnhanced"> · AI Policy Synthesis</template>
          </span>
        </div>

        <button
          type="button"
          class="opp-toggle-btn"
          @click="showAllDiscovery = !showAllDiscovery"
        >
          <span>{{ showAllDiscovery ? 'Hide extended tracks' : `View all ${data.opportunityRadar.allCandidates.length} tracks` }}</span>
          <ChevronUp v-if="showAllDiscovery" :size="14" />
          <ChevronDown v-else :size="14" />
        </button>
      </div>

      <div v-if="data.opportunityRadar.topPicks.length > 0" class="opp-picks-grid">
        <article
          v-for="pick in data.opportunityRadar.topPicks"
          :key="pick.fundKey"
          class="opp-pick-card"
        >
          <div class="opp-pick-head">
            <div class="opp-pick-name">
              <h4>{{ pick.name }}</h4>
              <span>{{ pick.benchmarkSymbol }} · {{ pick.category }}</span>
            </div>
            <span class="ft-signal-badge" :class="signalClassMap[pick.signal]">
              {{ signalLabelMap[pick.signal] || pick.signalLabel }}
            </span>
          </div>

          <div class="opp-metrics-line">
            <div>
              <small>Drawdown</small>
              <strong class="is-reach">{{ pick.drawdownFromPeakPct.toFixed(1) }}%</strong>
            </div>
            <div>
              <small>Upside to Peak</small>
              <strong :class="{ 'is-odds-high': pick.upsideToPeakPct >= 30 }">+{{ pick.upsideToPeakPct.toFixed(1) }}%</strong>
            </div>
            <div>
              <small>Max Position</small>
              <strong>≤{{ pick.suggestedMaxPositionPct.toFixed(0) }}%</strong>
            </div>
          </div>

          <div class="opp-policy-strip">
            <span class="policy-pill" :class="`tone-${pick.policyTone}`">{{ pick.policyTag }}</span>
            <span class="opp-hint-text">{{ pick.aiReason || pick.policyHeadlines[0]?.title || pick.actionHint }}</span>
          </div>

          <div class="opp-pick-foot">
            <span class="opp-ref-hint">{{ pick.referenceHint }}</span>
            <button type="button" class="ft-foot-link" @click="emit('openKline', pick.benchmarkSymbol)">
              <span>K-Line</span>
              <ArrowUpRight :size="13" />
            </button>
          </div>
        </article>
      </div>

      <div v-else class="opp-empty-strip">
        {{ data.opportunityRadar.emptyHint || 'No strong odds + stabilization resonance outside your 8 core holdings today.' }}
      </div>

      <!-- Expanded 12-Track Comparison Table -->
      <div v-if="showAllDiscovery" class="opp-table-wrap">
        <table class="opp-table">
          <thead>
            <tr>
              <th>Track</th>
              <th>Signal</th>
              <th>Drawdown</th>
              <th>Upside</th>
              <th>Max Pos</th>
              <th>Catalyst / Policy</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="cand in data.opportunityRadar.allCandidates" :key="cand.fundKey">
              <td>
                <div class="tbl-name">{{ cand.name }}</div>
                <div class="tbl-sub">{{ cand.benchmarkSymbol }} · {{ cand.category }}</div>
              </td>
              <td>
                <span class="ft-signal-badge" :class="signalClassMap[cand.signal]">
                  {{ signalLabelMap[cand.signal] || cand.signalLabel }}
                </span>
              </td>
              <td class="num-cell">{{ cand.available ? `${cand.drawdownFromPeakPct.toFixed(1)}%` : '—' }}</td>
              <td class="num-cell">{{ cand.available ? `+${cand.upsideToPeakPct.toFixed(1)}%` : '—' }}</td>
              <td class="num-cell">{{ cand.available ? `≤${cand.suggestedMaxPositionPct.toFixed(0)}%` : '—' }}</td>
              <td>
                <span class="policy-pill" :class="`tone-${cand.policyTone}`">{{ cand.policyTag }}</span>
                <div v-if="cand.policyHeadlines[0]" class="tbl-news" :title="cand.policyHeadlines[0].title">
                  {{ cand.policyHeadlines[0].title }}
                </div>
              </td>
              <td class="act-cell">
                <button
                  v-if="cand.available"
                  type="button"
                  class="ft-foot-link"
                  @click="emit('openKline', cand.benchmarkSymbol)"
                >
                  K-Line <ArrowUpRight :size="12" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Held 8-Fund Cards Grid -->
    <div v-if="data" class="ft-cards-grid">
      <article
        v-for="fund in displayedFunds"
        :key="fund.fundKey"
        class="ft-card"
        :class="[signalClassMap[fund.signal], { 'is-unavailable': !fund.available }]"
      >
        <div class="ft-card-head">
          <div class="ft-card-title-block">
            <div class="ft-card-title-line">
              <h3>{{ fund.name }}</h3>
              <span class="ft-code-pill">
                {{ fund.referenceFundCode ? `${fund.referenceFundCode} · ${fund.benchmarkSymbol}` : fund.benchmarkSymbol }}
              </span>
              <span class="ft-tier-pill">{{ tierLabelMap[fund.volatilityTier] }}</span>
            </div>
            <p v-if="fund.benchmarkNote" class="ft-sub-meta">{{ fund.benchmarkNote }}</p>
          </div>

          <span class="ft-signal-badge" :class="signalClassMap[fund.signal]">
            {{ signalLabelMap[fund.signal] || fund.signalLabel }}
          </span>
        </div>

        <div v-if="!fund.available" class="ft-card-unavail">
          <AlertTriangle :size="15" />
          <span>{{ fund.error || 'Public quote feed temporarily unavailable' }}</span>
        </div>

        <template v-else>
          <!-- 3-Metric Row -->
          <div class="ft-kpi-row">
            <div class="ft-kpi-box">
              <span class="kpi-label">Drawdown</span>
              <strong
                class="kpi-val"
                :class="{ 'is-reach': Math.abs(fund.drawdownFromPeakPct) >= fund.buyDrawdownThresholdPct }"
              >
                {{ fund.drawdownFromPeakPct.toFixed(1) }}%
              </strong>
              <div class="kpi-progress-track">
                <div
                  class="kpi-progress-fill"
                  :style="{ width: `${Math.min(100, fund.drawdownProgressPct)}%` }"
                ></div>
              </div>
              <span class="kpi-foot">
                Entry -{{ fund.buyDrawdownThresholdPct.toFixed(0) }}% · {{ fund.peakSourceWindow }}
              </span>
            </div>

            <div class="ft-kpi-box">
              <span class="kpi-label">Upside to Peak</span>
              <strong class="kpi-val" :class="{ 'is-odds-high': fund.upsideToPeakPct >= 30 }">
                +{{ fund.upsideToPeakPct.toFixed(1) }}%
              </strong>
              <span class="kpi-foot">
                {{ formatCompactPrice(fund.currentPrice) }} → {{ formatCompactPrice(fund.effectivePeakPrice) }}
              </span>
            </div>

            <div class="ft-kpi-box">
              <span class="kpi-label">Off Trough</span>
              <strong
                class="kpi-val"
                :class="{ 'is-profit-hit': fund.reboundFromTroughPct >= fund.targetProfitMinPct }"
              >
                +{{ fund.reboundFromTroughPct.toFixed(1) }}%
              </strong>
              <span class="kpi-foot">
                TP Band {{ fund.targetProfitMinPct.toFixed(0) }}–{{ fund.targetProfitMaxPct.toFixed(0) }}%
              </span>
            </div>
          </div>

          <!-- Position Ruler + 45D Mini Sparkline + Compact Tech Meta -->
          <div class="ft-visual-strip">
            <div class="ft-ruler-wrap">
              <div class="ft-ruler-bar" title="Current price position within 1Y high-low range">
                <div class="ruler-zone-buy"></div>
                <div class="ruler-zone-sell"></div>
                <div
                  class="ruler-marker"
                  :style="{ left: `${Math.max(2, Math.min(98, fund.rangePositionPct))}%` }"
                ></div>
              </div>
              <div class="ft-tech-line">
                <span>Pct {{ fund.percentile1y.toFixed(0) }}%</span>
                <span>·</span>
                <span>MA20 {{ fund.ma20DistPct >= 0 ? '+' : '' }}{{ fund.ma20DistPct.toFixed(1) }}%</span>
                <span>·</span>
                <span>RSI {{ fund.rsi14.toFixed(0) }}</span>
                <template v-if="fund.suggestedMaxPositionPct != null">
                  <span>·</span>
                  <span>Max Pos ≤{{ fund.suggestedMaxPositionPct.toFixed(0) }}%</span>
                </template>
                <template v-if="fund.monthlyCvar95Pct != null && fund.monthlyCvar95Pct < 0">
                  <span>·</span>
                  <span>Tail CVaR {{ fund.monthlyCvar95Pct.toFixed(0) }}%</span>
                </template>
                <span>·</span>
                <b>{{ fund.stabilizingStatus }}</b>
                <span v-if="fund.sentimentNote" class="ft-warn-inline">{{ fund.sentimentNote }}</span>
              </div>
            </div>

            <svg
              v-if="fund.sparkline.length >= 2"
              class="ft-spark-svg"
              viewBox="0 0 104 30"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                :stroke="getSparkColor(fund.signal)"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                :points="buildSparklinePoints(fund.sparkline)"
              />
            </svg>
          </div>

          <!-- Single-Line Action Strip -->
          <p class="ft-action-line">
            <span class="ft-action-dot" :class="signalClassMap[fund.signal]"></span>
            <span>{{ fund.actionHint }}</span>
          </p>

          <!-- Personal Holding Override Advice (if provided) -->
          <div v-if="fund.personalAdvice" class="ft-personal-callout">
            <strong>My Position</strong>
            <span>{{ fund.personalAdvice }}</span>
          </div>
        </template>

        <!-- Footer Actions -->
        <footer class="ft-card-foot">
          <button type="button" class="ft-foot-btn" @click="openEditModal(fund)">
            <SlidersHorizontal :size="13" />
            <span>
              {{ hasCustomOverride(fund.fundKey) ? 'Holding / Rules (Custom)' : 'Log Holding / Thresholds' }}
            </span>
          </button>
          <button type="button" class="ft-foot-link" @click="emit('openKline', fund.benchmarkSymbol)">
            <span>K-Line</span>
            <ArrowUpRight :size="13" />
          </button>
        </footer>
      </article>
    </div>

    <p v-if="data" class="ft-footnote">
      Updated {{ data.updatedAt }} · Personal return overrides and custom thresholds are stored locally in your browser and never uploaded.
    </p>

    <!-- Native Modal 1: Methodology Explanation -->
    <dialog
      ref="infoDialogRef"
      v-bind="{ closedby: 'any' }"
      class="ft-dialog"
      aria-labelledby="ft-info-title"
    >
      <div class="ft-dialog-panel">
        <div class="ft-dialog-head">
          <h2 id="ft-info-title">Fund Timing &amp; Odds Methodology</h2>
          <button type="button" class="ft-dialog-close" autofocus aria-label="Close modal" @click="closeInfoModal">
            <X :size="16" />
          </button>
        </div>

        <div class="ft-info-body">
          <div class="ft-info-block">
            <strong>1. Core Payoff Metrics</strong>
            <p>
              <b>Drawdown</b> measures decline from the 6–12M rolling peak. <b>Upside to Peak</b> shows theoretical upside back to that peak (e.g., -30% implies +42.9%). <b>Off Trough</b> tracks rebound from local lows to flag the +30%–50% take-profit band and avoid chasing short-term spikes.
            </p>
          </div>
          <div class="ft-info-block">
            <strong>2. Stabilization &amp; Overheat Filters</strong>
            <p>
              When drawdown qualifies but price is still falling sharply (steep 5D drop or below MA20 with oversold RSI), entries are staged in tranches to avoid catching falling knives. When short-term rebound runs hot (MA20 ≥ +8% or RSI ≥ 65), the model waits for a pullback.
            </p>
          </div>
          <div class="ft-info-block">
            <strong>3. Vol-Adaptive vs Strict -30% Mode</strong>
            <p>
              <b>Vol-Adaptive (Recommended)</b> sets asset-aware entry drawdowns: High Vol (STAR 50 -28%, HSTECH -28%, Vietnam -24%, BTC -30%), Med Vol (NDX -18%, SPX -14%, Gold -12%), Low Vol (Dividend Low Vol -10%). <b>Strict -30%</b> enforces a uniform -30% deep-value threshold.
            </p>
          </div>
          <div class="ft-info-block">
            <strong>4. Off-Exchange Execution Discipline</strong>
            <p>
              Off-exchange mutual funds clear at closing NAV (T+1 / QDII T+2). Redemptions under 7 calendar days typically incur a 1.5% penalty fee. Scale in across 2–3 tranches, harvest profits in tiers, and cap single-entry drawdown risk at -30%.
            </p>
          </div>
        </div>
      </div>
    </dialog>

    <!-- Native Modal 2: Edit Personal Holding & Custom Thresholds -->
    <dialog
      ref="editDialogRef"
      v-bind="{ closedby: 'any' }"
      class="ft-dialog"
      aria-labelledby="ft-edit-title"
    >
      <form v-if="editingFund" class="ft-dialog-panel" @submit.prevent="submitEditModal">
        <div class="ft-dialog-head">
          <h2 id="ft-edit-title">{{ editingFund.name }} · Holding &amp; Rules</h2>
          <button type="button" class="ft-dialog-close" aria-label="Close modal" @click="closeEditModal">
            <X :size="16" />
          </button>
        </div>

        <p class="ft-dialog-sub">
          Enter your actual holding return or override default thresholds (leave blank to inherit active mode defaults).
        </p>

        <div class="ft-form-grid">
          <label class="ft-field is-full">
            <span>Current Holding Return (%), e.g. +34.5 or -18.2</span>
            <input
              v-model="editForm.holdingReturnPct"
              type="number"
              step="0.1"
              min="-95"
              max="500"
              autofocus
              placeholder="Leave blank if unheld or checking objective signals only"
            />
          </label>

          <label class="ft-field">
            <span>Custom Buy Drawdown (%)</span>
            <input
              v-model="editForm.buyDrawdownPct"
              type="number"
              step="1"
              min="3"
              max="70"
              :placeholder="`Default ${editingFund.buyDrawdownThresholdPct}%`"
            />
          </label>

          <label class="ft-field">
            <span>Max Tolerated Drawdown (%)</span>
            <input
              v-model="editForm.maxToleratedDrawdownPct"
              type="number"
              step="1"
              min="5"
              max="80"
              :placeholder="`Default ${editingFund.maxToleratedDrawdownPct}%`"
            />
          </label>

          <label class="ft-field">
            <span>Take-Profit Min (%)</span>
            <input
              v-model="editForm.targetProfitMinPct"
              type="number"
              step="1"
              min="5"
              max="200"
              :placeholder="`Default ${editingFund.targetProfitMinPct}%`"
            />
          </label>

          <label class="ft-field">
            <span>Take-Profit Max (%)</span>
            <input
              v-model="editForm.targetProfitMaxPct"
              type="number"
              step="1"
              min="10"
              max="300"
              :placeholder="`Default ${editingFund.targetProfitMaxPct}%`"
            />
          </label>
        </div>

        <div class="ft-dialog-foot">
          <button type="button" class="ft-ghost-btn" @click="resetSingleOverride">Reset Defaults</button>
          <div class="ft-foot-right">
            <button type="button" class="ft-ghost-btn" @click="closeEditModal">Cancel</button>
            <button type="submit" class="ft-submit-btn">Save &amp; Recalculate</button>
          </div>
        </div>
      </form>
    </dialog>
  </section>
</template>

<style scoped>
.fund-timing-cockpit {
  display: grid;
  gap: 1rem;
  container-type: inline-size;
  container-name: fund-timing;
}

.ft-topbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem 1rem;
  padding: 0.85rem 1rem;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
}

.ft-topbar-left {
  display: grid;
  gap: 0.25rem;
}

.ft-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.55rem;
}

.ft-title {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.92rem;
  font-weight: 800;
  color: #0f172a;
}

.ft-count-pills {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.count-pill {
  padding: 0.14rem 0.52rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.count-pill.is-buy {
  background: rgba(5, 150, 105, 0.1);
  color: #047857;
}

.count-pill.is-hold {
  background: #f1f5f9;
  color: #475569;
}

.count-pill.is-sell {
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
}

.ft-headline {
  margin: 0;
  font-size: 0.78rem;
  color: #475569;
}

.ft-hot-tag {
  color: #0f172a;
  font-weight: 600;
}

.ft-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.seg-group {
  display: inline-flex;
  padding: 2px;
  border-radius: 10px;
  background: #f1f5f9;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.seg-btn {
  border: 0;
  background: transparent;
  padding: 0.32rem 0.58rem;
  border-radius: 8px;
  font-size: 0.73rem;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.seg-btn.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
}

.ft-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.ft-icon-btn:hover:not(:disabled) {
  background: #f8fafc;
  color: #0f172a;
}

.ft-icon-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.spinning {
  animation: ft-spin 0.9s linear infinite;
}

@keyframes ft-spin {
  to {
    transform: rotate(360deg);
  }
}

.ft-cards-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
}

.ft-card {
  display: grid;
  gap: 0.6rem;
  padding: 0.85rem 0.95rem;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.ft-card:hover {
  border-color: rgba(15, 23, 42, 0.16);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.05);
}

.ft-card.sig-strong-buy {
  border-color: rgba(5, 150, 105, 0.28);
}

.ft-card.sig-accumulate {
  border-color: rgba(13, 148, 136, 0.25);
}

.ft-card.sig-take-profit {
  border-color: rgba(217, 119, 6, 0.28);
}

.ft-card.sig-exit-warn {
  border-color: rgba(225, 29, 72, 0.28);
}

.ft-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.65rem;
}

.ft-card-title-block {
  display: grid;
  gap: 0.2rem;
}

.ft-card-title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.ft-card-title-line h3 {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 800;
  color: #0f172a;
}

.ft-cat-pill,
.ft-code-pill,
.ft-tier-pill {
  padding: 0.1rem 0.42rem;
  border-radius: 6px;
  font-size: 0.68rem;
  font-weight: 650;
}

.ft-cat-pill {
  background: #f1f5f9;
  color: #334155;
}

.ft-code-pill {
  background: rgba(37, 99, 235, 0.09);
  color: #1d4ed8;
  font-variant-numeric: tabular-nums;
}

.ft-tier-pill {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid rgba(15, 23, 42, 0.07);
}

.ft-sub-meta {
  margin: 0;
  font-size: 0.71rem;
  color: #64748b;
  line-height: 1.35;
}

.ft-signal-badge {
  flex-shrink: 0;
  padding: 0.24rem 0.62rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 750;
  white-space: nowrap;
}

.ft-signal-badge.sig-strong-buy {
  background: rgba(5, 150, 105, 0.12);
  color: #047857;
}

.ft-signal-badge.sig-accumulate {
  background: rgba(13, 148, 136, 0.12);
  color: #0f766e;
}

.ft-signal-badge.sig-hold {
  background: #f1f5f9;
  color: #475569;
}

.ft-signal-badge.sig-take-profit {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}

.ft-signal-badge.sig-exit-warn {
  background: rgba(225, 29, 72, 0.12);
  color: #be123c;
}

.ft-card-unavail {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.85rem;
  border-radius: 10px;
  background: #fffbeb;
  color: #b45309;
  font-size: 0.78rem;
}

.ft-kpi-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
}

.ft-kpi-box {
  display: grid;
  gap: 0.18rem;
  padding: 0.58rem 0.65rem;
  border-radius: 11px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.05);
}

.kpi-label {
  font-size: 0.68rem;
  font-weight: 600;
  color: #64748b;
}

.kpi-val {
  font-size: 1.12rem;
  font-weight: 800;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
}

.kpi-val.is-reach,
.kpi-val.is-odds-high {
  color: #059669;
}

.kpi-val.is-profit-hit {
  color: #d97706;
}

.kpi-progress-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  overflow: hidden;
  margin: 0.1rem 0;
}

.kpi-progress-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #0ea5e9, #059669);
}

.kpi-foot {
  font-size: 0.66rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
}

.ft-visual-strip {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 104px;
  align-items: center;
  gap: 0.8rem;
  padding: 0.5rem 0.65rem;
  border-radius: 11px;
  background: #f8fafc;
}

.ft-ruler-wrap {
  display: grid;
  gap: 0.36rem;
}

.ft-tech-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.68rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.ft-tech-line b {
  color: #0f172a;
  font-weight: 650;
}

.ft-warn-inline {
  padding: 0.06rem 0.36rem;
  border-radius: 5px;
  background: rgba(225, 29, 72, 0.1);
  color: #be123c;
  font-weight: 600;
}

.ft-ruler-bar {
  position: relative;
  height: 7px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: visible;
}

.ruler-zone-buy {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 28%;
  border-radius: 999px 0 0 999px;
  background: rgba(5, 150, 105, 0.28);
}

.ruler-zone-sell {
  position: absolute;
  right: 0;
  top: 0;
  bottom: 0;
  width: 22%;
  border-radius: 0 999px 999px 0;
  background: rgba(217, 119, 6, 0.28);
}

.ruler-marker {
  position: absolute;
  top: 50%;
  width: 11px;
  height: 11px;
  border-radius: 999px;
  background: #0f172a;
  border: 2px solid #ffffff;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.35);
  transform: translate(-50%, -50%);
}

.ft-spark-svg {
  width: 104px;
  height: 30px;
}

.ft-action-line {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.45;
  font-variant-numeric: tabular-nums;
}

.ft-action-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex-shrink: 0;
  background: #64748b;
}

.ft-action-dot.sig-strong-buy {
  background: #059669;
}

.ft-action-dot.sig-accumulate {
  background: #0d9488;
}

.ft-action-dot.sig-take-profit {
  background: #d97706;
}

.ft-action-dot.sig-exit-warn {
  background: #e11d48;
}

.ft-personal-callout {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  padding: 0.48rem 0.65rem;
  border-radius: 9px;
  background: rgba(37, 99, 235, 0.07);
  border: 1px solid rgba(37, 99, 235, 0.15);
  font-size: 0.74rem;
  color: #1e3a8a;
  line-height: 1.4;
}

.ft-personal-callout strong {
  flex-shrink: 0;
  font-weight: 750;
}

.ft-card-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 0.45rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}

.ft-foot-btn,
.ft-foot-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  border: 0;
  background: transparent;
  padding: 0.22rem 0.4rem;
  border-radius: 7px;
  font-size: 0.73rem;
  font-weight: 650;
  color: #475569;
  cursor: pointer;
}

.ft-foot-btn:hover,
.ft-foot-link:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.ft-footnote {
  margin: 0;
  font-size: 0.72rem;
  color: #64748b;
  text-align: right;
}

/* ── Skeleton & Error ── */
.ft-skeleton-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.9rem;
}

.ft-skeleton-card {
  height: 280px;
  border-radius: 16px;
  border: 1px solid rgba(15, 23, 42, 0.06);
  background: linear-gradient(90deg, #f8fafc 25%, #f1f5f9 50%, #f8fafc 75%);
  background-size: 200% 100%;
  animation: ft-shimmer 1.3s infinite;
}

@keyframes ft-shimmer {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.ft-error-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  padding: 2.2rem 1rem;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #b45309;
  text-align: center;
}

.ft-retry-btn {
  border: 0;
  border-radius: 9px;
  padding: 0.45rem 0.9rem;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

/* ── Native Dialogs ── */
.ft-dialog {
  margin: auto;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 16px;
  background: #ffffff;
  color: #0f172a;
  width: min(500px, calc(100vw - 2rem));
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.22);
}

.ft-dialog::backdrop {
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(3px);
}

.ft-dialog-panel {
  display: grid;
  gap: 0.9rem;
  padding: 1.15rem 1.25rem;
}

.ft-dialog-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ft-dialog-head h2 {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 800;
}

.ft-dialog-close {
  border: 0;
  background: #f1f5f9;
  color: #475569;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.ft-dialog-close:hover {
  color: #0f172a;
}

.ft-dialog-sub {
  margin: 0;
  font-size: 0.76rem;
  color: #64748b;
}

.ft-info-body {
  display: grid;
  gap: 0.65rem;
}

.ft-info-block {
  padding: 0.68rem 0.8rem;
  border-radius: 10px;
  background: #f8fafc;
  display: grid;
  gap: 0.25rem;
}

.ft-info-block strong {
  font-size: 0.76rem;
  color: #0f172a;
}

.ft-info-block p {
  margin: 0;
  font-size: 0.74rem;
  line-height: 1.5;
  color: #475569;
}

.ft-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

.ft-field {
  display: grid;
  gap: 0.28rem;
}

.ft-field.is-full {
  grid-column: 1 / -1;
}

.ft-field span {
  font-size: 0.72rem;
  font-weight: 650;
  color: #334155;
}

.ft-field input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 9px;
  background: #f8fafc;
  padding: 0.45rem 0.62rem;
  font-size: 0.8rem;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.ft-field input:focus {
  outline: none;
  border-color: #2563eb;
  background: #ffffff;
}

.ft-dialog-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  padding-top: 0.25rem;
}

.ft-foot-right {
  display: inline-flex;
  gap: 0.45rem;
}

.ft-ghost-btn,
.ft-submit-btn {
  border-radius: 9px;
  padding: 0.44rem 0.86rem;
  font-size: 0.77rem;
  font-weight: 700;
  cursor: pointer;
}

.ft-ghost-btn {
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #475569;
}

.ft-submit-btn {
  border: 0;
  background: #0f172a;
  color: #ffffff;
}

.seg-btn:focus-visible,
.ft-icon-btn:focus-visible,
.ft-foot-btn:focus-visible,
.ft-foot-link:focus-visible,
.ft-dialog-close:focus-visible,
.ft-ghost-btn:focus-visible,
.ft-submit-btn:focus-visible,
.ft-retry-btn:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

@container fund-timing (inline-size < 840px) {
  .ft-cards-grid,
  .ft-skeleton-grid {
    grid-template-columns: 1fr;
  }
}

/* ── Opportunity Radar (Discovery Pool) ── */
.opp-radar-box {
  display: grid;
  gap: 0.72rem;
  padding: 0.9rem 1rem;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.opp-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem 1rem;
}

.opp-title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.65rem;
}

.opp-title {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.86rem;
  font-weight: 800;
  color: #0f172a;
}

.opp-sub {
  font-size: 0.72rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.opp-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.65rem;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #334155;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
}

.opp-toggle-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.opp-picks-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 0.75rem;
}

.opp-pick-card {
  display: grid;
  gap: 0.52rem;
  padding: 0.78rem 0.88rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.07);
}

.opp-pick-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.5rem;
}

.opp-pick-name h4 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 800;
  color: #0f172a;
}

.opp-pick-name span {
  font-size: 0.68rem;
  color: #64748b;
}

.opp-metrics-line {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.45rem;
  padding: 0.45rem 0.55rem;
  border-radius: 9px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.05);
}

.opp-metrics-line small {
  display: block;
  font-size: 0.64rem;
  color: #64748b;
}

.opp-metrics-line strong {
  font-size: 0.88rem;
  font-weight: 800;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.opp-metrics-line strong.is-reach,
.opp-metrics-line strong.is-odds-high {
  color: #059669;
}

.opp-policy-strip {
  display: grid;
  gap: 0.25rem;
}

.policy-pill {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 0.12rem 0.48rem;
  border-radius: 6px;
  font-size: 0.67rem;
  font-weight: 700;
}

.policy-pill.tone-bullish {
  background: rgba(5, 150, 105, 0.11);
  color: #047857;
}

.policy-pill.tone-neutral {
  background: #e2e8f0;
  color: #475569;
}

.policy-pill.tone-cautious {
  background: rgba(225, 29, 72, 0.1);
  color: #be123c;
}

.opp-hint-text {
  font-size: 0.72rem;
  color: #334155;
  line-height: 1.42;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.opp-pick-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  padding-top: 0.25rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}

.opp-ref-hint {
  font-size: 0.68rem;
  color: #64748b;
}

.opp-empty-strip {
  padding: 0.65rem 0.85rem;
  border-radius: 10px;
  background: #f8fafc;
  color: #475569;
  font-size: 0.76rem;
}

.opp-table-wrap {
  overflow-x: auto;
  border-top: 1px solid rgba(15, 23, 42, 0.07);
  padding-top: 0.6rem;
}

.opp-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.75rem;
}

.opp-table th {
  text-align: left;
  font-size: 0.68rem;
  font-weight: 700;
  color: #64748b;
  padding: 0.42rem 0.5rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  white-space: nowrap;
}

.opp-table td {
  padding: 0.48rem 0.5rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.05);
  vertical-align: middle;
}

.tbl-name {
  font-weight: 700;
  color: #0f172a;
}

.tbl-sub {
  font-size: 0.66rem;
  color: #64748b;
}

.num-cell {
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  color: #0f172a;
  white-space: nowrap;
}

.tbl-news {
  margin-top: 0.2rem;
  font-size: 0.68rem;
  color: #475569;
  max-width: 280px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.act-cell {
  text-align: right;
  white-space: nowrap;
}

@container fund-timing (inline-size < 520px) {
  .ft-kpi-row,
  .ft-form-grid {
    grid-template-columns: 1fr;
  }
  .ft-visual-strip {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .seg-btn,
  .ft-card {
    transition: none;
  }
  .spinning,
  .ft-skeleton-card {
    animation: none;
  }
}
</style>
