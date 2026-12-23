<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import * as echarts from 'echarts'
import {
  ArrowLeft,
  Gauge,
  RefreshCw,
  Search,
  Activity,
  Users,
  Cpu,
  ShieldAlert,
  Power,
  Edit3,
  RotateCcw,
  Plus,
  X,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  SlidersHorizontal,
  ScrollText,
  BarChart3,
  Infinity as InfinityIcon,
} from 'lucide-vue-next'
import {
  fetchAiQuotaOverview,
  fetchAdminUserQuotas,
  updateAdminUserQuota,
  resetAdminUserQuota,
  fetchAdminAiPolicies,
  createAdminAiPolicy,
  updateAdminAiPolicy,
  fetchAdminAiUsageLogs,
} from '../../api'
import type {
  AiQuotaOverview,
  AiQuotaPolicyItem,
  AiUsageLogItem,
  UserQuotaItem,
} from '../../types/blog'
import { isReadOnlyViewer } from '../../composables/useAuth'
import { toast } from '../../utils/toast'
import '../system-shared.css'

const emit = defineEmits<{
  back: []
}>()

// ── Tabs & global state ──
const activeTab = ref<'overview' | 'users' | 'policies'>('overview')
const isRefreshing = ref(false)
const trendDays = ref<7 | 30>(7)

// ── Overview ──
const overview = ref<AiQuotaOverview | null>(null)
const isLoadingOverview = ref(false)
const chartRef = ref<HTMLDivElement | null>(null)
let trendChart: echarts.ECharts | null = null
let chartResizeObserver: ResizeObserver | null = null

// ── Users ──
const userItems = ref<UserQuotaItem[]>([])
const userTotal = ref(0)
const userPage = ref(1)
const userPageSize = ref(10)
const userKeyword = ref('')
const userStatus = ref<'all' | 'normal' | 'warning' | 'exhausted' | 'unlimited' | 'disabled'>('all')
const isLoadingUsers = ref(false)

// ── Policies ──
const policies = ref<AiQuotaPolicyItem[]>([])
const isLoadingPolicies = ref(false)
const togglingPolicyId = ref<number | null>(null)

// ── Logs ──
const logs = ref<AiUsageLogItem[]>([])
const logTotal = ref(0)
const logPage = ref(1)
const logPageSize = ref(15)
const logKeyword = ref('')
const logProvider = ref('')
const logModel = ref('')
const logStatus = ref<number | ''>('')
const logDays = ref<1 | 7 | 30>(7)
const isLoadingLogs = ref(false)

// ── Edit User Quota Modal ──
const showUserModal = ref(false)
const editingUser = ref<UserQuotaItem | null>(null)
const userQuotaInput = ref<number>(100000)
const overrideUsed = ref(false)
const userUsedInput = ref<number>(0)
const isSavingUser = ref(false)

// ── Edit / Create Policy Modal ──
const showPolicyModal = ref(false)
const editingPolicy = ref<AiQuotaPolicyItem | null>(null)
const policyForm = ref({
  scopeType: 'MODEL',
  scopeKey: '',
  displayName: '',
  provider: 'gemini',
  dailyTokenLimit: -1,
  monthlyTokenLimit: -1,
  enabled: 1,
  remark: '',
})
const isSavingPolicy = ref(false)

// ── Confirm Modal ──
const showConfirmModal = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
const confirmDanger = ref(false)
const confirmAction = ref<(() => Promise<void>) | null>(null)
const isConfirmLoading = ref(false)

const globalPolicy = computed(() =>
  policies.value.find((p) => p.scopeType === 'GLOBAL' && p.scopeKey === 'global') || null
)
const defaultUserPolicy = computed(() =>
  policies.value.find((p) => p.scopeType === 'DEFAULT_USER') || null
)
const modelPolicies = computed(() =>
  policies.value.filter((p) => p.scopeType === 'MODEL')
)

const isGlobalEnabled = computed(() => {
  if (globalPolicy.value) return globalPolicy.value.enabled !== 0
  if (overview.value) return overview.value.globalEnabled
  return true
})

const globalDailyPct = computed(() => {
  const limit = overview.value?.globalDailyLimit ?? -1
  if (limit <= 0) return 0
  return Math.min(100, Math.round(((overview.value?.todayTokens ?? 0) * 100) / limit))
})

const globalMonthlyPct = computed(() => {
  const limit = overview.value?.globalMonthlyLimit ?? -1
  if (limit <= 0) return 0
  return Math.min(100, Math.round(((overview.value?.monthTokens ?? 0) * 100) / limit))
})

const totalModelTokens = computed(() => {
  const list = overview.value?.modelBreakdown || []
  return list.reduce((sum, m) => sum + (m.totalTokens || 0), 0) || 1
})

const providerOptions = computed(() => {
  const set = new Set<string>()
  for (const p of modelPolicies.value) {
    if (p.provider) set.add(p.provider)
  }
  for (const m of overview.value?.modelBreakdown || []) {
    if (m.provider) set.add(m.provider)
  }
  return Array.from(set)
})

const modelOptions = computed(() => {
  const set = new Set<string>()
  for (const p of modelPolicies.value) {
    if (p.scopeKey) set.add(p.scopeKey)
  }
  for (const m of overview.value?.modelBreakdown || []) {
    if (m.model) set.add(m.model)
  }
  return Array.from(set)
})

const userTotalPages = computed(() => Math.max(1, Math.ceil(userTotal.value / userPageSize.value)))
const logTotalPages = computed(() => Math.max(1, Math.ceil(logTotal.value / logPageSize.value)))

const quotaPresets = [
  { label: '50K', value: 50000 },
  { label: '100K', value: 100000 },
  { label: '500K', value: 500000 },
  { label: '1M', value: 1000000 },
  { label: '无限', value: -1 },
  { label: '禁用', value: 0 },
]

// ── Format helpers ──
function formatTokens(val?: number | null): string {
  const n = Number(val ?? 0)
  if (n < 0) return '不限'
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2).replace(/\.?0+$/, '') + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K'
  return String(n)
}

function formatExact(val?: number | null): string {
  const n = Number(val ?? 0)
  if (n < 0) return '不限制'
  return n.toLocaleString('en-US')
}

function formatDateTime(str?: string | null): string {
  if (!str) return '-'
  return str.replace('T', ' ').slice(0, 19)
}

function formatLimit(limit?: number | null): string {
  if (limit === undefined || limit === null || limit < 0) return '不限制'
  if (limit === 0) return '已禁用 (0)'
  return formatTokens(limit)
}

function calcPct(used?: number | null, limit?: number | null): number {
  if (limit === undefined || limit === null || limit < 0) return 0
  if (limit === 0) return 100
  return Math.min(100, Math.round((Number(used ?? 0) * 100) / limit))
}

function userDisplayName(u: { nickname?: string | null; username?: string | null; userId?: string | null }): string {
  return u.nickname || u.username || (u.userId ? `用户 ${u.userId.slice(-4)}` : '未知用户')
}

function userInitial(u: { nickname?: string | null; username?: string | null }): string {
  const name = u.nickname || u.username || 'U'
  return name.trim().charAt(0).toUpperCase()
}

// ── Data loaders ──
async function loadOverview() {
  isLoadingOverview.value = true
  try {
    overview.value = await fetchAiQuotaOverview(trendDays.value)
    await nextTick()
    renderTrendChart()
  } catch (err: any) {
    toast(err?.message || '获取 AI 配额概览失败', 'error')
  } finally {
    isLoadingOverview.value = false
  }
}

async function loadUsers() {
  isLoadingUsers.value = true
  try {
    const res = await fetchAdminUserQuotas({
      pageNum: userPage.value,
      pageSize: userPageSize.value,
      keyword: userKeyword.value.trim() || undefined,
      status: userStatus.value,
    })
    userItems.value = res.records || []
    userTotal.value = res.total || 0
  } catch (err: any) {
    toast(err?.message || '获取用户配额列表失败', 'error')
  } finally {
    isLoadingUsers.value = false
  }
}

