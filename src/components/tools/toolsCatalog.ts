import catalogData from './toolsCatalog.json'

export type ToolCategory = 'office' | 'creative' | 'finance' | 'developer'
export type ToolSlug =
  | 'excel-merge'
  | 'pdf-studio'
  | 'image-compress'
  | 'card-studio'
  | 'qr-studio'
  | 'fund-calc'
  | 'cron-parser'
  | 'jwt-decoder'
  | 'timestamp'
  | 'md5-hash'

export interface ToolFaqItem {
  q: string
  a: string
}

export interface ToolItem {
  slug: ToolSlug
  name: string
  shortName: string
  tagline: string
  description: string
  category: ToolCategory
  categoryLabel: string
  badge: string
  accentColor: string
  features: string[]
  seoTitle: string
  seoDescription: string
  keywords: string[]
  faqs: ToolFaqItem[]
}

export const TOOLS_CATALOG: ToolItem[] = catalogData as ToolItem[]

export const TOOL_CATEGORIES: Array<{ key: 'all' | ToolCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'office', label: 'Office' },
  { key: 'creative', label: 'Creative' },
  { key: 'finance', label: 'Finance' },
  { key: 'developer', label: 'Developer' },
]

export function getToolBySlug(slug: string): ToolItem | undefined {
  return TOOLS_CATALOG.find((item) => item.slug === slug)
}
