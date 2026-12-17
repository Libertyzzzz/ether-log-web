export type CompanionType = 'solo' | 'couple' | 'friends' | 'parents' | 'family'
export type BudgetLevel = 'budget' | 'comfort' | 'luxury' | 'unlimited'
export type HotelTier = 'economy' | 'comfort' | 'luxury'
export type PriceLevelTone = 'calm' | 'warm' | 'high'
export type PaceType = 'relaxed' | 'balanced' | 'packed'
export type TripThemeId = 'cream' | 'editorial' | 'noir'

export interface TripHotelSearchRequest {
  destination: string
  startDate: string
  days: number
  hotelTier: HotelTier
  hotelKeyword?: string
}

export interface TripHotelVO {
  id: string
  name: string
  area: string
  address: string
  location?: string | null
  rating?: string | null
  basePricePerNight: number
  predictedPricePerNight: number
  nights: number
  totalHotelCost: number
  priceLevelLabel?: string | null
  priceLevelTone?: PriceLevelTone | string | null
  priceMultiplier?: number | null
  reason?: string | null
  source?: string | null
  amapUrl?: string | null
  ctripUrl?: string | null
  googleMapsUrl?: string | null
  bookingUrl?: string | null
  region?: 'cn' | 'global' | null
  currency?: 'CNY' | 'USD' | null
}

export interface TripHotelSearchVO {
  destination: string
  startDate: string
  days: number
  nights: number
  seasonBadge: string
  seasonTone: PriceLevelTone | string
  priceNote: string
  hotels: TripHotelVO[]
  region?: 'cn' | 'global' | null
  currency?: 'CNY' | 'USD' | null
}

export interface TripPlanRequest {
  destination: string
  startDate?: string
  days: number
  companions: CompanionType
  budgetLevel: BudgetLevel
  hotelTier: HotelTier
  hotelName?: string
  hotelArea?: string
  hotelLocation?: string | null
  hotelNightlyPrice?: number
  pace: PaceType
  interests: string[]
  notes?: string
}

export interface WeatherDayVO {
  date: string
  dayWeather: string
  nightWeather: string
  tempRange: string
  advice: string
}

export interface TripStopVO {
  period: string
  name: string
  highlight: string
  transport: string
  foodTip: string
  estimatedCost: string
  distanceFromHotel?: string | null
}

export interface TripDayVO {
  day: number
  title: string
  area: string
  summary: string
  stops: TripStopVO[]
}

export interface BudgetItemVO {
  category: string
  amount: string
  percent: number
  note: string
}

export interface TripPlanVO {
  destination: string
  startDate?: string
  tagline: string
  days: number
  nights?: number
  anchorHotel?: TripHotelVO | null
  budgetSummary: string
  walkingIntensity: string
  stayArea: string
  bestTips: string
  weatherSource?: string
  region?: 'cn' | 'global' | null
  currency?: 'CNY' | 'USD' | null
  cached?: boolean
  generatedAt?: string
  remainingQuota?: number
  quota?: TripQuotaVO
  weatherForecasts?: WeatherDayVO[]
  itinerary: TripDayVO[]
  budgetBreakdown: BudgetItemVO[]
  pitfalls: string[]
  packingList: string[]
}

export type QuotaMode = 'unlimited' | 'token' | 'guest'

export interface TripQuotaVO {
  mode?: QuotaMode
  dailyLimit: number
  used: number
  remaining: number
  refineDailyLimit?: number
  refineUsed?: number
  refineRemaining?: number
  tokenLimit?: number | null
  tokenUsed?: number | null
  tokenRemaining?: number | null
}

export interface TripReplaceStopRequest {
  destination: string
  day: number
  dayArea: string
  period: string
  currentStopName: string
  excludeNames: string[]
  hotelName?: string
  hotelArea?: string
  hotelLocation?: string | null
  companions?: string
  pace?: string
  weatherHint?: string
}

export interface TripReplaceStopVO {
  stop: TripStopVO
  remainingRefineQuota: number
  quota?: TripQuotaVO
}

export interface TripInsertStopRequest {
  currentPlan: TripPlanVO
  desiredPlace: string
  targetDay?: number
  companions?: string
  pace?: string
}

export interface TripInsertResultVO {
  plan: TripPlanVO
  insertedDay: number
  insertedStopName: string
  adjustmentNote: string
  remainingRefineQuota: number
  quota?: TripQuotaVO
}

export interface TripShareVO {
  shareId: string
  shareUrl: string
  sharedAt: string
  expiresInDays: number
  plan: TripPlanVO
}

export interface SavedTripRecord {
  id: string
  createdAt: string
  request: TripPlanRequest
  plan: TripPlanVO
}