async function loadPolicies() {
  isLoadingPolicies.value = true
  try {
    policies.value = await fetchAdminAiPolicies()
  } catch (err: any) {
    toast(err?.message || '获取模型配额策略失败', 'error')
  } finally {
    isLoadingPolicies.value = false
  }
}

async function loadLogs() {
  isLoadingLogs.value = true
  try {
    const res = await fetchAdminAiUsageLogs({
      pageNum: logPage.value,
      pageSize: logPageSize.value,
      keyword: logKeyword.value.trim() || undefined,
      provider: logProvider.value || undefined,
      model: logModel.value || undefined,
      status: logStatus.value,
      days: logDays.value,
    })
    logs.value = res.records || []
    logTotal.value = res.total || 0
  } catch (err: any) {
    toast(err?.message || '获取调用日志失败', 'error')
  } finally {
    isLoadingLogs.value = false
  }
}

async function refreshAll() {
  isRefreshing.value = true
  try {
    await Promise.all([loadOverview(), loadPolicies(), loadUsers(), loadLogs()])
  } finally {
    isRefreshing.value = false
  }
}

// ── ECharts rendering ──
function renderTrendChart() {
  if (!chartRef.value || activeTab.value !== 'overview') return
  const trend = overview.value?.dailyTrend || []
  if (!trendChart) {
    trendChart = echarts.init(chartRef.value)
    if (typeof ResizeObserver !== 'undefined') {
      chartResizeObserver = new ResizeObserver(() => {
        trendChart?.resize()
      })
      chartResizeObserver.observe(chartRef.value)
    }
  }
  const dates = trend.map((d) => d.date.slice(5))
  const tokens = trend.map((d) => d.totalTokens || 0)
  const reqs = trend.map((d) => d.requestCount || 0)

  trendChart.setOption({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(99, 102, 241, 0.35)',
      textStyle: { color: '#f8fafc', fontSize: 12 },
    },
    legend: {
      top: 0,
      right: 8,
      textStyle: { color: '#64748b', fontSize: 12 },
      data: ['Token 消耗', '调用次数'],
    },
    grid: { left: 48, right: 44, top: 38, bottom: 28 },
    xAxis: {
      type: 'category',
      data: dates,
      axisLine: { lineStyle: { color: '#cbd5e1' } },
      axisLabel: { color: '#64748b', fontSize: 11 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'Tokens',
        nameTextStyle: { color: '#94a3b8', fontSize: 11 },
        splitLine: { lineStyle: { color: 'rgba(148,163,184,0.18)', type: 'dashed' } },
        axisLabel: {
          color: '#64748b',
          fontSize: 11,
          formatter: (val: number) => (val >= 1000 ? `${(val / 1000).toFixed(0)}K` : String(val)),
        },
      },
      {
        type: 'value',
        name: '次',
        nameTextStyle: { color: '#94a3b8', fontSize: 11 },
        splitLine: { show: false },
        axisLabel: { color: '#64748b', fontSize: 11 },
      },
    ],
    series: [
      {
        name: '调用次数',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 20,
        data: reqs,
        itemStyle: {
          color: 'rgba(148, 163, 184, 0.38)',
          borderRadius: [5, 5, 0, 0],
        },
      },
      {
        name: 'Token 消耗',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        data: tokens,
        lineStyle: { color: '#6366f1', width: 2.5 },
        itemStyle: { color: '#6366f1' },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(99, 102, 241, 0.28)' },
            { offset: 1, color: 'rgba(99, 102, 241, 0.02)' },
          ]),
        },
      },
    ],
  })
}

watch(activeTab, async (tab) => {
  if (tab === 'overview') {
    await nextTick()
    if (trendChart) {
      trendChart.resize()
    } else {
      renderTrendChart()
    }
  }
})

watch(trendDays, () => {
  void loadOverview()
})

watch(userStatus, () => {
  userPage.value = 1
  void loadUsers()
})

watch([logProvider, logModel, logStatus, logDays], () => {
  logPage.value = 1
  void loadLogs()
})

// ── Actions ──
function openConfirm(title: string, message: string, danger: boolean, action: () => Promise<void>) {
  confirmTitle.value = title
  confirmMessage.value = message
  confirmDanger.value = danger
  confirmAction.value = action
  showConfirmModal.value = true
}

async function executeConfirm() {
  if (!confirmAction.value) return
  isConfirmLoading.value = true
  try {
    await confirmAction.value()
    showConfirmModal.value = false
  } finally {
    isConfirmLoading.value = false
  }
}

function handleToggleGlobalKillSwitch() {
  if (isReadOnlyViewer.value || !globalPolicy.value) return
  const target = globalPolicy.value
  const nextEnabled = target.enabled === 0 ? 1 : 0
  openConfirm(
    nextEnabled === 0 ? '暂停全站 AI 服务？' : '恢复全站 AI 服务？',
    nextEnabled === 0
      ? '关闭后，全站所有用户与模型的 AI 调用都会立即被熔断拦截，可随时在此一键恢复。'
      : '开启后，全站 AI 服务将恢复正常调用（仍受各模型独立限额与用户配额约束）。',
    nextEnabled === 0,
    async () => {
      togglingPolicyId.value = target.id
      try {
        await updateAdminAiPolicy(target.id, { enabled: nextEnabled })
        toast(nextEnabled === 0 ? '已熔断暂停全站 AI 服务' : '已恢复全站 AI 服务', nextEnabled === 0 ? 'info' : 'success')
        await Promise.all([loadPolicies(), loadOverview()])
      } catch (err: any) {
        toast(err?.message || '操作失败', 'error')
      } finally {
        togglingPolicyId.value = null
      }
    }
  )
}

function handleTogglePolicyEnabled(policy: AiQuotaPolicyItem) {
  if (isReadOnlyViewer.value) return
  const nextEnabled = policy.enabled === 0 ? 1 : 0
  if (policy.scopeType === 'GLOBAL') {
    handleToggleGlobalKillSwitch()
    return
  }
  togglingPolicyId.value = policy.id
  updateAdminAiPolicy(policy.id, { enabled: nextEnabled })
    .then(async () => {
      toast(
        `${policy.displayName} 已${nextEnabled === 1 ? '启用' : '熔断禁用'}`,
        nextEnabled === 1 ? 'success' : 'info'
      )
      await loadPolicies()
    })
    .catch((err: any) => toast(err?.message || '更新开关失败', 'error'))
    .finally(() => {
      togglingPolicyId.value = null
    })
}

function openEditUserModal(item: UserQuotaItem) {
  editingUser.value = item
  userQuotaInput.value = item.quotaTokens
  overrideUsed.value = false
  userUsedInput.value = item.usedTokens
  showUserModal.value = true
}

function openEditTopUser(userId?: string | null) {
  if (!userId) return
  const found = userItems.value.find((u) => u.userId === userId)
  activeTab.value = 'users'
  if (found) {
    openEditUserModal(found)
  } else {
    userKeyword.value = userId
    userPage.value = 1
    void loadUsers()
  }
}

async function saveUserQuota() {
  if (isReadOnlyViewer.value || !editingUser.value) return
  isSavingUser.value = true
  try {
    await updateAdminUserQuota(editingUser.value.userId, {
      quotaTokens: Number(userQuotaInput.value),
      usedTokens: overrideUsed.value ? Math.max(0, Number(userUsedInput.value)) : undefined,
      period: editingUser.value.period || 'monthly',
    })
    toast('用户配额已更新', 'success')
    showUserModal.value = false
    await Promise.all([loadUsers(), loadOverview()])
  } catch (err: any) {
    toast(err?.message || '保存用户配额失败', 'error')
  } finally {
    isSavingUser.value = false
  }
}

