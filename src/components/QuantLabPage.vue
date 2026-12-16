<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CandlestickChart,
  Database,
  Download,
  Flame,
  Globe2,
  Layers,
  Play,
  Save,
  Settings2,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-vue-next'
import {
  DEFAULT_INDEX_CATALOG,
  fetchQuantIndexKLine,
  fetchQuantMarketCard,
  fetchQuantMarketsOverview,
  fetchQuantStrategies,
  fetchQuantSymbols,
  runQuantBacktest,
  saveQuantStrategy,
  type BacktestRequest,
  type BacktestSummary,
  type CurvePoint,
  type IndexCatalogItem,
  type IndexKLineResponse,
  type MarketOverviewResponse,
  type OverviewRange,
  type QuantStrategy,
  type TradeRecord,
} from '../api'
import { toast } from '../utils/toast'
import MarketIndexGrid from './quant/MarketIndexGrid.vue'
import PortfolioStrategyPanel from './quant/PortfolioStrategyPanel.vue'
import FundTimingPanel from './quant/FundTimingPanel.vue'
import XhsSentimentPanel from './quant/XhsSentimentPanel.vue'
import SWCSDashboard from './swcs/SWCSDashboard.vue'

const props = defineProps<{
  isLoggedIn: boolean
}>()

const emit = defineEmits<{
  openLogin: []
}>()

type ChartMode = 'kline' | 'equity' | 'drawdown'

function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const today = new Date()
const twoYearsAgo = new Date(today.getTime() - 730 * 24 * 3600 * 1000)

const defaultStrategies: QuantStrategy[] = [
  { id: 1, name: 'MA Crossover', type: 'ma-cross', description: 'Tracks index trend shifts when the short MA(10) crosses above or below the long MA(30).' },
  { id: 2, name: 'Momentum Breakout', type: 'momentum', description: 'Follows breakouts above the 20-period high and exits below the 20-period low.' },
  { id: 3, name: 'RSI Reversal', type: 'rsi', description: 'Enters when RSI(14) confirms stabilization above 32 and takes profit below 68.' },
  { id: 4, name: 'Custom Multi-Factor', type: 'custom', description: 'Adaptive multi-factor model combining MA12 trend filtering with RSI momentum thresholds.' },
  { id: 5, name: 'Sentiment Contrarian DCA', type: 'sentiment-dca', description: 'Dynamic DCA driven by CNN Fear & Greed (F&G) and VIX: 2x allocation in extreme fear, staged profit-taking in extreme greed.' },
]

const defaultStrategyByType = new Map(defaultStrategies.map(s => [s.type, s]))
const defaultIndexNameBySymbol = new Map(DEFAULT_INDEX_CATALOG.map(i => [i.symbol, i.name]))
const defaultIndexLabelsBySymbol = new Map(DEFAULT_INDEX_CATALOG.map(i => [i.symbol, i.sessionLabels]))
const defaultIndexUnitBySymbol = new Map(DEFAULT_INDEX_CATALOG.map(i => [i.symbol, i.unit]))

const strategies = ref<QuantStrategy[]>(defaultStrategies)
const catalog = ref<IndexCatalogItem[]>(DEFAULT_INDEX_CATALOG)
const availableTimeframes = ref<string[]>(['1D', '1W', '1M'])

const form = reactive<BacktestRequest>({
  symbol: 'SH000300',
  timeframe: '1D',
  strategyType: 'ma-cross',
  initialCapital: 100000,
  positionRatio: 95,
  takeProfit: 0,
  stopLoss: 8,
  trailingStop: 10,
  feeRate: 0.05,
  executionMode: 'next_open',
  dcaIntervalDays: 10,
  startDate: formatLocalDate(twoYearsAgo),
  endDate: formatLocalDate(today),
})

// Market Mini-Chart Grid state
const overviewRange = ref<OverviewRange>('1d')
const marketOverview = ref<MarketOverviewResponse | null>(null)
const overviewLoading = ref(false)
const overviewError = ref<string | null>(null)
const refreshingCards = reactive<Record<string, boolean>>({})

const AUTO_REFRESH_STORAGE_KEY = 'quant_auto_refresh_60s'
const AUTO_REFRESH_INTERVAL_MS = 60_000

