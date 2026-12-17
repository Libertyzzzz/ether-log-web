<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Search, X } from 'lucide-vue-next'
import {
  RESOURCE_CATEGORIES,
  RESOURCES_CATALOG,
  type ResourceCategoryKey,
} from '../data/resourcesCatalog'

const emit = defineEmits<{
  navigate: [section: string]
}>()

const searchQuery = ref('')
const activeCategory = ref<'all' | ResourceCategoryKey>('all')

const categoryLabelMap = computed(() => {
  const map: Record<ResourceCategoryKey, string> = {
    ai: 'AI & Research',
    dev: 'Developer & Cloud',
    design: 'Design & Visuals',
    productivity: 'Productivity & Docs',
    reading: 'Tech & Reading',
    everyday: 'Everyday Utilities',
  }
  for (const cat of RESOURCE_CATEGORIES) {
    map[cat.key] = cat.label
  }
  return map
})

const categoryCounts = computed(() => {
  const counts: Record<'all' | ResourceCategoryKey, number> = {
    all: RESOURCES_CATALOG.length,
    ai: 0,
    dev: 0,
    design: 0,
    productivity: 0,
    reading: 0,
    everyday: 0,
  }
  for (const item of RESOURCES_CATALOG) {
    counts[item.category] += 1
  }
  return counts
})

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return RESOURCES_CATALOG.filter((item) => {
    if (activeCategory.value !== 'all' && item.category !== activeCategory.value) {
      return false
    }
    if (!q) return true
    const haystack = [
      item.name,
      item.domain,
      item.description,
      categoryLabelMap.value[item.category],
      item.pricing,
      ...item.keywords,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

const isFiltered = computed(
  () => searchQuery.value.trim().length > 0 || activeCategory.value !== 'all',
)

function resetFilters() {
  searchQuery.value = ''
  activeCategory.value = 'all'
}
</script>

<template>
  <main class="rs-page">
    <div class="rs-ambient" aria-hidden="true"></div>

    <div class="rs-container">
      <header class="rs-hero">
        <span class="rs-kicker">CURATED DIRECTORY</span>
        <h1>Resources</h1>
        <p class="rs-sub">
          Hand-picked websites for builders and everyday work — searchable, fast, zero clutter.
        </p>

        <div class="rs-controls">
          <div class="rs-search">
            <Search :size="15" class="rs-search-icon" />
            <input
              v-model="searchQuery"
              type="search"
              placeholder="Search sites, categories, or keywords..."
              aria-label="Search curated resources"
            />
            <button
              v-if="searchQuery.trim()"
              type="button"
              class="rs-clear-btn"
              aria-label="Clear search"
              @click="searchQuery = ''"
            >
              <X :size="14" />
            </button>
          </div>

          <div class="rs-cats" role="tablist" aria-label="Resource categories">
            <button
              type="button"
              class="rs-cat-pill"
              :class="{ active: activeCategory === 'all' }"
              @click="activeCategory = 'all'"
            >
              <span>All</span>
              <span class="rs-cat-count">{{ categoryCounts.all }}</span>
            </button>
            <button
              v-for="cat in RESOURCE_CATEGORIES"
              :key="cat.key"
              type="button"
              class="rs-cat-pill"
              :class="{ active: activeCategory === cat.key }"
              @click="activeCategory = cat.key"
            >
              <span>{{ cat.label }}</span>
              <span class="rs-cat-count">{{ categoryCounts[cat.key] }}</span>
            </button>
          </div>

          <p v-if="isFiltered" class="rs-result-meta">
            Showing {{ filteredItems.length }} of {{ RESOURCES_CATALOG.length }} websites
          </p>
        </div>
      </header>

      <section aria-label="Curated websites directory">
        <div v-if="filteredItems.length" class="rs-grid">
          <a
            v-for="item in filteredItems"
            :key="item.id"
            :href="item.url"
            target="_blank"
            rel="noopener noreferrer"
            class="rs-card"
          >
            <div class="rs-card-top">
              <span class="rs-monogram" :class="`accent-${item.accent}`" aria-hidden="true">
                {{ item.monogram }}
              </span>
              <span class="rs-pricing">{{ item.pricing }}</span>
            </div>

            <div class="rs-card-body">
              <div class="rs-card-title-row">
                <h2>{{ item.name }}</h2>
                <ArrowUpRight :size="15" class="rs-card-arrow" />
              </div>
              <p>{{ item.description }}</p>
            </div>

            <div class="rs-card-foot">
              <span class="rs-domain">{{ item.domain }}</span>
              <span class="rs-cat-tag">{{ categoryLabelMap[item.category] }}</span>
            </div>
          </a>
        </div>

        <div v-else class="rs-empty">
          <p>No websites matched your search.</p>
          <button type="button" class="rs-reset-btn" @click="resetFilters">Reset filters</button>
        </div>
      </section>

      <footer class="rs-bottom-strip">
        <a href="mailto:hello@nextifyos.com?subject=Suggest%20a%20Resource">Suggest a site ↗</a>
        <span class="rs-dot" aria-hidden="true">·</span>
        <a href="/tools" @click.prevent="emit('navigate', 'tools')">NEXTIFY Tools ↗</a>
        <span class="rs-dot" aria-hidden="true">·</span>
        <a href="/trip" @click.prevent="emit('navigate', 'trip')">NEXTIFY Trip ↗</a>
        <span class="rs-dot" aria-hidden="true">·</span>
        <a href="/shred" @click.prevent="emit('navigate', 'shred')">Stress Shredder ↗</a>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.rs-page {
  position: relative;
  min-height: 82vh;
  background: #ffffff;
  padding: calc(64px + 2.75rem) 1.25rem 4rem;
  color: #0f172a;
  overflow: hidden;
}

.rs-ambient {
  position: absolute;
  top: -120px;
  left: 50%;
  transform: translateX(-50%);
  width: 720px;
  height: 360px;
  background: radial-gradient(circle, rgba(59, 130, 246, 0.1) 0%, rgba(99, 102, 241, 0.04) 45%, transparent 70%);
  pointer-events: none;
}

.rs-container {
  position: relative;
  max-width: 1080px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 2.25rem;
}

.rs-hero {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
}

.rs-kicker {
  display: inline-block;
  padding: 0.24rem 0.72rem;
  border-radius: 999px;
  background: #f1f5f9;
  color: #2563eb;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.rs-hero h1 {
  margin: 0;
  font-size: clamp(1.95rem, 3.8vw, 2.6rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #0b1120;
}

.rs-sub {
  margin: 0;
  max-width: 560px;
  font-size: 0.94rem;
  line-height: 1.6;
  color: #64748b;
}

.rs-controls {
  margin-top: 0.5rem;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
}

.rs-search {
  position: relative;
  width: 100%;
  max-width: 440px;
}

.rs-search-icon {
  position: absolute;
  left: 0.95rem;
  top: 50%;
  transform: translateY(-50%);
  color: #94a3b8;
  pointer-events: none;
}

.rs-search input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.62rem 2.3rem 0.62rem 2.4rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #0f172a;
  font-size: 0.86rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.rs-search input:focus {
  outline: none;
  border-color: #3b82f6;
  box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.12);
}

.rs-search input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.rs-clear-btn {
  position: absolute;
  right: 0.65rem;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 999px;
  background: #f1f5f9;
  color: #64748b;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.rs-clear-btn:hover {
  background: #e2e8f0;
  color: #0f172a;
}

.rs-cats {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
}

.rs-cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  color: #475569;
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease;
}

.rs-cat-pill:hover {
  border-color: #cbd5e1;
  color: #0f172a;
}

.rs-cat-pill.active {
  background: #0f172a;
  border-color: #0f172a;
  color: #ffffff;
}

.rs-cat-count {
  font-size: 0.7rem;
  font-weight: 600;
  opacity: 0.68;
}

.rs-result-meta {
  margin: 0;
  font-size: 0.78rem;
  color: #64748b;
}

.rs-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}

.rs-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 1.15rem 1.2rem;
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 16px;
  text-decoration: none;
  color: inherit;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}

