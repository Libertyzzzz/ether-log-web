import type {
  BudgetLevel,
  CompanionType,
  HotelTier,
  PaceType,
  TripThemeId,
} from './tripTypes'

export interface CityInspirationTile {
  city: string
  tag: string
  priceHint: string
  accentBg: string
  accentInk: string
}

export const CITY_INSPIRATION_CARDS: readonly CityInspirationTile[] = [
  {
    city: '成都',
    tag: '慢吃喝 · 茶馆',
    priceHint: '约 ¥360/晚起',
    accentBg: 'linear-gradient(135deg, #fdf6ec 0%, #f5e6cf 100%)',
    accentInk: '#8b5a23',
  },
  {
    city: '杭州',
    tag: '西湖 · 宋韵',
    priceHint: '约 ¥420/晚起',
    accentBg: 'linear-gradient(135deg, #eef6f4 0%, #d8ebe6 100%)',
    accentInk: '#1b5e50',
  },
  {
    city: '重庆',
    tag: '山城 · 夜景',
    priceHint: '约 ¥330/晚起',
    accentBg: 'linear-gradient(135deg, #fdf1ef 0%, #f7d9d4 100%)',
    accentInk: '#9f2d20',
  },
  {
    city: '大理',
    tag: '洱海 · 发呆',
    priceHint: '约 ¥340/晚起',
    accentBg: 'linear-gradient(135deg, #eef4fc 0%, #dae8fa 100%)',
    accentInk: '#24528a',
  },
  {
    city: '西安',
    tag: '盛唐 · 碳水',
    priceHint: '约 ¥350/晚起',
    accentBg: 'linear-gradient(135deg, #f8f3ec 0%, #ebe0d0 100%)',
    accentInk: '#784e26',
  },
  {
    city: '东京',
    tag: '街区 · 逛吃',
    priceHint: '约 ¥780/晚起',
    accentBg: 'linear-gradient(135deg, #f3f4f8 0%, #e4e7f0 100%)',
    accentInk: '#334155',
  },
]

export const HOTEL_TIER_OPTIONS: ReadonlyArray<{
  value: HotelTier
  label: string
  range: string
  budgetMap: BudgetLevel
}> = [
  { value: 'economy', label: '经济实用', range: '¥200–400/晚', budgetMap: 'budget' },
  { value: 'comfort', label: '舒适口碑', range: '¥400–800/晚', budgetMap: 'comfort' },
  { value: 'luxury', label: '轻奢度假', range: '¥800+/晚', budgetMap: 'luxury' },
]

export const COMPANION_OPTIONS: ReadonlyArray<{ value: CompanionType; label: string }> = [
  { value: 'solo', label: '独行' },
  { value: 'couple', label: '情侣' },
  { value: 'friends', label: '搭子' },
  { value: 'parents', label: '带爸妈' },
  { value: 'family', label: '亲子' },
]

export const PACE_OPTIONS: ReadonlyArray<{ value: PaceType; label: string }> = [
  { value: 'relaxed', label: '松弛不早起' },
  { value: 'balanced', label: '经典适中' },
  { value: 'packed', label: '特种兵' },
]

export const INTEREST_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'food', label: '地道吃喝' },
  { value: 'citywalk', label: 'Citywalk' },
  { value: 'nature', label: '自然风光' },
  { value: 'history', label: '历史人文' },
  { value: 'hidden', label: '小众避人' },
  { value: 'shopping', label: '逛街买手' },
]

export const POSTER_THEMES: ReadonlyArray<{
  id: TripThemeId
  label: string
  bg: string
  swatch: string
}> = [
  { id: 'cream', label: '奶油手账', bg: '#f6efe4', swatch: '#b86f2d' },
  { id: 'editorial', label: '极简杂志', bg: '#f3f5f8', swatch: '#2563eb' },
  { id: 'noir', label: '暗夜黑金', bg: '#12141b', swatch: '#e5b869' },
]
