<script setup lang="ts">
import { onMounted, ref } from 'vue'
import QRCode from 'qrcode'
import type { TripPlanVO, TripThemeId } from './tripTypes'

defineProps<{
  plan: TripPlanVO
  theme: TripThemeId
  startDate: string
  nightsCount: number
  weatherTip: string
}>()

const TRIP_REFERRAL_URL = 'https://nextifyos.com/trip'
const qrDataUrl = ref('')

onMounted(async () => {
  try {
    qrDataUrl.value = await QRCode.toDataURL(TRIP_REFERRAL_URL, {
      width: 120,
      margin: 1,
      color: {
        dark: '#1e1812',
        light: '#ffffff',
      },
    })
  } catch {
    qrDataUrl.value = ''
  }
})
</script>

<template>
  <article class="poster-canvas" :class="`theme-${theme}`">
    <!-- High-Contrast Magazine Masthead -->
    <header class="poster-masthead">
      <!-- Subtle Decorative Inline SVG Compass Watermark (Zero CORS) -->
      <svg class="masthead-watermark" viewBox="0 0 120 120" fill="none" aria-hidden="true">
        <circle cx="60" cy="60" r="52" stroke="currentColor" stroke-width="1.2" stroke-dasharray="4 4" />
        <circle cx="60" cy="60" r="34" stroke="currentColor" stroke-width="1" />
        <path d="M60 12V108M12 60H108" stroke="currentColor" stroke-width="0.9" opacity="0.7" />
        <polygon points="60,26 68,60 60,94 52,60" stroke="currentColor" stroke-width="1.2" fill="none" />
      </svg>

      <div class="masthead-top">
        <span class="masthead-kicker">NEXTIFY TRIP · ROUTE JOURNAL</span>
        <span class="masthead-stamp">
          Depart {{ startDate }} · {{ plan.days }}D{{ plan.nights || nightsCount }}N
        </span>
      </div>

      <h2 class="masthead-city">{{ plan.destination }}</h2>
      <p class="masthead-tagline">{{ plan.tagline }}</p>

      <!-- Boarding-Pass Summary Strip -->
      <div class="boarding-strip">
        <div class="boarding-cell wide">
          <span class="b-label">ANCHOR HOTEL</span>
          <strong class="b-val">
            {{ plan.anchorHotel?.name || plan.stayArea }}
            <span v-if="plan.anchorHotel?.predictedPricePerNight" class="b-sub">
              (~{{ plan.currency === 'CNY' || plan.region === 'cn' ? '¥' : '$' }}{{ plan.anchorHotel.predictedPricePerNight }}/night · {{ plan.anchorHotel.nights }} nights)
            </span>
          </strong>
        </div>
        <div class="boarding-cell">
          <span class="b-label">EST. BUDGET / PERSON</span>
          <strong class="b-val">{{ plan.budgetSummary }}</strong>
        </div>
        <div class="boarding-cell">
          <span class="b-label">WEATHER &amp; PACE</span>
          <strong class="b-val">{{ weatherTip || plan.walkingIntensity }}</strong>
        </div>
      </div>
    </header>

    <!-- Editorial Day Timeline Sections -->
    <section class="poster-days">
      <div v-for="day in plan.itinerary" :key="day.day" class="p-day-card">
        <div class="p-day-head">
          <div class="p-day-numbox">
            <span class="p-num-tag">DAY</span>
            <strong class="p-num-val">{{ day.day < 10 ? `0${day.day}` : day.day }}</strong>
          </div>
          <div class="p-day-meta">
            <div class="p-day-title">{{ day.title }}</div>
            <div class="p-day-area">{{ day.area }}</div>
          </div>
        </div>

        <div class="p-timeline">
          <div
            v-for="(stop, idx) in day.stops"
            :key="`${day.day}-${idx}`"
            class="p-stop-item"
            :class="{ last: idx === day.stops.length - 1 }"
          >
            <div class="p-rail-col">
              <span class="p-period-text">{{ stop.period }}</span>
              <span class="p-rail-dot"></span>
              <span v-if="idx < day.stops.length - 1" class="p-rail-line"></span>
            </div>

            <div class="p-stop-card">
              <div class="p-stop-top">
                <strong class="p-stop-name">{{ stop.name }}</strong>
                <span v-if="stop.distanceFromHotel" class="p-dist-tag">
                  {{ stop.distanceFromHotel }}
                </span>
              </div>
              <p class="p-stop-desc">{{ stop.highlight }}</p>
              <div v-if="stop.foodTip || stop.transport" class="p-stop-foot">
                <span v-if="stop.foodTip" class="p-foot-chip food">EAT · {{ stop.foodTip }}</span>
                <span v-if="stop.transport" class="p-foot-chip">GO · {{ stop.transport }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Visual Budget Breakdown + Explicit Numbered Pitfalls -->
    <section class="poster-bottom-grid">
      <div class="p-box">
        <h4 class="p-box-title">BUDGET BREAKDOWN</h4>
        <div class="p-budget-list">
          <div v-for="b in plan.budgetBreakdown" :key="b.category" class="p-budget-item">
            <div class="p-b-top">
              <span class="p-b-cat">{{ b.category }}</span>
              <strong class="p-b-amt">{{ b.amount }} · {{ b.percent }}%</strong>
            </div>
            <div class="p-b-track">
              <div
                class="p-b-fill"
                :style="{ width: `${Math.min(100, Math.max(6, b.percent))}%` }"
              ></div>
            </div>
          </div>
        </div>
      </div>

      <div class="p-box warn">
        <h4 class="p-box-title warn">3 LOCAL PITFALLS</h4>
        <div class="p-pitfall-list">
          <div v-for="(tip, idx) in plan.pitfalls" :key="idx" class="p-pitfall-row">
            <span class="p-pitfall-idx">0{{ idx + 1 }}</span>
            <p class="p-pitfall-text">{{ tip }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Editorial Brand Referral Footer -->
    <footer class="poster-foot">
      <div class="p-foot-left">
        <div class="p-foot-brand-row">
          <strong class="p-foot-brand">NEXTIFY Trip</strong>
          <span class="p-foot-url">nextifyos.com/trip</span>
        </div>
        <span class="p-foot-cta">
          {{ plan.currency === 'CNY' || plan.region === 'cn'
            ? '扫码免费定制你的酒店锚定顺路行程 · 价格以预订平台为准'
            : 'Scan to plan your own hotel-anchored route free · Prices subject to booking platforms' }}
        </span>
      </div>
      <div v-if="qrDataUrl" class="p-foot-qr" aria-hidden="true">
        <img :src="qrDataUrl" alt="nextifyos.com/trip QR" />
      </div>
    </footer>
  </article>
</template>

<style scoped>
.poster-canvas {
  --p-bg: #f6efe4;
  --p-surface: #fffdf9;
  --p-border: #e5d8c5;
  --p-ink: #1e1812;
  --p-muted: #6e5f50;
  --p-accent: #b86f2d;
  --p-accent-soft: #f3e4d0;
  --p-masthead-bg: #2a1f18;
  --p-masthead-ink: #fdf8f0;
  --p-masthead-muted: #d6c3ad;
  --p-warn-bg: #fdf2f0;
  --p-warn-border: #f1ccc5;
  --p-warn-ink: #a63226;

  background: var(--p-bg);
  color: var(--p-ink);
  padding: 24px;
  border-radius: 18px;
  border: 1px solid var(--p-border);
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  box-sizing: border-box;
  container-type: inline-size;
}

.poster-canvas.theme-editorial {
  --p-bg: #f3f5f8;
  --p-surface: #ffffff;
  --p-border: #dfe4ec;
  --p-ink: #0f172a;
  --p-muted: #5a677a;
  --p-accent: #2563eb;
  --p-accent-soft: #e8f0fe;
  --p-masthead-bg: #0f172a;
  --p-masthead-ink: #f8fafc;
  --p-masthead-muted: #94a3b8;
  --p-warn-bg: #fef2f2;
  --p-warn-border: #fecaca;
  --p-warn-ink: #b91c1c;
}

.poster-canvas.theme-noir {
  --p-bg: #12141b;
  --p-surface: #1a1e29;
  --p-border: #2c3242;
  --p-ink: #f4f6fa;
  --p-muted: #9ba5b8;
  --p-accent: #e5b869;
  --p-accent-soft: #2b261d;
  --p-masthead-bg: #1e2330;
  --p-masthead-ink: #f8fafc;
  --p-masthead-muted: #c9b284;
  --p-warn-bg: #24191c;
  --p-warn-border: #4a2830;
  --p-warn-ink: #fca5a5;
}

/* Masthead Cover */
.poster-masthead {
  position: relative;
  overflow: hidden;
  background: var(--p-masthead-bg);
  color: var(--p-masthead-ink);
  border-radius: 16px;
  padding: 22px 22px 18px;
  border: 1px solid var(--p-border);
}

.masthead-watermark {
  position: absolute;
  right: -14px;
  top: -14px;
  width: 128px;
  height: 128px;
  color: var(--p-masthead-muted);
  opacity: 0.14;
  pointer-events: none;
}

.masthead-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.masthead-kicker {
  display: inline-block;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: var(--p-accent);
  line-height: 1.3;
}

.masthead-stamp {
  display: inline-block;
  padding: 3px 10px 4px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.22);
  font-size: 11px;
  font-weight: 700;
  color: var(--p-masthead-muted);
  line-height: 1.3;
}

.masthead-city {
  margin: 0;
  font-size: 34px;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: var(--p-masthead-ink);
}

.masthead-tagline {
  margin: 6px 0 16px;
  font-size: 13px;
  color: var(--p-masthead-muted);
  line-height: 1.5;
}

.boarding-strip {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px dashed rgba(255, 255, 255, 0.18);
}

.boarding-cell {
  background: rgba(255, 255, 255, 0.06);
  border-radius: 10px;
  padding: 8px 10px;
}

.b-label {
  display: block;
  font-size: 10px;
  font-weight: 700;
  color: var(--p-masthead-muted);
  margin-bottom: 3px;
  line-height: 1.25;
}

.b-val {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: var(--p-masthead-ink);
  line-height: 1.4;
}

.b-sub {
  font-weight: 600;
  color: var(--p-accent);
}

/* Day Timeline Blocks */
.poster-days {
  margin-top: 16px;
  display: grid;
  gap: 14px;
}

.p-day-card {
  background: var(--p-surface);
  border: 1px solid var(--p-border);
  border-radius: 15px;
  padding: 16px 18px;
}

.p-day-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--p-border);
}

