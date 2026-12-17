<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  HelpCircle,
  MapPin,
  Navigation,
  Share2,
  TrainFront,
  Utensils,
  Wallet,
} from 'lucide-vue-next'
import {
  getRelatedTripGuides,
  getTripGuideBySlug,
  type TripGuideHotel,
} from './tripGuidesCatalog'

const props = defineProps<{
  guideSlug: string
}>()

const router = useRouter()

const guide = computed(() => getTripGuideBySlug(props.guideSlug))
const relatedGuides = computed(() => (guide.value ? getRelatedTripGuides(guide.value) : []))
const activeDayTab = ref<string>('day-1')
const shareCopied = ref(false)
const copyDone = ref(false)

watch(
  () => props.guideSlug,
  () => {
    activeDayTab.value = 'day-1'
    shareCopied.value = false
    copyDone.value = false
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  },
)

const visibleDays = computed(() => {
  if (!guide.value) return []
  if (activeDayTab.value === 'all') {
    return guide.value.itinerary
  }
  const num = Number(activeDayTab.value.replace('day-', '')) || 1
  return guide.value.itinerary.filter((d) => d.day === num)
})

function customizeRoute(hotel?: TripGuideHotel) {
  if (!guide.value) {
    void router.push('/trip')
    return
  }
  const query: Record<string, string> = {
    city: guide.value.city,
    days: String(guide.value.days),
  }
  if (hotel?.name) {
    query.hotel = hotel.name
  }
  void router.push({ path: '/trip', query })
}

function scrollToSection(id: string) {
  if (typeof document === 'undefined') return
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

async function copyGuideLink() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return
  try {
    await navigator.clipboard.writeText(window.location.href)
    shareCopied.value = true
    setTimeout(() => {
      shareCopied.value = false
    }, 2200)
  } catch {
    shareCopied.value = false
  }
}

async function copyGuideText() {
  if (!guide.value || typeof navigator === 'undefined') return
  const g = guide.value
  const lines: string[] = [
    `[${g.title}]`,
    `Recommended Base: ${g.bestBaseArea} · Budget: ${g.dailyBudget}`,
    '',
  ]
  for (const day of g.itinerary) {
    lines.push(`Day ${day.day} · ${day.title} (${day.area})`)
    for (const stop of day.stops) {
      lines.push(`- ${stop.period} | ${stop.name}: ${stop.highlight}`)
      lines.push(`  Transit: ${stop.transport} · Eat: ${stop.foodTip}`)
    }
    lines.push('')
  }
  lines.push(`Customize around your hotel: https://nextifyos.com/trip/guides/${g.slug}`)
  try {
    await navigator.clipboard.writeText(lines.join('\n'))
    copyDone.value = true
    setTimeout(() => {
      copyDone.value = false
    }, 2200)
  } catch {
    copyDone.value = false
  }
}