function readStoredAutoRefresh(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(AUTO_REFRESH_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const autoRefreshEnabled = ref<boolean>(readStoredAutoRefresh())
const isDocumentVisible = ref<boolean>(typeof document !== 'undefined' ? document.visibilityState === 'visible' : true)
let lastOverviewFetchedAt = 0
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null

// Index K-line state
const klineData = ref<IndexKLineResponse | null>(null)
const klineLoading = ref(false)

// Backtest state (strictly real results, no fake defaults)
const summary = ref<BacktestSummary | null>(null)
const equityCurve = ref<CurvePoint[]>([])
const benchmarkCurve = ref<CurvePoint[]>([])
const drawdownCurve = ref<CurvePoint[]>([])
const tradeRecords = ref<TradeRecord[]>([])
const backtestError = ref<string | null>(null)

const chartMode = ref<ChartMode>('kline')
const activeMode = ref<'single' | 'portfolio' | 'timing' | 'swcs' | 'xhs'>('single')
const portfolioSyncTrigger = ref(0)
const isRunning = ref(false)
const chartRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null

const workspaceTabs: Array<{ key: 'single' | 'portfolio' | 'timing' | 'swcs' | 'xhs'; label: string; icon: any }> = [
  { key: 'single', label: 'Markets & Single Backtest', icon: CandlestickChart },
  { key: 'portfolio', label: 'Global Portfolio', icon: Layers },
  { key: 'timing', label: 'Fund Timing', icon: Target },
  { key: 'swcs', label: 'SWCS System', icon: ShieldCheck },
  { key: 'xhs', label: 'Retail Sentiment', icon: Flame },
]

const datePresets: Array<{ label: string; months: number }> = [
  { label: '6M', months: 6 },
  { label: '1Y', months: 12 },
  { label: '2Y', months: 24 },
  { label: '3Y', months: 36 },
]

const chartModeTabs: Array<{ key: ChartMode; label: string }> = [
  { key: 'kline', label: 'Index K-Line' },
  { key: 'equity', label: 'Strategy vs Buy & Hold' },
  { key: 'drawdown', label: 'Drawdown' },
]

const isLocked = computed(() => !props.isLoggedIn)
const autoRefreshActive = computed(
  () =>
    autoRefreshEnabled.value
    && activeMode.value === 'single'
    && overviewRange.value === '1d'
    && isDocumentVisible.value,
)
const activeStrategy = computed(() => strategies.value.find(item => item.type === form.strategyType) || strategies.value[0])
const activeIndexMeta = computed(() => catalog.value.find(item => item.symbol === form.symbol) || catalog.value[0])
const activeOverviewCard = computed(() => marketOverview.value?.indices.find(item => item.symbol === form.symbol) || null)

const groupedCatalog = computed(() => ([
  { label: 'China A-Share Indices', items: catalog.value.filter(i => i.market === 'CN') },
  { label: 'Hong Kong Indices', items: catalog.value.filter(i => i.market === 'HK') },
  { label: 'US Market Indices', items: catalog.value.filter(i => i.market === 'US') },
  { label: 'Vietnam Market Indices', items: catalog.value.filter(i => i.market === 'VN') },
  { label: 'Global Other Indices', items: catalog.value.filter(i => i.market === 'GLOBAL') },
  { label: 'Spot Gold', items: catalog.value.filter(i => i.market === 'GOLD') },
  { label: 'Crypto (CME)', items: catalog.value.filter(i => i.market === 'CRYPTO') },
  { label: 'Rates & Market Sentiment', items: catalog.value.filter(i => i.market === 'MACRO') },
].filter(g => g.items.length > 0)))

const overviewCards = computed(() => {
  if (summary.value) {
    const excess = summary.value.excessReturn ?? 0
    return [
      {
        label: 'Total Return',
        value: `${summary.value.totalReturn >= 0 ? '+' : ''}${summary.value.totalReturn.toFixed(1)}`,
        suffix: '%',
        tone: summary.value.totalReturn >= 0 ? 'green' : 'red',
        icon: TrendingUp,
      },
      {
        label: 'Excess Return',
        value: `${excess >= 0 ? '+' : ''}${excess.toFixed(1)}`,
        suffix: '%',
        tone: excess >= 0 ? 'green' : 'red',
        icon: BarChart3,
      },
      {
        label: 'Max Drawdown',
        value: summary.value.maxDrawdown.toFixed(1),
        suffix: '%',
        tone: 'red',
        icon: TrendingDown,
      },
      {
        label: 'Win Rate',
        value: summary.value.winRate.toFixed(1),
        suffix: '%',
        tone: 'slate',
        icon: Activity,
      },
    ]
  }

  const totalCount = marketOverview.value?.indices.length ?? 14
  const okCount = marketOverview.value?.indices.filter(i => i.available).length ?? 0
  const card = activeOverviewCard.value
  const pct = card?.changePct

  return [
    {
      label: 'Live Market Feed',
      value: marketOverview.value ? `${okCount}/${totalCount}` : `${catalog.value.length}`,
      suffix: marketOverview.value ? ' Live' : ' Assets',
      tone: 'blue',
      icon: Globe2,
    },
    {
      label: `${activeIndexMeta.value?.name || form.symbol} Latest`,
      value: card?.available && card.price != null ? card.price.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—',
      suffix: card?.available ? (defaultIndexUnitBySymbol.get(card.symbol) || card.unit || '') : '',
      tone: 'slate',
      icon: CandlestickChart,
    },
    {
      label: 'Daily Change',
      value: pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(2)}` : '—',
      suffix: pct != null ? '%' : '',
      tone: pct != null ? (pct >= 0 ? 'red' : 'green') : 'slate',
      icon: TrendingUp,
    },
    {
      label: 'Strategy Models',
      value: strategies.value.length.toString(),
      suffix: ' Models',
      tone: 'blue',
      icon: Database,
    },
  ]
})

function formatMoney(value: number) {
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 })
}

function formatPnl(value: number) {
  if (value === 0) return '—'
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`
}

function formatPct(value?: number) {
  if (value === undefined || value === null || Number.isNaN(value)) return '—'
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

function getKLineChartOption(): echarts.EChartsOption | null {
  if (!klineData.value || !klineData.value.available || !klineData.value.dates.length) {
    return null
  }
  const d = klineData.value
  const hasVolume = d.volumes.some(v => v > 0)
  const isLineOnly = d.kline.every(bar => bar[0] === bar[1] && bar[2] === bar[3])
  const mainLabel = isLineOnly ? 'Value' : 'K-Line'
  const closes = d.kline.map(bar => bar[1])
  const zoomStart = Math.max(0, 100 - Math.min(100, (120 / Math.max(d.dates.length, 1)) * 100))

  const mainSeries: echarts.SeriesOption = isLineOnly
    ? {
        name: mainLabel,
        type: 'line',
        data: closes,
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2.2, color: '#2563eb' },
        itemStyle: { color: '#2563eb' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(37,99,235,0.2)' },
            { offset: 1, color: 'rgba(255,255,255,0)' },
          ]),
        },
      }
    : {
        name: mainLabel,
        type: 'candlestick',
        data: d.kline,
        itemStyle: {
          color: '#dc2626',
          color0: '#16a34a',
          borderColor: '#dc2626',
          borderColor0: '#16a34a',
        },
      }

  if (!hasVolume) {
    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
        backgroundColor: 'rgba(15,23,42,0.92)',
        borderWidth: 0,
        textStyle: { color: '#f8fafc', fontSize: 12 },
      },
      legend: {
        data: [mainLabel, 'MA5', 'MA20'],
        top: 4,
        right: 12,
        textStyle: { color: '#475569', fontSize: 11 },
      },
      grid: { left: 54, right: 18, top: 34, bottom: 32 },
      xAxis: {
        type: 'category',
        data: d.dates,
        boundaryGap: !isLineOnly,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: '#64748b', fontSize: 10 },
        axisTick: { show: false },
      },
      yAxis: {
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)' } },
      },
      dataZoom: [
        { type: 'inside', start: zoomStart, end: 100 },
      ],
      series: [
        mainSeries,
        {
          name: 'MA5',
          type: 'line',
          data: d.ma5,
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#f59e0b' },
        },
        {
          name: 'MA20',
          type: 'line',
          data: d.ma20,
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#10b981' },
        },
      ],
    }
  }

  return {
    animation: false,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15,23,42,0.92)',
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 },
    },
    legend: {
      data: [mainLabel, 'MA5', 'MA20'],
      top: 4,
      right: 12,
      textStyle: { color: '#475569', fontSize: 11 },
    },
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    grid: [
      { left: 54, right: 18, top: 34, height: '56%' },
      { left: 54, right: 18, top: '72%', height: '16%' },
    ],
    xAxis: [
      {
        type: 'category',
        data: d.dates,
        boundaryGap: true,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { show: false },
        axisTick: { show: false },
      },
      {
        type: 'category',
        gridIndex: 1,
        data: d.dates,
        boundaryGap: true,
        axisLine: { lineStyle: { color: '#cbd5e1' } },
        axisLabel: { color: '#64748b', fontSize: 10 },
        axisTick: { show: false },
      },
    ],
    yAxis: [
      {
        scale: true,
        axisLabel: { color: '#64748b', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)' } },
      },
      {
        scale: true,
        gridIndex: 1,
        splitNumber: 2,
        axisLabel: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1], start: zoomStart, end: 100 },
    ],
    series: [
      mainSeries,
      {
        name: 'MA5',
        type: 'line',
        data: d.ma5,
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.5, color: '#f59e0b' },
      },
      {
        name: 'MA20',
        type: 'line',
        data: d.ma20,
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 1.5, color: '#2563eb' },
      },
      {
        name: 'Volume',
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        data: d.volumes,
        itemStyle: { color: 'rgba(100,116,139,0.45)' },
      },
    ],
  }
}

