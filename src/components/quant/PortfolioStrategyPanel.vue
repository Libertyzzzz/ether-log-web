<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Compass,
  Download,
  Layers,
  Play,
  Scale,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-vue-next'
import {
  runQuantPortfolioBacktest,
  type IndexCatalogItem,
  type PortfolioBacktestRequest,
  type PortfolioBacktestResponse,
  type PortfolioStrategyType,
} from '../../api'
import { toast } from '../../utils/toast'

const STORAGE_KEY = 'quant_user_allocation_v1'

const props = defineProps<{
  isLoggedIn: boolean
  catalog: IndexCatalogItem[]
  syncTrigger?: number
}>()

const emit = defineEmits<{
  openLogin: []
}>()

type PortfolioChartMode = 'equity' | 'weights' | 'drawdown'

const subStrategyTabs: Array<{
  type: PortfolioStrategyType
  label: string
  icon: any
}> = [
  { type: 'custom-allocation', label: 'Custom Multi-Asset', icon: Scale },
  { type: 'momentum-rotation', label: 'Global Momentum', icon: TrendingUp },
  { type: 'all-weather', label: 'All-Weather Risk Parity', icon: Compass },
]

const portfolioChartTabs: Array<{ key: PortfolioChartMode; label: string }> = [
  { key: 'equity', label: 'NAV vs Benchmark' },
  { key: 'weights', label: 'Allocation Weights' },
  { key: 'drawdown', label: 'Drawdown' },
]

const datePresets: Array<{ label: string; years: number }> = [
  { label: '1Y', years: 1 },
  { label: '2Y', years: 2 },
  { label: '3Y', years: 3 },
]

function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function loadSavedAlloc() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      return {
        totalAssets: Number(p.totalAssets) >= 1000 ? Number(p.totalAssets) : 100000,
        stock: Number(p.stock ?? 45),
        bond: Number(p.bond ?? 25),
        gold: Number(p.gold ?? 15),
        cash: Number(p.cash ?? 15),
      }
    }
  } catch {
    // ignore
  }
  return { totalAssets: 100000, stock: 45, bond: 25, gold: 15, cash: 15 }
}

const today = new Date()
const twoYearsAgo = new Date(today.getTime() - 730 * 24 * 3600 * 1000)
const saved = loadSavedAlloc()

const form = reactive<PortfolioBacktestRequest>({
  strategyType: 'custom-allocation',
  symbols: ['SH000300', 'SH000688', 'HSTECH', 'NDX', 'SPX', 'XAUUSD'],
  initialCapital: saved.totalAssets,
  startDate: formatLocalDate(twoYearsAgo),
  endDate: formatLocalDate(today),
  rebalanceDays: 60,
  lookbackDays: 40,
  topN: 2,
  trendFilterMa: 60,
  cashYieldPct: 2.0,
  defensiveRatio: 25.0,
  stockRatio: saved.stock,
  bondRatio: saved.bond,
  goldRatio: saved.gold,
  cashRatio: saved.cash,
  bondYieldPct: 3.5,
  feeRate: 0.05,
  benchmarkSymbol: 'SH000300',
})

const result = ref<PortfolioBacktestResponse | null>(null)
const isRunning = ref(false)
const errorMsg = ref<string | null>(null)
const chartMode = ref<PortfolioChartMode>('equity')
const chartRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null

const isLocked = computed(() => !props.isLoggedIn)
const tradableAssets = computed(() => props.catalog.filter(i => i.market !== 'MACRO'))

const customSum = computed(() =>
  Math.round(
    (Number(form.stockRatio || 0) +
      Number(form.bondRatio || 0) +
      Number(form.goldRatio || 0) +
      Number(form.cashRatio || 0)) *
      10,
  ) / 10,
)

const barWidths = computed(() => {
  const s = Math.max(0, Number(form.stockRatio || 0))
  const b = Math.max(0, Number(form.bondRatio || 0))
  const g = Math.max(0, Number(form.goldRatio || 0))
  const c = Math.max(0, Number(form.cashRatio || 0))
  const total = s + b + g + c || 1
  return {
    stock: (s / total) * 100,
    bond: (b / total) * 100,
    gold: (g / total) * 100,
    cash: (c / total) * 100,
  }
})

const subStrategyMeta = computed(() => {
  if (form.strategyType === 'custom-allocation') {
    return {
      title: 'Custom Multi-Asset Mix',
      desc: 'Simulate live cross-market portfolios by Equity / Bond / Gold / Cash weights, including US10Y Treasury duration dynamics.',
    }
  }
  if (form.strategyType === 'momentum-rotation') {
    return {
      title: 'Global Momentum Rotation',
      desc: 'Periodically rank assets by risk-adjusted momentum above trend MAs, shifting to cash when broad trend filters turn bearish.',
    }
  }
  return {
    title: 'All-Weather Risk Parity',
    desc: 'Dynamically balance equities and gold by inverse rolling volatility while keeping a defensive bond and cash ballast.',
  }
})