.p-day-numbox {
  width: 44px;
  padding: 5px 0 6px;
  border-radius: 10px;
  background: var(--p-accent);
  color: #ffffff;
  text-align: center;
  flex-shrink: 0;
}

.poster-canvas.theme-noir .p-day-numbox {
  color: #12141b;
}

.p-num-tag {
  display: block;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.1;
  opacity: 0.85;
}

.p-num-val {
  display: block;
  font-size: 17px;
  font-weight: 900;
  line-height: 1.15;
}

.p-day-meta {
  min-width: 0;
  flex: 1;
}

.p-day-title {
  font-size: 15px;
  font-weight: 800;
  color: var(--p-ink);
  line-height: 1.35;
}

.p-day-area {
  margin-top: 2px;
  font-size: 11px;
  font-weight: 600;
  color: var(--p-muted);
  line-height: 1.35;
}

/* Timeline Rail & Stop Cards */
.p-timeline {
  display: grid;
  gap: 0;
}

.p-stop-item {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  gap: 10px;
}

.p-rail-col {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 8px;
}

.p-period-text {
  display: block;
  font-size: 11px;
  font-weight: 800;
  color: var(--p-accent);
  line-height: 1.25;
  margin-bottom: 5px;
}

.p-rail-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: var(--p-accent);
  flex-shrink: 0;
}