function handleResetUserQuota(item: UserQuotaItem) {
  if (isReadOnlyViewer.value) return
  openConfirm(
    '重置本月已用配额？',
    `确定将「${userDisplayName(item)}」当月已消耗的 ${formatExact(item.usedTokens)} tokens 归零吗？`,
    false,
    async () => {
      try {
        await resetAdminUserQuota(item.userId)
        toast('已重置该用户本月已用配额', 'success')
        await Promise.all([loadUsers(), loadOverview()])
      } catch (err: any) {
        toast(err?.message || '重置失败', 'error')
      }
    }
  )
}

function openCreatePolicyModal() {
  editingPolicy.value = null
  policyForm.value = {
    scopeType: 'MODEL',
    scopeKey: '',
    displayName: '',
    provider: 'gemini',
    dailyTokenLimit: -1,
    monthlyTokenLimit: -1,
    enabled: 1,
    remark: '',
  }
  showPolicyModal.value = true
}

function openEditPolicyModal(policy: AiQuotaPolicyItem) {
  editingPolicy.value = policy
  policyForm.value = {
    scopeType: policy.scopeType,
    scopeKey: policy.scopeKey,
    displayName: policy.displayName,
    provider: policy.provider || '',
    dailyTokenLimit: policy.dailyTokenLimit,
    monthlyTokenLimit: policy.monthlyTokenLimit,
    enabled: policy.enabled,
    remark: policy.remark || '',
  }
  showPolicyModal.value = true
}

async function savePolicy() {
  if (isReadOnlyViewer.value) return
  if (!editingPolicy.value && !policyForm.value.scopeKey.trim()) {
    toast('请填写模型标识 (scopeKey)', 'error')
    return
  }
  isSavingPolicy.value = true
  try {
    if (editingPolicy.value) {
      await updateAdminAiPolicy(editingPolicy.value.id, {
        displayName: policyForm.value.displayName.trim() || editingPolicy.value.displayName,
        provider: policyForm.value.provider.trim() || null,
        dailyTokenLimit: Number(policyForm.value.dailyTokenLimit),
        monthlyTokenLimit: Number(policyForm.value.monthlyTokenLimit),
        enabled: policyForm.value.enabled ? 1 : 0,
        remark: policyForm.value.remark,
      })
      toast('策略已更新并即时生效', 'success')
    } else {
      await createAdminAiPolicy({
        scopeType: 'MODEL',
        scopeKey: policyForm.value.scopeKey.trim(),
        displayName: policyForm.value.displayName.trim() || policyForm.value.scopeKey.trim(),
        provider: policyForm.value.provider.trim() || null,
        dailyTokenLimit: Number(policyForm.value.dailyTokenLimit),
        monthlyTokenLimit: Number(policyForm.value.monthlyTokenLimit),
        enabled: policyForm.value.enabled ? 1 : 0,
        remark: policyForm.value.remark,
      })
      toast('已新增模型配额策略', 'success')
    }
    showPolicyModal.value = false
    await Promise.all([loadPolicies(), loadOverview()])
  } catch (err: any) {
    toast(err?.message || '保存策略失败', 'error')
  } finally {
    isSavingPolicy.value = false
  }
}

onMounted(() => {
  void refreshAll()
})

onBeforeUnmount(() => {
  if (chartResizeObserver) {
    chartResizeObserver.disconnect()
    chartResizeObserver = null
  }
  if (trendChart) {
    trendChart.dispose()
    trendChart = null
  }
})
</script>

