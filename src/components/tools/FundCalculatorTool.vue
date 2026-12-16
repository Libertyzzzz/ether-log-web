<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import * as echarts from 'echarts'
import { ArrowUpRight } from 'lucide-vue-next'

type CalcTab = 'recovery' | 'topup' | 'dca-kelly'

const router = useRouter()
const activeTab = ref<CalcTab>('recovery')

// Tab 1: Drawdown & Recovery
const drawdownPct = ref(30)
const DRAWDOWN_PRESETS = [10, 20, 30, 50, 60]

const recoveryGainPct = computed(() => {
  const d = Math.min(95, Math.max(1, drawdownPct.value)) / 100
  return (d / (1 - d)) * 100
})

const cagrRecoveryRows = computed(() => {
  const neededFactor = 1 + recoveryGainPct.value / 100
  return [8, 12, 15, 20].map((annualRate) => {
    const years = Math.log(neededFactor) / Math.log(1 + annualRate / 100)
    return {
      annualRate,
      years: Number.isFinite(years) ? years.toFixed(1) : '--',
    }
  })
})

const recoveryChartRef = ref<HTMLDivElement | null>(null)
let recoveryChart: echarts.ECharts | null = null
let recoveryObserver: ResizeObserver | null = null

function renderRecoveryChart() {
  if (!recoveryChartRef.value) return
  if (!recoveryChart) {
    recoveryChart = echarts.init(recoveryChartRef.value)
  }
  const points: Array<[number, number]> = []
  for (let d = 5; d <= 80; d += 5) {
    const g = (d / (100 - d)) * 100
    points.push([d, Number(g.toFixed(2))])
  }
  const curD = Math.min(85, Math.max(1, drawdownPct.value))
  const curG = Number(((curD / (100 - curD)) * 100).toFixed(2))

  recoveryChart.setOption({
    grid: { left: 48, right: 20, top: 28, bottom: 32 },
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const pt = Array.isArray(params) ? params[0] : params
        const val = pt?.data
        if (!Array.isArray(val)) return ''
        return `Drawdown <b>-${val[0]}%</b> · Recovery <b>+${val[1]}%</b>`
      },
    },
    xAxis: {
      type: 'value',
      min: 0,
      max: 85,
      axisLabel: { formatter: '-{value}%', color: '#64748b', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.14)' } },
    },
    yAxis: {
      type: 'value',
      axisLabel: { formatter: '+{value}%', color: '#64748b', fontSize: 11 },
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.14)' } },
    },
    series: [
      {
        type: 'line',
        smooth: true,
        showSymbol: false,
        data: points,
        lineStyle: { width: 3, color: '#2563eb' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(37, 99, 235, 0.22)' },
            { offset: 1, color: 'rgba(37, 99, 235, 0.01)' },
          ]),
        },
      },
      {
        type: 'scatter',
        symbolSize: 12,
        data: [[curD, curG]],
        itemStyle: { color: '#ef4444', borderColor: '#ffffff', borderWidth: 2 },
        label: {
          show: true,
          position: 'top',
          formatter: `-${curD}% → +${curG.toFixed(1)}%`,
          color: '#0f172a',
          fontWeight: 700,
          fontSize: 11,
        },
      },
    ],
  })
}

// Tab 2: Top-up Dilution
const topupForm = reactive({
  currentMarketValue: 70000,
  currentReturnPct: -30,
  addAmount: 30000,
})

function computeTopupOutcome(mv: number, retPct: number, add: number) {
  const clampedRet = Math.max(-95, Math.min(300, retPct))
  const r = clampedRet / 100
  const originalCost = mv / (1 + r)
  const newCost = originalCost + Math.max(0, add)
  const newValue = mv + Math.max(0, add)
  const newReturnPct = newCost > 0 ? ((newValue / newCost) - 1) * 100 : 0
  const oldNeedGain = r < 0 ? ((1 / (1 + r)) - 1) * 100 : 0
  const newNeedGain = newReturnPct < 0 ? ((newCost / newValue) - 1) * 100 : 0
  return {
    newCost,
    newReturnPct,
    newNeedGain,
    gainReductionPp: oldNeedGain - newNeedGain,
  }
}

const topupResult = computed(() =>
  computeTopupOutcome(topupForm.currentMarketValue, topupForm.currentReturnPct, topupForm.addAmount),
)

const topupScenarios = computed(() =>
  [0.5, 1, 2, 3].map((mult) => {
    const add = Math.round(topupForm.currentMarketValue * mult)
    const out = computeTopupOutcome(topupForm.currentMarketValue, topupForm.currentReturnPct, add)
    return {
      label: `${mult}× Value`,
      addAmount: add,
      newReturnPct: out.newReturnPct,
      newNeedGain: out.newNeedGain,
      reductionPp: out.gainReductionPp,
    }
  }),
)

