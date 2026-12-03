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
  Globe2,
  Play,
  Save,
  Settings2,
  TrendingDown,
  TrendingUp,
} from 'lucide-vue-next'
import {
  DEFAULT_INDEX_CATALOG,
  fetchQuantIndexKLine,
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
  { id: 1, name: '均线交叉', type: 'ma-cross', description: '使用短周期均线 (MA10) 上穿/下穿长周期均线 (MA30) 捕捉指数趋势切换。' },
  { id: 2, name: '动量突破', type: 'momentum', description: '当指数突破前 20 期高点时顺势跟踪，跌破前 20 期低点时止损离场。' },
  { id: 3, name: 'RSI 反转', type: 'rsi', description: '基于 RSI(14) 超卖超买区间识别情绪极端点，捕捉指数均值回归机会。' },
  { id: 4, name: '自定义模型', type: 'custom', description: '结合 MA12 趋势过滤与 RSI 动量阈值的多因子自适应组合策略。' },
]

const strategies = ref<QuantStrategy[]>(defaultStrategies)
const catalog = ref<IndexCatalogItem[]>(DEFAULT_INDEX_CATALOG)
const availableTimeframes = ref<string[]>(['1D', '1W', '1M'])

const form = reactive<BacktestRequest>({
  symbol: 'SH000300',
  timeframe: '1D',
  strategyType: 'ma-cross',
  initialCapital: 100000,
  positionRatio: 50,
  takeProfit: 15,
  stopLoss: 8,
  startDate: formatLocalDate(twoYearsAgo),
  endDate: formatLocalDate(today),
})

// Market Mini-Chart Grid state
const overviewRange = ref<OverviewRange>('1d')
const marketOverview = ref<MarketOverviewResponse | null>(null)
const overviewLoading = ref(false)
const overviewError = ref<string | null>(null)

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
const isSWCSActive = ref(false)
const isRunning = ref(false)
const chartRef = ref<HTMLDivElement | null>(null)
let chart: echarts.ECharts | null = null

const isLocked = computed(() => !props.isLoggedIn)
const activeStrategy = computed(() => strategies.value.find(item => item.type === form.strategyType) || strategies.value[0])
const activeIndexMeta = computed(() => catalog.value.find(item => item.symbol === form.symbol) || catalog.value[0])
const activeOverviewCard = computed(() => marketOverview.value?.indices.find(item => item.symbol === form.symbol) || null)

const groupedCatalog = computed(() => ([
  { label: '中国 A 股指数', items: catalog.value.filter(i => i.market === 'CN') },
  { label: '香港市场指数', items: catalog.value.filter(i => i.market === 'HK') },
  { label: '美国市场指数', items: catalog.value.filter(i => i.market === 'US') },
  { label: '黄金现货', items: catalog.value.filter(i => i.market === 'GOLD') },
  { label: '美债与市场情绪', items: catalog.value.filter(i => i.market === 'MACRO') },
]))