<template>
  <div class="sys-page aq-page">
    <!-- Hero Header -->
    <div class="sys-hero">
      <div class="sys-hero-bg-wrap">
        <div class="sys-hero-bg">
          <div class="sys-orb sys-orb-1"></div>
          <div class="sys-orb sys-orb-2"></div>
        </div>
        <div class="sys-hero-inner aq-hero-inner">
          <div class="sys-hero-left">
            <button class="sys-back-btn" title="返回数据面板" @click="emit('back')">
              <ArrowLeft :size="18" />
            </button>
            <div class="sys-hero-icon">
              <Gauge :size="24" />
            </div>
            <div class="sys-hero-info">
              <h1 class="sys-hero-title">AI 配额管理</h1>
              <p class="sys-hero-sub">统一管控全站模型配额、紧急熔断开关、用户月度额度与调用审计</p>
            </div>
          </div>
          <div class="aq-hero-actions">
            <button
              type="button"
              class="aq-kill-pill"
              :class="isGlobalEnabled ? 'is-on' : 'is-off'"
              :disabled="isReadOnlyViewer || !globalPolicy || togglingPolicyId === globalPolicy?.id"
              :title="isReadOnlyViewer ? '只读预览模式不可操作' : (isGlobalEnabled ? '点击熔断暂停全站 AI' : '点击恢复全站 AI')"
              @click="handleToggleGlobalKillSwitch"
            >
              <Power :size="14" />
              <span>{{ isGlobalEnabled ? '全站 AI 运行中' : '全站 AI 已暂停' }}</span>
            </button>
            <button
              type="button"
              class="aq-refresh-btn"
              :disabled="isRefreshing"
              @click="refreshAll"
            >
              <RefreshCw :size="14" :class="{ 'aq-spin': isRefreshing }" />
              <span>刷新</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="sys-body">
      <!-- Read-only notice -->
      <div v-if="isReadOnlyViewer" class="aq-readonly-banner">
        <AlertTriangle :size="15" />
        <span>当前为只读预览账号，可查看配额监控数据与日志，修改与熔断开关操作已禁用。</span>
      </div>

      <!-- KPI Cards -->
      <div class="sys-stats-grid aq-stats-grid">
        <div class="sys-stat-card">
          <div class="sys-stat-icon" style="background:#eef2ff;color:#4f46e5;">
            <Activity :size="18" />
          </div>
          <div class="aq-stat-label">今日消耗 Tokens</div>
          <div class="aq-stat-val">{{ formatTokens(overview?.todayTokens) }}</div>
          <div class="aq-stat-meta">
            <template v-if="(overview?.globalDailyLimit ?? -1) > 0">
              日上限 {{ formatTokens(overview?.globalDailyLimit) }} · {{ globalDailyPct }}%
            </template>
            <template v-else-if="overview?.globalDailyLimit === 0">全站日限额已禁用</template>
            <template v-else>全局日上限：不限制</template>
          </div>
          <div v-if="(overview?.globalDailyLimit ?? -1) > 0" class="aq-mini-bar">
            <div
              class="aq-mini-bar-fill"
              :class="{ warn: globalDailyPct >= 80, danger: globalDailyPct >= 100 }"
              :style="{ width: `${globalDailyPct}%` }"
            ></div>
          </div>
        </div>

        <div class="sys-stat-card">
          <div class="sys-stat-icon" style="background:#f5f3ff;color:#7c3aed;">
            <Cpu :size="18" />
          </div>
          <div class="aq-stat-label">本月消耗 Tokens</div>
          <div class="aq-stat-val">{{ formatTokens(overview?.monthTokens) }}</div>
          <div class="aq-stat-meta">
            <template v-if="(overview?.globalMonthlyLimit ?? -1) > 0">
              月上限 {{ formatTokens(overview?.globalMonthlyLimit) }} · {{ globalMonthlyPct }}%
            </template>
            <template v-else-if="overview?.globalMonthlyLimit === 0">全站月限额已禁用</template>
            <template v-else>默认单用户 {{ formatTokens(overview?.defaultUserMonthlyQuota ?? 100000) }}/月</template>
          </div>
          <div v-if="(overview?.globalMonthlyLimit ?? -1) > 0" class="aq-mini-bar">
            <div
              class="aq-mini-bar-fill"
              :class="{ warn: globalMonthlyPct >= 80, danger: globalMonthlyPct >= 100 }"
              :style="{ width: `${globalMonthlyPct}%` }"
            ></div>
          </div>
        </div>

        <div class="sys-stat-card">
          <div class="sys-stat-icon" style="background:#ecfdf5;color:#059669;">
            <CheckCircle2 :size="18" />
          </div>
          <div class="aq-stat-label">近 {{ trendDays }} 天调用与成功率</div>
          <div class="aq-stat-val">{{ overview?.successRate ?? 100 }}%</div>
          <div class="aq-stat-meta">
            共 {{ overview?.totalRequests ?? 0 }} 次 · 平均耗时 {{ overview?.avgLatencyMs ?? 0 }} ms
          </div>
        </div>

        <div class="sys-stat-card">
          <div class="sys-stat-icon" style="background:#fff7ed;color:#d97706;">
            <Users :size="18" />
          </div>
          <div class="aq-stat-label">活跃用户与配额预警</div>
          <div class="aq-stat-val">{{ overview?.activeUsers ?? 0 }}</div>
          <div class="aq-stat-meta">
            预警 <strong class="aq-text-warn">{{ overview?.warningUsersCount ?? 0 }}</strong> ·
            耗尽 <strong class="aq-text-danger">{{ overview?.exhaustedUsersCount ?? 0 }}</strong>
          </div>
        </div>
      </div>

      <!-- Tabs Bar -->
      <div class="aq-tabs-bar">
        <button
          type="button"
          class="aq-tab-btn"
          :class="{ active: activeTab === 'overview' }"
          @click="activeTab = 'overview'"
        >
          <BarChart3 :size="15" />
          <span>用量概览</span>
        </button>
        <button
          type="button"
          class="aq-tab-btn"
          :class="{ active: activeTab === 'users' }"
          @click="activeTab = 'users'"
        >
          <Users :size="15" />
          <span>用户配额</span>
          <span class="aq-tab-badge">{{ userTotal }}</span>
        </button>
        <button
          type="button"
          class="aq-tab-btn"
          :class="{ active: activeTab === 'policies' }"
          @click="activeTab = 'policies'"
        >
          <SlidersHorizontal :size="15" />
          <span>模型策略与日志</span>
          <span class="aq-tab-badge">{{ modelPolicies.length }}</span>
        </button>
      </div>

      <!-- TAB 1: Overview -->
      <div v-show="activeTab === 'overview'" class="aq-section-stack">
        <div class="aq-card">
          <div class="aq-card-head">
            <div>
              <h2 class="aq-card-title">Token 消耗与调用趋势</h2>
              <p class="aq-card-sub">统计范围内每日成功消耗的 Token 与总调用次数</p>
            </div>
            <div class="aq-segmented">
              <button :class="{ active: trendDays === 7 }" @click="trendDays = 7">近 7 天</button>
              <button :class="{ active: trendDays === 30 }" @click="trendDays = 30">近 30 天</button>
            </div>
          </div>
          <div v-if="isLoadingOverview && !overview" class="aq-empty-state">
            <Loader2 :size="20" class="aq-spin" />
            <span>正在加载统计数据…</span>
          </div>
          <div v-else ref="chartRef" class="aq-chart-box"></div>
        </div>

        <div class="aq-two-col">
          <!-- Model Breakdown -->
          <div class="aq-card">
            <div class="aq-card-head">
              <div>
                <h2 class="aq-card-title">模型消耗分布</h2>
                <p class="aq-card-sub">近 {{ trendDays }} 天各模型/提供商消耗占比</p>
              </div>
            </div>
            <div v-if="!overview?.modelBreakdown?.length" class="aq-empty-state">
              <span>暂无模型调用记录</span>
            </div>
            <div v-else class="aq-model-list">
              <div
                v-for="m in overview.modelBreakdown"
                :key="`${m.provider}-${m.model}`"
                class="aq-model-row"
              >
                <div class="aq-model-top">
                  <div class="aq-model-name">
                    <span class="aq-provider-tag">{{ m.provider }}</span>
                    <strong>{{ m.model }}</strong>
                  </div>
                  <span class="aq-model-tokens">{{ formatTokens(m.totalTokens) }}</span>
                </div>
                <div class="aq-mini-bar">
                  <div
                    class="aq-mini-bar-fill"
                    :style="{ width: `${Math.max(2, Math.round((m.totalTokens * 100) / totalModelTokens))}%` }"
                  ></div>
                </div>
                <div class="aq-model-meta">
                  <span>{{ m.requestCount }} 次调用</span>
                  <span>成功率 {{ m.successRate }}%</span>
                  <span>平均 {{ m.avgLatencyMs }} ms</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Top Users -->
          <div class="aq-card">
            <div class="aq-card-head">
              <div>
                <h2 class="aq-card-title">本月消耗排行</h2>
                <p class="aq-card-sub">按当月调用 Token 总量排序 Top 10</p>
              </div>
            </div>
            <div v-if="!overview?.topUsers?.length" class="aq-empty-state">
              <span>本月暂无用户消耗记录</span>
            </div>
            <div v-else class="aq-top-list">
              <div
                v-for="(u, idx) in overview.topUsers"
                :key="u.userId || idx"
                class="aq-top-row"
              >
                <span class="aq-rank" :class="{ top: idx < 3 }">{{ idx + 1 }}</span>
                <div class="aq-avatar-mini">{{ userInitial(u) }}</div>
                <div class="aq-top-info">
                  <div class="aq-top-name">{{ userDisplayName(u) }}</div>
                  <div class="aq-top-sub">
                    {{ u.requestCount }} 次 · 配额 {{ formatLimit(u.quotaTokens) }}
                  </div>
                </div>
                <div class="aq-top-right">
                  <strong>{{ formatTokens(u.totalTokens) }}</strong>
                  <button
                    type="button"
                    class="aq-link-btn"
                    @click="openEditTopUser(u.userId)"
                  >
                    调额
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 2: User Quotas -->
      <div v-show="activeTab === 'users'" class="aq-card">
        <div class="aq-toolbar">
          <div class="aq-search-box">
            <Search :size="15" />
            <input
              v-model="userKeyword"
              type="text"
              placeholder="搜索用户名、昵称、邮箱或 User ID…"
              @keyup.enter="userPage = 1; loadUsers()"
            />
          </div>
          <div class="aq-filter-pills">
            <button
              v-for="opt in [
                { key: 'all', label: '全部' },
                { key: 'normal', label: '正常' },
                { key: 'warning', label: '预警 ≥80%' },
                { key: 'exhausted', label: '已用尽' },
                { key: 'unlimited', label: '无限制' },
                { key: 'disabled', label: '已禁用' },
              ]"
              :key="opt.key"
              type="button"
              class="aq-pill"
              :class="{ active: userStatus === opt.key }"
              @click="userStatus = opt.key as typeof userStatus"
            >
              {{ opt.label }}
            </button>
          </div>
          <button type="button" class="aq-btn-primary" @click="userPage = 1; loadUsers()">
            查询
          </button>
        </div>

        <div v-if="isLoadingUsers" class="aq-empty-state">
          <Loader2 :size="20" class="aq-spin" />
          <span>加载用户配额中…</span>
        </div>
        <div v-else-if="!userItems.length" class="aq-empty-state">
          <span>未找到匹配的用户配额记录</span>
        </div>
        <div v-else class="aq-table-wrap">
          <table class="aq-table">
            <thead>
              <tr>
                <th>用户</th>
                <th>月度配额</th>
                <th>本月已用 / 进度</th>
                <th>状态</th>
                <th>本月调用</th>
                <th>最近活跃</th>
                <th class="aq-th-right">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in userItems" :key="item.userId">
                <td>
                  <div class="aq-user-cell">
                    <div class="aq-avatar-mini">{{ userInitial(item) }}</div>
                    <div>
                      <div class="aq-cell-strong">{{ userDisplayName(item) }}</div>
                      <div class="aq-cell-sub">{{ item.username || item.email || item.userId }}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div class="aq-quota-cell">
                    <span v-if="item.unlimited" class="aq-badge purple">
                      <InfinityIcon :size="12" /> 无限
                    </span>
                    <span v-else-if="item.disabled" class="aq-badge danger">已禁用</span>
                    <strong v-else>{{ formatTokens(item.quotaTokens) }}</strong>
                    <span v-if="item.isDefault" class="aq-default-tag">默认</span>
                  </div>
                </td>
                <td class="aq-progress-cell">
                  <div class="aq-progress-head">
                    <span>{{ formatExact(item.usedTokens) }}</span>
                    <span v-if="!item.unlimited && !item.disabled">{{ item.usagePercent }}%</span>
                  </div>
                  <div v-if="!item.unlimited" class="aq-mini-bar">
                    <div
                      class="aq-mini-bar-fill"
                      :class="{
                        warn: item.usagePercent >= 80 && !item.exhausted,
                        danger: item.exhausted || item.disabled,
                      }"
                      :style="{ width: `${item.disabled ? 100 : item.usagePercent}%` }"
                    ></div>
                  </div>
                </td>
                <td>
                  <span v-if="item.disabled" class="aq-badge danger">已禁用</span>
                  <span v-else-if="item.unlimited" class="aq-badge purple">无限制</span>
                  <span v-else-if="item.exhausted" class="aq-badge danger">已用尽</span>
                  <span v-else-if="item.usagePercent >= 80" class="aq-badge warn">预警</span>
                  <span v-else class="aq-badge ok">正常</span>
                </td>
                <td>{{ item.monthRequestCount }} 次</td>
                <td class="aq-cell-sub">{{ formatDateTime(item.lastRequestAt || item.updatedAt) }}</td>
                <td class="aq-td-right">
                  <div class="aq-row-actions">
                    <button
                      type="button"
                      class="aq-icon-btn"
                      :disabled="isReadOnlyViewer"
                      title="调整配额"
                      @click="openEditUserModal(item)"
                    >
                      <Edit3 :size="14" />
                      <span>调额</span>
                    </button>
                    <button
                      type="button"
                      class="aq-icon-btn warn"
                      :disabled="isReadOnlyViewer || item.usedTokens === 0"
                      title="重置本月已用"
                      @click="handleResetUserQuota(item)"
                    >
                      <RotateCcw :size="14" />
                      <span>重置</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="userTotal > 0" class="aq-pagination">
          <span class="aq-cell-sub">共 {{ userTotal }} 名用户 · 第 {{ userPage }} / {{ userTotalPages }} 页</span>
          <div class="aq-page-btns">
            <button :disabled="userPage <= 1" @click="userPage--; loadUsers()">上一页</button>
            <button :disabled="userPage >= userTotalPages" @click="userPage++; loadUsers()">下一页</button>
          </div>
        </div>
      </div>

      <!-- TAB 3: Model Policies & Usage Logs -->
      <div v-show="activeTab === 'policies'" class="aq-section-stack">
        <!-- Global & Default User highlight cards -->
        <div class="aq-two-col">
          <div v-if="globalPolicy" class="aq-card aq-policy-highlight" :class="{ paused: globalPolicy.enabled === 0 }">
            <div class="aq-policy-top">
              <div>
                <div class="aq-policy-tag-row">
                  <span class="aq-badge danger" v-if="globalPolicy.enabled === 0">已熔断暂停</span>
                  <span class="aq-badge ok" v-else>运行中</span>
                  <span class="aq-provider-tag">GLOBAL</span>
                </div>
                <h3 class="aq-card-title">{{ globalPolicy.displayName }}</h3>
                <p class="aq-card-sub">{{ globalPolicy.remark || '全站总配额与紧急熔断开关' }}</p>
              </div>
              <button
                type="button"
                class="aq-switch"
                :class="{ on: globalPolicy.enabled !== 0 }"
                :disabled="isReadOnlyViewer || togglingPolicyId === globalPolicy.id"
                @click="handleToggleGlobalKillSwitch"
              >
                <span></span>
              </button>
            </div>
            <div class="aq-policy-stats">
              <div>
                <span>今日已用 / 日上限</span>
                <strong>{{ formatTokens(globalPolicy.todayUsedTokens) }} / {{ formatLimit(globalPolicy.dailyTokenLimit) }}</strong>
              </div>
              <div>
                <span>本月已用 / 月上限</span>
                <strong>{{ formatTokens(globalPolicy.monthUsedTokens) }} / {{ formatLimit(globalPolicy.monthlyTokenLimit) }}</strong>
              </div>
            </div>
            <button
              type="button"
              class="aq-btn-secondary"
              :disabled="isReadOnlyViewer"
              @click="openEditPolicyModal(globalPolicy)"
            >
              <Edit3 :size="14" />
              <span>编辑全局上限</span>
            </button>
          </div>

          <div v-if="defaultUserPolicy" class="aq-card aq-policy-highlight">
            <div class="aq-policy-top">
              <div>
                <div class="aq-policy-tag-row">
                  <span class="aq-badge purple">DEFAULT_USER</span>
                </div>
                <h3 class="aq-card-title">{{ defaultUserPolicy.displayName }}</h3>
                <p class="aq-card-sub">{{ defaultUserPolicy.remark || '首次使用 AI 的用户自动获得该月度额度' }}</p>
              </div>
            </div>
            <div class="aq-policy-stats">
              <div>
                <span>新用户默认月度配额</span>
                <strong>{{ formatLimit(defaultUserPolicy.monthlyTokenLimit) }}</strong>
              </div>
              <div>
                <span>最近更新</span>
                <strong>{{ formatDateTime(defaultUserPolicy.updateTime).slice(0, 16) }}</strong>
              </div>
            </div>
            <button
              type="button"
              class="aq-btn-secondary"
              :disabled="isReadOnlyViewer"
              @click="openEditPolicyModal(defaultUserPolicy)"
            >
              <Edit3 :size="14" />
              <span>修改默认配额</span>
            </button>
          </div>
        </div>

        <!-- Model Policies Table -->
        <div class="aq-card">
          <div class="aq-card-head">
            <div>
              <h2 class="aq-card-title">模型级限额与熔断开关</h2>
              <p class="aq-card-sub">单个模型熔断或超额后，网关将自动跳过并降级至备选模型</p>
            </div>
            <button
              type="button"
              class="aq-btn-primary"
              :disabled="isReadOnlyViewer"
              @click="openCreatePolicyModal"
            >
              <Plus :size="15" />
              <span>新增模型策略</span>
            </button>
          </div>

          <div v-if="isLoadingPolicies" class="aq-empty-state">
            <Loader2 :size="20" class="aq-spin" />
            <span>加载策略中…</span>
          </div>
          <div v-else-if="!modelPolicies.length" class="aq-empty-state">
            <span>暂未配置模型级策略</span>
          </div>
          <div v-else class="aq-table-wrap">
            <table class="aq-table">
              <thead>
                <tr>
                  <th>模型 / 提供商</th>
                  <th>今日用量 / 日上限</th>
                  <th>本月用量 / 月上限</th>
                  <th>熔断状态</th>
                  <th class="aq-th-right">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in modelPolicies" :key="p.id">
                  <td>
                    <div class="aq-cell-strong">{{ p.displayName }}</div>
                    <div class="aq-cell-sub">
                      <span class="aq-provider-tag">{{ p.provider || 'custom' }}</span>
                      {{ p.scopeKey }}
                    </div>
                  </td>
                  <td class="aq-progress-cell">
                    <div class="aq-progress-head">
                      <span>{{ formatTokens(p.todayUsedTokens) }}</span>
                      <span>{{ formatLimit(p.dailyTokenLimit) }}</span>
                    </div>
                    <div v-if="p.dailyTokenLimit > 0" class="aq-mini-bar">
                      <div
                        class="aq-mini-bar-fill"
                        :class="{ warn: calcPct(p.todayUsedTokens, p.dailyTokenLimit) >= 80, danger: p.dailyExceeded }"
                        :style="{ width: `${calcPct(p.todayUsedTokens, p.dailyTokenLimit)}%` }"
                      ></div>
                    </div>
                  </td>
                  <td class="aq-progress-cell">
                    <div class="aq-progress-head">
                      <span>{{ formatTokens(p.monthUsedTokens) }}</span>
                      <span>{{ formatLimit(p.monthlyTokenLimit) }}</span>
                    </div>
                    <div v-if="p.monthlyTokenLimit > 0" class="aq-mini-bar">
                      <div
                        class="aq-mini-bar-fill"
                        :class="{ warn: calcPct(p.monthUsedTokens, p.monthlyTokenLimit) >= 80, danger: p.monthlyExceeded }"
                        :style="{ width: `${calcPct(p.monthUsedTokens, p.monthlyTokenLimit)}%` }"
                      ></div>
                    </div>
                  </td>
                  <td>
                    <div class="aq-switch-cell">
                      <button
                        type="button"
                        class="aq-switch sm"
                        :class="{ on: p.enabled !== 0 }"
                        :disabled="isReadOnlyViewer || togglingPolicyId === p.id"
                        @click="handleTogglePolicyEnabled(p)"
                      >
                        <span></span>
                      </button>
                      <span v-if="p.enabled === 0" class="aq-badge danger">已熔断</span>
                      <span v-else-if="p.dailyExceeded || p.monthlyExceeded" class="aq-badge warn">已超额</span>
                      <span v-else class="aq-badge ok">正常</span>
                    </div>
                  </td>
                  <td class="aq-td-right">
                    <button
                      type="button"
                      class="aq-icon-btn"
                      :disabled="isReadOnlyViewer"
                      @click="openEditPolicyModal(p)"
                    >
                      <Edit3 :size="14" />
                      <span>编辑</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Audit Logs -->
        <div class="aq-card">
          <div class="aq-card-head">
            <div class="aq-title-with-icon">
              <ScrollText :size="18" />
              <div>
                <h2 class="aq-card-title">调用审计日志</h2>
                <p class="aq-card-sub">记录每次 AI 调用的模型、Token 明细、耗时与执行状态</p>
              </div>
            </div>
          </div>

          <div class="aq-toolbar">
            <div class="aq-search-box">
              <Search :size="15" />
              <input
                v-model="logKeyword"
                type="text"
                placeholder="用户 / action / 模型 / 错误码…"
                @keyup.enter="logPage = 1; loadLogs()"
              />
            </div>
            <select v-model="logProvider" class="aq-select">
              <option value="">全部提供商</option>
              <option v-for="prov in providerOptions" :key="prov" :value="prov">{{ prov }}</option>
            </select>
            <select v-model="logModel" class="aq-select">
              <option value="">全部模型</option>
              <option v-for="mdl in modelOptions" :key="mdl" :value="mdl">{{ mdl }}</option>
            </select>
            <select v-model="logStatus" class="aq-select">
              <option value="">全部状态</option>
              <option :value="1">成功</option>
              <option :value="-1">失败</option>
            </select>
            <select v-model="logDays" class="aq-select">
              <option :value="1">今天</option>
              <option :value="7">近 7 天</option>
              <option :value="30">近 30 天</option>
            </select>
            <button type="button" class="aq-btn-primary" @click="logPage = 1; loadLogs()">
              筛选
            </button>
          </div>

          <div v-if="isLoadingLogs" class="aq-empty-state">
            <Loader2 :size="20" class="aq-spin" />
            <span>加载调用日志中…</span>
          </div>
          <div v-else-if="!logs.length" class="aq-empty-state">
            <span>当前筛选条件下暂无调用日志</span>
          </div>
          <div v-else class="aq-table-wrap">
            <table class="aq-table aq-table-compact">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>用户</th>
                  <th>场景 / Action</th>
                  <th>模型</th>
                  <th>Tokens (P/C/总)</th>
                  <th>耗时</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="l in logs" :key="l.id">
                  <td class="aq-cell-sub">{{ formatDateTime(l.requestAt) }}</td>
                  <td>{{ userDisplayName(l) }}</td>
                  <td>
                    <span class="aq-cell-strong">{{ l.action || '-' }}</span>
                    <span v-if="l.contextKey" class="aq-cell-sub"> · {{ l.contextKey }}</span>
                  </td>
                  <td>
                    <span class="aq-provider-tag">{{ l.provider || '-' }}</span>
                    <span>{{ l.model || '-' }}</span>
                  </td>
                  <td class="aq-mono">
                    {{ l.promptTokens ?? 0 }} / {{ l.completionTokens ?? 0 }} /
                    <strong>{{ l.totalTokens ?? 0 }}</strong>
                  </td>
                  <td>{{ l.latencyMs ?? 0 }} ms</td>
                  <td>
                    <span v-if="l.status === 1" class="aq-badge ok">成功</span>
                    <span v-else class="aq-badge danger" :title="l.errorCode || '调用失败'">
                      失败{{ l.errorCode ? ` (${l.errorCode})` : '' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-if="logTotal > 0" class="aq-pagination">
            <span class="aq-cell-sub">共 {{ logTotal }} 条日志 · 第 {{ logPage }} / {{ logTotalPages }} 页</span>
            <div class="aq-page-btns">
              <button :disabled="logPage <= 1" @click="logPage--; loadLogs()">上一页</button>
              <button :disabled="logPage >= logTotalPages" @click="logPage++; loadLogs()">下一页</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Edit User Quota Modal -->
    <div v-if="showUserModal && editingUser" class="aq-modal-backdrop" @click.self="showUserModal = false">
      <div class="aq-modal">
        <div class="aq-modal-head">
          <h3>调整用户配额 · {{ userDisplayName(editingUser) }}</h3>
          <button type="button" class="aq-modal-close" @click="showUserModal = false">
            <X :size="18" />
          </button>
        </div>
        <div class="aq-modal-body">
          <div class="aq-field">
            <label>快捷预设</label>
            <div class="aq-preset-row">
              <button
                v-for="preset in quotaPresets"
                :key="preset.label"
                type="button"
                class="aq-pill"
                :class="{ active: Number(userQuotaInput) === preset.value }"
                @click="userQuotaInput = preset.value"
              >
                {{ preset.label }}
              </button>
            </div>
          </div>
          <div class="aq-field">
            <label>月度 Token 上限（-1 = 无限，0 = 禁用）</label>
            <input v-model.number="userQuotaInput" type="number" min="-1" class="aq-input" />
          </div>
          <div class="aq-field aq-checkbox-row">
            <label class="aq-checkbox-label">
              <input v-model="overrideUsed" type="checkbox" />
              <span>同时修改当前月度已用 Token（当前：{{ formatExact(editingUser.usedTokens) }}）</span>
            </label>
          </div>
          <div v-if="overrideUsed" class="aq-field">
            <label>新的已用 Token 数</label>
            <input v-model.number="userUsedInput" type="number" min="0" class="aq-input" />
          </div>
        </div>
        <div class="aq-modal-foot">
          <button type="button" class="aq-btn-secondary" @click="showUserModal = false">取消</button>
          <button type="button" class="aq-btn-primary" :disabled="isSavingUser" @click="saveUserQuota">
            <Loader2 v-if="isSavingUser" :size="14" class="aq-spin" />
            <span>保存配额</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Edit / Create Policy Modal -->
    <div v-if="showPolicyModal" class="aq-modal-backdrop" @click.self="showPolicyModal = false">
      <div class="aq-modal">
        <div class="aq-modal-head">
          <h3>{{ editingPolicy ? `编辑策略 · ${editingPolicy.displayName}` : '新增模型配额策略' }}</h3>
          <button type="button" class="aq-modal-close" @click="showPolicyModal = false">
            <X :size="18" />
          </button>
        </div>
        <div class="aq-modal-body">
          <template v-if="!editingPolicy">
            <div class="aq-field">
              <label>模型标识 (scopeKey，需与路由模型名一致)</label>
              <input v-model="policyForm.scopeKey" type="text" class="aq-input" placeholder="如 gemini-2.5-flash" />
            </div>
            <div class="aq-field">
              <label>提供商 (provider)</label>
              <input v-model="policyForm.provider" type="text" class="aq-input" placeholder="如 gemini / aliyun / openai" />
            </div>
          </template>
          <div class="aq-field">
            <label>展示名称</label>
            <input v-model="policyForm.displayName" type="text" class="aq-input" />
          </div>
          <div v-if="policyForm.scopeType !== 'DEFAULT_USER'" class="aq-field">
            <label>日 Token 上限（-1 = 不限制，0 = 禁用）</label>
            <input v-model.number="policyForm.dailyTokenLimit" type="number" min="-1" class="aq-input" />
          </div>
          <div class="aq-field">
            <label>
              {{ policyForm.scopeType === 'DEFAULT_USER' ? '新用户默认月度配额 (-1 = 无限)' : '月 Token 上限（-1 = 不限制，0 = 禁用）' }}
            </label>
            <input v-model.number="policyForm.monthlyTokenLimit" type="number" min="-1" class="aq-input" />
          </div>
          <div v-if="policyForm.scopeType !== 'DEFAULT_USER'" class="aq-field aq-checkbox-row">
            <label class="aq-checkbox-label">
              <input type="checkbox" :checked="policyForm.enabled !== 0" @change="policyForm.enabled = ($event.target as HTMLInputElement).checked ? 1 : 0" />
              <span>启用该策略（取消勾选将立即熔断禁用）</span>
            </label>
          </div>
          <div class="aq-field">
            <label>备注说明</label>
            <input v-model="policyForm.remark" type="text" class="aq-input" placeholder="可选说明" />
          </div>
        </div>
        <div class="aq-modal-foot">
          <button type="button" class="aq-btn-secondary" @click="showPolicyModal = false">取消</button>
          <button type="button" class="aq-btn-primary" :disabled="isSavingPolicy" @click="savePolicy">
            <Loader2 v-if="isSavingPolicy" :size="14" class="aq-spin" />
            <span>保存策略</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Confirm Modal -->
    <div v-if="showConfirmModal" class="aq-modal-backdrop" @click.self="showConfirmModal = false">
      <div class="aq-modal aq-modal-sm">
        <div class="aq-modal-head">
          <h3 class="aq-confirm-title">
            <ShieldAlert v-if="confirmDanger" :size="18" class="aq-text-danger" />
            <span>{{ confirmTitle }}</span>
          </h3>
          <button type="button" class="aq-modal-close" @click="showConfirmModal = false">
            <X :size="18" />
          </button>
        </div>
        <div class="aq-modal-body">
          <p class="aq-confirm-msg">{{ confirmMessage }}</p>
        </div>
        <div class="aq-modal-foot">
          <button type="button" class="aq-btn-secondary" @click="showConfirmModal = false">取消</button>
          <button
            type="button"
            :class="confirmDanger ? 'aq-btn-danger' : 'aq-btn-primary'"
            :disabled="isConfirmLoading"
            @click="executeConfirm"
          >
            <Loader2 v-if="isConfirmLoading" :size="14" class="aq-spin" />
            <span>确认执行</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.aq-hero-inner {
  flex-wrap: wrap;
}
.aq-hero-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.aq-kill-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.95rem;
  border-radius: 9999px;
  font-size: 0.8rem;
  font-weight: 700;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.2s;
}
.aq-kill-pill.is-on {
  background: rgba(16, 185, 129, 0.16);
  color: #6ee7b7;
  border-color: rgba(16, 185, 129, 0.38);
}
.aq-kill-pill.is-on:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.22);
  color: #fca5a5;
  border-color: rgba(239, 68, 68, 0.45);
}
.aq-kill-pill.is-off {
  background: rgba(239, 68, 68, 0.24);
  color: #fca5a5;
  border-color: rgba(239, 68, 68, 0.5);
}
.aq-kill-pill:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.aq-refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.95rem;
  border-radius: 9999px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: rgba(148, 163, 184, 0.12);
  color: #e2e8f0;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}