// Tab 3: DCA & Quarter-Kelly
const dcaForm = reactive({
  monthlyAmount: 3000,
  years: 5,
  annualReturnPct: 10,
  winRatePct: 58,
  payoffRatio: 1.6,
})

const dcaSummary = computed(() => {
  const months = Math.max(1, Math.round(dcaForm.years * 12))
  const monthlyRate = dcaForm.annualReturnPct / 100 / 12
  let balance = 0
  const labels: string[] = []
  const principals: number[] = []
  const totals: number[] = []

  for (let m = 1; m <= months; m++) {
    balance = (balance + dcaForm.monthlyAmount) * (1 + monthlyRate)
    if (m % 12 === 0 || m === months) {
      labels.push(`${Math.ceil(m / 12)}Y`)
      principals.push(Math.round(dcaForm.monthlyAmount * m))
      totals.push(Math.round(balance))
    }
  }
  const totalPrincipal = dcaForm.monthlyAmount * months
  return {
    totalPrincipal,
    finalValue: balance,
    profit: balance - totalPrincipal,
    labels,
    principals,
    totals,
  }
})

const kellySummary = computed(() => {
  const p = Math.min(99, Math.max(1, dcaForm.winRatePct)) / 100
  const q = 1 - p
  const b = Math.max(0.1, dcaForm.payoffRatio)
  const rawKelly = (b * p - q) / b
  const fullKellyPct = Math.max(0, rawKelly * 100)
  const quarterKellyPct = Math.min(100, fullKellyPct * 0.25)
  return {
    hasEdge: rawKelly > 0,
    quarterKellyPct,
  }
})

const dcaChartRef = ref<HTMLDivElement | null>(null)
let dcaChart: echarts.ECharts | null = null
let dcaObserver: ResizeObserver | null = null

function renderDcaChart() {
  if (!dcaChartRef.value) return
  if (!dcaChart) {
    dcaChart = echarts.init(dcaChartRef.value)
  }
  const s = dcaSummary.value
  dcaChart.setOption({
    grid: { left: 56, right: 20, top: 32, bottom: 28 },
    tooltip: { trigger: 'axis' },
    legend: { top: 0, right: 8, textStyle: { color: '#64748b', fontSize: 11 } },
    xAxis: {
      type: 'category',
      data: s.labels,
      axisLabel: { color: '#64748b', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: '#64748b',
        fontSize: 11,
        formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)),
      },
      splitLine: { lineStyle: { color: 'rgba(148,163,184,0.14)' } },
    },
    series: [
      {
        name: 'Projected Total',
        type: 'line',
        smooth: true,
        data: s.totals,
        lineStyle: { width: 3, color: '#10b981' },
        itemStyle: { color: '#10b981' },
        areaStyle: { color: 'rgba(16, 185, 129, 0.14)' },
      },
      {
        name: 'Principal Invested',
        type: 'line',
        smooth: true,
        data: s.principals,
        lineStyle: { width: 2, type: 'dashed', color: '#94a3b8' },
        itemStyle: { color: '#94a3b8' },
      },
    ],
  })
}

function formatMoney(val: number): string {
  return `$${Math.round(val).toLocaleString('en-US')}`
}

watch(drawdownPct, () => {
  if (activeTab.value === 'recovery') renderRecoveryChart()
})

watch(
  () => [dcaForm.monthlyAmount, dcaForm.years, dcaForm.annualReturnPct],
  () => {
    if (activeTab.value === 'dca-kelly') renderDcaChart()
  },
)

watch(activeTab, async (tab) => {
  await nextTick()
  if (tab === 'recovery') {
    recoveryChart?.dispose()
    recoveryChart = null
    renderRecoveryChart()
    if (recoveryChartRef.value && !recoveryObserver) {
      recoveryObserver = new ResizeObserver(() => recoveryChart?.resize())
      recoveryObserver.observe(recoveryChartRef.value)
    }
  } else if (tab === 'dca-kelly') {
    dcaChart?.dispose()
    dcaChart = null
    renderDcaChart()
    if (dcaChartRef.value && !dcaObserver) {
      dcaObserver = new ResizeObserver(() => dcaChart?.resize())
      dcaObserver.observe(dcaChartRef.value)
    }
  }
})

onMounted(async () => {
  await nextTick()
  renderRecoveryChart()
  if (recoveryChartRef.value) {
    recoveryObserver = new ResizeObserver(() => recoveryChart?.resize())
    recoveryObserver.observe(recoveryChartRef.value)
  }
})

onUnmounted(() => {
  recoveryObserver?.disconnect()
  dcaObserver?.disconnect()
  recoveryChart?.dispose()
  dcaChart?.dispose()
})
</script>

