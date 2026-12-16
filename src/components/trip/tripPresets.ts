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
    city: 'Kyoto',
    tag: 'Temples · Tea Houses',
    priceHint: 'From ~$120/night',
    accentBg: 'linear-gradient(135deg, #fdf6ec 0%, #f5e6cf 100%)',
    accentInk: '#8b5a23',
  },
  {
    city: 'Tokyo',
    tag: 'Neighborhoods · Dining',
    priceHint: 'From ~$135/night',
    accentBg: 'linear-gradient(135deg, #f3f4f8 0%, #e4e7f0 100%)',
    accentInk: '#334155',
  },
  {
    city: 'Paris',
    tag: 'Cafes · Museums',
    priceHint: 'From ~$155/night',
    accentBg: 'linear-gradient(135deg, #fdf1ef 0%, #f7d9d4 100%)',
    accentInk: '#9f2d20',
  },
  {
    city: 'London',
    tag: 'Markets · Galleries',
    priceHint: 'From ~$145/night',
    accentBg: 'linear-gradient(135deg, #eef4fc 0%, #dae8fa 100%)',
    accentInk: '#24528a',
  },
  {
    city: 'Seoul',
    tag: 'Hanok · Street Food',
    priceHint: 'From ~$95/night',
    accentBg: 'linear-gradient(135deg, #eef6f4 0%, #d8ebe6 100%)',
    accentInk: '#1b5e50',
  },
  {
    city: 'Bangkok',
    tag: 'Night Markets · Riverfront',
    priceHint: 'From ~$60/night',
    accentBg: 'linear-gradient(135deg, #f8f3ec 0%, #ebe0d0 100%)',
    accentInk: '#784e26',
  },
]

export const HOTEL_TIER_OPTIONS: ReadonlyArray<{
  value: HotelTier
  label: string
  range: string
  budgetMap: BudgetLevel
}> = [
  { value: 'economy', label: 'Smart Value', range: '$65–$120/night', budgetMap: 'budget' },
  { value: 'comfort', label: 'Boutique & Comfort', range: '$120–$240/night', budgetMap: 'comfort' },
  { value: 'luxury', label: 'Luxury Stay', range: '$250+/night', budgetMap: 'luxury' },
]

export const COMPANION_OPTIONS: ReadonlyArray<{ value: CompanionType; label: string }> = [
  { value: 'solo', label: 'Solo' },
  { value: 'couple', label: 'Couple' },
  { value: 'friends', label: 'Friends' },
  { value: 'parents', label: 'Parents' },
  { value: 'family', label: 'Family' },
]

export const PACE_OPTIONS: ReadonlyArray<{ value: PaceType; label: string }> = [
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'packed', label: 'Fast-Paced' },
]

export const INTEREST_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'food', label: 'Local Food' },
  { value: 'citywalk', label: 'City Walk' },
  { value: 'nature', label: 'Nature' },
  { value: 'history', label: 'History & Art' },
  { value: 'hidden', label: 'Hidden Gems' },
  { value: 'shopping', label: 'Shopping' },
]

export const POSTER_THEMES: ReadonlyArray<{
  id: TripThemeId
  label: string
  bg: string
  swatch: string
}> = [
  { id: 'cream', label: 'Cream Journal', bg: '#f6efe4', swatch: '#b86f2d' },
  { id: 'editorial', label: 'Minimal Editorial', bg: '#f3f5f8', swatch: '#2563eb' },
  { id: 'noir', label: 'Midnight Gold', bg: '#12141b', swatch: '#e5b869' },
]