function getSpotMapUrl(city: string, spotName: string, region: 'global' | 'cn'): string {
  if (region === 'cn') {
    return `https://uri.amap.com/search?keyword=${encodeURIComponent(`${city} ${spotName}`.trim())}`
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${spotName}, ${city}`.trim())}`
}
</script>

<template>
  <main class="trip-page">
    <section v-if="guide" class="step-plan-shell">
      <!-- Open Desktop Web Editorial Header + Unified 3-Column Metric Rail -->
      <header class="plan-hero-open">
        <div class="anchor-eyebrow">
          <nav class="guide-breadcrumb" aria-label="Breadcrumb">
            <RouterLink to="/trip">Trip</RouterLink>
            <span class="crumb-sep">/</span>
            <span>Guides</span>
            <span class="crumb-sep">/</span>
            <span class="crumb-current">{{ guide.city }}</span>
          </nav>
          <span>·</span>
          <span>{{ guide.days }}D / {{ guide.nights }}N</span>
          <span class="anchor-weather-chip">
            <CalendarDays :size="12" /> Best {{ guide.bestSeason }}
          </span>
        </div>

        <h1 class="anchor-city-title">{{ guide.title }}</h1>

        <div class="guide-header-row">
          <p class="anchor-tagline">{{ guide.heroSummary }}</p>

          <div class="guide-header-actions">
            <div class="segmented-utility-bar">
              <button type="button" class="utility-seg-btn" @click="copyGuideLink">
                <Check v-if="shareCopied" :size="14" />
                <Share2 v-else :size="14" />
                <span>{{ shareCopied ? 'Link Copied' : 'Share' }}</span>
              </button>
              <span class="seg-sep" aria-hidden="true"></span>
              <button type="button" class="utility-seg-btn" @click="copyGuideText">
                <Check v-if="copyDone" :size="14" />
                <Copy v-else :size="14" />
                <span>{{ copyDone ? 'Copied' : 'Copy' }}</span>
              </button>
            </div>

            <button type="button" class="toolbar-btn primary" @click="customizeRoute()">
              <span>Customize Route</span>
            </button>
          </div>
        </div>

        <div class="anchor-metric-rail">
          <div class="metric-rail-cell hotel">
            <div class="metric-rail-label">
              <BedDouble :size="13" />
              <span>Recommended Base</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ guide.bestBaseArea }}</strong>
            </div>
          </div>

          <div class="metric-rail-cell">
            <div class="metric-rail-label">
              <Wallet :size="13" />
              <span>Est. Daily Budget</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ guide.dailyBudget }}</strong>
            </div>
          </div>

          <div class="metric-rail-cell">
            <div class="metric-rail-label">
              <TrainFront :size="13" />
              <span>Transit Key</span>
            </div>
            <div class="metric-rail-val">
              <strong>{{ guide.transitTip }}</strong>
            </div>
          </div>
        </div>
      </header>

      <!-- Horizontal Day Tabs + Quick Base Hotels Jump -->
      <section class="guide-section">
        <div class="day-tabs-wrap">
          <div class="day-tabs-bar" role="tablist" aria-label="Itinerary days">
            <button
              v-for="day in guide.itinerary"
              :key="day.day"
              type="button"
              role="tab"
              class="day-tab-btn"
              :class="{ active: activeDayTab === `day-${day.day}` }"
              :aria-selected="activeDayTab === `day-${day.day}`"
              @click="activeDayTab = `day-${day.day}`"
            >
              <span class="tab-day-num">Day {{ day.day }}</span>
              <span class="tab-day-area">{{ day.area }}</span>
            </button>

            <button
              type="button"
              role="tab"
              class="day-tab-btn"
              :class="{ active: activeDayTab === 'all' }"
              :aria-selected="activeDayTab === 'all'"
              @click="activeDayTab = 'all'"
            >
              <span class="tab-day-num">All {{ guide.days }} Days</span>
              <span class="tab-day-area">Full Overview</span>
            </button>
          </div>

          <button type="button" class="jump-hotels-pill" @click="scrollToSection('guide-hotels')">
            <BedDouble :size="13" />
            <span>Base Hotels ({{ guide.anchorHotels.length }})</span>
          </button>
        </div>

        <div class="days-stack">
          <article v-for="day in visibleDays" :key="day.day" class="single-day-panel">
            <div class="single-day-head">
              <div>
                <span class="single-day-area">Day {{ day.day }} · {{ day.area }}</span>
                <h2>{{ day.title }}</h2>
              </div>
              <p>{{ day.summary }}</p>
            </div>

            <div class="single-stops-grid">
              <div v-for="(stop, idx) in day.stops" :key="`${day.day}-${idx}`" class="clean-stop-card">
                <div class="clean-stop-top">
                  <span class="clean-period">{{ stop.period }}</span>
                  <span class="clean-cost">{{ stop.estimatedCost }}</span>
                </div>

                <h3 class="clean-stop-name">{{ stop.name }}</h3>
                <p class="clean-stop-highlight">{{ stop.highlight }}</p>
                <p class="clean-stop-transit">
                  <MapPin :size="12" />
                  <span>{{ stop.transport }}</span>
                </p>

                <div class="clean-stop-footer">
                  <span class="clean-food">
                    <Utensils :size="12" />
                    <span>{{ stop.foodTip }}</span>
                  </span>
                  <a
                    class="clean-nav-btn"
                    :href="getSpotMapUrl(guide.city, stop.name, guide.region)"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Navigation :size="12" />
                    <span>{{ guide.region === 'cn' ? 'Amap' : 'Google Maps' }}</span>
                  </a>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      <!-- Anchor Hotel Recommendations (3-Column Grid matching Step 2) -->
      <section id="guide-hotels" class="guide-section">
        <div class="section-head-row">
          <h2>Where to Anchor in {{ guide.city }}</h2>
          <p>Select a base hotel to pre-fill the planner and tailor stops around your stay dates.</p>
        </div>

        <div class="hotel-cards-grid">
          <article v-for="hotel in guide.anchorHotels" :key="hotel.name" class="hotel-card">
            <div>
              <div class="hotel-area-row">
                <span class="hotel-area-chip">{{ hotel.district }}</span>
                <span class="hotel-tier-tag">{{ hotel.tier }}</span>
              </div>
              <h3 class="hotel-name">{{ hotel.name }}</h3>
              <p class="hotel-reason">{{ hotel.reason }}</p>
            </div>

            <div class="hotel-card-bottom">
              <div class="hotel-price-block">
                <div class="price-main-row">
                  <strong class="guide-price-range">{{ hotel.priceRange }}</strong>
                  <span class="price-unit">est. nightly</span>
                </div>
              </div>

              <button type="button" class="select-hotel-btn" @click="customizeRoute(hotel)">
                <span>Plan Around This Hotel</span>
                <ArrowRight :size="15" />
              </button>
            </div>
          </article>
        </div>
      </section>

      <!-- Pitfalls & FAQ -->
      <section class="guide-section extras-grid">
        <div class="extras-card warn-card">
          <h3>
            <AlertTriangle :size="15" />
            <span>3 Local Pitfalls to Skip</span>
          </h3>
          <div class="pitfalls-list-clean">
            <div v-for="(tip, idx) in guide.pitfalls" :key="idx" class="pitfall-clean-row">
              <span class="pitfall-clean-idx">0{{ idx + 1 }}</span>
              <p>{{ tip }}</p>
            </div>
          </div>
        </div>

        <div class="extras-card">
          <h3>
            <HelpCircle :size="15" />
            <span>Frequently Asked Questions</span>
          </h3>
          <div class="faq-accordion">
            <details v-for="(faq, idx) in guide.faqs" :key="idx" class="faq-item" :open="idx === 0">
              <summary class="faq-summary">
                <span>{{ faq.q }}</span>
                <ChevronDown :size="15" class="faq-chevron" />
              </summary>
              <p class="faq-answer">{{ faq.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- Restrained Light Editorial Conversion Card -->
      <section class="guide-section guide-cta-card">
        <div class="guide-cta-copy">
          <h3>Already booked a hotel in {{ guide.city }}?</h3>
          <p>Enter your hotel name, travel dates, and pace to build a custom zero-backtracking route in seconds.</p>
        </div>
        <button type="button" class="toolbar-btn primary cta-action-btn" @click="customizeRoute()">
          <span>Route Around My Hotel</span>
          <ArrowRight :size="14" />
        </button>
      </section>

      <!-- Related City Guides -->
      <section v-if="relatedGuides.length > 0" class="guide-section">
        <div class="inspiration-head">
          <span>More Hotel-Anchored City Guides</span>
          <RouterLink to="/trip" class="view-all-link">Open Live Planner →</RouterLink>
        </div>
        <div class="inspiration-grid">
          <RouterLink
            v-for="rel in relatedGuides"
            :key="rel.slug"
            :to="`/trip/guides/${rel.slug}`"
            class="city-tile related-guide-tile"
          >
            <div class="city-tile-top">
              <strong>{{ rel.city }} · {{ rel.days }}D</strong>
              <span>{{ rel.country }}</span>
            </div>
            <div class="city-tile-sub">{{ rel.bestBaseArea }}</div>
            <div class="city-tile-price">{{ rel.dailyBudget }}</div>
          </RouterLink>
        </div>
      </section>
    </section>

    <!-- Missing Guide Fallback -->
    <section v-else class="step-plan-shell missing-guide-shell">
      <div class="missing-guide-card">
        <h1>City Guide Not Found</h1>
        <p>We could not find that itinerary guide. Start directly in NEXTIFY Trip to plan any destination worldwide.</p>
        <RouterLink to="/trip" class="toolbar-btn primary">
          <span>Go to NEXTIFY Trip</span>
          <ArrowRight :size="14" />
        </RouterLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.trip-page {
  min-height: 100vh;
  padding: 6.2rem 0 4.5rem;
  background: radial-gradient(circle at 50% 0%, rgba(217, 159, 89, 0.08), transparent 45%), #f8fafc;
}

.step-plan-shell {
  max-width: 1080px;
  margin: 0 auto;
  padding: 0 1.5rem;
}

/* Desktop Breadcrumb & Inline Header Actions */
.guide-breadcrumb {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.guide-breadcrumb a {
  color: #475569;
  text-decoration: none;
  transition: color 0.15s ease;
}

.guide-breadcrumb a:hover {
  color: #0f172a;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.crumb-sep {
  color: #94a3b8;
  font-weight: 500;
}

.crumb-current {
  color: #0f172a;
}

.guide-header-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem 1.5rem;
  margin-bottom: 1.25rem;
}

.guide-header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  flex-shrink: 0;
}

.segmented-utility-bar {
  display: inline-flex;
  align-items: center;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 11px;
  padding: 0.2rem;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.03);
}