<template>
  <div class="fc-wrap">
    <!-- Top Bar: Segmented Tabs + Quiet Quant Lab Link -->
    <div class="fc-topbar">
      <div class="fc-tabs" role="tablist" aria-label="Calculator modes">
        <button type="button" class="fc-tab" :class="{ active: activeTab === 'recovery' }" @click="activeTab = 'recovery'">Recovery</button>
        <button type="button" class="fc-tab" :class="{ active: activeTab === 'topup' }" @click="activeTab = 'topup'">Average Down</button>
        <button type="button" class="fc-tab" :class="{ active: activeTab === 'dca-kelly' }" @click="activeTab = 'dca-kelly'">DCA · Kelly</button>
      </div>

      <a href="/quant-lab" class="fc-quant-link" @click.prevent="router.push('/quant-lab')">
        <span>Open Quant Lab</span>
        <ArrowUpRight :size="14" />
      </a>
    </div>

    <!-- Tab 1: Recovery -->
    <section v-if="activeTab === 'recovery'" class="fc-split">
      <div class="fc-card fc-hero-controls">
        <div class="fc-big-metrics">
          <div class="fc-metric">
            <span>Drawdown</span>
            <strong class="neg">-{{ drawdownPct }}%</strong>
          </div>
          <span class="fc-metric-arrow">→</span>
          <div class="fc-metric">
            <span>Gain to Break Even</span>
            <strong class="blue">+{{ recoveryGainPct.toFixed(2) }}%</strong>
          </div>
        </div>

        <input v-model.number="drawdownPct" type="range" min="1" max="85" step="1" class="fc-range" />

        <div class="fc-presets">
          <button
            v-for="p in DRAWDOWN_PRESETS"
            :key="p"
            type="button"
            class="fc-chip"
            :class="{ active: drawdownPct === p }"
            @click="drawdownPct = p"
          >-{{ p }}%</button>
        </div>

        <div class="fc-years-strip">
          <div v-for="row in cagrRecoveryRows" :key="row.annualRate" class="fc-year-cell">
            <span>@ {{ row.annualRate }}% CAGR</span>
            <strong>{{ row.years }} yrs</strong>
          </div>
        </div>
      </div>

      <div class="fc-card">
        <div ref="recoveryChartRef" class="fc-chart-box"></div>
      </div>
    </section>

    <!-- Tab 2: Top-up Dilution -->
    <section v-else-if="activeTab === 'topup'" class="fc-split">
      <div class="fc-card">
        <div class="fc-inputs-3">
          <label class="fc-input-item">
            <span>Current Value</span>
            <input v-model.number="topupForm.currentMarketValue" type="number" min="100" step="1000" />
          </label>
          <label class="fc-input-item">
            <span>Current P&amp;L (%)</span>
            <input v-model.number="topupForm.currentReturnPct" type="number" min="-90" max="200" step="1" />
          </label>
          <label class="fc-input-item">
            <span>Capital to Add</span>
            <input v-model.number="topupForm.addAmount" type="number" min="0" step="1000" />
          </label>
        </div>

        <div class="fc-big-metrics compact">
          <div class="fc-metric">
            <span>New P&amp;L %</span>
            <strong :class="topupResult.newReturnPct < 0 ? 'neg' : 'pos'">
              {{ topupResult.newReturnPct >= 0 ? '+' : '' }}{{ topupResult.newReturnPct.toFixed(2) }}%
            </strong>
          </div>
          <div class="fc-metric">
            <span>New Breakeven Gain</span>
            <strong class="blue">+{{ topupResult.newNeedGain.toFixed(2) }}%</strong>
          </div>
        </div>
      </div>

      <div class="fc-card">
        <table class="fc-table">
          <thead>
            <tr>
              <th>Scale</th>
              <th>Added Cash</th>
              <th>New P&amp;L</th>
              <th>Breakeven Gain</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in topupScenarios" :key="row.label">
              <td><strong>{{ row.label }}</strong></td>
              <td>{{ formatMoney(row.addAmount) }}</td>
              <td class="neg">{{ row.newReturnPct.toFixed(2) }}%</td>
              <td class="blue"><strong>+{{ row.newNeedGain.toFixed(2) }}%</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- Tab 3: DCA + Quarter-Kelly -->
    <section v-else class="fc-split">
      <div class="fc-card">
        <div class="fc-inputs-3">
          <label class="fc-input-item">
            <span>Monthly DCA ($)</span>
            <input v-model.number="dcaForm.monthlyAmount" type="number" min="100" step="500" />
          </label>
          <label class="fc-input-item">
            <span>Horizon (Yrs)</span>
            <input v-model.number="dcaForm.years" type="number" min="1" max="40" step="1" />
          </label>
          <label class="fc-input-item">
            <span>Expected CAGR (%)</span>
            <input v-model.number="dcaForm.annualReturnPct" type="number" min="0" max="40" step="0.5" />
          </label>
        </div>

        <div class="fc-big-metrics compact">
          <div class="fc-metric">
            <span>Projected Value</span>
            <strong class="pos">{{ formatMoney(dcaSummary.finalValue) }}</strong>
          </div>
          <div class="fc-metric">
            <span>Net Gain</span>
            <strong class="blue">+{{ formatMoney(dcaSummary.profit) }}</strong>
          </div>
        </div>

        <div class="fc-kelly-bar">
          <label class="fc-kelly-input">
            <span>Win %</span>
            <input v-model.number="dcaForm.winRatePct" type="number" min="1" max="99" step="1" />
          </label>
          <label class="fc-kelly-input">
            <span>Payoff Ratio</span>
            <input v-model.number="dcaForm.payoffRatio" type="number" min="0.1" max="10" step="0.1" />
          </label>
          <div class="fc-kelly-result">
            <span>1/4 Kelly Cap</span>
            <strong>{{ kellySummary.hasEdge ? `${kellySummary.quarterKellyPct.toFixed(1)}%` : '0%' }}</strong>
          </div>
        </div>
      </div>

      <div class="fc-card">
        <div ref="dcaChartRef" class="fc-chart-box"></div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.fc-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.fc-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.fc-tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.3rem;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 12px;
}

