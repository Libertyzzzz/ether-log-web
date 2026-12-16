<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ArrowRight, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-vue-next'
import {
  generateSWCSAllocationPlan,
  type RiskProfile,
  type SWCSAllocationPlanResponse,
} from '../../api'
import { toast } from '../../utils/toast'

const STORAGE_KEY = 'quant_user_allocation_v1'

const emit = defineEmits<{
  applyCapital: [capital: number]
  openBacktest: []
}>()

interface SavedAllocation {
  totalAssets: number
  stock: number
  bond: number
  gold: number
  cash: number
  riskProfile: RiskProfile
}

const riskOptions: Array<{ value: RiskProfile; label: string }> = [
  { value: 'conservative', label: 'Conservative' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'aggressive', label: 'Aggressive' },
]

const actionLabelMap: Record<string, string> = {
  '加仓': 'Add',
  '减仓': 'Trim',
  '维持': 'Hold',
}

function loadSaved(): SavedAllocation {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      return {
        totalAssets: Number(p.totalAssets) >= 1000 ? Number(p.totalAssets) : 500000,
        stock: Number(p.stock ?? 45),
        bond: Number(p.bond ?? 25),
        gold: Number(p.gold ?? 15),
        cash: Number(p.cash ?? 15),
        riskProfile: ['conservative', 'balanced', 'aggressive'].includes(p.riskProfile)
          ? p.riskProfile
          : 'balanced',
      }
    }
  } catch {
    // ignore
  }
  return { totalAssets: 500000, stock: 45, bond: 25, gold: 15, cash: 15, riskProfile: 'balanced' }
}

const form = reactive<SavedAllocation>(loadSaved())
const loading = ref(false)
const errorMsg = ref<string | null>(null)
const plan = ref<SWCSAllocationPlanResponse | null>(null)

const ratioSum = computed(() =>
  Math.round((Number(form.stock || 0) + Number(form.bond || 0) + Number(form.gold || 0) + Number(form.cash || 0)) * 10) / 10,
)

const barWidths = computed(() => {
  const s = Math.max(0, Number(form.stock || 0))
  const b = Math.max(0, Number(form.bond || 0))
  const g = Math.max(0, Number(form.gold || 0))
  const c = Math.max(0, Number(form.cash || 0))
  const sum = s + b + g + c || 1
  return {
    stock: (s / sum) * 100,
    bond: (b / sum) * 100,
    gold: (g / sum) * 100,
    cash: (c / sum) * 100,
  }
})

const sliderRows = computed(() => [
  { key: 'stock' as const, label: 'Equity', color: '#0f172a', value: form.stock },
  { key: 'bond' as const, label: 'Bond', color: '#2563eb', value: form.bond },
  { key: 'gold' as const, label: 'Gold', color: '#d97706', value: form.gold },
  { key: 'cash' as const, label: 'Cash', color: '#64748b', value: form.cash },
])

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...form }))
  } catch {
    // ignore
  }
}

function normalizeWeights() {
  const sum = form.stock + form.bond + form.gold + form.cash
  if (sum <= 0) {
    form.stock = 45
    form.bond = 25
    form.gold = 15
    form.cash = 15
    return
  }
  form.stock = Math.round((form.stock / sum) * 100)
  form.bond = Math.round((form.bond / sum) * 100)
  form.gold = Math.round((form.gold / sum) * 100)
  form.cash = Math.max(0, 100 - form.stock - form.bond - form.gold)
}

function applyPreset(s: number, b: number, g: number, c: number) {
  form.stock = s
  form.bond = b
  form.gold = g
  form.cash = c
  saveToStorage()
}

function fmtAmount(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 10000) {
    return `¥${(v / 1000).toFixed(1)}K`
  }
  return `¥${Math.round(v).toLocaleString('en-US')}`
}

function fmtDeltaAmount(v: number): string {
  if (Math.abs(v) < 500) return '—'
  const sign = v > 0 ? '+' : '-'
  const abs = Math.abs(v)
  if (abs >= 10000) return `${sign}¥${(abs / 1000).toFixed(1)}K`
  return `${sign}¥${Math.round(abs).toLocaleString('en-US')}`
}