function getEquityChartOption(): echarts.EChartsOption | null {
  if (!equityCurve.value.length) return null
  const dates = equityCurve.value.map(item => item.date)
  const hasBench = benchmarkCurve.value.length === equityCurve.value.length

  const series: echarts.SeriesOption[] = [
    {
      name: 'Strategy NAV',
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: equityCurve.value.map(item => item.value),
      lineStyle: { width: 2.6, color: '#2563eb' },
      itemStyle: { color: '#2563eb' },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: 'rgba(37,99,235,0.2)' },
          { offset: 1, color: 'rgba(255,255,255,0)' },
        ]),
      },
    },
  ]

  if (hasBench) {
    series.push({
      name: `${activeIndexMeta.value?.name || form.symbol} Buy & Hold`,
      type: 'line',
      smooth: true,
      showSymbol: false,
      data: benchmarkCurve.value.map(item => item.value),
      lineStyle: { width: 1.8, type: 'dashed', color: '#64748b' },
      itemStyle: { color: '#64748b' },
    })
  }

  return {
    grid: { left: 56, right: 18, top: 36, bottom: 32 },
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc' } },
    legend: {
      top: 4,
      right: 12,
      textStyle: { color: '#475569', fontSize: 11 },
    },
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
    series,
  }
}

function getDrawdownChartOption(): echarts.EChartsOption | null {
  if (!drawdownCurve.value.length) return null
  return {
    grid: { left: 48, right: 18, top: 32, bottom: 32 },
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(15,23,42,0.92)', borderWidth: 0, textStyle: { color: '#f8fafc' } },
    xAxis: {
      type: 'category',
      data: drawdownCurve.value.map(item => item.date),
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
        name: 'Strategy Drawdown',
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: drawdownCurve.value.map(item => item.value),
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

const hasActiveChartData = computed(() => {
  if (chartMode.value === 'kline') {
    return Boolean(klineData.value?.available && klineData.value.dates.length)
  }
  if (chartMode.value === 'equity') {
    return equityCurve.value.length > 0
  }
  return drawdownCurve.value.length > 0
})

function renderChart() {
  if (!chartRef.value) return
  let option: echarts.EChartsOption | null = null
  if (chartMode.value === 'kline') {
    option = getKLineChartOption()
  } else if (chartMode.value === 'equity') {
    option = getEquityChartOption()
  } else {
    option = getDrawdownChartOption()
  }

  if (!option) {
    chart?.clear()
    return
  }

  chart ||= echarts.init(chartRef.value)
  chart.setOption(option, true)
}

function stopAutoRefreshTimer() {
  if (autoRefreshTimer !== null) {
    clearInterval(autoRefreshTimer)
    autoRefreshTimer = null
  }
}

function syncAutoRefreshTimer() {
  stopAutoRefreshTimer()
  if (!autoRefreshActive.value) return
  autoRefreshTimer = setInterval(() => {
    if (autoRefreshActive.value) {
      void loadMarketsOverview('1d', false, true)
    }
  }, AUTO_REFRESH_INTERVAL_MS)
}

async function loadMarketsOverview(
  range: OverviewRange = overviewRange.value,
  force = false,
  silent = false,
) {
  if (silent && overviewLoading.value) return
  if (!silent) {
    overviewLoading.value = true
    overviewError.value = null
  }
  try {
    const data = await fetchQuantMarketsOverview(range, force)
    if (overviewRange.value === range) {
      marketOverview.value = data
      overviewError.value = null
      lastOverviewFetchedAt = Date.now()
    }
    if (force && !silent && autoRefreshActive.value) {
      syncAutoRefreshTimer()
    }
  } catch (err: any) {
    if (!silent) {
      overviewError.value = err?.message || 'Unable to connect to Quant market feed service'
    }
  } finally {
    if (!silent) {
      overviewLoading.value = false
    }
  }
}

async function handleRefreshSingleCard(symbol: string) {
  if (refreshingCards[symbol]) return
  const reqRange = overviewRange.value
  refreshingCards[symbol] = true
  try {
    const { card, updatedAt } = await fetchQuantMarketCard(symbol, reqRange, true)
    if (marketOverview.value && overviewRange.value === reqRange) {
      const exists = marketOverview.value.indices.some(item => item.symbol === card.symbol)
      const nextIndices = exists
        ? marketOverview.value.indices.map(item => (item.symbol === card.symbol ? card : item))
        : [...marketOverview.value.indices, card]
      marketOverview.value = {
        ...marketOverview.value,
        updatedAt,
        indices: nextIndices,
        unavailableSymbols: nextIndices.filter(item => !item.available).map(item => item.symbol),
      }
    }
    if (!card.available) {
      const displayName = defaultIndexNameBySymbol.get(card.symbol) || card.name
      toast(`${displayName} has no fresh public quote yet`, 'info')
    }
  } catch (err: any) {
    toast(err?.message || 'Failed to refresh instrument quote', 'error')
  } finally {
    refreshingCards[symbol] = false
  }
}

function handleToggleAutoRefresh() {
  const next = !autoRefreshEnabled.value
  autoRefreshEnabled.value = next
  try {
    window.localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, next ? '1' : '0')
  } catch {
    // ignore storage errors
  }
  if (!next) {
    toast('Disabled 60s auto-refresh', 'info')
    return
  }
  if (overviewRange.value !== '1d') {
    toast('60s auto-refresh armed (active on Intraday view)', 'info')
    return
  }
  toast('60s live auto-refresh enabled (Intraday & visible tab only)', 'success')
  if (autoRefreshActive.value && Date.now() - lastOverviewFetchedAt >= AUTO_REFRESH_INTERVAL_MS) {
    void loadMarketsOverview('1d', false, true)
  }
}

function handleVisibilityChange() {
  isDocumentVisible.value = typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  if (autoRefreshActive.value && Date.now() - lastOverviewFetchedAt >= AUTO_REFRESH_INTERVAL_MS) {
    void loadMarketsOverview('1d', false, true)
  }
}

async function loadIndexKLine() {
  klineLoading.value = true
  try {
    klineData.value = await fetchQuantIndexKLine(form.symbol, form.startDate, form.endDate, form.timeframe)
  } catch (err: any) {
    klineData.value = {
      symbol: form.symbol,
      name: activeIndexMeta.value?.name || form.symbol,
      market: activeIndexMeta.value?.market || '',
      available: false,
      error: err?.message || 'Unable to fetch K-line series for this index',
      dates: [],
      kline: [],
      volumes: [],
      ma5: [],
      ma20: [],
      drawdowns: [],
    }
  } finally {
    klineLoading.value = false
    await nextTick()
    if (chartMode.value === 'kline') {
      renderChart()
    }
  }
}

function handleSelectSymbolFromGrid(symbol: string) {
  form.symbol = symbol
  chartMode.value = 'kline'
}

function handleRangeChange(range: OverviewRange) {
  overviewRange.value = range
  loadMarketsOverview(range, false)
}

async function handleRunBacktest() {
  if (isLocked.value) {
    emit('openLogin')
    return
  }
  isRunning.value = true
  backtestError.value = null
  try {
    const result = await runQuantBacktest({ ...form })
    summary.value = result.summary
    equityCurve.value = result.equityCurve
    benchmarkCurve.value = result.benchmarkCurve || []
    drawdownCurve.value = result.drawdownCurve
    tradeRecords.value = result.trades
    chartMode.value = 'equity'
    toast('Backtest completed', 'success')
  } catch (err: any) {
    const errMsg = err?.message || 'Backtest failed. Check index data or service status.'
    backtestError.value = errMsg
    toast(errMsg, 'error')
  } finally {
    isRunning.value = false
    await nextTick()
    renderChart()
  }
}

async function handleSaveStrategy() {
  if (isLocked.value) {
    emit('openLogin')
    return
  }
  try {
    await saveQuantStrategy({ ...form, name: activeStrategy.value.name })
    toast('Strategy configuration saved', 'success')
  } catch (err: any) {
    toast(err.message || 'Failed to save strategy', 'error')
  }
}

function handleExportTrades() {
  if (!tradeRecords.value.length) {
    toast('No trade records to export', 'info')
    return
  }
  const headers = ['Time', 'Side', 'Symbol', 'Price', 'Quantity', 'PnL', 'Note']
  const rows = tradeRecords.value.map(t => [
    t.time,
    t.side,
    t.symbol,
    t.price,
    t.quantity,
    t.pnl,
    `"${(t.note || '').replace(/"/g, '""')}"`,
  ])
  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `trades_${form.symbol}_${form.strategyType}.csv`
  a.click()
  URL.revokeObjectURL(url)
  toast('Trade log exported', 'success')
}

function handleResize() {
  chart?.resize()
}

function selectStrategy(type: QuantStrategy['type']) {
  activeMode.value = 'single'
  form.strategyType = type
}

function selectWorkspace(mode: 'single' | 'portfolio' | 'timing' | 'swcs' | 'xhs') {
  activeMode.value = mode
}

function handleOpenKlineFromTiming(symbol: string) {
  form.symbol = symbol
  chartMode.value = 'kline'
  activeMode.value = 'single'
}

function handleOpenPortfolioFromSWCS() {
  portfolioSyncTrigger.value += 1
  activeMode.value = 'portfolio'
}

function applyDatePreset(months: number) {
  const now = new Date()
  const start = new Date(now.getTime() - months * 30.4 * 24 * 3600 * 1000)
  form.startDate = formatLocalDate(start)
  form.endDate = formatLocalDate(now)
}

function onWorkspaceKeydown(event: KeyboardEvent, idx: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const dir = event.key === 'ArrowRight' ? 1 : -1
  const next = (idx + dir + workspaceTabs.length) % workspaceTabs.length
  selectWorkspace(workspaceTabs[next].key)
}

function onStrategyKeydown(event: KeyboardEvent, idx: number) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' || !strategies.value.length) return
  event.preventDefault()
  const dir = event.key === 'ArrowRight' ? 1 : -1
  const next = (idx + dir + strategies.value.length) % strategies.value.length
  selectStrategy(strategies.value[next].type)
}

watch(chartMode, () => nextTick(renderChart))

watch(
  [() => form.symbol, () => form.timeframe, () => form.startDate, () => form.endDate],
  () => {
    loadIndexKLine()
  },
)

watch(activeMode, async (mode) => {
  if (mode === 'single') {
    chart?.dispose()
    chart = null
    await nextTick()
    renderChart()
  }
})

watch(autoRefreshActive, () => {
  syncAutoRefreshTimer()
})

onMounted(async () => {
  try {
    const [strategyList, symbolsMeta] = await Promise.all([
      fetchQuantStrategies().catch(() => []),
      fetchQuantSymbols().catch(() => null),
    ])
    if (strategyList && strategyList.length) {
      strategies.value = strategyList.map(item => {
        const local = defaultStrategyByType.get(item.type)
        return local
          ? { ...item, name: local.name, description: local.description }
          : item
      })
    }
    if (symbolsMeta) {
      if (symbolsMeta.catalog?.length) {
        catalog.value = symbolsMeta.catalog.map(item => ({
          ...item,
          name: defaultIndexNameBySymbol.get(item.symbol) || item.name,
          unit: defaultIndexUnitBySymbol.get(item.symbol) || item.unit,
          sessionLabels: defaultIndexLabelsBySymbol.get(item.symbol) || item.sessionLabels,
        }))
      }
      if (symbolsMeta.timeframes?.length) availableTimeframes.value = symbolsMeta.timeframes
    }
  } catch {
    // Keep built-in catalog
  }

  await Promise.all([
    loadMarketsOverview(overviewRange.value, false),
    loadIndexKLine(),
  ])
  window.addEventListener('resize', handleResize)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  syncAutoRefreshTimer()
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopAutoRefreshTimer()
  chart?.dispose()
  chart = null
})
</script>

<template>
  <section class="quant-page" :class="{ locked: isLocked }">
    <div class="quant-inner">
      <header class="quant-hero">
        <svg class="quant-hero-bg-curve" viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="heroCurveStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stop-color="#818cf8" stop-opacity="0" />
              <stop offset="45%" stop-color="#818cf8" stop-opacity="0.35" />
              <stop offset="100%" stop-color="#ffffff" stop-opacity="0.55" />
            </linearGradient>
            <linearGradient id="heroCurveFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#6366f1" stop-opacity="0.16" />
              <stop offset="100%" stop-color="#6366f1" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,145 C85,138 130,96 210,104 C285,112 330,68 410,74 C475,80 525,38 600,26 L600,180 L0,180 Z"
            fill="url(#heroCurveFill)"
          />
          <path
            d="M0,145 C85,138 130,96 210,104 C285,112 330,68 410,74 C475,80 525,38 600,26"
            fill="none"
            stroke="url(#heroCurveStroke)"
            stroke-width="1.5"
          />
        </svg>

        <div class="quant-hero-main">
          <div class="quant-hero-top">
            <span class="quant-kicker">QUANT LAB</span>
            <span class="quant-top-sep">/</span>
            <div class="quant-status">
              <span class="quant-status-dot" :class="{ ready: !isLocked }"></span>
              {{ isLocked ? 'Preview' : 'Live' }}
            </div>
          </div>
          <h1>Quant Lab</h1>
          <p class="quant-subtitle">Global Indices · Gold &amp; Rates · Strategy Backtesting</p>
        </div>

        <div class="quant-hero-aside">
          <div class="quant-aside-item">
            <span class="aside-label">MODEL</span>
            <strong>{{ activeMode === 'swcs' ? 'SWCS System' : activeMode === 'portfolio' ? 'Global Portfolio' : activeMode === 'timing' ? 'Fund Timing' : activeMode === 'xhs' ? 'Retail Sentiment' : activeStrategy.name }}</strong>
          </div>
          <div class="quant-aside-divider"></div>
          <div class="quant-aside-item">
            <span class="aside-label">{{ activeMode === 'single' ? 'TARGET' : 'UNIVERSE' }}</span>
            <strong>
              {{ activeMode === 'swcs' ? 'Eq / Bd / Au / Cs' : activeMode === 'portfolio' ? 'Multi-Asset · Risk Parity' : activeMode === 'timing' ? '8-Holding Odds Radar' : activeMode === 'xhs' ? 'Contrarian Crowd Radar' : (activeIndexMeta?.name || form.symbol) }}<em v-if="activeMode === 'single'" class="aside-tf">{{ form.timeframe }}</em>
            </strong>
          </div>
        </div>
      </header>

      <!-- 一级工作区切换 -->
      <nav class="workspace-nav" aria-label="Quant Lab modules">
        <div class="workspace-tabs" role="tablist" aria-label="Switch quant module">
          <button
            v-for="(tab, idx) in workspaceTabs"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeMode === tab.key"
            :tabindex="activeMode === tab.key ? 0 : -1"
            class="workspace-tab-btn"
            @click="selectWorkspace(tab.key)"
            @keydown="onWorkspaceKeydown($event, idx)"
          >
            <component :is="tab.icon" :size="16" />
            <span>{{ tab.label }}</span>
          </button>
        </div>
      </nav>

      <div v-if="activeMode === 'swcs'" class="swcs-stage">
        <SWCSDashboard
          :isLoggedIn="isLoggedIn"
          @openLogin="$emit('openLogin')"
          @openBacktest="handleOpenPortfolioFromSWCS"
        />
      </div>

      <div v-else-if="activeMode === 'portfolio'" class="portfolio-stage">
        <PortfolioStrategyPanel
          :is-logged-in="isLoggedIn"
          :catalog="catalog"
          :sync-trigger="portfolioSyncTrigger"
          @open-login="$emit('openLogin')"
        />
      </div>

      <div v-else-if="activeMode === 'timing'" class="timing-stage">
        <FundTimingPanel @open-kline="handleOpenKlineFromTiming" />
      </div>

      <div v-else-if="activeMode === 'xhs'" class="xhs-stage">
        <XhsSentimentPanel
          :is-logged-in="isLoggedIn"
          @open-login="$emit('openLogin')"
          @open-swcs="activeMode = 'swcs'"
        />
      </div>

      <template v-else>
        <div class="quant-overview">
          <article v-for="card in overviewCards" :key="card.label" class="quant-metric" :class="`tone-${card.tone}`">
            <div class="quant-metric-head">
              <span>{{ card.label }}</span>
              <component :is="card.icon" :size="16" />
            </div>
            <strong>{{ card.value }}<small v-if="card.suffix">{{ card.suffix }}</small></strong>
          </article>
        </div>

        <MarketIndexGrid
          :selected-symbol="form.symbol"
          :overview="marketOverview"
          :loading="overviewLoading"
          :range="overviewRange"
          :error-message="overviewError"
          :refreshing-symbols="refreshingCards"
          :auto-refresh="autoRefreshEnabled"
          :auto-refresh-active="autoRefreshActive"
          @select="handleSelectSymbolFromGrid"
          @change-range="handleRangeChange"
          @refresh="loadMarketsOverview(overviewRange, true)"
          @refresh-card="handleRefreshSingleCard"
          @toggle-auto-refresh="handleToggleAutoRefresh"
        />

        <!-- 二级单标策略选项卡 -->
        <div class="strategy-selector">
          <div class="strategy-tabs" role="tablist" aria-label="Single-asset strategy selector">
            <button
              v-for="(strategy, idx) in strategies"
              :key="strategy.type"
              type="button"
              role="tab"
              :aria-selected="form.strategyType === strategy.type"
              :tabindex="form.strategyType === strategy.type ? 0 : -1"
              class="strategy-tab-btn"
              :class="{ active: form.strategyType === strategy.type }"
              @click="selectStrategy(strategy.type)"
              @keydown="onStrategyKeydown($event, idx)"
            >
              {{ strategy.name }}
            </button>
          </div>
        </div>

        <div class="quant-workbench">
          <aside class="quant-panel config-panel">
            <div v-if="isLocked" class="locked-callout">
              <strong>Sign in to unlock strategy backtesting</strong>
              <span>Browse live index quotes and K-lines freely; sign in to run backtests, save configs, and export trade logs.</span>
              <button type="button" @click="$emit('openLogin')">Sign In</button>
            </div>

            <div class="panel-title">
              <Settings2 :size="17" />
              <h2>Strategy Config</h2>
            </div>

            <p class="strategy-desc">{{ activeStrategy.description }}</p>

            <div class="config-grid">
              <label>
                <span>Benchmark / Index</span>
                <select v-model="form.symbol">
                  <optgroup v-for="group in groupedCatalog" :key="group.label" :label="group.label">
                    <option v-for="item in group.items" :key="item.symbol" :value="item.symbol">
                      {{ item.name }} ({{ item.symbol }})
                    </option>
                  </optgroup>
                </select>
              </label>
              <label>
                <span>Timeframe</span>
                <select v-model="form.timeframe">
                  <option v-for="tf in availableTimeframes" :key="tf" :value="tf">
                    {{ tf === '1D' ? 'Daily (1D)' : tf === '1W' ? 'Weekly (1W)' : 'Monthly (1M)' }}
                  </option>
                </select>
              </label>
              <label>
                <span>Initial Capital</span>
                <input v-model.number="form.initialCapital" type="number" min="1000" :disabled="isLocked" />
              </label>
              <label>
                <span>Position Size %</span>
                <input v-model.number="form.positionRatio" type="number" min="1" max="100" :disabled="isLocked" />
              </label>

              <template v-if="form.strategyType !== 'sentiment-dca'">
                <label>
                  <span>Take Profit % (0 = Uncapped)</span>
                  <input v-model.number="form.takeProfit" type="number" min="0" :disabled="isLocked" />
                </label>
                <label>
                  <span>Stop Loss %</span>
                  <input v-model.number="form.stopLoss" type="number" min="0" :disabled="isLocked" />
                </label>
                <label>
                  <span>Trailing Stop %</span>
                  <input v-model.number="form.trailingStop" type="number" min="0" max="90" :disabled="isLocked" />
                </label>
              </template>
              <template v-else>
                <label>
                  <span>DCA Interval (Days)</span>
                  <input v-model.number="form.dcaIntervalDays" type="number" min="1" max="90" :disabled="isLocked" />
                </label>
                <div class="dca-rule-hint">
                  F&amp;G&lt;25 or VIX&gt;25 → 2× Buy · F&amp;G&gt;75 → Trim 25%
                </div>
              </template>

              <label>
                <span>One-Way Fee %</span>
                <input v-model.number="form.feeRate" type="number" min="0" max="2" step="0.01" :disabled="isLocked" />
              </label>
              <label>
                <span>Fill Price</span>
                <select v-model="form.executionMode" :disabled="isLocked">
                  <option value="next_open">T+1 Open</option>
                  <option value="close">Same-Day Close</option>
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
                    @click="applyDatePreset(p.months)"
                  >
                    {{ p.label }}
                  </button>
                </div>
              </div>
              <div class="config-grid">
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

            <div class="config-actions">
              <button class="run-btn" type="button" :disabled="isRunning" @click="handleRunBacktest">
                <Play :size="15" />
                {{ isLocked ? 'Sign In to Run' : isRunning ? 'Running...' : 'Run Backtest' }}
              </button>
              <button class="soft-btn" type="button" @click="handleSaveStrategy">
                <Save :size="15" />
                Save Strategy
              </button>
            </div>
          </aside>

          <main class="quant-main">
            <section class="quant-panel result-panel">
              <div class="panel-title">
                <BarChart3 :size="17" />
                <h2>Backtest Summary</h2>
                <small v-if="summary">
                  {{ summary.dataSource ? `${summary.dataSource} · ` : '' }}{{ summary.actualStartDate }} ~ {{ summary.actualEndDate }} · {{ summary.lastRunAt }}
                </small>
                <small v-else>{{ activeIndexMeta?.name || form.symbol }} ({{ form.symbol }})</small>
              </div>

              <div v-if="backtestError" class="inline-warning" role="alert">
                <AlertTriangle :size="16" />
                <span>{{ backtestError }}</span>
              </div>

              <div v-if="summary" class="summary-grid">
                <div>
                  <span>Total Return</span>
                  <strong :class="summary.totalReturn >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.totalReturn) }}</strong>
                </div>
                <div>
                  <span>Buy &amp; Hold</span>
                  <strong :class="(summary.benchmarkReturn ?? 0) >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.benchmarkReturn) }}</strong>
                </div>
                <div>
                  <span>Excess Return</span>
                  <strong :class="(summary.excessReturn ?? 0) >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.excessReturn) }}</strong>
                </div>
                <div>
                  <span>CAGR</span>
                  <strong>{{ formatPct(summary.annualReturn) }}</strong>
                </div>
                <div>
                  <span>Max Drawdown</span>
                  <strong class="negative">{{ summary.maxDrawdown.toFixed(1) }}%</strong>
                </div>
                <div>
                  <span>Sharpe Ratio</span>
                  <strong>{{ summary.sharpe }}</strong>
                </div>
                <div>
                  <span>Win Rate</span>
                  <strong>{{ summary.winRate.toFixed(1) }}%</strong>
                </div>
                <div>
                  <span>Trades</span>
                  <strong>{{ summary.trades }}</strong>
                </div>
              </div>

              <div v-if="summary" class="summary-meta-line">
                <span v-if="summary.strategyNote">{{ summary.strategyNote }}</span>
                <span class="audit-meta-group">
                  <span v-if="summary.auditLabel" class="audit-pill" :class="`audit-${summary.auditStatus || 'moderate'}`">
                    Strategy Audit · {{ summary.auditLabel }}
                  </span>
                  <template v-if="summary.probabilisticSharpePct != null">
                    PSR {{ summary.probabilisticSharpePct.toFixed(0) }}% · t={{ (summary.sharpeTStat ?? 0).toFixed(2) }} · 95% Daily CVaR {{ (summary.cvar95Pct ?? 0).toFixed(1) }}% ·
                  </template>
                  Calmar {{ summary.calmar ?? '—' }} · Fees ¥{{ (summary.totalFees ?? 0).toFixed(0) }}
                </span>
              </div>

              <div v-else class="summary-placeholder">
                Choose an instrument, date range, and parameters on the left, then click "Run Backtest" to evaluate returns and trade records on real historical data.
              </div>
            </section>

            <section class="quant-panel chart-panel">
              <div class="chart-toolbar">
                <div class="panel-title">
                  <TrendingUp :size="17" />
                  <h2>{{ chartMode === 'kline' ? `${activeIndexMeta?.name || form.symbol} Historical K-Line` : chartMode === 'equity' ? 'Strategy NAV vs Buy & Hold' : 'Strategy Drawdown Curve' }}</h2>
                  <span v-if="chartMode === 'kline' && klineData?.source" class="source-pill">{{ klineData.source }}</span>
                </div>
                <div class="chart-tabs" role="tablist" aria-label="Chart view tabs">
                  <button
                    v-for="ct in chartModeTabs"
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
                <div ref="chartRef" class="quant-chart"></div>

                <div v-if="chartMode === 'kline' && klineLoading" class="chart-overlay">
                  Loading public K-line data...
                </div>
                <div v-else-if="chartMode === 'kline' && klineData && !klineData.available" class="chart-overlay warn">
                  <AlertTriangle :size="20" />
                  <strong>{{ activeIndexMeta?.name || klineData.name }} ({{ klineData.symbol }}) K-line data unavailable</strong>
                  <span>{{ klineData.error }}</span>
                </div>
                <div v-else-if="chartMode !== 'kline' && !hasActiveChartData" class="chart-overlay">
                  <span>No backtest yet — click "Run Backtest" to plot the {{ chartMode === 'equity' ? 'NAV comparison' : 'drawdown' }} curve</span>
                </div>
              </div>
            </section>
          </main>
        </div>

        <section class="quant-panel trades-panel">
          <div class="panel-title">
            <Activity :size="17" />
            <h2>Trade Ledger</h2>
            <button class="export-btn" type="button" @click="isLocked ? $emit('openLogin') : handleExportTrades()">
              <Download :size="14" />
              {{ isLocked ? 'Sign In to Export' : 'Export CSV' }}
            </button>
          </div>
          <div
            v-if="tradeRecords.length"
            tabindex="0"
            role="region"
            aria-label="Backtest trade ledger"
            class="table-wrapper"
          >
            <table class="responsive-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Side</th>
                  <th>Symbol</th>
                  <th>Price</th>
                  <th>Qty</th>
                  <th>PnL</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="trade in tradeRecords" :key="trade.id">
                  <th scope="row" data-label="Time">{{ trade.time }}</th>
                  <td data-label="Side">
                    <span :class="trade.side === 'BUY' ? 'side-buy' : 'side-sell'">{{ trade.side }}</span>
                  </td>
                  <td data-label="Symbol">{{ trade.symbol }}</td>
                  <td data-label="Price">{{ formatMoney(trade.price) }}</td>
                  <td data-label="Qty">{{ trade.quantity }}</td>
                  <td data-label="PnL" :class="{ positive: trade.pnl > 0, negative: trade.pnl < 0 }">{{ formatPnl(trade.pnl) }}</td>
                  <td data-label="Note">{{ trade.note }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="trades-empty">
            No backtest executions yet. Run a backtest to inspect fill-by-fill trade records.
          </div>
        </section>
      </template>
    </div>
  </section>
</template>

<style scoped>
.quant-page {
  min-height: 100dvh;
  padding: 5.75rem 0 4rem;
  background: #f8fafc;
  color: #0f172a;
  overflow-x: clip;
}

.quant-inner {
  width: 100%;
  max-width: var(--nav-content-max-width, 1140px);
  margin: 0 auto;
  padding: 0 1.25rem;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
}

/* ── Institutional Minimal Dark Hero ── */
.quant-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1.5rem;
  padding: 1.55rem 2rem;
  border-radius: 20px;
  background:
    radial-gradient(36rem 18rem at 92% -10%, rgba(99, 102, 241, 0.22), transparent 65%),
    linear-gradient(135deg, #0b0f19 0%, #111827 58%, #0f172a 100%);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.09),
    0 20px 44px -22px rgba(15, 23, 42, 0.42);
  color: #ffffff;
}

.quant-hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.035) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: linear-gradient(90deg, transparent 12%, rgba(0, 0, 0, 0.85) 100%);
  -webkit-mask-image: linear-gradient(90deg, transparent 12%, rgba(0, 0, 0, 0.85) 100%);
  pointer-events: none;
  z-index: 0;
}