const overviewCards = computed(() => {
  if (summary.value) {
    const excess = summary.value.excessReturn ?? 0
    return [
      {
        label: '策略总收益',
        value: `${summary.value.totalReturn >= 0 ? '+' : ''}${summary.value.totalReturn.toFixed(1)}`,
        suffix: '%',
        tone: summary.value.totalReturn >= 0 ? 'green' : 'red',
        icon: TrendingUp,
      },
      {
        label: '相对基准超额',
        value: `${excess >= 0 ? '+' : ''}${excess.toFixed(1)}`,
        suffix: '%',
        tone: excess >= 0 ? 'green' : 'red',
        icon: BarChart3,
      },
      {
        label: '最大回撤',
        value: summary.value.maxDrawdown.toFixed(1),
        suffix: '%',
        tone: 'red',
        icon: TrendingDown,
      },
      {
        label: '胜率',
        value: summary.value.winRate.toFixed(1),
        suffix: '%',
        tone: 'slate',
        icon: Activity,
      },
    ]
  }

  const totalCount = marketOverview.value?.indices.length ?? 13
  const okCount = marketOverview.value?.indices.filter(i => i.available).length ?? 0
  const card = activeOverviewCard.value
  const pct = card?.changePct

  return [
    {
      label: '公开资产看板',
      value: marketOverview.value ? `${okCount}/${totalCount}` : `${catalog.value.length}`,
      suffix: marketOverview.value ? '可用' : '项',
      tone: 'blue',
      icon: Globe2,
    },
    {
      label: `${activeIndexMeta.value?.name || form.symbol} 最新`,
      value: card?.available && card.price != null ? card.price.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—',
      suffix: card?.available && card.unit ? card.unit : '',
      tone: 'slate',
      icon: CandlestickChart,
    },
    {
      label: '当前涨跌幅',
      value: pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(2)}` : '—',
      suffix: pct != null ? '%' : '',
      tone: pct != null ? (pct >= 0 ? 'red' : 'green') : 'slate',
      icon: TrendingUp,
    },
    {
      label: '策略模型',
      value: strategies.value.length.toString(),
      suffix: '套',
      tone: 'blue',
      icon: Database,
    },
  ]
})

function formatMoney(value: number) {
  return value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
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
  const mainLabel = isLineOnly ? '数值' : 'K线'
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
        name: '成交量',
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
      name: '策略净值',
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
      name: `${activeIndexMeta.value?.name || form.symbol} 买入持有`,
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
        name: '策略回撤',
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

async function loadMarketsOverview(range: OverviewRange = overviewRange.value, force = false) {
  overviewLoading.value = true
  overviewError.value = null
  try {
    marketOverview.value = await fetchQuantMarketsOverview(range, force)
  } catch (err: any) {
    overviewError.value = err?.message || '无法连接量化行情服务，请检查服务是否启动'
  } finally {
    overviewLoading.value = false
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
      error: err?.message || '公开行情接口暂时无法获取该指数 K 线',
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
    toast('策略回测执行完成！', 'success')
  } catch (err: any) {
    const errMsg = err?.message || '回测执行失败，请检查该指数数据或量化服务状态'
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
    toast('策略配置已保存', 'success')
  } catch (err: any) {
    toast(err.message || '保存策略失败', 'error')
  }
}

function handleExportTrades() {
  if (!tradeRecords.value.length) {
    toast('暂无交易记录可导出', 'info')
    return
  }
  const headers = ['时间', '方向', '标的', '价格', '数量', '收益', '备注']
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
  toast('交易记录导出成功', 'success')
}

function handleResize() {
  chart?.resize()
}

function selectStrategy(type: QuantStrategy['type']) {
  isSWCSActive.value = false
  form.strategyType = type
}

function selectSWCS() {
  isSWCSActive.value = true
}

watch(chartMode, () => nextTick(renderChart))

watch(
  [() => form.symbol, () => form.timeframe, () => form.startDate, () => form.endDate],
  () => {
    loadIndexKLine()
  },
)

watch(isSWCSActive, async (active) => {
  if (!active) {
    chart?.dispose()
    chart = null
    await nextTick()
    renderChart()
  }
})

onMounted(async () => {
  try {
    const [strategyList, symbolsMeta] = await Promise.all([
      fetchQuantStrategies().catch(() => []),
      fetchQuantSymbols().catch(() => null),
    ])
    if (strategyList && strategyList.length) {
      strategies.value = strategyList
    }
    if (symbolsMeta) {
      if (symbolsMeta.catalog?.length) catalog.value = symbolsMeta.catalog
      if (symbolsMeta.timeframes?.length) availableTimeframes.value = symbolsMeta.timeframes
    }
  } catch {
    // 保留内置目录
  }

  await Promise.all([
    loadMarketsOverview(overviewRange.value, false),
    loadIndexKLine(),
  ])
  window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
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
          <h1>量化实验室</h1>
          <p class="quant-subtitle">全球指数 · 黄金美债 · 策略回测</p>
        </div>

        <div class="quant-hero-aside">
          <div class="quant-aside-item">
            <span class="aside-label">MODEL</span>
            <strong>{{ isSWCSActive ? 'SWCS 安睡系统' : activeStrategy.name }}</strong>
          </div>
          <div class="quant-aside-divider"></div>
          <div class="quant-aside-item">
            <span class="aside-label">{{ isSWCSActive ? 'MARKET' : 'TARGET' }}</span>
            <strong>
              {{ isSWCSActive ? 'A股 / 港股' : (activeIndexMeta?.name || form.symbol) }}<em v-if="!isSWCSActive" class="aside-tf">{{ form.timeframe }}</em>
            </strong>
          </div>
        </div>
      </header>

      <div class="quant-overview">
        <article v-for="card in overviewCards" :key="card.label" class="quant-metric" :class="`tone-${card.tone}`">
          <div class="quant-metric-head">
            <span>{{ card.label }}</span>
            <component :is="card.icon" :size="16" />
          </div>
          <strong>{{ card.value }}<small v-if="card.suffix">{{ card.suffix }}</small></strong>
        </article>
      </div>

      <div class="strategy-selector">
        <div class="strategy-tabs" role="tablist" aria-label="策略模型切换">
          <button
            v-for="strategy in strategies"
            :key="strategy.type"
            type="button"
            role="tab"
            :aria-selected="!isSWCSActive && form.strategyType === strategy.type"
            class="strategy-tab-btn"
            :class="{ active: !isSWCSActive && form.strategyType === strategy.type }"
            @click="selectStrategy(strategy.type)"
          >
            {{ strategy.name }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="isSWCSActive"
            class="strategy-tab-btn swcs-tab"
            :class="{ active: isSWCSActive }"
            @click="selectSWCS"
          >
            🛡️ SWCS 安睡系统
          </button>
        </div>
      </div>

      <div v-if="isSWCSActive" class="swcs-stage">
        <SWCSDashboard :isLoggedIn="isLoggedIn" @openLogin="$emit('openLogin')" />
      </div>

      <template v-else>
        <MarketIndexGrid
          :selected-symbol="form.symbol"
          :overview="marketOverview"
          :loading="overviewLoading"
          :range="overviewRange"
          :error-message="overviewError"
          @select="handleSelectSymbolFromGrid"
          @change-range="handleRangeChange"
          @refresh="loadMarketsOverview(overviewRange, true)"
        />

        <div class="quant-workbench">
          <aside class="quant-panel config-panel">
            <div v-if="isLocked" class="locked-callout">
              <strong>登录后解锁策略回测</strong>
              <span>核心指数看板与 K 线可免登录实时浏览；登录后可运行回测、保存策略并导出成交流水。</span>
              <button type="button" @click="$emit('openLogin')">登录账户</button>
            </div>

            <div class="panel-title">
              <Settings2 :size="17" />
              <h2>策略配置</h2>
            </div>

            <p class="strategy-desc">{{ activeStrategy.description }}</p>

            <div class="config-grid">
              <label>
                <span>指数标的</span>
                <select v-model="form.symbol">
                  <optgroup v-for="group in groupedCatalog" :key="group.label" :label="group.label">
                    <option v-for="item in group.items" :key="item.symbol" :value="item.symbol">
                      {{ item.name }} ({{ item.symbol }})
                    </option>
                  </optgroup>
                </select>
              </label>
              <label>
                <span>K 线周期</span>
                <select v-model="form.timeframe">
                  <option v-for="tf in availableTimeframes" :key="tf" :value="tf">
                    {{ tf === '1D' ? '日线 (1D)' : tf === '1W' ? '周线 (1W)' : '月线 (1M)' }}
                  </option>
                </select>
              </label>
              <label>
                <span>初始资金</span>
                <input v-model.number="form.initialCapital" type="number" min="1000" :disabled="isLocked" />
              </label>
              <label>
                <span>仓位比例 %</span>
                <input v-model.number="form.positionRatio" type="number" min="1" max="100" :disabled="isLocked" />
              </label>
              <label>
                <span>止盈 %</span>
                <input v-model.number="form.takeProfit" type="number" min="0" :disabled="isLocked" />
              </label>
              <label>
                <span>止损 %</span>
                <input v-model.number="form.stopLoss" type="number" min="0" :disabled="isLocked" />
              </label>
              <label>
                <span>开始日期</span>
                <input v-model="form.startDate" type="date" />
              </label>
              <label>
                <span>结束日期</span>
                <input v-model="form.endDate" type="date" />
              </label>
            </div>

            <div class="config-actions">
              <button class="run-btn" type="button" :disabled="isRunning" @click="handleRunBacktest">
                <Play :size="15" />
                {{ isLocked ? '登录运行' : isRunning ? '回测中...' : '运行回测' }}
              </button>
              <button class="soft-btn" type="button" @click="handleSaveStrategy">
                <Save :size="15" />
                保存策略
              </button>
            </div>
          </aside>

          <main class="quant-main">
            <section class="quant-panel result-panel">
              <div class="panel-title">
                <BarChart3 :size="17" />
                <h2>回测摘要</h2>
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
                  <span>总收益率</span>
                  <strong :class="summary.totalReturn >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.totalReturn) }}</strong>
                </div>
                <div>
                  <span>基准买持收益</span>
                  <strong :class="(summary.benchmarkReturn ?? 0) >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.benchmarkReturn) }}</strong>
                </div>
                <div>
                  <span>超额收益</span>
                  <strong :class="(summary.excessReturn ?? 0) >= 0 ? 'positive' : 'negative'">{{ formatPct(summary.excessReturn) }}</strong>
                </div>
                <div>
                  <span>年化收益</span>
                  <strong>{{ formatPct(summary.annualReturn) }}</strong>
                </div>
                <div>
                  <span>最大回撤</span>
                  <strong class="negative">{{ summary.maxDrawdown.toFixed(1) }}%</strong>
                </div>
                <div>
                  <span>夏普比率</span>
                  <strong>{{ summary.sharpe }}</strong>
                </div>
                <div>
                  <span>胜率</span>
                  <strong>{{ summary.winRate.toFixed(1) }}%</strong>
                </div>
                <div>
                  <span>交易次数</span>
                  <strong>{{ summary.trades }}</strong>
                </div>
              </div>

              <div v-else class="summary-placeholder">
                选择左侧标的、日期与策略参数后点击「运行回测」，系统将使用真实公开指数数据计算收益对比与交易明细。
              </div>
            </section>

            <section class="quant-panel chart-panel">
              <div class="chart-toolbar">
                <div class="panel-title">
                  <TrendingUp :size="17" />
                  <h2>{{ chartMode === 'kline' ? `${activeIndexMeta?.name || form.symbol} 历史 K 线` : chartMode === 'equity' ? '策略净值 vs 买入持有' : '策略回撤曲线' }}</h2>
                  <span v-if="chartMode === 'kline' && klineData?.source" class="source-pill">{{ klineData.source }}</span>
                </div>
                <div class="chart-tabs">
                  <button type="button" :class="{ active: chartMode === 'kline' }" @click="chartMode = 'kline'">指数 K 线</button>
                  <button type="button" :class="{ active: chartMode === 'equity' }" @click="chartMode = 'equity'">策略 vs 基准</button>
                  <button type="button" :class="{ active: chartMode === 'drawdown' }" @click="chartMode = 'drawdown'">回撤曲线</button>
                </div>
              </div>

              <div class="chart-stage">
                <div ref="chartRef" class="quant-chart"></div>

                <div v-if="chartMode === 'kline' && klineLoading" class="chart-overlay">
                  正在拉取真实公开 K 线...
                </div>
                <div v-else-if="chartMode === 'kline' && klineData && !klineData.available" class="chart-overlay warn">
                  <AlertTriangle :size="20" />
                  <strong>{{ klineData.name }} ({{ klineData.symbol }}) 暂无可用 K 线数据</strong>
                  <span>{{ klineData.error }}</span>
                </div>
                <div v-else-if="chartMode !== 'kline' && !hasActiveChartData" class="chart-overlay">
                  <span>尚未运行回测 — 点击左侧「运行回测」查看{{ chartMode === 'equity' ? '净值对比' : '回撤' }}曲线</span>
                </div>
              </div>
            </section>
          </main>
        </div>

        <section class="quant-panel trades-panel">
          <div class="panel-title">
            <Activity :size="17" />
            <h2>交易记录</h2>
            <button class="export-btn" type="button" @click="isLocked ? $emit('openLogin') : handleExportTrades()">
              <Download :size="14" />
              {{ isLocked ? '登录导出' : '导出结果' }}
            </button>
          </div>
          <div v-if="tradeRecords.length" class="trade-table">
            <div class="trade-row trade-head">
              <span>时间</span><span>方向</span><span>标的</span><span>价格</span><span>数量</span><span>收益</span><span>备注</span>
            </div>
            <div v-for="trade in tradeRecords" :key="trade.id" class="trade-row">
              <span>{{ trade.time }}</span>
              <span :class="trade.side === 'BUY' ? 'side-buy' : 'side-sell'">{{ trade.side }}</span>
              <span>{{ trade.symbol }}</span>
              <span>{{ formatMoney(trade.price) }}</span>
              <span>{{ trade.quantity }}</span>
              <span :class="{ positive: trade.pnl > 0, negative: trade.pnl < 0 }">{{ formatPnl(trade.pnl) }}</span>
              <span>{{ trade.note }}</span>
            </div>
          </div>
          <div v-else class="trades-empty">
            暂无真实回测成交记录，运行回测后将在此展示逐笔买卖流水。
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
  background: #ffffff;
  color: #111111;
}

.quant-inner {
  width: 100%;
  max-width: var(--nav-content-max-width, 1140px);
  margin: 0 auto;
  padding: 0 1.25rem;
  box-sizing: border-box;
  display: grid;
  gap: 1.5rem;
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

/* ── Strategy Tabs ── */
.strategy-selector {
  margin-bottom: -0.25rem;
}

.strategy-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.strategy-tab-btn,
.chart-tabs button {
  min-height: 2.35rem;
  padding: 0.45rem 1.15rem;
  border: 1px solid rgba(0, 0, 0, 0.1);
  border-radius: 999px;
  background: #ffffff;
  color: rgba(0, 0, 0, 0.65);
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 650;
  white-space: nowrap;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.strategy-tab-btn:hover,
.chart-tabs button:hover {
  border-color: #111111;
  color: #111111;
}

.strategy-tab-btn.active,
.chart-tabs button.active {
  background: #111111;
  color: #ffffff;
  border-color: #111111;
}

.strategy-tab-btn.swcs-tab {
  border-color: rgba(0, 0, 0, 0.14);
  background: #fafaf9;
  color: #111111;
}

.strategy-tab-btn.swcs-tab.active {
  background: #FDF800;
  border-color: #FDF800;
  color: #111111;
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
  border: 1px solid rgba(0, 0, 0, 0.08);
  transition: border-color 0.2s ease;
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

.trade-table {
  overflow-x: auto;
  scrollbar-gutter: stable;
}

.trade-row {
  min-width: 44rem;
  display: grid;
  grid-template-columns: 1fr 0.65fr 1fr 0.8fr 0.7fr 0.8fr 1.25fr;
  gap: 0.8rem;
  align-items: center;
  padding: 0.82rem 0.4rem;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.72);
  font-size: 0.82rem;
  font-weight: 600;
}

.trade-head {
  border-top: 0;
  color: rgba(0, 0, 0, 0.45);
  font-size: 0.74rem;
  font-weight: 700;
}

.side-buy,
.side-sell {
  width: max-content;
  padding: 0.22rem 0.6rem;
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

/* ── Responsive ── */
@media (max-width: 900px) {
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
    padding: 4.75rem 0 3rem;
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
    font-size: 0.9rem;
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
</style>