async function fetchPlan(silent = false) {
  if (ratioSum.value <= 0) {
    toast('Set at least one asset allocation above 0%', 'error')
    return
  }
  if (Math.abs(ratioSum.value - 100) > 0.2) {
    normalizeWeights()
  }
  saveToStorage()
  emit('applyCapital', form.totalAssets)

  loading.value = true
  errorMsg.value = null
  try {
    plan.value = await generateSWCSAllocationPlan({
      totalAssets: form.totalAssets,
      currentStock: form.stock,
      currentBond: form.bond,
      currentGold: form.gold,
      currentCash: form.cash,
      riskProfile: form.riskProfile,
    })
    if (!silent) {
      toast('Generated updated SWCS allocation plan', 'success')
    }
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to generate SWCS allocation plan'
    if (!silent) toast(errorMsg.value || 'Generation failed', 'error')
  } finally {
    loading.value = false
  }
}

function handleOpenBacktest() {
  if (Math.abs(ratioSum.value - 100) > 0.2) {
    normalizeWeights()
  }
  saveToStorage()
  emit('openBacktest')
}

onMounted(() => {
  fetchPlan(true)
})
</script>

<template>
  <section class="planner-grid" aria-label="SWCS Personal Asset Allocation Planner">
    <!-- 左侧：当前资产配置输入 -->
    <div class="planner-card input-card">
      <div class="card-head">
        <div class="head-title">
          <SlidersHorizontal :size="16" />
          <h3>Current Portfolio Mix</h3>
        </div>
        <span class="sum-pill" :class="{ warn: Math.abs(ratioSum - 100) > 0.5 }">
          Total {{ ratioSum }}%
        </span>
      </div>

      <div class="top-controls">
        <label class="asset-input">
          <span>Total Capital</span>
          <div class="input-wrap">
            <em>¥</em>
            <input v-model.number="form.totalAssets" type="number" min="1000" step="10000" />
          </div>
        </label>

        <div class="profile-switch">
          <span>Risk Profile</span>
          <div class="seg-group" role="group" aria-label="Risk profile selection">
            <button
              v-for="opt in riskOptions"
              :key="opt.value"
              type="button"
              :aria-pressed="form.riskProfile === opt.value"
              :class="{ active: form.riskProfile === opt.value }"
              @click="form.riskProfile = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- 4色实时比例条 -->
      <div class="ratio-bar" aria-label="Asset allocation bar preview">
        <div class="seg" style="background: #0f172a" :style="{ width: `${barWidths.stock}%` }"></div>
        <div class="seg" style="background: #2563eb" :style="{ width: `${barWidths.bond}%` }"></div>
        <div class="seg" style="background: #d97706" :style="{ width: `${barWidths.gold}%` }"></div>
        <div class="seg" style="background: #94a3b8" :style="{ width: `${barWidths.cash}%` }"></div>
      </div>

      <!-- 4大类滑块+数值输入 -->
      <div class="slider-list">
        <div v-for="row in sliderRows" :key="row.key" class="slider-row">
          <div class="sr-label">
            <i class="sr-dot" :style="{ background: row.color }"></i>
            <span>{{ row.label }}</span>
            <small>{{ fmtAmount((form.totalAssets * (row.value || 0)) / (ratioSum || 100)) }}</small>
          </div>
          <input
            v-model.number="form[row.key]"
            class="sr-range"
            type="range"
            min="0"
            max="100"
            step="1"
            :aria-label="`${row.label} allocation`"
            :style="{ accentColor: row.color }"
          />
          <div class="sr-num">
            <input v-model.number="form[row.key]" type="number" min="0" max="100" :aria-label="`${row.label} percentage`" />
            <span>%</span>
          </div>
        </div>
      </div>

      <!-- 预设与生成按钮 -->
      <div class="preset-row">
        <button type="button" class="preset-btn" @click="applyPreset(45, 25, 15, 15)">Balanced 45/25/15/15</button>
        <button type="button" class="preset-btn" @click="applyPreset(70, 10, 10, 10)">Equity Tilt 70/10/10/10</button>
        <button type="button" class="preset-btn" @click="applyPreset(20, 20, 10, 50)">High Cash 20/20/10/50</button>
        <button
          v-if="Math.abs(ratioSum - 100) > 0.5"
          type="button"
          class="preset-btn norm"
          @click="normalizeWeights"
        >
          Normalize 100%
        </button>
      </div>

      <div class="planner-actions">
        <button type="button" class="plan-submit-btn" :disabled="loading" @click="fetchPlan(false)">
          <RefreshCw v-if="loading" :size="15" class="spin" />
          <Sparkles v-else :size="15" />
          {{ loading ? 'Calculating...' : 'Generate SWCS Plan' }}
        </button>
        <button type="button" class="backtest-jump-btn" @click="handleOpenBacktest">
          <span>Verify via Backtest</span>
          <ArrowRight :size="14" />
        </button>
      </div>
    </div>

    <!-- 右侧：SWCS 安睡方案输出 -->
    <div class="planner-card plan-card">
      <template v-if="plan">
        <div class="plan-header">
          <div class="score-badge" :class="{ good: plan.sleepWellScore >= 80, mid: plan.sleepWellScore >= 60 && plan.sleepWellScore < 80, low: plan.sleepWellScore < 60 }">
            <span>Sleep Score</span>
            <strong>{{ plan.sleepWellScore }}</strong>
          </div>
          <div class="plan-title-wrap">
            <div class="plan-status-row">
              <span class="status-tag">{{ plan.riskStatus }}</span>
              <span class="updated-at">{{ plan.updatedAt }}</span>
            </div>
            <p class="plan-headline">{{ plan.headline }}</p>
          </div>
        </div>

        <!-- 实时宏观触发指标 -->
        <div class="macro-chips">
          <span>ERP <strong>{{ plan.signals.erp }}%</strong> · {{ plan.signals.erpSignal }}</span>
          <span>CSI 300 PE <strong>{{ plan.signals.csi300PE }}</strong></span>
          <span>CN 10Y <strong>{{ plan.signals.cn10yYield }}%</strong></span>
          <span v-if="plan.signals.us10yYield != null">US 10Y <strong>{{ plan.signals.us10yYield }}%</strong></span>
          <span v-if="plan.signals.fngScore != null">F&G <strong>{{ plan.signals.fngScore }}</strong> · {{ plan.signals.fngLabel }}</span>
          <span v-if="plan.signals.vixValue != null">VIX <strong>{{ plan.signals.vixValue }}</strong></span>
          <span>Gold <strong>{{ plan.signals.goldTrend }}</strong></span>
        </div>

        <!-- 4 资产目标对照（语义响应式表格） -->
        <div tabindex="0" role="region" aria-label="SWCS target allocation comparison" class="table-wrapper">
          <table class="bucket-table">
            <thead>
              <tr>
                <th>Asset Class</th>
                <th>Current</th>
                <th>SWCS Target</th>
                <th>Action</th>
                <th>Instruments</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in plan.buckets" :key="b.key">
                <th scope="row" data-label="Asset Class">
                  <div class="bt-name">
                    <strong>{{ b.label }}</strong>
                    <small>{{ b.rationale }}</small>
                  </div>
                </th>
                <td data-label="Current">
                  <div class="bt-pct">
                    <strong>{{ b.currentPct }}%</strong>
                    <small>{{ fmtAmount(b.currentAmount) }}</small>
                  </div>
                </td>
                <td data-label="SWCS Target">
                  <div class="bt-pct target">
                    <strong>{{ b.targetPct }}%</strong>
                    <small>{{ fmtAmount(b.targetAmount) }}</small>
                  </div>
                </td>
                <td data-label="Action">
                  <div class="bt-action">
                    <span
                      class="act-pill"
                      :class="b.action === '加仓' ? 'add' : b.action === '减仓' ? 'cut' : 'hold'"
                    >
                      {{ actionLabelMap[b.action] || b.action }}
                      <template v-if="b.action !== '维持'">
                        {{ b.deltaPct > 0 ? `+${b.deltaPct}` : b.deltaPct }}%
                      </template>
                    </span>
                    <small>{{ fmtDeltaAmount(b.deltaAmount) }}</small>
                  </div>
                </td>
                <td data-label="Instruments">
                  <div class="bt-inst">
                    <span v-for="inst in b.instruments" :key="inst">{{ inst }}</span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 执行纪律 -->
        <div class="guardrail-steps">
          <div class="gs-title">
            <ShieldCheck :size="15" />
            <span>SWCS Execution Discipline</span>
          </div>
          <ul>
            <li v-for="(step, idx) in plan.executionSteps" :key="idx">{{ step }}</li>
          </ul>
        </div>
      </template>

      <div v-else-if="errorMsg" class="plan-empty">{{ errorMsg }}</div>
      <div v-else class="plan-empty">Synthesizing valuation and sentiment signals for your SWCS plan...</div>
    </div>
  </section>
