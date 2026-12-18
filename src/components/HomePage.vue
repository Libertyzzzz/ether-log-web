<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  FileText,
  FlaskConical,
  MapPin,
  MessageSquare,
  Scissors,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-vue-next'
import type { ArticleListItem, Category, Tag as BlogTag, LoginUser } from '../types/blog'
import { TOOLS_CATALOG, type ToolSlug } from './tools/toolsCatalog'
import { useAIAssistant } from '../composables/useAIAssistantGlobal'

const props = defineProps<{
  categories: Category[]
  tags?: BlogTag[]
  activeCategoryId: number | null
  articles: ArticleListItem[]
  filteredArticles: ArticleListItem[]
  totalArticles: number
  articleError: string
  isLoadingArticles: boolean
  isLoadingMore: boolean
  showActions: boolean
  showFeaturedOnly: boolean
  loginUser?: Partial<LoginUser> | null
}>()

const emit = defineEmits<{
  toggleCategory: [categoryId: number]
  openArticle: [article: ArticleListItem]
  editArticle: [article: ArticleListItem]
  deleteArticle: [articleId: number]
  scrollToPosts: []
  toggleFeatured: [val: boolean]
  openAssessment: []
  navigate: [page: string]
  loadMore: []
  openSearch: [query: string]
}>()

const router = useRouter()
const { open: openAIAssistant } = useAIAssistant()

interface FeaturedGuideCard {
  slug: string
  title: string
  area: string
  summary: string
}

const FEATURED_GUIDES: readonly FeaturedGuideCard[] = [
  {
    slug: 'tokyo-3-day-itinerary',
    title: 'Tokyo · 3 Days',
    area: 'Shinjuku / Ginza',
    summary: 'East & West rail loops—zero cross-town detours.',
  },
  {
    slug: 'kyoto-3-day-itinerary',
    title: 'Kyoto · 3 Days',
    area: 'Kawaramachi / Gion',
    summary: 'Beat bus crowds with early Fushimi Inari & walkable Higashiyama.',
  },
  {
    slug: 'paris-3-day-itinerary',
    title: 'Paris · 3 Days',
    area: 'Le Marais / Saint-Germain',
    summary: 'Left Bank & Right Bank grouped cleanly along the Seine.',
  },
  {
    slug: 'new-york-3-day-itinerary',
    title: 'New York · 3 Days',
    area: 'Midtown / SoHo',
    summary: 'Walkable Manhattan & Brooklyn days, one neighborhood at a time.',
  },
]

const TOP_TOOL_SLUGS: readonly ToolSlug[] = [
  'excel-merge',
  'pdf-studio',
  'image-compress',
  'qr-studio',
  'jwt-decoder',
  'fund-calc',
]

const featuredTools = computed(() =>
  TOP_TOOL_SLUGS.map((slug) => TOOLS_CATALOG.find((item) => item.slug === slug)).filter(
    (item): item is (typeof TOOLS_CATALOG)[number] => Boolean(item),
  ),
)

const latestNotes = computed(() => (props.articles || []).slice(0, 3))