function switchSubStrategy(type: PortfolioStrategyType) {
  form.strategyType = type
  if (type === 'momentum-rotation') {
    form.rebalanceDays = 20
    form.lookbackDays = 40
    form.topN = 2
    form.trendFilterMa = 60
  } else if (type === 'all-weather') {
    form.rebalanceDays = 60
    form.lookbackDays = 60
    form.defensiveRatio = 25
  } else {
    form.rebalanceDays = 60
  }
}

function onSubTabKeydown(event: KeyboardEvent, idx: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const dir = event.key === 'ArrowRight' ? 1 : -1
  const next = (idx + dir + subStrategyTabs.length) % subStrategyTabs.length
  switchSubStrategy(subStrategyTabs[next].type)
}

function applyDatePreset(years: number) {
  const now = new Date()
  const start = new Date(now.getTime() - years * 365 * 24 * 3600 * 1000)
  form.startDate = formatLocalDate(start)
  form.endDate = formatLocalDate(now)
}

function toggleSymbol(symbol: string) {
  const idx = form.symbols.indexOf(symbol)
  if (idx >= 0) {
    const minReq = form.strategyType === 'custom-allocation' ? 1 : 2
    if (form.symbols.length <= minReq) {
      toast(`Select at least ${minReq} asset(s)`, 'info')
      return
    }
    form.symbols.splice(idx, 1)
  } else {
    form.symbols.push(symbol)
  }
}

function normalizeCustomRatios() {
  const s = Number(form.stockRatio || 0)
  const b = Number(form.bondRatio || 0)
  const g = Number(form.goldRatio || 0)
  const c = Number(form.cashRatio || 0)
  const sum = s + b + g + c
  if (sum <= 0) {
    form.stockRatio = 45
    form.bondRatio = 25
    form.goldRatio = 15
    form.cashRatio = 15
    return
  }
  form.stockRatio = Math.round((s / sum) * 100)
  form.bondRatio = Math.round((b / sum) * 100)
  form.goldRatio = Math.round((g / sum) * 100)
  form.cashRatio = Math.max(0, 100 - form.stockRatio - form.bondRatio - form.goldRatio)
}

function applyPreset(s: number, b: number, g: number, c: number) {
  form.stockRatio = s
  form.bondRatio = b
  form.goldRatio = g
  form.cashRatio = c
}

function saveUserAllocToStorage() {
  try {
    const prevRaw = localStorage.getItem(STORAGE_KEY)
    const prev = prevRaw ? JSON.parse(prevRaw) : {}
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...prev,
        totalAssets: form.initialCapital,
        stock: form.stockRatio ?? 45,
        bond: form.bondRatio ?? 25,
        gold: form.goldRatio ?? 15,
        cash: form.cashRatio ?? 15,
      }),
    )
  } catch {
    // ignore
  }
}

function getBucketColor(symbol: string): string {
  if (symbol === 'BOND') return '#2563eb'
  if (symbol === 'CASH') return '#64748b'
  if (symbol === 'XAUUSD' || symbol === 'SHGOLD') return '#d97706'
  if (symbol === 'BTCUSD') return '#f97316'
  return '#0f172a'
}

async function handleRun() {
  if (isLocked.value) {
    emit('openLogin')
    return
  }
  if (form.strategyType === 'custom-allocation') {
    if (customSum.value <= 0) {
      toast('Total allocation weights must exceed 0%', 'error')
      return
    }
    if (Math.abs(customSum.value - 100) > 0.5) {
      normalizeCustomRatios()
    }
    saveUserAllocToStorage()
  }

  isRunning.value = true
  errorMsg.value = null
  try {
    result.value = await runQuantPortfolioBacktest({ ...form, symbols: [...form.symbols] })
    toast('Portfolio backtest complete', 'success')
  } catch (err: any) {
    const msg = err?.message || 'Portfolio backtest failed'
    errorMsg.value = msg
    toast(msg, 'error')
  } finally {
    isRunning.value = false
    await nextTick()
    renderChart()
  }
}