.rs-card:hover {
  transform: translateY(-2px);
  border-color: #cbd5e1;
  box-shadow: 0 12px 28px rgba(15, 23, 42, 0.06);
}

.rs-card:hover .rs-card-arrow {
  color: #2563eb;
  transform: translate(2px, -2px);
}

.rs-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.rs-monogram {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  font-size: 0.76rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.accent-blue { background: #eff6ff; color: #1d4ed8; }
.accent-indigo { background: #eef2ff; color: #4338ca; }
.accent-emerald { background: #ecfdf5; color: #047857; }
.accent-amber { background: #fffbeb; color: #b45309; }
.accent-rose { background: #fff1f2; color: #be123c; }
.accent-slate { background: #f1f5f9; color: #334155; }

.rs-pricing {
  display: inline-flex;
  align-items: center;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  color: #64748b;
  font-size: 0.68rem;
  font-weight: 600;
}

.rs-card-body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1;
}

.rs-card-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.rs-card-title-row h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #0f172a;
}

.rs-card-arrow {
  color: #94a3b8;
  flex-shrink: 0;
  transition: color 0.2s ease, transform 0.2s ease;
}

.rs-card-body p {
  margin: 0;
  font-size: 0.83rem;
  line-height: 1.55;
  color: #64748b;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.rs-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-top: 0.7rem;
  border-top: 1px solid #f1f5f9;
}

.rs-domain {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.72rem;
  color: #475569;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rs-cat-tag {
  font-size: 0.7rem;
  font-weight: 600;
  color: #94a3b8;
  white-space: nowrap;
}

.rs-empty {
  text-align: center;
  padding: 3rem 1.25rem;
  border: 1px dashed #cbd5e1;
  border-radius: 16px;
  color: #64748b;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.9rem;
}

.rs-empty p {
  margin: 0;
  font-size: 0.92rem;
}

.rs-reset-btn {
  padding: 0.48rem 1.05rem;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.rs-reset-btn:hover {
  background: #f8fafc;
  border-color: #94a3b8;
}

.rs-bottom-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.65rem;
  padding-top: 1rem;
  border-top: 1px solid #f1f5f9;
  font-size: 0.82rem;
}

.rs-bottom-strip a {
  color: #475569;
  text-decoration: none;
  font-weight: 600;
  transition: color 0.15s ease;
}

.rs-bottom-strip a:hover {
  color: #2563eb;
}

.rs-dot {
  color: #cbd5e1;
}

@media (max-width: 900px) {
  .rs-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 580px) {
  .rs-page {
    padding: calc(64px + 1.8rem) 1rem 3rem;
  }

  .rs-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