.utility-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.34rem 0.7rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #334155;
  font-size: 0.77rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.utility-seg-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.seg-sep {
  width: 1px;
  height: 14px;
  background: rgba(15, 23, 42, 0.1);
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.46rem 0.95rem;
  border-radius: 11px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background: #ffffff;
  color: #0f172a;
  font-size: 0.79rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.15s ease;
}

.toolbar-btn.primary {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.14);
}

.toolbar-btn.primary:hover {
  opacity: 0.93;
}

/* Open Editorial Hero exact match to TripPlannerPage */
.plan-hero-open {
  padding: 0.4rem 0 1.45rem;
}

.anchor-eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: #64748b;
}

.anchor-weather-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.55rem;
  border-radius: 999px;
  background: rgba(37, 99, 235, 0.09);
  color: #1d4ed8;
}

.anchor-city-title {
  margin: 0.4rem 0 0.45rem;
  font-size: clamp(1.5rem, 2.4vw, 2.05rem);
  font-weight: 900;
  letter-spacing: -0.028em;
  color: #0f172a;
  line-height: 1.18;
}

.anchor-tagline {
  flex: 1 1 480px;
  margin: 0;
  max-width: 680px;
  font-size: 0.94rem;
  color: #64748b;
  line-height: 1.55;
}