.quant-hero-bg-curve {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 62%;
  height: 100%;
  pointer-events: none;
  z-index: 0;
}

.quant-hero-main,
.quant-hero-aside {
  position: relative;
  z-index: 1;
}

.quant-hero-top {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 0.6rem;
  flex-wrap: wrap;
}

.quant-kicker {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.52);
}

.quant-top-sep {
  color: rgba(255, 255, 255, 0.22);
  font-size: 0.72rem;
}

.quant-hero h1 {
  margin: 0;
  font-size: clamp(1.65rem, 1.3rem + 1.2vw, 2.05rem);
  line-height: 1.15;
  font-weight: 750;
  letter-spacing: -0.03em;
  background: linear-gradient(180deg, #ffffff 0%, rgba(255, 255, 255, 0.78) 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.quant-subtitle {
  margin: 0.45rem 0 0;
  color: rgba(255, 255, 255, 0.48);
  font-size: 0.84rem;
  font-weight: 500;
  letter-spacing: 0.05em;
  line-height: 1.5;
}

.quant-status {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  color: rgba(255, 255, 255, 0.78);
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
}

.quant-hero-aside {
  display: flex;
  align-items: center;
  gap: 1.4rem;
  padding: 0.9rem 1.35rem;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.04);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  flex-shrink: 0;
}

