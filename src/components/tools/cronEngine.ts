export type CronMode = 'auto' | 'unix5' | 'spring6'
export type ResolvedCronMode = 'unix5' | 'spring6'

export interface CronFieldSpec {
  key: 'second' | 'minute' | 'hour' | 'day' | 'month' | 'weekday'
  label: string
  min: number
  max: number
  rangeText: string
  allowQuestionMark: boolean
}

export interface ParsedCronField {
  key: CronFieldSpec['key']
  label: string
  raw: string
  rangeText: string
  values: number[]
  isWildcard: boolean
  humanText: string
  valid: boolean
  error?: string
}

export interface CronParseResult {
  valid: boolean
  resolvedMode: ResolvedCronMode
  expression: string
  fields: ParsedCronField[]
  summaryZh: string
  error?: string
  errorFieldIndex?: number
}

export interface CronPreset {
  label: string
  expression: string
  mode: CronMode
  hint: string
}

export const CRON_PRESETS: CronPreset[] = [
  { label: '每 5 分钟', expression: '*/5 * * * *', mode: 'unix5', hint: '高频巡检 / 缓存同步' },
  { label: '每小时整点', expression: '0 * * * *', mode: 'unix5', hint: '报表汇总' },
  { label: '每天 02:00', expression: '0 2 * * *', mode: 'unix5', hint: '凌晨备份 / 清理任务' },
  { label: '工作日 09:30', expression: '30 9 * * 1-5', mode: 'unix5', hint: 'A股开盘 / 工作日提醒' },
  { label: '每周一 08:00', expression: '0 8 * * 1', mode: 'unix5', hint: '周报发送' },
  { label: '每月 1 号零点', expression: '0 0 1 * *', mode: 'unix5', hint: '月度账单结算' },
  { label: 'Spring 每 30 秒', expression: '*/30 * * * * *', mode: 'spring6', hint: 'Spring @Scheduled 6位' },
  { label: 'Spring 交易日 15:05', expression: '0 5 15 ? * MON-FRI', mode: 'spring6', hint: '收盘后拉取行情' },
]

const MONTH_ALIASES: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
}

const WEEKDAY_ALIASES: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
}

const WEEKDAY_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const UNIX_SPECS: CronFieldSpec[] = [
  { key: 'minute', label: '分钟', min: 0, max: 59, rangeText: '0–59', allowQuestionMark: false },
  { key: 'hour', label: '小时', min: 0, max: 23, rangeText: '0–23', allowQuestionMark: false },
  { key: 'day', label: '日', min: 1, max: 31, rangeText: '1–31', allowQuestionMark: true },
  { key: 'month', label: '月', min: 1, max: 12, rangeText: '1–12', allowQuestionMark: false },
  { key: 'weekday', label: '星期', min: 0, max: 6, rangeText: '0–6 (0/7为周日)', allowQuestionMark: true },
]

const SPRING_SPECS: CronFieldSpec[] = [
  { key: 'second', label: '秒', min: 0, max: 59, rangeText: '0–59', allowQuestionMark: false },
  ...UNIX_SPECS,
]

function parseValueToken(raw: string, spec: CronFieldSpec): number | null {
  const upper = raw.trim().toUpperCase()
  if (!upper) return null
  if (spec.key === 'month' && upper in MONTH_ALIASES) {
    return MONTH_ALIASES[upper]
  }
  if (spec.key === 'weekday') {
    if (upper in WEEKDAY_ALIASES) return WEEKDAY_ALIASES[upper]
    if (upper === '7') return 0
  }
  if (!/^\d+$/.test(upper)) return null
  const num = Number(upper)
  if (num < spec.min || num > spec.max) return null
  return num
}