/* 3-Column Metric Rail exact match to TripPlannerPage */
.anchor-metric-rail {
  display: grid;
  grid-template-columns: 1.35fr 1fr 1.35fr;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.04);
  overflow: hidden;
}

.metric-rail-cell {
  padding: 0.9rem 1.2rem;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.32rem;
  border-left: 1px solid rgba(15, 23, 42, 0.07);
}

.metric-rail-cell:first-child {
  border-left: none;
}

.metric-rail-cell.hotel {
  background: linear-gradient(90deg, rgba(251, 247, 240, 0.72) 0%, rgba(255, 255, 255, 0.95) 100%);
}

.metric-rail-label {
  display: inline-flex;
  align-items: center;
  gap: 0.34rem;
  font-size: 0.71rem;
  font-weight: 700;
  color: #64748b;
}

.metric-rail-cell.hotel .metric-rail-label {
  color: #9f5d1e;
}

.metric-rail-val strong {
  font-size: 0.86rem;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
}

/* Sections */
.guide-section {
  margin-top: 1.6rem;
}

.section-head-row h2 {
  margin: 0 0 0.28rem;
  font-size: 1.18rem;
  font-weight: 800;
  color: #0f172a;
}

.section-head-row p {
  margin: 0 0 1rem;
  font-size: 0.84rem;
  color: #64748b;
}

/* Day Tabs Row matching TripPlannerPage */
.day-tabs-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1.15rem;
}

.day-tabs-bar {
  display: flex;
  gap: 0.6rem;
  overflow-x: auto;
  padding-bottom: 0.2rem;
}

.day-tab-btn {
  padding: 0.65rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  background: #ffffff;
  color: #475569;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.12rem;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.day-tab-btn.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.tab-day-num {
  font-size: 0.84rem;
  font-weight: 800;
}

.tab-day-area {
  font-size: 0.69rem;
  opacity: 0.74;
}