.quant-aside-item {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.aside-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.64rem;
  font-weight: 650;
  letter-spacing: 0.12em;
  color: rgba(255, 255, 255, 0.42);
}

.quant-aside-item strong {
  display: inline-flex;
  align-items: center;
  font-size: 0.94rem;
  font-weight: 700;
  color: #ffffff;
  white-space: nowrap;
}

.aside-tf {
  margin-left: 0.45rem;
  padding: 0.1rem 0.42rem;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.09);
  color: rgba(255, 255, 255, 0.78);
  font-style: normal;
  font-size: 0.7rem;
  font-weight: 650;
}

.quant-aside-divider {
  width: 1px;
  height: 2.1rem;
  background: rgba(255, 255, 255, 0.1);
}

.quant-status-dot {
  width: 0.44rem;
  height: 0.44rem;
  border-radius: 50%;
  background: #f59e0b;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.18);
}

.quant-status-dot.ready {
  background: #10b981;
  box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.18);
}

/* ── Overview Metrics ── */
.quant-overview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1rem;
}

.quant-metric {
  padding: 1.2rem 1.25rem;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.quant-metric:hover {
  border-color: rgba(0, 0, 0, 0.16);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.04);
}

.quant-metric-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.quant-metric-head svg {
  color: rgba(0, 0, 0, 0.45);
}