function openTripGuide(slug: string) {
  router.push(`/trip/guides/${slug}`)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function openTool(slug: ToolSlug) {
  router.push(`/tools/${slug}`)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <main class="hm-page">
    <div class="hm-ambient" aria-hidden="true"></div>

    <!-- Section 1: Above-the-Fold Hero -->
    <section class="hm-hero">
      <div class="hm-container hm-hero-inner">
        <span class="hm-kicker">NEXTIFY · INDEPENDENT WEB STUDIO</span>
        <h1>Thoughtful web tools for travel &amp; everyday work.</h1>
        <p class="hm-hero-sub">
          Map effortless city itineraries starting from your hotel, or process spreadsheets, PDFs, and images 100% locally—no uploads, no sign-up.
        </p>
        <div class="hm-hero-actions">
          <a
            href="/trip"
            class="hm-btn hm-btn-primary"
            @click.prevent="emit('navigate', 'trip')"
          >
            <span>Start Planning a Trip</span>
            <ArrowRight :size="16" />
          </a>
          <a
            href="/tools"
            class="hm-btn hm-btn-outline"
            @click.prevent="emit('navigate', 'tools')"
          >
            <span>Try More Free Tools</span>
          </a>
        </div>
      </div>
    </section>

    <!-- Section 2: NEXTIFY Trip Spotlight + 4 Featured City Guides -->
    <section class="hm-section" aria-labelledby="hm-trip-heading">
      <div class="hm-container">
        <div class="hm-sec-head">
          <div>
            <span class="hm-sec-eyebrow">
              <MapPin :size="13" />
              <span>NEXTIFY TRIP</span>
            </span>
            <h2 id="hm-trip-heading">Every day planned around your hotel</h2>
          </div>
          <a href="/trip" class="hm-sec-link" @click.prevent="emit('navigate', 'trip')">
            <span>Open Trip Planner</span>
            <ArrowRight :size="15" />
          </a>
        </div>

        <ol class="hm-steps-strip">
          <li>
            <span class="hm-step-num">1</span>
            <span>Set your hotel</span>
          </li>
          <li>
            <span class="hm-step-num">2</span>
            <span>Group nearby spots</span>
          </li>
          <li>
            <span class="hm-step-num">3</span>
            <span>Export shareable card</span>
          </li>
        </ol>

        <div class="hm-guides-grid">
          <a
            v-for="guide in FEATURED_GUIDES"
            :key="guide.slug"
            :href="`/trip/guides/${guide.slug}`"
            class="hm-guide-card"
            @click.prevent="openTripGuide(guide.slug)"
          >
            <div class="hm-guide-top">
              <span class="hm-guide-area">{{ guide.area }}</span>
              <ArrowUpRight :size="15" class="hm-card-arrow" />
            </div>
            <h3>{{ guide.title }}</h3>
            <p>{{ guide.summary }}</p>
          </a>
        </div>
      </div>
    </section>

    <!-- Section 3: NEXTIFY Tools Matrix (Top 6 High-Intent Tools) -->
    <section class="hm-section" aria-labelledby="hm-tools-heading">
      <div class="hm-container">
        <div class="hm-sec-head">
          <div class="hm-tools-head-left">
            <span class="hm-sec-eyebrow">
              <Wrench :size="13" />
              <span>NEXTIFY TOOLS</span>
            </span>
            <div class="hm-title-badge-row">
              <h2 id="hm-tools-heading">Everyday utilities, zero server uploads</h2>
              <span class="hm-privacy-pill">
                <ShieldCheck :size="13" />
                <span>100% Local · Zero Uploads</span>
              </span>
            </div>
          </div>
          <a href="/tools" class="hm-sec-link" @click.prevent="emit('navigate', 'tools')">
            <span>Explore all 10 tools</span>
            <ArrowRight :size="15" />
          </a>
        </div>

        <div class="hm-tools-grid">
          <a
            v-for="tool in featuredTools"
            :key="tool.slug"
            :href="`/tools/${tool.slug}`"
            class="hm-tool-card"
            @click.prevent="openTool(tool.slug)"
          >
            <div class="hm-tool-top">
              <span class="hm-tool-badge">{{ tool.badge }}</span>
              <ArrowUpRight :size="15" class="hm-card-arrow" />
            </div>
            <h3>{{ tool.shortName }}</h3>
            <p>{{ tool.tagline }}</p>
          </a>
        </div>
      </div>
    </section>

    <!-- Section 4: Curated Extras & Chinese Hub -->
    <section class="hm-section hm-section-last" aria-label="Resources, mini-game, and engineering notes">
      <div class="hm-container">
        <div class="hm-split-grid">
          <!-- Left: More From NEXTIFY -->
          <div class="hm-panel">
            <span class="hm-panel-kicker">MORE FROM NEXTIFY</span>
            <h2 class="hm-panel-title">Built for calm focus &amp; fast lookup</h2>

            <div class="hm-extras-list">
              <a
                href="/resources"
                class="hm-extra-item"
                @click.prevent="emit('navigate', 'resources')"
              >
                <span class="hm-extra-icon blue">
                  <Compass :size="16" />
                </span>
                <div class="hm-extra-copy">
                  <strong>Resources</strong>
                  <span>31 curated websites for builders &amp; everyday work</span>
                </div>
                <ArrowUpRight :size="15" class="hm-card-arrow" />
              </a>

              <a
                href="/shred"
                class="hm-extra-item"
                @click.prevent="emit('navigate', 'shred')"
              >
                <span class="hm-extra-icon indigo">
                  <Scissors :size="16" />
                </span>
                <div class="hm-extra-copy">
                  <strong>Stress Shredder</strong>
                  <span>100% local type-and-destroy stress-relief mini-game</span>
                </div>
                <ArrowUpRight :size="15" class="hm-card-arrow" />
              </a>
            </div>

            <div class="hm-panel-foot">
              <button type="button" class="hm-ai-link-btn" @click="openAIAssistant()">
                <Sparkles :size="14" />
                <span>Ask AI Assistant</span>
              </button>
            </div>
          </div>

          <!-- Right: Chinese Hub -->
          <div class="hm-panel">
            <div class="hm-zh-head">
              <span class="hm-panel-kicker">CHINESE HUB</span>
              <span class="hm-zh-badge">ZH</span>
            </div>

            <a
              href="/notes"
              class="hm-notes-title-link"
              @click.prevent="emit('navigate', 'blog')"
            >
              <BookOpen :size="16" />
              <span>Engineering Notes (ZH)</span>
              <ArrowUpRight :size="15" class="hm-card-arrow" />
            </a>

            <ul v-if="latestNotes.length" class="hm-notes-list">
              <li v-for="art in latestNotes" :key="art.id">
                <button type="button" class="hm-note-item" @click="emit('openArticle', art)">
                  <FileText :size="14" class="hm-note-ico" />
                  <span class="hm-note-text">{{ art.title }}</span>
                </button>
              </li>
            </ul>
            <p v-else class="hm-notes-fallback">
              Architecture deep-dives, RAG retrieval, and frontend performance notes in Chinese.
            </p>

            <div class="hm-zh-links">
              <a href="/quant-lab" class="hm-zh-chip" @click.prevent="emit('navigate', 'quant-lab')">
                <FlaskConical :size="13" />
                <span>Quant Lab (ZH)</span>
              </a>
              <a href="/notes/guestbook" class="hm-zh-chip" @click.prevent="emit('navigate', 'guestbook')">
                <MessageSquare :size="13" />
                <span>Guestbook</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.hm-page {
  position: relative;
  min-height: 82vh;
  background: #ffffff;
  color: #0f172a;
  overflow: hidden;
}

.hm-ambient {
  position: absolute;
  top: -140px;
  left: 50%;
  transform: translateX(-50%);
  width: 780px;
  height: 380px;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(99, 102, 241, 0.04) 48%, transparent 72%);
  pointer-events: none;
}

.hm-container {
  position: relative;
  max-width: 1080px;
  margin: 0 auto;
  padding: 0 1.5rem;
}

/* Hero */
.hm-hero {
  padding: calc(72px + 2.8rem) 0 2.5rem;
}

.hm-hero-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 1.05rem;
}