.jump-hotels-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.88rem;
  border-radius: 999px;
  border: 1px dashed rgba(15, 23, 42, 0.18);
  background: #ffffff;
  color: #334155;
  font-size: 0.77rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.jump-hotels-pill:hover {
  border-color: #0f172a;
  color: #0f172a;
}

.days-stack {
  display: grid;
  gap: 1.15rem;
}

.single-day-panel {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 20px;
  padding: 1.5rem;
  box-shadow: 0 14px 36px rgba(15, 23, 42, 0.04);
}

.single-day-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.5rem 1.2rem;
  padding-bottom: 1.1rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px dashed rgba(15, 23, 42, 0.1);
}

.single-day-area {
  display: inline-block;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: #fbf7f0;
  color: #9f5d1e;
  font-size: 0.72rem;
  font-weight: 700;
  margin-bottom: 0.35rem;
}

.single-day-head h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 800;
  color: #0f172a;
}

.single-day-head p {
  margin: 0;
  font-size: 0.84rem;
  color: #64748b;
  max-width: 440px;
}

.single-stops-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.clean-stop-card {
  border: 1px solid rgba(15, 23, 42, 0.08);
  background: #f8fafc;
  border-radius: 16px;
  padding: 1.1rem;
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.clean-stop-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.clean-period {
  padding: 0.18rem 0.55rem;
  border-radius: 8px;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 800;
}

.clean-cost {
  font-size: 0.72rem;
  font-weight: 700;
  color: #9f5d1e;
}

.clean-stop-name {
  margin: 0;
  font-size: 1.04rem;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.3;
}

.clean-stop-highlight {
  margin: 0;
  font-size: 0.84rem;
  color: #475569;
  line-height: 1.5;
}

.clean-stop-transit {
  margin: 0;
  display: flex;
  align-items: flex-start;
  gap: 0.3rem;
  font-size: 0.74rem;
  color: #64748b;
  line-height: 1.4;
}

.clean-stop-transit svg {
  flex-shrink: 0;
  margin-top: 2px;
}

.clean-stop-footer {
  margin-top: auto;
  padding-top: 0.65rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.clean-food {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.74rem;
  font-weight: 600;
  color: #9f5d1e;
  line-height: 1.35;
}

.clean-nav-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.22rem 0.56rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.12);
  color: #0f172a;
  font-size: 0.72rem;
  font-weight: 700;
  text-decoration: none;
  flex-shrink: 0;
}

/* 3-Column Hotel Cards matching Step 2 */
.hotel-cards-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.15rem;
}

.hotel-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 18px;
  padding: 1.25rem;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1rem;
  box-shadow: 0 12px 30px rgba(15, 23, 42, 0.04);
}

.hotel-area-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.55rem;
}

.hotel-area-chip {
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #334155;
  font-size: 0.7rem;
  font-weight: 700;
}

.hotel-tier-tag {
  font-size: 0.71rem;
  font-weight: 700;
  color: #9f5d1e;
}

.hotel-name {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.35;
}

.hotel-reason {
  margin: 0.35rem 0 0;
  font-size: 0.8rem;
  color: #64748b;
  line-height: 1.5;
}

.hotel-card-bottom {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.hotel-price-block {
  padding: 0.72rem 0.9rem;
  border-radius: 12px;
  background: #fbf7f0;
  border: 1px solid rgba(183, 119, 56, 0.16);
}

.price-main-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.guide-price-range {
  font-size: 1.12rem;
  font-weight: 900;
  color: #9f5d1e;
}

.price-unit {
  font-size: 0.72rem;
  color: #7c5b32;
}

.select-hotel-btn {
  width: 100%;
  padding: 0.72rem 1rem;
  border-radius: 12px;
  border: none;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.84rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.select-hotel-btn:hover {
  opacity: 0.92;
}

/* Pitfalls & FAQ */
.extras-grid {
  display: grid;
  grid-template-columns: 1fr 1.15fr;
  gap: 1.1rem;
}

.extras-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 18px;
  padding: 1.3rem;
}

.extras-card.warn-card {
  background: #fff7f7;
  border-color: rgba(239, 68, 68, 0.18);
}

.extras-card h3 {
  margin: 0 0 1rem;
  display: flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 0.92rem;
  font-weight: 800;
  color: #0f172a;
}

.pitfalls-list-clean {
  display: grid;
  gap: 0.72rem;
}

.pitfall-clean-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 0.55rem;
  align-items: start;
}