.quant-metric span {
  color: rgba(0, 0, 0, 0.56);
  font-size: 0.78rem;
  font-weight: 650;
}

.quant-metric strong {
  color: #111111;
  font-size: 1.65rem;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.quant-metric small {
  margin-left: 0.22rem;
  color: rgba(0, 0, 0, 0.45);
  font-size: 0.78rem;
  font-weight: 600;
}

.tone-green strong,
.positive {
  color: #16a34a !important;
}

.tone-red strong,
.negative {
  color: #dc2626 !important;
}

/* ── Primary Workspace Bar & Secondary Strategy Tabs ── */
.workspace-nav {
  border-bottom: 1px solid rgba(15, 23, 42, 0.1);
}

.workspace-tabs {
  display: flex;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
  gap: 0.35rem;
}

.workspace-tabs::-webkit-scrollbar,
.strategy-tabs::-webkit-scrollbar,
.chart-tabs::-webkit-scrollbar {
  display: none;
}

.workspace-tab-btn {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.68rem 1.05rem;
  border: 0;
  border-radius: 10px 10px 0 0;
  background: transparent;
  color: #64748b;
  font-size: 0.86rem;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease;
}

.workspace-tab-btn:hover {
  color: #0f172a;
  background: rgba(15, 23, 42, 0.03);
}

.workspace-tab-btn[aria-selected="true"] {
  color: #0f172a;
  background: #ffffff;
}

.workspace-tab-btn[aria-selected="true"]::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  border-block-end: 2.5px solid #0f172a;
}