</template>

<style scoped>
.planner-grid {
  display: grid;
  grid-template-columns: minmax(19rem, 0.85fr) minmax(0, 1.35fr);
  gap: 1.25rem;
  align-items: stretch;
}

.planner-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.head-title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: #0f172a;
}

.head-title h3 {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 750;
}

.sum-pill {
  padding: 0.16rem 0.58rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #0f172a;
  font-size: 0.74rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.sum-pill.warn {
  background: #fef3c7;
  color: #b45309;
}

.top-controls {
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  gap: 0.75rem;
}

.asset-input,
.profile-switch {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.asset-input span,
.profile-switch span {
  font-size: 0.74rem;
  font-weight: 700;
  color: #64748b;
}

.input-wrap {
  display: flex;
  align-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 0 0.65rem;
  height: 2.4rem;
  background: #f8fafc;
}

.input-wrap em {
  font-style: normal;
  font-weight: 700;
  color: #64748b;
  margin-right: 0.35rem;
}

.input-wrap input {
  width: 100%;
  border: 0;
  background: transparent;
  outline: none;
  font-size: 0.88rem;
  font-weight: 700;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.seg-group {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  background: #f1f5f9;
  border-radius: 10px;
  padding: 0.2rem;
  height: 2.4rem;
  box-sizing: border-box;
}

.seg-group button {
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #64748b;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.seg-group button.active {
  background: #0f172a;
  color: #ffffff;
}

.ratio-bar {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: #f1f5f9;
}

.ratio-bar .seg {
  transition: width 0.2s ease;
}

.slider-list {
  display: grid;
  gap: 0.62rem;
}

.slider-row {
  display: grid;
  grid-template-columns: 7.2rem 1fr 4.1rem;
  align-items: center;
  gap: 0.6rem;
}

.sr-label {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: #0f172a;
}

.sr-label small {
  color: #64748b;
  font-size: 0.7rem;
  font-weight: 600;
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}

.sr-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.sr-range {
  width: 100%;
  cursor: pointer;
}

.sr-num {
  display: flex;
  align-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 0 0.45rem;
  height: 2rem;
  background: #ffffff;
}

.sr-num input {
  width: 100%;
  border: 0;
  outline: none;
  font-size: 0.82rem;
  font-weight: 700;
  color: #0f172a;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.sr-num span {
  font-size: 0.72rem;
  color: #64748b;
  margin-left: 0.15rem;
}

.preset-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.preset-btn {
  padding: 0.26rem 0.58rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #475569;
  font-size: 0.71rem;
  font-weight: 650;
  cursor: pointer;
}

.preset-btn:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.preset-btn.norm {
  background: #fef3c7;
  border-color: #f59e0b;
  color: #92400e;
}

.planner-actions {
  margin-top: auto;
  display: flex;
  gap: 0.6rem;
}

.plan-submit-btn {
  flex: 1;
  height: 2.6rem;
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
}

.plan-submit-btn:hover:not(:disabled) {
  opacity: 0.92;
}

.plan-submit-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.backtest-jump-btn {
  height: 2.6rem;
  padding: 0 0.95rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.8rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  white-space: nowrap;
}

.backtest-jump-btn:hover {
  border-color: #0f172a;
  background: #f8fafc;
}

.spin {
  animation: spin 0.9s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.plan-header {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.score-badge {
  width: 3.65rem;
  height: 3.65rem;
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #ffffff;
}

.score-badge.good {
  background: linear-gradient(135deg, #059669, #10b981);
}

.score-badge.mid {
  background: linear-gradient(135deg, #d97706, #f59e0b);
}

.score-badge.low {
  background: linear-gradient(135deg, #dc2626, #ef4444);
}

.score-badge span {
  font-size: 0.64rem;
  font-weight: 600;
  opacity: 0.92;
}

.score-badge strong {
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.plan-title-wrap {
  min-width: 0;
}

.plan-status-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin-bottom: 0.25rem;
}

.status-tag {
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 700;
}

.updated-at {
  font-size: 0.72rem;
  color: #94a3b8;
  font-variant-numeric: tabular-nums;
}

.plan-headline {
  margin: 0;
  font-size: 0.83rem;
  font-weight: 600;
  color: #334155;
  line-height: 1.45;
}

.macro-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.macro-chips span {
  padding: 0.2rem 0.52rem;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
  font-size: 0.71rem;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.macro-chips strong {
  color: #0f172a;
}

/* Responsive Semantic Table */
.table-wrapper {
  container-type: inline-size;
  overflow-x: auto;
  scrollbar-gutter: stable;
}

.bucket-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0 0.45rem;
}

.bucket-table thead th {
  text-align: left;
  padding: 0.2rem 0.5rem;
  font-size: 0.72rem;
  font-weight: 700;
  color: #64748b;
}

.bucket-table tbody tr {
  background: #f8fafc;
}

.bucket-table tbody th,
.bucket-table tbody td {
  padding: 0.65rem 0.55rem;
  vertical-align: middle;
  border-top: 1px solid rgba(15, 23, 42, 0.05);
  border-bottom: 1px solid rgba(15, 23, 42, 0.05);
}

.bucket-table tbody th {
  text-align: left;
  border-left: 1px solid rgba(15, 23, 42, 0.05);
  border-radius: 10px 0 0 10px;
}

.bucket-table tbody td:last-child {
  border-right: 1px solid rgba(15, 23, 42, 0.05);
  border-radius: 0 10px 10px 0;
}

.bt-name,
.bt-pct,
.bt-action {
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
}

.bt-name strong {
  font-size: 0.82rem;
  color: #0f172a;
}

.bt-name small {
  font-size: 0.69rem;
  font-weight: 500;
  color: #64748b;
  line-height: 1.3;
}

.bt-pct strong {
  font-size: 0.85rem;
  color: #334155;
  font-variant-numeric: tabular-nums;
}

.bt-pct.target strong {
  color: #0f172a;
  font-weight: 800;
}

.bt-pct small,
.bt-action small {
  font-size: 0.7rem;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.act-pill {
  display: inline-flex;
  align-items: center;
  width: max-content;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.act-pill.add {
  background: #fef2f2;
  color: #dc2626;
}

.act-pill.cut {
  background: #f0fdf4;
  color: #16a34a;
}

.act-pill.hold {
  background: #e2e8f0;
  color: #475569;
}

.bt-inst {
  display: flex;
  flex-wrap: wrap;
  gap: 0.28rem;
}

.bt-inst span {
  padding: 0.14rem 0.44rem;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  font-size: 0.68rem;
  font-weight: 600;
  color: #334155;
  white-space: nowrap;
}

.guardrail-steps {
  padding: 0.72rem 0.9rem;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.gs-title {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: #0f172a;
  margin-bottom: 0.38rem;
}

.guardrail-steps ul {
  margin: 0;
  padding-left: 1.1rem;
  display: grid;
  gap: 0.22rem;
  font-size: 0.74rem;
  color: #475569;
  line-height: 1.45;
}

.plan-empty {
  margin: auto;
  color: #94a3b8;
  font-size: 0.85rem;
  padding: 2rem 1rem;
  text-align: center;
}

.plan-submit-btn:focus-visible,
.backtest-jump-btn:focus-visible,
.preset-btn:focus-visible,
.seg-group button:focus-visible,
.table-wrapper:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

@container (inline-size < 540px) {
  .bucket-table,
  .bucket-table thead,
  .bucket-table tbody,
  .bucket-table tr,
  .bucket-table th,
  .bucket-table td {
    display: block;
  }

  .bucket-table thead {
    display: none;
  }

  .bucket-table tbody tr {
    margin-block-end: 0.65rem;
    border: 1px solid rgba(15, 23, 42, 0.08);
    border-radius: 10px;
    padding: 0.45rem 0.75rem;
  }

  .bucket-table tbody th,
  .bucket-table tbody td {
    border: 0;
    border-bottom: 1px dashed rgba(15, 23, 42, 0.06);
    border-radius: 0;
    padding: 0.38rem 0;
  }

  .bucket-table tbody td:last-child {
    border-right: 0;
    border-bottom: 0;
  }

  .bucket-table tbody td {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }

  .bucket-table tbody td::before {
    content: attr(data-label);
    color: #64748b;
    font-size: 0.72rem;
    font-weight: 650;
  }

  .bt-pct,
  .bt-action {
    align-items: flex-end;
  }
}

@media (max-width: 980px) {
  .planner-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .top-controls {
    grid-template-columns: 1fr;
  }
  .planner-actions {
    flex-direction: column;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ratio-bar .seg,
  .seg-group button {
    transition: none;
  }
  .spin {
    animation: none;
  }
}
</style>
