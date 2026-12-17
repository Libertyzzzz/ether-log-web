import asiaGuides from './tripGuidesAsia.json'
import westGuides from './tripGuidesWest.json'

export interface TripGuideHotel {
  tier: 'Smart Value' | 'Boutique & Comfort' | 'Luxury Stay'
  name: string
  district: string
  priceRange: string
  reason: string
}

export interface TripGuideStop {
  period: 'Morning' | 'Afternoon' | 'Evening'
  name: string
  highlight: string
  transport: string
  foodTip: string
  estimatedCost: string
}

export interface TripGuideDay {
  day: number
  title: string
  area: string
  summary: string
  stops: TripGuideStop[]
}

export interface TripGuideFaq {
  q: string
  a: string
}

export interface TripGuideItem {
  slug: string
  city: string
  country: string
  region: 'global' | 'cn'
  currency: 'USD' | 'CNY'
  days: number
  nights: number
  title: string
  tagline: string
  heroSummary: string
  bestBaseArea: string
  dailyBudget: string
  bestSeason: string
  transitTip: string
  seoTitle: string
  seoDescription: string
  keywords: string[]
  anchorHotels: TripGuideHotel[]
  itinerary: TripGuideDay[]
  pitfalls: string[]
  faqs: TripGuideFaq[]
  relatedSlugs: string[]
}

export const TRIP_GUIDES_CATALOG: TripGuideItem[] = [
  ...(asiaGuides as TripGuideItem[]),
  ...(westGuides as TripGuideItem[]),
]

export const FEATURED_TRIP_GUIDE_SLUGS: readonly string[] = [
  'tokyo-3-day-itinerary',
  'kyoto-3-day-itinerary',
  'paris-3-day-itinerary',
  'london-3-day-itinerary',
  'seoul-3-day-itinerary',
  'new-york-3-day-itinerary',
]

export function getTripGuideBySlug(slug: string): TripGuideItem | undefined {
  return TRIP_GUIDES_CATALOG.find((item) => item.slug === slug)
}

export function getRelatedTripGuides(guide: TripGuideItem): TripGuideItem[] {
  return guide.relatedSlugs
    .map((slug) => getTripGuideBySlug(slug))
    .filter((item): item is TripGuideItem => Boolean(item))
}