.aq-refresh-btn:hover:not(:disabled) {
  background: rgba(129, 140, 248, 0.2);
  border-color: rgba(129, 140, 248, 0.45);
}
.aq-readonly-banner {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 1rem;
  border-radius: 0.85rem;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 0.82rem;
}

.aq-stat-label {
  font-size: 0.78rem;
  color: #64748b;
  font-weight: 600;
}
.aq-stat-val {
  font-size: 1.6rem;
  font-weight: 900;
  color: #0f172a;
  line-height: 1.2;
}
.aq-stat-meta {
  font-size: 0.74rem;
  color: #64748b;
}
.aq-text-warn { color: #d97706; }
.aq-text-danger { color: #dc2626; }

.aq-mini-bar {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
  margin-top: 0.25rem;
}
.aq-mini-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #6366f1, #818cf8);
  transition: width 0.3s ease;
}
.aq-mini-bar-fill.warn { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
.aq-mini-bar-fill.danger { background: linear-gradient(90deg, #ef4444, #f87171); }

/* Tabs */
.aq-tabs-bar {
  display: flex;
  gap: 0.5rem;
  background: #ffffff;
  padding: 0.4rem;
  border-radius: 1rem;
  border: 1px solid rgba(226, 232, 240, 0.9);
  overflow-x: auto;
  scrollbar-width: none;
}
.aq-tabs-bar::-webkit-scrollbar { display: none; }
.aq-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 1.05rem;
  border-radius: 0.7rem;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
}
.aq-tab-btn:hover { background: #f1f5f9; color: #0f172a; }
.aq-tab-btn.active {
  background: #4f46e5;
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(79, 70, 229, 0.22);
}
.aq-tab-badge {
  padding: 0.08rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
  background: rgba(15, 23, 42, 0.08);
  color: inherit;
}
.aq-tab-btn.active .aq-tab-badge {
  background: rgba(255, 255, 255, 0.22);
}

.aq-section-stack {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.aq-two-col {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
.aq-card {
  background: #ffffff;
  border-radius: 1.25rem;
  padding: 1.25rem;
  border: 1px solid rgba(226, 232, 240, 0.85);
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.aq-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
.aq-title-with-icon {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  color: #4f46e5;
}
.aq-card-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #0f172a;
}
.aq-card-sub {
  margin: 0.15rem 0 0;
  font-size: 0.76rem;
  color: #64748b;
}
.aq-chart-box {
  width: 100%;
  height: 280px;
}
.aq-segmented {
  display: inline-flex;
  background: #f1f5f9;
  padding: 0.2rem;
  border-radius: 0.6rem;
}
.aq-segmented button {
  padding: 0.3rem 0.75rem;
  border-radius: 0.45rem;
  border: none;
  background: transparent;
  color: #64748b;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}
.aq-segmented button.active {
  background: #ffffff;
  color: #4f46e5;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

/* Lists */
.aq-model-list, .aq-top-list {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}
.aq-model-row {
  padding: 0.75rem 0.9rem;
  border-radius: 0.85rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
.aq-model-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
.aq-model-name {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.86rem;
  min-width: 0;
}
.aq-model-tokens {
  font-weight: 800;
  color: #4f46e5;
  font-size: 0.86rem;
}
.aq-model-meta {
  display: flex;
  gap: 0.9rem;
  margin-top: 0.35rem;
  font-size: 0.73rem;
  color: #64748b;
  flex-wrap: wrap;
}
.aq-provider-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.42rem;
  border-radius: 0.35rem;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
}
.aq-top-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.55rem 0.6rem;
  border-radius: 0.75rem;
  background: #f8fafc;
}
.aq-rank {
  width: 22px;
  height: 22px;
  border-radius: 999px;
  background: #e2e8f0;
  color: #475569;
  font-size: 0.72rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.aq-rank.top { background: #4f46e5; color: #fff; }
.aq-avatar-mini {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
  color: #fff;
  font-size: 0.76rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.aq-top-info { flex: 1; min-width: 0; }
.aq-top-name { font-size: 0.84rem; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.aq-top-sub { font-size: 0.72rem; color: #64748b; }
.aq-top-right { display: flex; flex-direction: column; align-items: flex-end; gap: 0.1rem; }
.aq-top-right strong { font-size: 0.85rem; color: #0f172a; }
.aq-link-btn {
  border: none;
  background: transparent;
  color: #4f46e5;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0;
}

/* Toolbar & Filters */
.aq-toolbar {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}
.aq-search-box {
  flex: 1;
  min-width: 200px;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.85rem;
  border-radius: 0.7rem;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #64748b;
}
.aq-search-box input {
  width: 100%;
  border: none;
  background: transparent;
  outline: none;
  font-size: 0.84rem;
  color: #0f172a;
}
.aq-filter-pills {
  display: flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}
.aq-pill {
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #475569;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}
.aq-pill:hover { border-color: #c7d2fe; color: #4f46e5; }
.aq-pill.active { background: #4f46e5; border-color: #4f46e5; color: #ffffff; }
.aq-select {
  padding: 0.48rem 0.7rem;
  border-radius: 0.65rem;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  font-size: 0.82rem;
}

/* Table */
.aq-table-wrap {
  width: 100%;
  overflow-x: auto;
}
.aq-table {
  width: 100%;
  border-collapse: collapse;
  min-width: 720px;
}
.aq-table th {
  text-align: left;
  padding: 0.7rem 0.75rem;
  font-size: 0.74rem;
  font-weight: 700;
  color: #64748b;
  border-bottom: 1px solid #e2e8f0;
  background: #f8fafc;
  white-space: nowrap;
}
.aq-table td {
  padding: 0.8rem 0.75rem;
  font-size: 0.82rem;
  color: #334155;
  border-bottom: 1px solid #f1f5f9;
  vertical-align: middle;
}
.aq-table-compact td { padding: 0.65rem 0.65rem; font-size: 0.78rem; }
.aq-th-right, .aq-td-right { text-align: right; }
.aq-user-cell { display: flex; align-items: center; gap: 0.6rem; }
.aq-cell-strong { font-weight: 700; color: #0f172a; }
.aq-cell-sub { font-size: 0.72rem; color: #64748b; }
.aq-mono { font-variant-numeric: tabular-nums; white-space: nowrap; }
.aq-quota-cell { display: flex; align-items: center; gap: 0.4rem; }
.aq-default-tag {
  font-size: 0.66rem;
  padding: 0.08rem 0.35rem;
  border-radius: 0.3rem;
  background: #f1f5f9;
  color: #64748b;
}
.aq-progress-cell { min-width: 150px; }
.aq-progress-head {
  display: flex;
  justify-content: space-between;
  font-size: 0.74rem;
  color: #475569;
  font-variant-numeric: tabular-nums;
}

.aq-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
}
.aq-badge.ok { background: #ecfdf5; color: #059669; }
.aq-badge.warn { background: #fffbeb; color: #d97706; }
.aq-badge.danger { background: #fef2f2; color: #dc2626; }
.aq-badge.purple { background: #f5f3ff; color: #7c3aed; }

/* Policy highlight cards */
.aq-policy-highlight {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.aq-policy-highlight.paused {
  border-color: #fecaca;
  background: #fef2f2;
}
.aq-policy-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.aq-policy-tag-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin-bottom: 0.35rem;
}
.aq-policy-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.75rem;
  padding: 0.75rem;
  border-radius: 0.85rem;
  background: #f8fafc;
}
.aq-policy-stats > div {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.aq-policy-stats span { font-size: 0.72rem; color: #64748b; }
.aq-policy-stats strong { font-size: 0.88rem; color: #0f172a; }

/* Switch */
.aq-switch-cell { display: flex; align-items: center; gap: 0.5rem; }
.aq-switch {
  width: 44px;
  height: 24px;
  border-radius: 999px;
  border: none;
  background: #cbd5e1;
  position: relative;
  cursor: pointer;
  transition: background 0.2s;
  flex-shrink: 0;
  padding: 0;
}
.aq-switch.sm { width: 38px; height: 20px; }
.aq-switch span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #ffffff;
  transition: transform 0.2s;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}
.aq-switch.sm span { width: 14px; height: 14px; }
.aq-switch.on { background: #10b981; }
.aq-switch.on span { transform: translateX(20px); }
.aq-switch.sm.on span { transform: translateX(18px); }
.aq-switch:disabled { opacity: 0.55; cursor: not-allowed; }

/* Buttons */
.aq-btn-primary, .aq-btn-secondary, .aq-btn-danger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.5rem 0.95rem;
  border-radius: 0.65rem;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s;
}
.aq-btn-primary { background: #4f46e5; color: #fff; }
.aq-btn-primary:hover:not(:disabled) { background: #4338ca; }
.aq-btn-secondary { background: #f1f5f9; color: #334155; border-color: #e2e8f0; }
.aq-btn-secondary:hover:not(:disabled) { background: #e2e8f0; }
.aq-btn-danger { background: #dc2626; color: #fff; }
.aq-btn-danger:hover:not(:disabled) { background: #b91c1c; }
.aq-btn-primary:disabled, .aq-btn-secondary:disabled, .aq-btn-danger:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.aq-row-actions { display: inline-flex; gap: 0.4rem; }
.aq-icon-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.32rem 0.6rem;
  border-radius: 0.5rem;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
}
.aq-icon-btn:hover:not(:disabled) { border-color: #a5b4fc; color: #4f46e5; }
.aq-icon-btn.warn:hover:not(:disabled) { border-color: #fcd34d; color: #d97706; }
.aq-icon-btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Pagination & empty */
.aq-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid #f1f5f9;
}
.aq-page-btns { display: flex; gap: 0.45rem; }
.aq-page-btns button {
  padding: 0.35rem 0.8rem;
  border-radius: 0.5rem;
  border: 1px solid #e2e8f0;
  background: #fff;
  color: #334155;
  font-size: 0.78rem;
  cursor: pointer;
}
.aq-page-btns button:disabled { opacity: 0.45; cursor: not-allowed; }
.aq-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 2.5rem 1rem;
  color: #94a3b8;
  font-size: 0.86rem;
}

/* Modal */
.aq-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10050;
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}
.aq-modal {
  width: 100%;
  max-width: 480px;
  background: #ffffff;
  border-radius: 1.25rem;
  overflow: hidden;
  box-shadow: 0 24px 64px rgba(15, 23, 42, 0.28);
}
.aq-modal-sm { max-width: 400px; }
.aq-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid #f1f5f9;
}
.aq-modal-head h3 { margin: 0; font-size: 1rem; font-weight: 800; color: #0f172a; }
.aq-confirm-title { display: flex; align-items: center; gap: 0.45rem; }
.aq-modal-close {
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  padding: 0.2rem;
}
.aq-modal-body {
  padding: 1.15rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.aq-field { display: flex; flex-direction: column; gap: 0.4rem; }
.aq-field label { font-size: 0.78rem; font-weight: 700; color: #475569; }
.aq-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.55rem 0.8rem;
  border-radius: 0.65rem;
  border: 1px solid #cbd5e1;
  font-size: 0.88rem;
  color: #0f172a;
}
.aq-preset-row { display: flex; gap: 0.4rem; flex-wrap: wrap; }
.aq-checkbox-label { display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.8rem; cursor: pointer; }
.aq-confirm-msg { margin: 0; font-size: 0.88rem; color: #475569; line-height: 1.6; }
.aq-modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.6rem;
  padding: 0.9rem 1.25rem;
  border-top: 1px solid #f1f5f9;
  background: #f8fafc;
}

.aq-spin { animation: aq-spin 0.9s linear infinite; }
@keyframes aq-spin { to { transform: rotate(360deg); } }

@media (max-width: 960px) {
  .aq-two-col { grid-template-columns: 1fr; }
  .aq-stats-grid { grid-template-columns: repeat(2, 1fr) !important; }
}
@media (max-width: 640px) {
  .aq-stats-grid { grid-template-columns: 1fr !important; }
  .aq-search-box input,
  .aq-select,
  .aq-input { font-size: 16px; }
  .aq-policy-stats { grid-template-columns: 1fr; }
  .aq-chart-box { height: 230px; }
  .aq-card { padding: 1rem; }
}
</style>