.fc-tab {
  height: 34px;
  padding: 0 1rem;
  border-radius: 9px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.fc-tab.active {
  background: #0b1120;
  color: #ffffff;
}

.fc-quant-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.42rem 0.9rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #2563eb;
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.fc-quant-link:hover {
  border-color: rgba(37, 99, 235, 0.35);
  background: #eff6ff;
}

.fc-split {
  display: grid;
  grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 1.15rem;
  align-items: stretch;
}

.fc-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1.1rem;
}

.fc-big-metrics {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.fc-big-metrics.compact {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}

.fc-metric {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.fc-metric span {
  font-size: 0.78rem;
  font-weight: 600;
  color: #64748b;
}

.fc-metric strong {
  font-size: clamp(1.55rem, 2.5vw, 2.05rem);
  font-weight: 800;
  letter-spacing: -0.025em;
  font-variant-numeric: tabular-nums;
  color: #0f172a;
}

.fc-metric-arrow {
  font-size: 1.25rem;
  color: #cbd5e1;
}

.neg { color: #dc2626 !important; }
.pos { color: #059669 !important; }
.blue { color: #2563eb !important; }

.fc-range {
  width: 100%;
  accent-color: #2563eb;
}

.fc-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.fc-chip {
  height: 30px;
  padding: 0 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #475569;
  font-size: 0.78rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.fc-chip.active {
  background: #0b1120;
  border-color: #0b1120;
  color: #ffffff;
}

.fc-years-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}

.fc-year-cell {
  text-align: center;
  padding: 0.55rem 0.25rem;
  border-radius: 10px;
  background: #f8fafc;
}

.fc-year-cell span {
  display: block;
  font-size: 0.72rem;
  color: #64748b;
}

.fc-year-cell strong {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.92rem;
  font-variant-numeric: tabular-nums;
  color: #0f172a;
}

.fc-chart-box {
  width: 100%;
  height: 320px;
}

.fc-inputs-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

.fc-input-item {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.fc-input-item span {
  font-size: 0.75rem;
  font-weight: 600;
  color: #64748b;
}

.fc-input-item input {
  width: 100%;
  box-sizing: border-box;
  height: 38px;
  padding: 0 0.7rem;
  border-radius: 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #f8fafc;
  color: #0f172a;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.fc-input-item input:focus {
  outline: none;
  border-color: #2563eb;
  background: #ffffff;
}

.fc-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.86rem;
  font-variant-numeric: tabular-nums;
}

.fc-table th,
.fc-table td {
  padding: 0.75rem 0.5rem;
  text-align: left;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.fc-table th {
  font-size: 0.74rem;
  font-weight: 600;
  color: #94a3b8;
}

.fc-kelly-bar {
  display: grid;
  grid-template-columns: 1fr 1fr auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.7rem 0.85rem;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.fc-kelly-input {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.76rem;
  color: #64748b;
  font-weight: 600;
}

.fc-kelly-input input {
  width: 64px;
  height: 30px;
  padding: 0 0.45rem;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  font: inherit;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.fc-kelly-result {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.fc-kelly-result span {
  display: block;
  font-size: 0.68rem;
  color: #64748b;
}

.fc-kelly-result strong {
  font-size: 1rem;
  font-weight: 800;
  color: #059669;
}

@media (max-width: 900px) {
  .fc-split,
  .fc-inputs-3 {
    grid-template-columns: 1fr;
  }

  .fc-years-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .fc-kelly-bar {
    grid-template-columns: 1fr 1fr;
  }

  .fc-kelly-result {
    grid-column: span 2;
    text-align: left;
  }
}
</style>