function getChartOption(): echarts.EChartsOption | null {
  if (!result.value) return null

  if (chartMode.value === 'equity') {
    const dates = result.value.equityCurve.map(p => p.date)
    return {
      grid: { left: 58, right: 18, top: 36, bottom: 30 },
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc' } },
      legend: { top: 4, right: 12, textStyle: { color: '#475569', fontSize: 11 } },
      xAxis: {
        type: 'category',
        data: dates,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)' } },
      },
      series: [
        {
          name: 'Portfolio NAV',
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: result.value.equityCurve.map(p => p.value),
          lineStyle: { width: 2.5, color: '#2563eb' },
          itemStyle: { color: '#2563eb' },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(37,99,235,0.2)' },
              { offset: 1, color: 'rgba(255,255,255,0)' },
            ]),
          },
        },
        {
          name: `${result.value.summary.benchmarkName} Benchmark`,
          type: 'line',
          smooth: true,
          showSymbol: false,
          data: result.value.benchmarkCurve.map(p => p.value),
          lineStyle: { width: 1.8, type: 'dashed', color: '#64748b' },
          itemStyle: { color: '#64748b' },
        },
      ],
    }
  }

  if (chartMode.value === 'weights') {
    const wh = result.value.weightsHistory
    if (!wh.length) return null
    const dates = wh.map(w => w.date)
    const keys = Array.from(new Set(wh.flatMap(w => Object.keys(w.weights))))
    const palette = ['#0f172a', '#2563eb', '#d97706', '#059669', '#7c3aed', '#db2777', '#0891b2', '#94a3b8']
    return {
      color: palette,
      grid: { left: 48, right: 18, top: 40, bottom: 30 },
      tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc' } },
      legend: { top: 4, right: 12, textStyle: { color: '#475569', fontSize: 11 } },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: dates,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: '#64748b', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)' } },
      },
      series: keys.map(k => ({
        name: result.value?.assetNames[k] || k,
        type: 'line',
        stack: 'weights',
        step: 'end',
        showSymbol: false,
        lineStyle: { width: 0.8 },
        areaStyle: { opacity: 0.78 },
        data: wh.map(w => Number((w.weights[k] ?? 0).toFixed(1))),
      })),
    }
  }

  return {
    grid: { left: 48, right: 18, top: 32, bottom: 30 },
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc' } },
    xAxis: {
      type: 'category',
      data: result.value.drawdownCurve.map(p => p.date),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisLabel: { color: '#64748b', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      max: 0,
      axisLabel: { color: '#64748b', fontSize: 11, formatter: '{value}%' },
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)' } },
    },
    series: [
      {
        name: 'Portfolio Drawdown',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: result.value.drawdownCurve.map(p => p.value),
        lineStyle: { width: 2.2, color: '#dc2626' },
        itemStyle: { color: '#dc2626' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(220,38,38,0.06)' },
            { offset: 1, color: 'rgba(220,38,38,0.22)' },
          ]),
        },
      },
    ],
  }
}

function renderChart() {
  if (!chartRef.value) return
  const option = getChartOption()
  if (!option) {
    chart?.clear()
    return
  }
  chart ||= echarts.init(chartRef.value)
  chart.setOption(option, true)
}

function handleExportTrades() {
  if (!result.value || !result.value.trades.length) {
    toast('No rebalance trades to export', 'info')
    return
  }
  const headers = ['Date', 'Side', 'Symbol', 'Name', 'Price', 'Amount', 'Target Weight %', 'Note']
  const rows = result.value.trades.map(t => [
    t.date,
    t.side,
    t.symbol,
    t.name,
    t.price,
    t.amount,
    t.targetWeight,
    `"${(t.note || '').replace(/"/g, '""')}"`,
  ])
  const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `portfolio_trades_${form.strategyType}.csv`
  a.click()
  URL.revokeObjectURL(url)
  toast('Rebalance trades exported', 'success')
}

function handleResize() {
  chart?.resize()
}

function formatPct(v?: number | null) {
  if (v === undefined || v === null || Number.isNaN(v)) return '—'
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
}

watch(chartMode, () => nextTick(renderChart))

watch(
  () => props.syncTrigger,
  () => {
    const fresh = loadSavedAlloc()
    form.strategyType = 'custom-allocation'
    form.initialCapital = fresh.totalAssets
    form.stockRatio = fresh.stock
    form.bondRatio = fresh.bond
    form.goldRatio = fresh.gold
    form.cashRatio = fresh.cash
    form.rebalanceDays = 60
  },
)

onMounted(() => {
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  chart?.dispose()
  chart = null
})
</script>

