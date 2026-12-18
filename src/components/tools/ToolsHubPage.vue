<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight, Search } from 'lucide-vue-next'
import { TOOL_CATEGORIES, TOOLS_CATALOG, type ToolCategory, type ToolSlug } from './toolsCatalog'

const emit = defineEmits<{
  navigate: [section: string]
}>()

const router = useRouter()
const searchQuery = ref('')
const activeCategory = ref<'all' | ToolCategory>('all')

const filteredTools = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return TOOLS_CATALOG.filter((tool) => {
    if (activeCategory.value !== 'all' && tool.category !== activeCategory.value) {
      return false
    }
    if (!q) return true
    const haystack = [
      tool.name,
      tool.shortName,
      tool.tagline,
      tool.categoryLabel,
      ...tool.keywords,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

function openTool(slug: ToolSlug) {
  router.push(`/tools/${slug}`)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <main class="th-page">
    <div class="th-ambient" aria-hidden="true"></div>

    <div class="th-container">
      <!-- Light Airy Centered Header -->
      <header class="th-hero">
        <span class="th-kicker">NEXTIFY TOOLS</span>
        <h1>Online Tools</h1>
        <p class="th-sub">100% Local · No Sign-up · Instant</p>

        <div class="th-controls">
          <div class="th-search">
            <Search :size="15" class="th-search-icon" />
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search tools: Excel, PDF, WebP, JWT, Cron, MD5..."
              aria-label="Search tools"
            />
          </div>

          <div class="th-cats" role="tablist" aria-label="Tool categories">
            <button
              v-for="cat in TOOL_CATEGORIES"
              :key="cat.key"
              type="button"
              class="th-cat-pill"
              :class="{ active: activeCategory === cat.key }"
              @click="activeCategory = cat.key"
            >{{ cat.label }}</button>
          </div>
        </div>
      </header>

      <!-- Visual-First 3-Column Bento Grid -->
      <section aria-label="Tools directory">
        <div v-if="filteredTools.length" class="th-grid">
          <a
            v-for="tool in filteredTools"
            :key="tool.slug"
            :href="`/tools/${tool.slug}`"
            :data-slug="tool.slug"
            class="th-card"
            @click.prevent="openTool(tool.slug)"
          >
            <!-- Bespoke Visual Mini-Preview Stage (140px) -->
            <div class="th-stage">
              <!-- Excel Merge -->
              <template v-if="tool.slug === 'excel-merge'">
                <div class="mini-sheet">
                  <div class="mini-sheet-row head">
                    <span></span><span></span><span></span>
                  </div>
                  <div class="mini-sheet-row"><span></span><span></span><span></span></div>
                  <div class="mini-sheet-row"><span></span><span></span><span></span></div>
                  <span class="mini-pill-green">.xlsx / .csv</span>
                </div>
              </template>

              <!-- PDF Studio -->
              <template v-else-if="tool.slug === 'pdf-studio'">
                <div class="mini-pdf-stack">
                  <div class="mini-pdf-back">P2</div>
                  <div class="mini-pdf-front">
                    <span class="pdf-tag">PDF</span>
                    <span class="pdf-lines"><i></i><i></i></span>
                  </div>
                </div>
              </template>

              <!-- Image Compress -->
              <template v-else-if="tool.slug === 'image-compress'">
                <div class="mini-img-frame">
                  <div class="mini-img-art"></div>
                  <span class="mini-webp-pill">-82% WebP</span>
                </div>
              </template>

              <!-- Card Studio -->
              <template v-else-if="tool.slug === 'card-studio'">
                <div class="mini-card-float">
                  <span class="mini-card-mark">“</span>
                  <div class="mini-card-lines">
                    <span></span>
                    <span class="short"></span>
                  </div>
                </div>
              </template>

              <!-- QR Studio -->
              <template v-else-if="tool.slug === 'qr-studio'">
                <div class="mini-qr-plate">
                  <svg viewBox="0 0 72 72" class="mini-qr-svg" aria-hidden="true">
                    <defs>
                      <linearGradient id="miniQrGradHub" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stop-color="#0b1120" />
                        <stop offset="100%" stop-color="#2563eb" />
                      </linearGradient>
                    </defs>
                    <g fill="url(#miniQrGradHub)">
                      <rect x="6" y="6" width="18" height="18" rx="4" />
                      <rect x="10" y="10" width="10" height="10" rx="2" fill="#ffffff" />
                      <rect x="13" y="13" width="4" height="4" rx="1" />
                      <rect x="48" y="6" width="18" height="18" rx="4" />
                      <rect x="52" y="10" width="10" height="10" rx="2" fill="#ffffff" />
                      <rect x="55" y="13" width="4" height="4" rx="1" />
                      <rect x="6" y="48" width="18" height="18" rx="4" />
                      <rect x="10" y="52" width="10" height="10" rx="2" fill="#ffffff" />
                      <rect x="13" y="55" width="4" height="4" rx="1" />
                      <circle cx="32" cy="11" r="2.5" />
                      <circle cx="40" cy="11" r="2.5" />
                      <circle cx="12" cy="34" r="2.5" />
                      <circle cx="60" cy="34" r="2.5" />
                      <circle cx="52" cy="54" r="2.5" />
                      <circle cx="60" cy="60" r="2.5" />
                    </g>
                    <rect x="27" y="27" width="18" height="18" rx="5" fill="#0b1120" />
                    <path d="M32 32 L40 40" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" />
                    <path d="M40 32 L32 40" stroke="#3b82f6" stroke-width="2.2" stroke-linecap="round" />
                  </svg>
                </div>
              </template>

              <!-- Fund Calc -->
              <template v-else-if="tool.slug === 'fund-calc'">
                <div class="mini-chart-wrap">
                  <span class="mini-pill-red">-30% → +42.9%</span>
                  <svg viewBox="0 0 200 76" class="mini-curve-svg" fill="none" aria-hidden="true">
                    <path d="M10 66 C 65 64, 118 50, 184 10" stroke="#2563eb" stroke-width="3" stroke-linecap="round" />
                    <circle cx="108" cy="48" r="4.5" fill="#ef4444" stroke="#ffffff" stroke-width="2" />
                  </svg>
                </div>
              </template>

              <!-- Cron Parser -->
              <template v-else-if="tool.slug === 'cron-parser'">
                <div class="mini-cron-stage">
                  <div class="mini-cron-cmd">
                    <span class="tok-a">30</span>
                    <span class="tok-b">9</span>
                    <span class="tok-dim">*</span>
                    <span class="tok-dim">*</span>
                    <span class="tok-c">1-5</span>
                  </div>
                  <span class="mini-cron-tag">Weekdays 09:30</span>
                </div>
              </template>

              <!-- JWT Decoder -->
              <template v-else-if="tool.slug === 'jwt-decoder'">
                <div class="mini-jwt">
                  <div class="mini-jwt-tokens">
                    <span class="j-h">eyJ</span>.<span class="j-p">e30</span>.<span class="j-s">sig</span>
                  </div>
                  <span class="mini-pill-violet">HS256 ✓</span>
                </div>
              </template>

              <!-- Timestamp -->
              <template v-else-if="tool.slug === 'timestamp'">
                <div class="mini-ts">
                  <code>1797083503</code>
                  <span>Sec / ms</span>
                </div>
              </template>

              <!-- MD5 Hash -->
              <template v-else>
                <div class="mini-md5">
                  <code>90015098...7f72</code>
                  <span>MD5 / SHA-256</span>
                </div>
              </template>
            </div>

            <!-- Minimal Footer Info (Title + 1 short line) -->
            <div class="th-card-info">
              <div class="th-card-title-row">
                <h2>{{ tool.shortName }}</h2>
                <ArrowUpRight :size="16" class="th-card-arrow" />
              </div>
              <p>{{ tool.tagline }}</p>
            </div>
          </a>
        </div>

        <div v-else class="th-empty">
          <span>No matching tools</span>
          <button type="button" @click="searchQuery = ''; activeCategory = 'all'">Reset</button>
        </div>
      </section>

      <!-- Subtle Minimal Bottom Strip -->
      <footer class="th-bottom-strip">
        <span>Explore more:</span>
        <a href="/trip" @click.prevent="emit('navigate', 'trip')">NEXTIFY Trip ↗</a>
        <span class="th-dot" aria-hidden="true">·</span>
        <a href="/notes" @click.prevent="emit('navigate', 'blog')">Engineering Notes ↗</a>
        <span class="th-dot" aria-hidden="true">·</span>
        <a href="/shred" @click.prevent="emit('navigate', 'shred')">Stress Shredder ↗</a>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.th-page {
  position: relative;
  min-height: 82vh;
  background: #ffffff;
  padding: calc(64px + 2.75rem) 1.25rem 4rem;
  color: #0f172a;
  overflow: hidden;
}

.th-ambient {
  position: absolute;
  top: -120px;
  left: 50%;
  transform: translateX(-50%);
  width: 720px;
  height: 360px;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(99, 102, 241, 0.04) 45%, transparent 70%);
  pointer-events: none;
}

.th-container {
  position: relative;
  max-width: 1080px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
}

.th-hero {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}

.th-kicker {
  display: inline-block;
  padding: 0.24rem 0.72rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #2563eb;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.th-hero h1 {
  margin: 0;
  font-size: clamp(1.95rem, 3.8vw, 2.6rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #0b1120;
}

.th-sub {
  margin: 0;
  font-size: 0.92rem;
  color: #64748b;
}

.th-controls {
  margin-top: 0.5rem;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.th-search {
  position: relative;
  width: 100%;
  max-width: 420px;
}

.th-search-icon {
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.th-search input {
  width: 100%;
  box-sizing: border-box;
  height: 42px;
  padding: 0 1.1rem 0 2.55rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: #f8fafc;
  color: #0f172a;
  font: inherit;
  font-size: 0.88rem;
  outline: none;
}

.th-search input:focus {
  background: #ffffff;
  border-color: #3b82f6;
  box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.1);
}

.th-cats {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.28rem;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.th-cat-pill {
  height: 30px;
  padding: 0 0.95rem;
  border-radius: 999px;
  border: 0;
  background: transparent;
  color: #64748b;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
}

.th-cat-pill.active {
  background: #0b1120;
  color: #ffffff;
}

.th-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1.1rem;
}

.th-card {
  display: flex;
  flex-direction: column;
  border-radius: 18px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

@media (hover: hover) {
  .th-card:hover {
    transform: translateY(-3px);
    border-color: rgba(59, 130, 246, 0.35);
    box-shadow: 0 16px 36px rgba(15, 23, 42, 0.06);
  }

  .th-card:hover .th-card-arrow {
    transform: translate(2px, -2px);
    color: #2563eb;
  }
}

@media (hover: none) and (pointer: coarse) {
  .th-card:active {
    transform: scale(0.985);
  }
}

.th-stage {
  height: 140px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  box-sizing: border-box;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  background-color: #f8fafc;
  background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
  background-size: 14px 14px;
}

/* Mini Previews */
.mini-sheet {
  position: relative;
  width: 176px;
  padding: 0.55rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 10px 22px rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
}

.mini-sheet-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.25rem;
}

.mini-sheet-row span {
  height: 11px;
  border-radius: 4px;
  background: #f1f5f9;
}

.mini-sheet-row.head span {
  background: #d1fae5;
}

.mini-pill-green {
  position: absolute;
  right: -8px;
  bottom: -8px;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  background: #10b981;
  color: #ffffff;
  font-size: 0.66rem;
  font-weight: 700;
}

.mini-pdf-stack {
  position: relative;
  width: 140px;
  height: 82px;
}

.mini-pdf-back {
  position: absolute;
  right: 8px;
  top: 0;
  width: 82px;
  height: 68px;
  border-radius: 10px;
  background: #fee2e2;
  color: #dc2626;
  font-size: 0.7rem;
  font-weight: 800;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 0.45rem;
  box-sizing: border-box;
  transform: rotate(6deg);
}

.mini-pdf-front {
  position: absolute;
  left: 8px;
  bottom: 0;
  width: 96px;
  height: 70px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 10px 20px rgba(15, 23, 42, 0.08);
  padding: 0.55rem;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.pdf-tag {
  align-self: flex-start;
  padding: 0.12rem 0.4rem;
  border-radius: 5px;
  background: #ef4444;
  color: #ffffff;
  font-size: 0.64rem;
  font-weight: 800;
}

.pdf-lines {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.pdf-lines i {
  display: block;
  height: 5px;
  border-radius: 999px;
  background: #e2e8f0;
}

.mini-img-frame {
  position: relative;
  width: 150px;
  height: 84px;
  border-radius: 12px;
  background: #ffffff;
  padding: 0.35rem;
  box-shadow: 0 10px 22px rgba(15, 23, 42, 0.08);
}

.mini-img-art {
  width: 100%;
  height: 100%;
  border-radius: 8px;
  background: linear-gradient(135deg, #0b1120, #0ea5e9 65%, #38bdf8);
}

.mini-webp-pill {
  position: absolute;
  right: -8px;
  bottom: -6px;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: #0ea5e9;
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 700;
}

.mini-card-float {
  width: 170px;
  padding: 0.8rem 0.9rem;
  border-radius: 12px;
  background: linear-gradient(135deg, #0b1120, #1e293b);
  color: #ffffff;
  box-shadow: 0 12px 24px rgba(11, 17, 32, 0.2);
}

.mini-card-mark {
  display: block;
  font-family: Georgia, serif;
  font-size: 1.2rem;
  line-height: 0.65;
  color: #60a5fa;
  margin-bottom: 0.45rem;
}

.mini-card-lines {
  display: flex;
  flex-direction: column;
  gap: 0.32rem;
}

.mini-card-lines span {
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
}

.mini-card-lines span.short {
  width: 65%;
  opacity: 0.5;
}

.mini-qr-plate {
  padding: 0.45rem;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 10px 22px rgba(15, 23, 42, 0.08);
}

.mini-qr-svg {
  width: 72px;
  height: 72px;
  display: block;
}

.mini-chart-wrap {
  position: relative;
  width: 185px;
  height: 86px;
  padding: 0.45rem;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 8px 18px rgba(15, 23, 42, 0.05);
  display: flex;
  align-items: flex-end;
}

.mini-pill-red {
  position: absolute;
  top: 8px;
  left: 10px;
  padding: 0.16rem 0.48rem;
  border-radius: 999px;
  background: #fef2f2;
  color: #dc2626;
  font-size: 0.68rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.mini-curve-svg {
  width: 100%;
  height: 68px;
}

.mini-cron-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
}

.mini-cron-cmd {
  display: inline-flex;
  gap: 0.48rem;
  padding: 0.52rem 0.95rem;
  border-radius: 10px;
  background: #0b1120;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.94rem;
  font-weight: 700;
}

.tok-a { color: #60a5fa; }
.tok-b { color: #34d399; }
.tok-c { color: #fbbf24; }
.tok-dim { color: rgba(255, 255, 255, 0.45); }

.mini-cron-tag {
  padding: 0.18rem 0.58rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #334155;
  font-size: 0.7rem;
  font-weight: 600;
}

.mini-jwt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.48rem;
}

.mini-jwt-tokens {
  padding: 0.48rem 0.85rem;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9rem;
  font-weight: 700;
  color: #94a3b8;
}

.j-h { color: #e11d48; }
.j-p { color: #7c3aed; }
.j-s { color: #0284c7; }

.mini-pill-violet {
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: #f5f3ff;
  color: #6d28d9;
  font-size: 0.7rem;
  font-weight: 700;
}

.mini-ts,
.mini-md5 {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.42rem;
}

.mini-ts code,
.mini-md5 code {
  padding: 0.48rem 0.9rem;
  border-radius: 10px;
  background: #0b1120;
  color: #f8fafc;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.mini-ts span,
.mini-md5 span {
  font-size: 0.7rem;
  font-weight: 600;
  color: #64748b;
}

/* Card Info */
.th-card-info {
  padding: 1rem 1.15rem 1.15rem;
}

.th-card-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.th-card-title-row h2 {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 700;
  color: #0f172a;
}

.th-card-arrow {
  color: #94a3b8;
  transition: transform 0.18s ease, color 0.18s ease;
}

.th-card-info p {
  margin: 0.3rem 0 0;
  font-size: 0.82rem;
  color: #64748b;
}

.th-empty {
  padding: 3rem 1rem;
  text-align: center;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
}

.th-empty button {
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  background: #ffffff;
  cursor: pointer;
}

.th-bottom-strip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  padding-top: 0.5rem;
  font-size: 0.84rem;
  color: #94a3b8;
}

.th-bottom-strip a {
  color: #475569;
  font-weight: 600;
  text-decoration: none;
}

.th-bottom-strip a:hover {
  color: #2563eb;
}

@media (max-width: 960px) {
  .th-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .th-page {
    padding-top: calc(64px + 2rem);
  }

  .th-grid {
    grid-template-columns: 1fr;
  }

  .th-card[data-slug='image-compress'] {
    order: -3;
  }

  .th-card[data-slug='qr-studio'] {
    order: -2;
  }

  .th-card[data-slug='pdf-studio'] {
    order: -1;
  }
}
</style>