.strategy-selector {
  margin-bottom: -0.25rem;
}

.strategy-tabs {
  display: flex;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;
  gap: 0.5rem;
  padding-block: 0.1rem;
}

.strategy-tab-btn,
.chart-tabs button {
  flex: none;
  min-height: 2.25rem;
  padding: 0.4rem 1.05rem;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: #ffffff;
  color: #475569;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 650;
  white-space: nowrap;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.strategy-tab-btn:hover,
.chart-tabs button:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.strategy-tab-btn.active,
.chart-tabs button[aria-selected="true"] {
  background: #0f172a;
  color: #ffffff;
  border-color: #0f172a;
}

.dca-rule-hint {
  grid-column: 1 / -1;
  padding: 0.48rem 0.7rem;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #475569;
  font-size: 0.72rem;
  font-weight: 650;
}

.summary-meta-line {
  margin-top: 0.7rem;
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.45rem;
  font-size: 0.73rem;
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

/* ── Workbench Layout ── */
.quant-workbench {
  display: grid;
  grid-template-columns: minmax(18rem, 0.78fr) minmax(0, 1.22fr);
  gap: 1.25rem;
  align-items: start;
}

.quant-panel {
  min-width: 0;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  transition: border-color 0.2s ease;
}

.config-panel {
  position: sticky;
  top: 5.25rem;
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

.config-panel,
.result-panel,
.chart-panel,
.trades-panel {
  padding: 1.35rem;
}

.locked-callout {
  margin-bottom: 1.15rem;
  padding: 1rem;
  border-radius: 12px;
  background: #111111;
  color: #ffffff;
  display: grid;
  gap: 0.5rem;
}

.locked-callout strong {
  font-size: 0.9rem;
  font-weight: 750;
}

.locked-callout span {
  color: rgba(255, 255, 255, 0.72);
  font-size: 0.8rem;
  line-height: 1.55;
}

.locked-callout button {
  width: max-content;
  min-height: 2.2rem;
  padding: 0 1rem;
  margin-top: 0.15rem;
  border: 0;
  border-radius: 999px;
  background: #FDF800;
  color: #111111;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 750;
  transition: transform 0.15s ease;
}

.locked-callout button:hover {
  transform: translateY(-1px);
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 1rem;
  flex-wrap: wrap;
}

.panel-title h2 {
  margin: 0;
  color: #111111;
  font-size: 1rem;
  font-weight: 750;
}

.panel-title svg {
  color: #111111;
}

.panel-title small {
  margin-left: auto;
  color: rgba(0, 0, 0, 0.45);
  font-size: 0.74rem;
  font-weight: 600;
}

.source-pill {
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 0.68rem;
  font-weight: 650;
}

.strategy-desc {
  min-height: 2.8rem;
  margin: 0 0 1rem;
  color: rgba(0, 0, 0, 0.58);
  line-height: 1.6;
  font-size: 0.84rem;
}

.config-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.config-grid label {
  display: grid;
  gap: 0.4rem;
  color: rgba(0, 0, 0, 0.65);
  font-size: 0.74rem;
  font-weight: 700;
}

.config-grid input,
.config-grid select {
  width: 100%;
  min-height: 2.5rem;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 10px;
  background: #ffffff;
  color: #111111;
  padding: 0 0.75rem;
  font-size: 0.84rem;
  font-weight: 600;
  outline: none;
  box-sizing: border-box;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.config-grid input:focus,
.config-grid select:focus {
  border-color: #111111;
  box-shadow: 0 0 0 3px rgba(17, 17, 17, 0.08);
}

.config-grid input:disabled,
.config-grid select:disabled {
  cursor: not-allowed;
  background: #f8fafc;
  color: rgba(0, 0, 0, 0.4);
}

.config-actions {
  display: flex;
  gap: 0.65rem;
  margin-top: 1.15rem;
}

.run-btn,
.soft-btn,
.export-btn {
  min-height: 2.6rem;
  border-radius: 999px;
  border: 1px solid transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  cursor: pointer;
  font-size: 0.84rem;
  font-weight: 700;
  transition: background 0.2s ease, transform 0.15s ease, border-color 0.2s ease;
}

.run-btn {
  flex: 1;
  background: #111111;
  color: #ffffff;
}

.run-btn:hover:not(:disabled) {
  background: #27272a;
  transform: translateY(-1px);
}

.run-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.soft-btn,
.export-btn {
  padding: 0 1rem;
  background: #ffffff;
  border-color: rgba(0, 0, 0, 0.12);
  color: #111111;
}

.soft-btn:hover,
.export-btn:hover {
  border-color: #111111;
  background: #fafaf9;
}

.export-btn {
  margin-left: auto;
  min-height: 2.2rem;
  font-size: 0.78rem;
}

.quant-main {
  min-width: 0;
  display: grid;
  gap: 1.25rem;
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
  gap: 0.75rem;
}

.summary-grid div {
  padding: 0.9rem;
  border-radius: 12px;
  background: #fafaf9;
  border: 1px solid rgba(0, 0, 0, 0.06);
}

.summary-grid span {
  display: block;
  color: rgba(0, 0, 0, 0.52);
  font-size: 0.74rem;
  font-weight: 650;
  margin-bottom: 0.35rem;
}

.summary-grid strong {
  color: #111111;
  font-size: 1.08rem;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.summary-placeholder,
.trades-empty {
  padding: 1.25rem;
  border-radius: 12px;
  background: #fafaf9;
  border: 1px dashed rgba(0, 0, 0, 0.12);
  color: rgba(0, 0, 0, 0.55);
  font-size: 0.84rem;
  text-align: center;
}

.chart-toolbar {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: center;
  margin-bottom: 0.75rem;
  flex-wrap: wrap;
}

.chart-toolbar .panel-title {
  margin-bottom: 0;
}

.chart-tabs {
  display: inline-flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.chart-tabs button {
  min-height: 2.1rem;
  padding: 0 0.85rem;
  font-size: 0.78rem;
}

.chart-stage {
  position: relative;
}

.quant-chart {
  height: 22rem;
}

.chart-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 1.5rem;
  text-align: center;
  background: rgba(255, 255, 255, 0.92);
  border-radius: 12px;
  color: #475569;
  font-size: 0.86rem;
}

.chart-overlay.warn {
  color: #92400e;
  background: rgba(255, 251, 235, 0.95);
}

.trades-panel .panel-title {
  margin-bottom: 0.9rem;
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
  font-size: 0.81rem;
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
  padding: 0.74rem 0.65rem;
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
  width: max-content;
  padding: 0.18rem 0.55rem;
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

.workspace-tab-btn:focus-visible,
.strategy-tab-btn:focus-visible,
.chart-tabs button:focus-visible,
.run-btn:focus-visible,
.soft-btn:focus-visible,
.export-btn:focus-visible,
.table-wrapper:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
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
    padding: 0.36rem 0;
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

/* ── Responsive ── */
@media (max-width: 900px) {
  .config-panel {
    position: static;
  }
  .quant-hero {
    flex-direction: column;
    align-items: flex-start;
  }
  .quant-hero-aside {
    width: 100%;
    box-sizing: border-box;
    justify-content: space-between;
  }
  .quant-overview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .quant-workbench {
    grid-template-columns: 1fr;
  }
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .quant-page {
    padding: calc(4.25rem + env(safe-area-inset-top, 0px)) 0 calc(2.75rem + env(safe-area-inset-bottom, 0px));
  }
  .quant-inner {
    padding: 0 0.9rem;
    gap: 1.15rem;
  }
  .quant-hero {
    padding: 1.35rem;
    border-radius: 14px;
    gap: 1.1rem;
  }
  .quant-hero-aside {
    padding: 0.8rem 1rem;
    gap: 0.9rem;
    flex-wrap: wrap;
  }
  .workspace-tab-btn {
    padding: 0.58rem 0.8rem;
    font-size: 0.8rem;
  }
  .quant-subtitle {
    font-size: 0.8rem;
  }
  .quant-overview {
    grid-template-columns: 1fr;
    gap: 0.75rem;
  }
  .quant-metric {
    padding: 1rem 1.1rem;
    border-radius: 14px;
  }
  .quant-panel {
    border-radius: 14px;
  }
  .config-panel,
  .result-panel,
  .chart-panel,
  .trades-panel {
    padding: 1.1rem;
  }
  .config-grid {
    grid-template-columns: 1fr;
    gap: 0.65rem;
  }
  .config-grid input,
  .config-grid select {
    min-height: 2.75rem;
    font-size: 16px;
  }
  .quant-chart {
    height: 16.5rem;
  }
  .config-actions,
  .chart-toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 0.6rem;
  }
  .strategy-desc {
    min-height: auto;
  }
}

@media (max-width: 420px) {
  .quant-aside-divider {
    display: none;
  }
}
</style>