function parseFieldToken(raw: string, spec: CronFieldSpec): { values: number[]; isWildcard: boolean; error?: string } {
  const token = raw.trim()
  if (!token) {
    return { values: [], isWildcard: false, error: `${spec.label}字段为空` }
  }
  if (token === '?') {
    if (!spec.allowQuestionMark) {
      return { values: [], isWildcard: false, error: `${spec.label}字段不支持 ? 占位符` }
    }
    const all: number[] = []
    for (let i = spec.min; i <= spec.max; i++) all.push(i)
    return { values: all, isWildcard: true }
  }

  const allSet = new Set<number>()
  let isPureWildcard = token === '*'

  const segments = token.split(',')
  for (const segRaw of segments) {
    const seg = segRaw.trim()
    if (!seg) {
      return { values: [], isWildcard: false, error: `${spec.label}存在空逗号分段` }
    }

    const slashParts = seg.split('/')
    if (slashParts.length > 2) {
      return { values: [], isWildcard: false, error: `${spec.label}步长语法有误：${seg}` }
    }

    const base = slashParts[0].trim()
    let step = 1
    if (slashParts.length === 2) {
      if (!/^\d+$/.test(slashParts[1].trim())) {
        return { values: [], isWildcard: false, error: `${spec.label}步长必须是正整数` }
      }
      step = Number(slashParts[1].trim())
      if (step <= 0) {
        return { values: [], isWildcard: false, error: `${spec.label}步长必须大于 0` }
      }
      isPureWildcard = false
    }

    if (base === '*') {
      for (let v = spec.min; v <= spec.max; v += step) {
        allSet.add(v)
      }
      continue
    }

    if (base.includes('-')) {
      const rangeParts = base.split('-')
      if (rangeParts.length !== 2) {
        return { values: [], isWildcard: false, error: `${spec.label}范围语法有误：${base}` }
      }
      const start = parseValueToken(rangeParts[0], spec)
      const end = parseValueToken(rangeParts[1], spec)
      if (start === null || end === null) {
        return { values: [], isWildcard: false, error: `${spec.label}超出有效范围 (${spec.rangeText})` }
      }
      if (start > end) {
        return { values: [], isWildcard: false, error: `${spec.label}范围起止顺序倒置：${base}` }
      }
      for (let v = start; v <= end; v += step) {
        allSet.add(v)
      }
      continue
    }

    const single = parseValueToken(base, spec)
    if (single === null) {
      return { values: [], isWildcard: false, error: `${spec.label}包含无效值「${base}」，有效范围 ${spec.rangeText}` }
    }
    if (slashParts.length === 2) {
      for (let v = single; v <= spec.max; v += step) {
        allSet.add(v)
      }
    } else {
      allSet.add(single)
    }
  }

  const values = Array.from(allSet).sort((a, b) => a - b)
  if (!values.length) {
    return { values: [], isWildcard: false, error: `${spec.label}未能匹配到有效取值` }
  }
  return { values, isWildcard: isPureWildcard }
}

function formatFieldUnitValue(key: CronFieldSpec['key'], val: number): string {
  if (key === 'weekday') return WEEKDAY_ZH[val] ?? String(val)
  if (key === 'month') return `${val}月`
  if (key === 'day') return `${val}日`
  if (key === 'hour') return `${String(val).padStart(2, '0')}时`
  if (key === 'minute') return `${String(val).padStart(2, '0')}分`
  return `${String(val).padStart(2, '0')}秒`
}