.p-rail-line {
  width: 1.5px;
  flex: 1;
  min-height: 22px;
  margin-top: 4px;
  background: var(--p-border);
}

.p-stop-card {
  background: var(--p-bg);
  border: 1px solid var(--p-border);
  border-radius: 11px;
  padding: 10px 12px;
  margin-bottom: 9px;
}

.p-stop-item.last .p-stop-card {
  margin-bottom: 0;
}

.p-stop-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.p-stop-name {
  font-size: 14px;
  font-weight: 800;
  color: var(--p-ink);
  line-height: 1.35;
}

.p-dist-tag {
  display: inline-block;
  padding: 2px 7px 3px;
  border-radius: 6px;
  background: var(--p-accent-soft);
  color: var(--p-accent);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  flex-shrink: 0;
}

.p-stop-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--p-muted);
  line-height: 1.45;
}

.p-stop-foot {
  margin-top: 6px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.p-foot-chip {
  font-size: 11px;
  color: var(--p-muted);
  line-height: 1.3;
}

.p-foot-chip.food {
  color: var(--p-accent);
  font-weight: 700;
}

/* Bottom Grid: Visual Budget Bars + Numbered Pitfalls */
.poster-bottom-grid {
  margin-top: 14px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.p-box {
  background: var(--p-surface);
  border: 1px solid var(--p-border);
  border-radius: 14px;
  padding: 14px 16px;
}

.p-box.warn {
  background: var(--p-warn-bg);
  border-color: var(--p-warn-border);
}

.p-box-title {
  margin: 0 0 11px;
  font-size: 13px;
  font-weight: 800;
  color: var(--p-ink);
  line-height: 1.3;
}

.p-box-title.warn {
  color: var(--p-warn-ink);
}

.p-budget-list {
  display: grid;
  gap: 9px;
}

.p-b-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 11.5px;
  margin-bottom: 4px;
  line-height: 1.3;
}

.p-b-cat {
  font-weight: 700;
  color: var(--p-ink);
}

.p-b-amt {
  font-weight: 800;
  color: var(--p-accent);
}

.p-b-track {
  height: 7px;
  border-radius: 999px;
  background: var(--p-accent-soft);
  overflow: hidden;
}

.p-b-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--p-accent);
}