.hm-kicker {
  display: inline-block;
  padding: 0.26rem 0.78rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #2563eb;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.hm-hero h1 {
  margin: 0;
  max-width: 100%;
  font-size: clamp(1.65rem, 3.05vw, 2.35rem);
  font-weight: 700;
  line-height: 1.22;
  letter-spacing: -0.012em;
  word-spacing: 0.03em;
  text-wrap: balance;
  color: #0b1120;
}

.hm-hero-sub {
  margin: 0;
  max-width: 640px;
  font-size: 0.98rem;
  line-height: 1.65;
  text-wrap: balance;
  color: #64748b;
}

.hm-hero-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
  margin-top: 0.4rem;
}

.hm-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.78rem 1.45rem;
  border-radius: 999px;
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
  transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease, border-color 0.18s ease;
}

.hm-btn-primary {
  background: #0f172a;
  color: #ffffff;
  border: 1px solid #0f172a;
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.14);
}

.hm-btn-outline {
  background: #ffffff;
  color: #0f172a;
  border: 1px solid #cbd5e1;
}

@media (hover: hover) {
  .hm-btn:hover {
    transform: translateY(-1px);
  }

  .hm-btn-primary:hover {
    background: #1e293b;
  }

  .hm-btn-outline:hover {
    border-color: #94a3b8;
    background: #f8fafc;
  }
}