function describeFieldHuman(raw: string, spec: CronFieldSpec, values: number[], isWildcard: boolean): string {
  if (raw === '?') return '不指定（配合另一日/周字段生效）'
  if (isWildcard) return `每${spec.label}`
  const stepMatch = raw.match(/^\*\/(\d+)$/)
  if (stepMatch) return `每隔 ${stepMatch[1]} ${spec.label}`
  if (values.length === 1) return `第 ${formatFieldUnitValue(spec.key, values[0])}`
  if (values.length <= 5) {
    return values.map((v) => formatFieldUnitValue(spec.key, v)).join('、')
  }
  return `共 ${values.length} 个取值 (${formatFieldUnitValue(spec.key, values[0])} ~ ${formatFieldUnitValue(spec.key, values[values.length - 1])})`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function buildSummaryZh(fields: ParsedCronField[], mode: ResolvedCronMode): string {
  const byKey = Object.fromEntries(fields.map((f) => [f.key, f])) as Record<string, ParsedCronField>
  const sec = byKey.second
  const min = byKey.minute
  const hour = byKey.hour
  const day = byKey.day
  const month = byKey.month
  const weekday = byKey.weekday

  const dateParts: string[] = []
  if (!month.isWildcard) {
    dateParts.push(month.values.length <= 4 ? month.values.map((m) => `${m}月`).join('、') : `每年 ${month.values.length} 个月`)
  }
  if (!day.isWildcard && weekday.isWildcard) {
    const step = day.raw.match(/^\*\/(\d+)$/)
    dateParts.push(step ? `每隔 ${step[1]} 天` : `每月 ${day.values.map((d) => `${d}日`).join('、')}`)
  } else if (day.isWildcard && !weekday.isWildcard) {
    if (weekday.values.length === 5 && weekday.values[0] === 1 && weekday.values[4] === 5) {
      dateParts.push('每周一至周五（工作日）')
    } else {
      dateParts.push(`每${weekday.values.map((w) => WEEKDAY_ZH[w]).join('、')}`)
    }
  } else if (!day.isWildcard && !weekday.isWildcard) {
    dateParts.push(`每月 ${day.values.join('/')} 日 或 每${weekday.values.map((w) => WEEKDAY_ZH[w]).join('、')}`)
  } else if (month.isWildcard) {
    dateParts.push('每天')
  }

  let timePart = ''
  const secStep = sec?.raw.match(/^\*\/(\d+)$/)
  const minStep = min.raw.match(/^\*\/(\d+)$/)
  const hourStep = hour.raw.match(/^\*\/(\d+)$/)

  if (mode === 'spring6' && sec && sec.isWildcard && min.isWildcard && hour.isWildcard) {
    timePart = '每秒触发一次'
  } else if (mode === 'spring6' && sec && secStep && min.isWildcard && hour.isWildcard) {
    timePart = `每隔 ${secStep[1]} 秒触发一次`
  } else if (min.isWildcard && hour.isWildcard) {
    timePart = mode === 'spring6' && sec && !sec.isWildcard
      ? `每分钟的第 ${sec.values.join('、')} 秒`
      : '每分钟触发一次'
  } else if (minStep && hour.isWildcard) {
    timePart = `每隔 ${minStep[1]} 分钟`
  } else if (hourStep && min.values.length === 1) {
    timePart = `每隔 ${hourStep[1]} 小时的第 ${pad2(min.values[0])} 分`
  } else if (!hour.isWildcard && !min.isWildcard && hour.values.length <= 4 && min.values.length <= 3) {
    const combos: string[] = []
    for (const h of hour.values) {
      for (const m of min.values) {
        if (mode === 'spring6' && sec && sec.values.length === 1 && sec.values[0] !== 0) {
          combos.push(`${pad2(h)}:${pad2(m)}:${pad2(sec.values[0])}`)
        } else {
          combos.push(`${pad2(h)}:${pad2(m)}`)
        }
      }
    }
    timePart = `在 ${combos.join('、')} 执行`
  } else if (hour.isWildcard && min.values.length === 1) {
    timePart = `每小时的第 ${pad2(min.values[0])} 分`
  } else {
    timePart = `${hour.humanText} · ${min.humanText}`
  }

  const prefix = dateParts.join(' ')
  if (prefix === '每天' && (timePart.startsWith('每') || timePart.includes('每隔'))) {
    return timePart
  }
  return `${prefix} ${timePart}`.trim()
}

export function parseCronExpression(expr: string, mode: CronMode = 'auto'): CronParseResult {
  const cleaned = expr.trim().replace(/\s+/g, ' ')
  if (!cleaned) {
    return {
      valid: false,
      resolvedMode: mode === 'spring6' ? 'spring6' : 'unix5',
      expression: '',
      fields: [],
      summaryZh: '',
      error: '请输入 Cron 表达式（支持 5 位 Linux 或 6 位 Spring 格式）',
    }
  }

  const tokens = cleaned.split(' ')
  let resolvedMode: ResolvedCronMode
  if (mode === 'auto') {
    if (tokens.length === 5) resolvedMode = 'unix5'
    else if (tokens.length === 6) resolvedMode = 'spring6'
    else {
      return {
        valid: false,
        resolvedMode: tokens.length >= 6 ? 'spring6' : 'unix5',
        expression: cleaned,
        fields: [],
        summaryZh: '',
        error: `Cron 表达式应为 5 位（Linux）或 6 位（Spring/Quartz），当前检测到 ${tokens.length} 段`,
      }
    }
  } else {
    resolvedMode = mode
    const expected = mode === 'unix5' ? 5 : 6
    if (tokens.length !== expected) {
      return {
        valid: false,
        resolvedMode,
        expression: cleaned,
        fields: [],
        summaryZh: '',
        error: `当前模式需要 ${expected} 段字段，实际检测到 ${tokens.length} 段`,
      }
    }
  }

  const specs = resolvedMode === 'unix5' ? UNIX_SPECS : SPRING_SPECS
  const parsedFields: ParsedCronField[] = []
  let firstError: string | undefined
  let firstErrorIdx: number | undefined

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    const raw = tokens[i]
    const res = parseFieldToken(raw, spec)
    const valid = !res.error
    if (!valid && !firstError) {
      firstError = res.error
      firstErrorIdx = i
    }
    parsedFields.push({
      key: spec.key,
      label: spec.label,
      raw,
      rangeText: spec.rangeText,
      values: res.values,
      isWildcard: res.isWildcard,
      humanText: valid ? describeFieldHuman(raw, spec, res.values, res.isWildcard) : res.error || '语法错误',
      valid,
      error: res.error,
    })
  }

  if (firstError) {
    return {
      valid: false,
      resolvedMode,
      expression: cleaned,
      fields: parsedFields,
      summaryZh: '',
      error: firstError,
      errorFieldIndex: firstErrorIdx,
    }
  }

  return {
    valid: true,
    resolvedMode,
    expression: cleaned,
    fields: parsedFields,
    summaryZh: buildSummaryZh(parsedFields, resolvedMode),
  }
}