<template>
  <div class="portfolio-wrap">
    <!-- 子策略单行可滚动选项卡 -->
    <div class="sub-tabs" role="tablist" aria-label="Portfolio strategy mode">
      <button
        v-for="(tab, idx) in subStrategyTabs"
        :key="tab.type"
        type="button"
        role="tab"
        :aria-selected="form.strategyType === tab.type"
        :tabindex="form.strategyType === tab.type ? 0 : -1"
        class="sub-tab-btn"
        :class="{ active: form.strategyType === tab.type }"
        @click="switchSubStrategy(tab.type)"
        @keydown="onSubTabKeydown($event, idx)"
      >
        <component :is="tab.icon" :size="15" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div class="pf-workbench">
      <!-- 左侧：参数配置（桌面端温和吸顶） -->
      <aside class="pf-panel config-panel">
        <div v-if="isLocked" class="locked-callout">
          <strong>Sign in to run cross-market portfolio backtests</strong>
          <span>Test custom Equity/Bond/Gold/Cash mixes and global momentum rotation.</span>
          <button type="button" @click="$emit('openLogin')">Sign In</button>
        </div>

        <div class="panel-title">
          <SlidersHorizontal :size="17" />
          <h2>{{ subStrategyMeta.title }}</h2>
        </div>
        <p class="pf-desc">{{ subStrategyMeta.desc }}</p>

        <!-- 自定义股/债/黄金/现金配置区 -->
        <div v-if="form.strategyType === 'custom-allocation'" class="custom-alloc-box">
          <div class="ca-head">
            <span>Target Mix (Equity / Bond / Gold / Cash)</span>
            <em :class="{ warn: Math.abs(customSum - 100) > 0.5 }">Total {{ customSum }}%</em>
          </div>
          <div class="ratio-bar">
            <div style="background: #0f172a" :style="{ width: `${barWidths.stock}%` }"></div>
            <div style="background: #2563eb" :style="{ width: `${barWidths.bond}%` }"></div>
            <div style="background: #d97706" :style="{ width: `${barWidths.gold}%` }"></div>
            <div style="background: #94a3b8" :style="{ width: `${barWidths.cash}%` }"></div>
          </div>
          <div class="ca-grid">
            <label>
              <span><i class="dot" style="background: #0f172a"></i>Equity %</span>
              <input v-model.number="form.stockRatio" type="number" min="0" max="100" />
            </label>
            <label>
              <span><i class="dot" style="background: #2563eb"></i>Bond %</span>
              <input v-model.number="form.bondRatio" type="number" min="0" max="100" />
            </label>
            <label>
              <span><i class="dot" style="background: #d97706"></i>Gold %</span>
              <input v-model.number="form.goldRatio" type="number" min="0" max="100" />
            </label>
            <label>
              <span><i class="dot" style="background: #94a3b8"></i>Cash %</span>
              <input v-model.number="form.cashRatio" type="number" min="0" max="100" />
            </label>
          </div>
          <div class="ca-presets">
            <button type="button" @click="applyPreset(45, 25, 15, 15)">Balanced 45/25/15/15</button>
            <button type="button" @click="applyPreset(60, 20, 10, 10)">Growth 60/20/10/10</button>
            <button type="button" @click="applyPreset(25, 40, 15, 20)">Defensive 25/40/15/20</button>
            <button v-if="Math.abs(customSum - 100) > 0.5" type="button" class="norm" @click="normalizeCustomRatios">
              Normalize 100%
            </button>
          </div>
        </div>

        <!-- 资产池多选 -->
        <div class="pool-picker">
          <span class="field-caption">
            {{ form.strategyType === 'custom-allocation' ? 'Mapped Equity & Gold Sleeves' : 'Candidate Asset Universe' }}
          </span>
          <div class="pool-chips">
            <button
              v-for="asset in tradableAssets"
              :key="asset.symbol"
              type="button"
              class="pool-chip"
              :aria-pressed="form.symbols.includes(asset.symbol)"
              :class="{ selected: form.symbols.includes(asset.symbol) }"
              @click="toggleSymbol(asset.symbol)"
            >
              {{ asset.name }}
            </button>
          </div>
        </div>

        <div class="pf-config-grid">
          <label>
            <span>Initial Capital</span>
            <input v-model.number="form.initialCapital" type="number" min="1000" :disabled="isLocked" />
          </label>
          <label>
            <span>Rebalance (Trading Days)</span>
            <input
              v-model.number="form.rebalanceDays"
              type="number"
              :min="form.strategyType === 'custom-allocation' ? 0 : 5"
              max="250"
              :disabled="isLocked"
            />
          </label>

          <template v-if="form.strategyType === 'momentum-rotation'">
            <label>
              <span>Momentum Lookback (Days)</span>
              <input v-model.number="form.lookbackDays" type="number" min="10" max="180" :disabled="isLocked" />
            </label>
            <label>
              <span>Holdings Top-N</span>
              <input v-model.number="form.topN" type="number" min="1" max="6" :disabled="isLocked" />
            </label>
            <label>
              <span>Trend Filter MA</span>
              <input v-model.number="form.trendFilterMa" type="number" min="0" max="200" :disabled="isLocked" />
            </label>
          </template>

          <template v-else-if="form.strategyType === 'all-weather'">
            <label>
              <span>Volatility Window (Days)</span>
              <input v-model.number="form.lookbackDays" type="number" min="10" max="180" :disabled="isLocked" />
            </label>
            <label>
              <span>Defensive Bond/Cash %</span>
              <input v-model.number="form.defensiveRatio" type="number" min="0" max="70" :disabled="isLocked" />
            </label>
          </template>

          <template v-else>
            <label>
              <span>Bond Floor Annual Yield %</span>
              <input v-model.number="form.bondYieldPct" type="number" min="0" max="12" step="0.5" :disabled="isLocked" />
            </label>
            <label>
              <span>Cash Annual Yield %</span>
              <input v-model.number="form.cashYieldPct" type="number" min="0" max="10" step="0.5" :disabled="isLocked" />
            </label>
          </template>

          <label>
            <span>One-Way Fee %</span>
            <input v-model.number="form.feeRate" type="number" min="0" max="2" step="0.01" :disabled="isLocked" />
          </label>
          <label>
            <span>Benchmark</span>
            <select v-model="form.benchmarkSymbol">
              <option v-for="asset in tradableAssets" :key="asset.symbol" :value="asset.symbol">
                {{ asset.name }}
              </option>
            </select>
          </label>
        </div>

        <div class="date-section">
          <div class="date-presets-row">
            <span>Backtest Window</span>
            <div class="date-preset-pills">
              <button
                v-for="p in datePresets"
                :key="p.label"
                type="button"
                @click="applyDatePreset(p.years)"
              >
                {{ p.label }}
              </button>
            </div>
          </div>
          <div class="pf-config-grid">
            <label>
              <span>Start Date</span>
              <input v-model="form.startDate" type="date" />
            </label>
            <label>
              <span>End Date</span>
              <input v-model="form.endDate" type="date" />
            </label>
          </div>
        </div>

        <button class="run-btn" type="button" :disabled="isRunning" @click="handleRun">
          <Play :size="15" />
          {{ isLocked ? 'Sign In to Run' : isRunning ? 'Running Backtest...' : 'Run Portfolio Backtest' }}
        </button>
      </aside>

      <!-- 右侧：组合摘要与图表 -->
      <main class="pf-main">
        <section class="pf-panel">
          <div class="panel-title">
            <BarChart3 :size="17" />
            <h2>Portfolio Backtest Summary</h2>
            <small v-if="result">
              {{ result.summary.actualStartDate }} ~ {{ result.summary.actualEndDate }} · {{ result.summary.lastRunAt }}
            </small>
          </div>

          <div v-if="errorMsg" class="inline-warning" role="alert">
            <AlertTriangle :size="16" />
            <span>{{ errorMsg }}</span>
          </div>

          <template v-if="result">
            <div class="summary-grid">
              <div>
                <span>Total Return</span>
                <strong :class="result.summary.totalReturn >= 0 ? 'positive' : 'negative'">{{ formatPct(result.summary.totalReturn) }}</strong>
              </div>
              <div>
                <span>Benchmark ({{ result.summary.benchmarkName }})</span>
                <strong :class="result.summary.benchmarkReturn >= 0 ? 'positive' : 'negative'">{{ formatPct(result.summary.benchmarkReturn) }}</strong>
              </div>
              <div>
                <span>Excess Return</span>
                <strong :class="result.summary.excessReturn >= 0 ? 'positive' : 'negative'">{{ formatPct(result.summary.excessReturn) }}</strong>
              </div>
              <div>
                <span>CAGR</span>
                <strong>{{ formatPct(result.summary.annualReturn) }}</strong>
              </div>
              <div>
                <span>Max Drawdown</span>
                <strong class="negative">{{ result.summary.maxDrawdown.toFixed(1) }}%</strong>
              </div>
              <div>
                <span>Sharpe Ratio</span>
                <strong>{{ result.summary.sharpe }}</strong>
              </div>
              <div>
                <span>Calmar Ratio</span>
                <strong>{{ result.summary.calmar }}</strong>
              </div>
              <div>
                <span>Rebalances</span>
                <strong>{{ result.summary.totalRebalances }}</strong>
              </div>
            </div>
            <div class="meta-strip">
              <span>{{ result.summary.strategyNote }}</span>
              <span class="audit-meta-group">
                <span v-if="result.summary.auditLabel" class="audit-pill" :class="`audit-${result.summary.auditStatus || 'moderate'}`">
                  Strategy Audit · {{ result.summary.auditLabel }}
                </span>
                <template v-if="result.summary.probabilisticSharpePct != null">
                  PSR {{ result.summary.probabilisticSharpePct.toFixed(0) }}% · t={{ (result.summary.sharpeTStat ?? 0).toFixed(2) }} · Daily CVaR {{ (result.summary.cvar95Pct ?? 0).toFixed(1) }}% ·
                </template>
                Ann. Vol {{ result.summary.annualVolatility }}% · Fees ¥{{ result.summary.totalFees.toFixed(0) }} · Avg Cash {{ result.summary.avgCashRatio }}%
              </span>
            </div>
          </template>
          <div v-else class="pf-placeholder">
            Configure assets and allocation weights on the left, then click "Run Portfolio Backtest" to validate performance on historical data.
          </div>
        </section>

        <section class="pf-panel">
          <div class="chart-toolbar">
            <div class="panel-title">
              <TrendingUp :size="17" />
              <h2>{{ chartMode === 'equity' ? 'Portfolio NAV vs Benchmark' : chartMode === 'weights' ? 'Historical Weight Evolution' : 'Portfolio Drawdown' }}</h2>
            </div>
            <div class="chart-tabs" role="tablist" aria-label="Portfolio chart view">
              <button
                v-for="ct in portfolioChartTabs"
                :key="ct.key"
                type="button"
                role="tab"
                :aria-selected="chartMode === ct.key"
                :class="{ active: chartMode === ct.key }"
                @click="chartMode = ct.key"
              >
                {{ ct.label }}
              </button>
            </div>
          </div>

          <div class="chart-stage">
            <div ref="chartRef" class="pf-chart"></div>
            <div v-if="!result" class="chart-overlay">No backtest yet — click "Run Portfolio Backtest" to plot performance</div>
          </div>
        </section>
      </main>
    </div>

    <!-- 当前最新目标持仓信号 -->
    <section v-if="result" class="pf-panel holdings-section">
      <div class="panel-title">
        <Layers :size="17" />
        <h2>Latest Target Allocation</h2>
        <small>Computed as of latest market close</small>
      </div>
      <div class="holdings-grid">
        <div v-for="h in result.currentHoldings" :key="h.symbol" class="holding-card">
          <div class="hc-top">
            <div class="hc-name-block">
              <span class="hc-title-row">
                <i class="dot" :style="{ background: getBucketColor(h.symbol) }"></i>
                <strong>{{ h.name }}</strong>
              </span>
              <span class="hc-sym">{{ h.symbol }}</span>
            </div>
            <span class="hc-signal" :class="{ active: h.weight > 0 }">{{ h.signal }}</span>
          </div>
          <div class="hc-bar">
            <div
              class="hc-fill"
              :style="{ width: `${Math.min(100, h.weight)}%`, background: getBucketColor(h.symbol) }"
            ></div>
          </div>
          <div class="hc-meta">
            <strong>{{ h.weight.toFixed(1) }}%</strong>
            <span v-if="h.momentumPct != null">Mom {{ formatPct(h.momentumPct) }}</span>
            <span v-if="h.volatilityPct != null">Vol {{ h.volatilityPct }}%</span>
            <span v-if="h.price != null">Price {{ h.price }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 调仓流水（语义化响应式表格） -->
    <section class="pf-panel">
      <div class="panel-title">
        <Activity :size="17" />
        <h2>Rebalance Ledger</h2>
        <button class="export-btn" type="button" @click="isLocked ? $emit('openLogin') : handleExportTrades()">
          <Download :size="14" />
          {{ isLocked ? 'Sign In to Export' : 'Export CSV' }}
        </button>
      </div>

      <div
        v-if="result && result.trades.length"
        tabindex="0"
        role="region"
        aria-label="Portfolio rebalance ledger"
        class="table-wrapper"
      >
        <table class="responsive-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Side</th>
              <th>Asset</th>
              <th>Price</th>
              <th>Amount</th>
              <th>Target Weight</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in result.trades" :key="t.id">
              <th scope="row" data-label="Date">{{ t.date }}</th>
              <td data-label="Side">
                <span :class="t.side === 'BUY' ? 'side-buy' : 'side-sell'">{{ t.side }}</span>
              </td>
              <td data-label="Asset">{{ t.name }}</td>
              <td data-label="Price">{{ t.price }}</td>
              <td data-label="Amount">¥{{ t.amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) }}</td>
              <td data-label="Target Weight">{{ t.targetWeight }}%</td>
              <td data-label="Note">{{ t.note }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="pf-placeholder">
        No rebalance trades yet. Run a portfolio backtest to inspect each rebalancing event.
      </div>
    </section>
  </div>
</template>

<style scoped>
.portfolio-wrap {
  display: grid;
  gap: 1.25rem;
}

.sub-tabs {
  display: flex;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
  gap: 0.5rem;
  padding-block: 0.1rem;
}

.sub-tabs::-webkit-scrollbar {
  display: none;
}

.sub-tab-btn {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  min-height: 2.25rem;
  padding: 0.38rem 1rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.sub-tab-btn:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.sub-tab-btn[aria-selected="true"] {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.pf-workbench {
  display: grid;
  grid-template-columns: minmax(19rem, 0.82fr) minmax(0, 1.18fr);
  gap: 1.25rem;
  align-items: start;
}

.pf-panel {
  min-width: 0;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  padding: 1.35rem;
}

.config-panel {
  position: sticky;
  top: 5.25rem;
}

.pf-main {
  min-width: 0;
  display: grid;
  gap: 1.25rem;
}

.locked-callout {
  margin-bottom: 1rem;
  padding: 0.95rem;
  border-radius: 12px;
  background: #0f172a;
  color: #ffffff;
  display: grid;
  gap: 0.45rem;
}

.locked-callout strong {
  font-size: 0.88rem;
}

.locked-callout span {
  font-size: 0.78rem;
  color: rgba(255, 255, 255, 0.72);
}

.locked-callout button {
  width: max-content;
  min-height: 2rem;
  padding: 0 0.9rem;
  border: 0;
  border-radius: 999px;
  background: #fdf800;
  color: #0f172a;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.85rem;
  flex-wrap: wrap;
}

.panel-title h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 750;
  color: #0f172a;
}

.panel-title small {
  margin-left: auto;
  font-size: 0.72rem;
  color: #64748b;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.pf-desc {
  margin: 0 0 1rem;
  font-size: 0.81rem;
  line-height: 1.55;
  color: #475569;
}

.custom-alloc-box {
  padding: 0.85rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: grid;
  gap: 0.65rem;
  margin-bottom: 0.9rem;
}

.ca-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.74rem;
  font-weight: 700;
  color: #334155;
}

.ca-head em {
  font-style: normal;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: #e2e8f0;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.ca-head em.warn {
  background: #fef3c7;
  color: #b45309;
}

.ratio-bar {
  display: flex;
  height: 7px;
  border-radius: 999px;
  overflow: hidden;
  background: #e2e8f0;
}

.ca-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.45rem;
}