/* Sections */
.hm-section {
  padding: 2rem 0;
}

.hm-section + .hm-section {
  border-top: 1px solid #f1f5f9;
}

.hm-section-last {
  padding-bottom: 4rem;
}

.hm-sec-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-end;
  gap: 0.85rem 1.5rem;
  margin-bottom: 1.2rem;
}

.hm-sec-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #2563eb;
  margin-bottom: 0.3rem;
}

.hm-sec-head h2 {
  margin: 0;
  font-size: clamp(1.32rem, 2.5vw, 1.65rem);
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: -0.012em;
  color: #0f172a;
}

.hm-title-badge-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.hm-privacy-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.1);
  color: #047857;
  font-size: 0.72rem;
  font-weight: 700;
}

.hm-sec-link {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: #2563eb;
  text-decoration: none;
  white-space: nowrap;
}

.hm-sec-link:hover {
  text-decoration: underline;
}

/* 3-Step Trip Strip */
.hm-steps-strip {
  list-style: none;
  margin: 0 0 1.15rem;
  padding: 0.72rem 1.25rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem 1.75rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
}

.hm-steps-strip li {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.83rem;
  font-weight: 600;
  color: #334155;
}

.hm-step-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  background: #0f172a;
  color: #ffffff;
  font-size: 0.7rem;
  font-weight: 700;
}

/* Featured Trip Guides Grid */
.hm-guides-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.9rem;
}

.hm-guide-card {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  padding: 1.05rem 1.1rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  text-decoration: none;
  color: inherit;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.hm-guide-top,
.hm-tool-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.hm-guide-area {
  font-size: 0.7rem;
  font-weight: 600;
  color: #64748b;
}

.hm-guide-card h3,
.hm-tool-card h3 {
  margin: 0.15rem 0 0;
  font-size: 0.98rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #0f172a;
}

.hm-guide-card p,
.hm-tool-card p {
  margin: 0;
  font-size: 0.81rem;
  line-height: 1.52;
  color: #64748b;
}

.hm-card-arrow {
  color: #94a3b8;
  flex-shrink: 0;
  transition: color 0.18s ease, transform 0.18s ease;
}

/* Tools Matrix Grid */
.hm-tools-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.95rem;
}

.hm-tool-card {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
  padding: 1.1rem 1.15rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  text-decoration: none;
  color: inherit;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

@media (hover: hover) {
  .hm-guide-card:hover,
  .hm-tool-card:hover {
    transform: translateY(-2px);
    border-color: #cbd5e1;
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.06);
  }

  .hm-guide-card:hover .hm-card-arrow,
  .hm-tool-card:hover .hm-card-arrow,
  .hm-extra-item:hover .hm-card-arrow,
  .hm-notes-title-link:hover .hm-card-arrow {
    color: #2563eb;
    transform: translate(2px, -2px);
  }
}

.hm-tool-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.56rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #475569;
  font-size: 0.69rem;
  font-weight: 700;
}

/* Bottom Split Section */
.hm-split-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.15rem;
}

.hm-panel {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.35rem;
  border-radius: 16px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.hm-panel-kicker {
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #64748b;
}

.hm-panel-title {
  margin: -0.35rem 0 0;
  font-size: 1.08rem;
  font-weight: 700;
  color: #0f172a;
}

.hm-extras-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.hm-extra-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.72rem 0.85rem;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  text-decoration: none;
  color: inherit;
  transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}

@media (hover: hover) {
  .hm-extra-item:hover {
    border-color: #cbd5e1;
    box-shadow: 0 6px 16px rgba(15, 23, 42, 0.05);
  }
}