function daysInMonth(year: number, month1to12: number): number {
  return new Date(year, month1to12, 0).getDate()
}

export function getNextCronRuns(
  expr: string,
  mode: CronMode = 'auto',
  count = 10,
  fromDate = new Date(),
): Date[] {
  const parsed = parseCronExpression(expr, mode)
  if (!parsed.valid) return []

  const byKey = Object.fromEntries(parsed.fields.map((f) => [f.key, f])) as Record<string, ParsedCronField>
  const secSet = new Set(parsed.resolvedMode === 'spring6' ? byKey.second.values : [0])
  const minSet = new Set(byKey.minute.values)
  const hourSet = new Set(byKey.hour.values)
  const daySet = new Set(byKey.day.values)
  const monthSet = new Set(byKey.month.values)
  const weekdaySet = new Set(byKey.weekday.values)
  const bothDateRestricted = !byKey.day.isWildcard && !byKey.weekday.isWildcard

  // Start strictly after fromDate at next whole second (or next whole minute for 5-field)
  const start = new Date(fromDate.getTime())
  start.setMilliseconds(0)
  if (parsed.resolvedMode === 'unix5') {
    start.setSeconds(0)
    start.setMinutes(start.getMinutes() + 1)
  } else {
    start.setSeconds(start.getSeconds() + 1)
  }

  let year = start.getFullYear()
  let month = start.getMonth() + 1
  let day = start.getDate()
  let hour = start.getHours()
  let minute = start.getMinutes()
  let second = start.getSeconds()

  const maxYear = fromDate.getFullYear() + 8
  const results: Date[] = []
  let iterations = 0
  const MAX_ITERATIONS = 200_000

  while (results.length < count && year <= maxYear && iterations < MAX_ITERATIONS) {
    iterations += 1

    if (!monthSet.has(month)) {
      month += 1
      if (month > 12) {
        month = 1
        year += 1
      }
      day = 1
      hour = 0
      minute = 0
      second = 0
      continue
    }

    const maxD = daysInMonth(year, month)
    if (day > maxD) {
      month += 1
      if (month > 12) {
        month = 1
        year += 1
      }
      day = 1
      hour = 0
      minute = 0
      second = 0
      continue
    }

    const wd = new Date(year, month - 1, day).getDay()
    const dayMatches = daySet.has(day)
    const wdMatches = weekdaySet.has(wd)
    const dateMatches = bothDateRestricted ? dayMatches || wdMatches : dayMatches && wdMatches

    if (!dateMatches) {
      day += 1
      hour = 0
      minute = 0
      second = 0
      continue
    }

    if (!hourSet.has(hour)) {
      hour += 1
      if (hour >= 24) {
        day += 1
        hour = 0
      }
      minute = 0
      second = 0
      continue
    }

    if (!minSet.has(minute)) {
      minute += 1
      if (minute >= 60) {
        hour += 1
        minute = 0
        if (hour >= 24) {
          day += 1
          hour = 0
        }
      }
      second = 0
      continue
    }

    if (!secSet.has(second)) {
      second += 1
      if (second >= 60) {
        minute += 1
        second = 0
        if (minute >= 60) {
          hour += 1
          minute = 0
          if (hour >= 24) {
            day += 1
            hour = 0
          }
        }
      }
      continue
    }

    results.push(new Date(year, month - 1, day, hour, minute, second, 0))
    if (parsed.resolvedMode === 'unix5') {
      minute += 1
      if (minute >= 60) {
        hour += 1
        minute = 0
        if (hour >= 24) {
          day += 1
          hour = 0
        }
      }
      second = 0
    } else {
      second += 1
      if (second >= 60) {
        minute += 1
        second = 0
        if (minute >= 60) {
          hour += 1
          minute = 0
          if (hour >= 24) {
            day += 1
            hour = 0
          }
        }
      }
    }
  }

  return results
}