.ca-grid label {
  display: grid;
  gap: 0.25rem;
  font-size: 0.7rem;
  font-weight: 700;
  color: #475569;
}

.ca-grid label span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.ca-grid input {
  width: 100%;
  height: 2.1rem;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 0 0.45rem;
  font-size: 0.82rem;
  font-weight: 700;
  text-align: center;
  background: #ffffff;
  color: #0f172a;
  box-sizing: border-box;
  font-variant-numeric: tabular-nums;
}

.ca-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.ca-presets button {
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #475569;
  font-size: 0.7rem;
  font-weight: 650;
  cursor: pointer;
}

.ca-presets button:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.ca-presets button.norm {
  background: #fef3c7;
  border-color: #f59e0b;
  color: #92400e;
}

.pool-picker {
  margin-bottom: 0.9rem;
}

.field-caption {
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  color: #475569;
  margin-bottom: 0.45rem;
}

.pool-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.pool-chip {
  padding: 0.26rem 0.62rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #475569;
  font-size: 0.73rem;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.pool-chip.selected {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.pf-config-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7rem;
}

.pf-config-grid label {
  display: grid;
  gap: 0.35rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: #475569;
}

.pf-config-grid input,
.pf-config-grid select {
  width: 100%;
  min-height: 2.4rem;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 10px;
  background: #ffffff;
  color: #0f172a;
  padding: 0 0.7rem;
  font-size: 0.82rem;
  font-weight: 600;
  box-sizing: border-box;
  font-variant-numeric: tabular-nums;
}

.date-section {
  margin-top: 0.85rem;
  display: grid;
  gap: 0.5rem;
}

.date-presets-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.date-presets-row > span {
  font-size: 0.74rem;
  font-weight: 700;
  color: #475569;
}

.date-preset-pills {
  display: flex;
  gap: 0.3rem;
}

.date-preset-pills button {
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #475569;
  font-size: 0.7rem;
  font-weight: 650;
  cursor: pointer;
}

.date-preset-pills button:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.run-btn {
  width: 100%;
  margin-top: 1rem;
  min-height: 2.65rem;
  border: 0;
  border-radius: 999px;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.84rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.run-btn:hover:not(:disabled) {
  opacity: 0.92;
  transform: translateY(-1px);
}

.run-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.inline-warning {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.85rem;
  padding: 0.7rem 0.9rem;
  border-radius: 10px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #991b1b;
  font-size: 0.8rem;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
}

.summary-grid div {
  padding: 0.85rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.summary-grid span {
  display: block;
  font-size: 0.72rem;
  font-weight: 650;
  color: #64748b;
  margin-bottom: 0.3rem;
}

.summary-grid strong {
  font-size: 1.05rem;
  font-weight: 750;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.positive {
  color: #16a34a !important;
}

.negative {
  color: #dc2626 !important;
}

.meta-strip {
  margin-top: 0.75rem;
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.74rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.audit-meta-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.audit-pill {
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
}

.audit-pill.audit-significant {
  background: rgba(5, 150, 105, 0.12);
  color: #047857;
}

.audit-pill.audit-moderate {
  background: rgba(217, 119, 6, 0.12);
  color: #b45309;
}

.audit-pill.audit-weak {
  background: rgba(225, 29, 72, 0.1);
  color: #be123c;
}

.pf-placeholder {
  padding: 1.35rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px dashed rgba(15, 23, 42, 0.14);
  color: #64748b;
  font-size: 0.82rem;
  text-align: center;
}

.chart-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
}

.chart-toolbar .panel-title {
  margin-bottom: 0;
}

.chart-tabs {
  display: inline-flex;
  gap: 0.35rem;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
}

.chart-tabs button {
  flex: none;
  min-height: 2.05rem;
  padding: 0 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #ffffff;
  color: #475569;
  font-size: 0.76rem;
  font-weight: 650;
  cursor: pointer;
}

.chart-tabs button[aria-selected="true"] {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.chart-stage {
  position: relative;
}

.pf-chart {
  height: 21.5rem;
}

.chart-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.9);
  color: #64748b;
  font-size: 0.84rem;
  border-radius: 12px;
}

.holdings-section {
  container: holdings / inline-size;
}

.holdings-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.holding-card {
  padding: 0.9rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
  display: grid;
  gap: 0.5rem;
}

.hc-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.4rem;
}

.hc-name-block {
  min-width: 0;
}

.hc-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.hc-title-row strong {
  font-size: 0.85rem;
  color: #0f172a;
}

.hc-sym {
  font-size: 0.7rem;
  color: #64748b;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.hc-signal {
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  background: #e2e8f0;
  color: #475569;
  font-size: 0.68rem;
  font-weight: 700;
  white-space: nowrap;
}

.hc-signal.active {
  background: #0f172a;
  color: #ffffff;
}

.hc-bar {
  height: 5px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
}

.hc-fill {
  height: 100%;
  border-radius: 999px;
}

.hc-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: baseline;
  font-size: 0.72rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.hc-meta strong {
  font-size: 0.96rem;
  color: #0f172a;
}

.export-btn {
  margin-left: auto;
  min-height: 2.1rem;
  padding: 0 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.76rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  cursor: pointer;
}

/* Semantic Responsive Table */
.table-wrapper {
  container-type: inline-size;
  max-block-size: min(440px, 65vh);
  overflow: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.responsive-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}

.responsive-table thead {
  position: sticky;
  inset-block-start: 0;
  z-index: 1;
  background: #ffffff;
}

.responsive-table th,
.responsive-table td {
  text-align: left;
  padding: 0.72rem 0.65rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  color: #334155;
  white-space: nowrap;
}

.responsive-table thead th {
  color: #64748b;
  font-size: 0.73rem;
  font-weight: 700;
  border-bottom: 1px solid rgba(15, 23, 42, 0.1);
}

.responsive-table tbody th {
  font-weight: 650;
  color: #0f172a;
}

.responsive-table td:last-child {
  white-space: normal;
  min-width: 10rem;
}

.side-buy,
.side-sell {
  display: inline-block;
  padding: 0.15rem 0.52rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 750;
}

.side-buy {
  background: rgba(220, 38, 38, 0.1);
  color: #dc2626;
}

.side-sell {
  background: rgba(22, 163, 74, 0.1);
  color: #16a34a;
}

.sub-tab-btn:focus-visible,
.pool-chip:focus-visible,
.run-btn:focus-visible,
.export-btn:focus-visible,
.table-wrapper:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

@container holdings (inline-size < 820px) {
  .holdings-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container holdings (inline-size < 460px) {
  .holdings-grid {
    grid-template-columns: 1fr;
  }
}

@container (inline-size < 600px) {
  .responsive-table,
  .responsive-table thead,
  .responsive-table tbody,
  .responsive-table tr,
  .responsive-table th,
  .responsive-table td {
    display: block;
  }

  .responsive-table thead {
    display: none;
  }

  .responsive-table tr {
    margin-block-end: 0.75rem;
    border: 1px solid rgba(15, 23, 42, 0.08);
    border-radius: 10px;
    padding: 0.45rem 0.75rem;
    background: #f8fafc;
  }

  .responsive-table tbody th,
  .responsive-table td {
    border-bottom: 1px dashed rgba(15, 23, 42, 0.06);
    padding: 0.35rem 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    white-space: normal;
  }

  .responsive-table td:last-child {
    border-bottom: 0;
  }

  .responsive-table tbody th::before,
  .responsive-table td::before {
    content: attr(data-label);
    color: #64748b;
    font-size: 0.72rem;
    font-weight: 650;
  }
}

@media (max-width: 1020px) {
  .pf-workbench {
    grid-template-columns: 1fr;
  }
  .config-panel {
    position: static;
  }
}

@media (max-width: 640px) {
  .pf-config-grid {
    grid-template-columns: 1fr;
  }
  .pf-config-grid input,
  .pf-config-grid select {
    font-size: 16px;
    min-height: 2.65rem;
  }
  .chart-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 0.55rem;
  }
  .chart-tabs {
    max-width: 100%;
  }
  .pf-chart {
    height: 16.5rem;
  }
  .export-btn {
    margin-left: 0;
  }
  .summary-grid,
  .ca-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sub-tab-btn,
  .pool-chip,
  .run-btn {
    transition: none;
  }
}
</style>