.hm-extra-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  flex-shrink: 0;
}

.hm-extra-icon.blue {
  background: #eff6ff;
  color: #2563eb;
}

.hm-extra-icon.indigo {
  background: #eef2ff;
  color: #4f46e5;
}

.hm-extra-copy {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  flex: 1;
  min-width: 0;
}

.hm-extra-copy strong {
  font-size: 0.88rem;
  color: #0f172a;
}

.hm-extra-copy span {
  font-size: 0.77rem;
  color: #64748b;
  line-height: 1.4;
}

.hm-panel-foot {
  margin-top: auto;
  padding-top: 0.2rem;
}

.hm-ai-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.38rem;
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #334155;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.hm-ai-link-btn:hover {
  border-color: #94a3b8;
  color: #0f172a;
}

/* Chinese Hub Panel */
.hm-zh-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.hm-zh-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.14rem 0.5rem;
  border-radius: 999px;
  background: #e2e8f0;
  color: #334155;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.hm-notes-title-link {
  display: inline-flex;
  align-items: center;
  gap: 0.42rem;
  font-size: 1.04rem;
  font-weight: 700;
  color: #0f172a;
  text-decoration: none;
}

@media (hover: hover) {
  .hm-notes-title-link:hover {
    color: #2563eb;
  }
}

.hm-notes-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.hm-note-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.52rem;
  padding: 0.52rem 0.72rem;
  border-radius: 10px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #334155;
  font-size: 0.82rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.hm-note-item:hover {
  border-color: #cbd5e1;
  color: #0f172a;
}

.hm-note-ico {
  color: #64748b;
  flex-shrink: 0;
}

.hm-note-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hm-notes-fallback {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.6;
  color: #64748b;
}

.hm-zh-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: auto;
  padding-top: 0.25rem;
}

.hm-zh-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  color: #475569;
  font-size: 0.78rem;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s ease, color 0.15s ease;
}

.hm-zh-chip:hover {
  border-color: #cbd5e1;
  color: #0f172a;
}

@media (min-width: 1024px) {
  .hm-hero h1 {
    white-space: nowrap;
  }
}

@media (max-width: 960px) {
  .hm-guides-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .hm-tools-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (hover: none) and (pointer: coarse) {
  .hm-btn:active,
  .hm-guide-card:active,
  .hm-tool-card:active,
  .hm-extra-item:active {
    transform: scale(0.98);
  }
}

@media (max-width: 720px) {
  .hm-hero {
    padding: calc(64px + 2.2rem) 0 2.3rem;
  }

  .hm-split-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .hm-hero {
    padding: calc(60px + 1.45rem) 0 1.65rem;
  }

  .hm-hero-inner {
    gap: 0.82rem;
  }

  .hm-kicker {
    font-size: 0.64rem;
    padding: 0.22rem 0.64rem;
    letter-spacing: 0.06em;
    white-space: nowrap;
  }

  .hm-hero h1 {
    font-size: 1.95rem;
    line-height: 1.15;
  }

  .hm-hero-sub {
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .hm-hero-actions {
    width: 100%;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 0.25rem;
  }

  .hm-btn {
    width: 100%;
    min-height: 48px;
    justify-content: center;
    box-sizing: border-box;
  }

  .hm-section {
    padding: 1.65rem 0;
  }

  .hm-steps-strip {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.48rem;
    padding: 0.65rem 0.85rem;
  }

  .hm-guides-grid {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    -webkit-overflow-scrolling: touch;
    gap: 0.75rem;
    margin: 0 -1rem;
    padding: 0.15rem 1rem 0.5rem;
    scrollbar-width: none;
  }

  .hm-guides-grid::-webkit-scrollbar {
    display: none;
  }

  .hm-guide-card {
    flex: 0 0 82vw;
    max-width: 300px;
    scroll-snap-align: start;
  }
}

@media (max-width: 580px) {
  .hm-container {
    padding: 0 1rem;
  }

  .hm-tools-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