.p-pitfall-list {
  display: grid;
  gap: 9px;
}

.p-pitfall-row {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.p-pitfall-idx {
  display: block;
  width: 22px;
  padding: 2px 0 3px;
  border-radius: 6px;
  background: var(--p-warn-ink);
  color: #ffffff;
  font-size: 10px;
  font-weight: 800;
  text-align: center;
  line-height: 1.2;
}

.poster-canvas.theme-noir .p-pitfall-idx {
  color: #12141b;
}

.p-pitfall-text {
  margin: 0;
  font-size: 11.5px;
  color: var(--p-ink);
  line-height: 1.5;
}

/* Footer */
.poster-foot {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--p-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--p-muted);
}

.p-foot-left {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.p-foot-brand-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.p-foot-brand {
  font-weight: 800;
  color: var(--p-ink);
}

.p-foot-url {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--p-accent);
  background: var(--p-accent-soft);
  padding: 2px 7px;
  border-radius: 999px;
  letter-spacing: 0.01em;
}

.p-foot-cta {
  font-size: 10px;
  color: var(--p-muted);
  line-height: 1.45;
}

.p-foot-qr {
  flex-shrink: 0;
  width: 46px;
  height: 46px;
  padding: 3px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid var(--p-border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.p-foot-qr img {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: 4px;
}

@container (max-width: 520px) {
  .poster-canvas {
    padding: 14px;
    border-radius: 14px;
  }

  .poster-masthead {
    padding: 16px 15px 14px;
    border-radius: 12px;
  }

  .masthead-top {
    flex-wrap: wrap;
    gap: 6px;
  }

  .masthead-city {
    font-size: 26px;
  }

  .boarding-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .boarding-cell.wide {
    grid-column: 1 / -1;
  }

  .p-day-card {
    padding: 13px 12px;
  }

  .p-stop-item {
    grid-template-columns: 38px minmax(0, 1fr);
    gap: 8px;
  }

  .p-stop-top {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }

  .poster-bottom-grid {
    grid-template-columns: 1fr;
  }

  .poster-foot {
    flex-direction: row;
    align-items: center;
    gap: 10px;
  }
}
</style>