.pitfall-clean-idx {
  display: inline-block;
  width: 24px;
  padding: 2px 0;
  border-radius: 6px;
  background: #dc2626;
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 800;
  text-align: center;
}

.pitfall-clean-row p {
  margin: 0;
  font-size: 0.82rem;
  color: #7f1d1d;
  line-height: 1.5;
}

.faq-accordion {
  display: grid;
  gap: 0.65rem;
}

.faq-item {
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 12px;
  background: #f8fafc;
  padding: 0.72rem 0.9rem;
}

.faq-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: #0f172a;
  cursor: pointer;
  list-style: none;
}

.faq-summary::-webkit-details-marker {
  display: none;
}

.faq-item[open] .faq-chevron {
  transform: rotate(180deg);
}

.faq-chevron {
  flex-shrink: 0;
  color: #64748b;
  transition: transform 0.16s ease;
}

.faq-answer {
  margin: 0.55rem 0 0;
  font-size: 0.81rem;
  color: #475569;
  line-height: 1.55;
}

/* Restrained Editorial Conversion Card */
.guide-cta-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-left: 3px solid #9f5d1e;
  border-radius: 16px;
  padding: 1.25rem 1.45rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.03);
}

.guide-cta-copy h3 {
  margin: 0 0 0.22rem;
  font-size: 1.02rem;
  font-weight: 800;
  color: #0f172a;
}

.guide-cta-copy p {
  margin: 0;
  font-size: 0.83rem;
  color: #64748b;
}

.cta-action-btn {
  padding: 0.62rem 1.15rem;
  flex-shrink: 0;
}

/* Related Guides matching TripPlannerPage .inspiration-grid */
.inspiration-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.8rem;
  font-weight: 700;
  color: #64748b;
  margin-bottom: 0.75rem;
}

.view-all-link {
  color: #0f172a;
  text-decoration: none;
  font-weight: 700;
}

.inspiration-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
}

.city-tile.related-guide-tile {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  padding: 0.95rem 1.05rem;
  text-decoration: none;
  display: block;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.city-tile.related-guide-tile:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 24px rgba(15, 23, 42, 0.07);
}

.city-tile-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.4rem;
}

.city-tile-top strong {
  font-size: 0.98rem;
  font-weight: 800;
}

.city-tile-top span {
  font-size: 0.72rem;
  color: #64748b;
  font-weight: 600;
}

.city-tile-sub {
  margin-top: 0.35rem;
  font-size: 0.75rem;
  color: #475569;
}

.city-tile-price {
  margin-top: 0.4rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: #9f5d1e;
}

/* Missing Guide */
.missing-guide-shell {
  display: flex;
  justify-content: center;
  padding-top: 2rem;
}

.missing-guide-card {
  max-width: 480px;
  width: 100%;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 20px;
  padding: 2rem;
  text-align: center;
}

.missing-guide-card h1 {
  margin: 0 0 0.5rem;
  font-size: 1.35rem;
}

.missing-guide-card p {
  margin: 0 0 1.25rem;
  color: #64748b;
  font-size: 0.88rem;
}

@media (max-width: 900px) {
  .anchor-metric-rail,
  .single-stops-grid,
  .hotel-cards-grid,
  .extras-grid {
    grid-template-columns: 1fr;
  }

  .inspiration-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .metric-rail-cell {
    border-left: none;
    border-top: 1px solid rgba(15, 23, 42, 0.07);
  }

  .metric-rail-cell:first-child {
    border-top: none;
  }
}

@media (max-width: 768px) {
  .trip-page {
    padding: 4.85rem 0 3.5rem;
  }

  .step-plan-shell {
    padding: 0 1rem;
  }

  .guide-header-actions {
    width: 100%;
    justify-content: space-between;
  }

  .single-day-panel {
    padding: 1.15rem 1rem;
  }

  .day-tabs-bar {
    width: 100%;
  }

  .jump-hotels-pill {
    width: 100%;
    justify-content: center;
  }

  .inspiration-grid {
    grid-template-columns: 1fr;
  }

  .cta-action-btn {
    width: 100%;
    justify-content: center;
    min-height: 44px;
  }
}
</style>
