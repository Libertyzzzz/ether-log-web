<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, Check, ChevronDown, ShieldCheck } from 'lucide-vue-next'
import { getToolBySlug, TOOLS_CATALOG, type ToolSlug } from './toolsCatalog'

const props = defineProps<{
  toolSlug: string
}>()

const emit = defineEmits<{
  navigate: [section: string]
}>()

const router = useRouter()

const ExcelMergeTool = defineAsyncComponent(() => import('./ExcelMergeTool.vue'))
const PdfStudioTool = defineAsyncComponent(() => import('./PdfStudioTool.vue'))
const ImageCompressTool = defineAsyncComponent(() => import('./ImageCompressTool.vue'))
const CardStudioTool = defineAsyncComponent(() => import('./CardStudioTool.vue'))
const QrStudioTool = defineAsyncComponent(() => import('./QrStudioTool.vue'))
const FundCalculatorTool = defineAsyncComponent(() => import('./FundCalculatorTool.vue'))
const CronParserTool = defineAsyncComponent(() => import('./CronParserTool.vue'))
const JwtDecoderTool = defineAsyncComponent(() => import('./JwtDecoderTool.vue'))
const TimestampTool = defineAsyncComponent(() => import('./TimestampTool.vue'))
const Md5HashTool = defineAsyncComponent(() => import('./Md5HashTool.vue'))

const TOOL_COMPONENT_MAP: Record<ToolSlug, any> = {
  'excel-merge': ExcelMergeTool,
  'pdf-studio': PdfStudioTool,
  'image-compress': ImageCompressTool,
  'card-studio': CardStudioTool,
  'qr-studio': QrStudioTool,
  'fund-calc': FundCalculatorTool,
  'cron-parser': CronParserTool,
  'jwt-decoder': JwtDecoderTool,
  timestamp: TimestampTool,
  'md5-hash': Md5HashTool,
}

const currentTool = computed(() => getToolBySlug(props.toolSlug))
const activeComponent = computed(() =>
  currentTool.value ? TOOL_COMPONENT_MAP[currentTool.value.slug] : null,
)

const siblingTools = computed(() => {
  if (!currentTool.value) return TOOLS_CATALOG.slice(0, 4)
  const sameCat = TOOLS_CATALOG.filter((item) => item.category === currentTool.value?.category)
  return sameCat.length > 1 ? sameCat : TOOLS_CATALOG.slice(0, 4)
})

function switchTool(slug: ToolSlug) {
  if (slug === props.toolSlug) return
  router.push(`/tools/${slug}`)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <main class="td-page">
    <div class="td-container">
      <!-- Sleek 52px Studio Command Bar -->
      <div class="td-command-bar">
        <div class="td-bar-left">
          <a href="/tools" class="td-back-btn" title="Back to Tools" @click.prevent="emit('navigate', 'tools')">
            <ArrowLeft :size="15" />
          </a>
          <template v-if="currentTool">
            <h1 class="td-tool-title">{{ currentTool.shortName }}</h1>
            <span class="td-local-dot" title="Runs 100% locally in your browser">
              <i></i>
              <span>Local-only</span>
            </span>
          </template>
        </div>

        <nav class="td-switcher" aria-label="Related tools">
          <a
            v-for="item in siblingTools"
            :key="item.slug"
            :href="`/tools/${item.slug}`"
            class="td-switch-pill"
            :class="{ active: item.slug === toolSlug }"
            @click.prevent="switchTool(item.slug)"
          >{{ item.shortName }}</a>
          <a
            href="/tools"
            class="td-switch-pill all-link"
            @click.prevent="emit('navigate', 'tools')"
          >All ({{ TOOLS_CATALOG.length }})</a>
        </nav>
      </div>

      <!-- Tool Workbench Immediately Above the Fold -->
      <template v-if="currentTool && activeComponent">
        <section class="td-workbench">
          <component :is="activeComponent" />
        </section>

        <!-- Compact SEO & Zero-Upload Privacy Explanation -->
        <section class="td-seo-card" aria-label="How it works and privacy">
          <div class="td-seo-col">
            <h2>About {{ currentTool.name }}</h2>
            <p>{{ currentTool.description }}</p>
            <ul class="td-seo-features">
              <li v-for="feat in currentTool.features" :key="feat">
                <Check :size="14" class="td-check-ico" />
                <span>{{ feat }}</span>
              </li>
            </ul>
          </div>

          <div class="td-seo-col td-seo-privacy">
            <span class="td-privacy-badge">
              <ShieldCheck :size="14" />
              <span>Zero-Upload Local Processing</span>
            </span>
            <h3>How it works in your browser</h3>
            <p>
              All parsing, transformation, and file export run strictly on your own device with zero server uploads, no account sign-up, and no watermarks.
            </p>
            <ol class="td-steps-list">
              <li>Add your file or paste input directly into the workbench above.</li>
              <li>Adjust formatting, merge order, or output options locally.</li>
              <li>Download or copy your clean result immediately.</li>
            </ol>
          </div>
        </section>

        <!-- Scannable FAQ Drawer -->
        <details class="td-faq-drawer" open>
          <summary>
            <span>FAQ &amp; Notes</span>
            <ChevronDown :size="15" class="td-faq-chevron" />
          </summary>
          <div class="td-faq-items">
            <div v-for="faq in currentTool.faqs" :key="faq.q" class="td-faq-row">
              <strong>{{ faq.q }}</strong>
              <p>{{ faq.a }}</p>
            </div>
          </div>
        </details>
      </template>

      <!-- Unknown Slug Fallback -->
      <section v-else class="td-not-found">
        <span>404</span>
        <h2>Tool Not Found</h2>
        <a href="/tools" @click.prevent="emit('navigate', 'tools')">Back to Tools</a>
      </section>
    </div>
  </main>
</template>

<style scoped>
.td-page {
  min-height: 82vh;
  background: #f8fafc;
  padding: calc(64px + 1rem) 1.25rem 4rem;
  color: #0f172a;
}

.td-container {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.td-command-bar {
  min-height: 52px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.45rem 0.65rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.td-bar-left {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
}

.td-back-btn {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #f8fafc;
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #334155;
  text-decoration: none;
}

.td-back-btn:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.td-tool-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #0f172a;
}

.td-local-dot {
  display: inline-flex;
  align-items: center;
  gap: 0.32rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.08);
  color: #059669;
  font-size: 0.72rem;
  font-weight: 600;
}

.td-local-dot i {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #10b981;
}

.td-switcher {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
}

.td-switch-pill {
  padding: 0.34rem 0.78rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  color: #64748b;
  text-decoration: none;
  transition: all 0.15s ease;
}

.td-switch-pill:hover {
  background: #f1f5f9;
  color: #0f172a;
}

.td-switch-pill.active {
  background: #0b1120;
  color: #ffffff;
}

.td-switch-pill.all-link {
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.td-seo-card {
  margin-top: 1.25rem;
  padding: 1.35rem 1.4rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.5rem 2rem;
}

.td-seo-col {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  min-width: 0;
}

.td-seo-col h2,
.td-seo-col h3 {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 700;
  color: #0f172a;
}

.td-seo-col p {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.62;
  color: #475569;
}

.td-seo-features {
  list-style: none;
  margin: 0.25rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.42rem;
}

.td-seo-features li {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  color: #334155;
  font-weight: 500;
}

.td-check-ico {
  color: #10b981;
  flex-shrink: 0;
}

.td-privacy-badge {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.22rem 0.65rem;
  border-radius: 999px;
  background: rgba(16, 185, 129, 0.1);
  color: #047857;
  font-size: 0.72rem;
  font-weight: 700;
}

.td-steps-list {
  margin: 0.15rem 0 0;
  padding-left: 1.15rem;
  display: grid;
  gap: 0.38rem;
  font-size: 0.82rem;
  line-height: 1.55;
  color: #475569;
}

@media (max-width: 768px) {
  .td-seo-card {
    grid-template-columns: minmax(0, 1fr);
    padding: 1.1rem;
  }
}

.td-faq-drawer {
  margin-top: 1.5rem;
  border-radius: 14px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.07);
  padding: 0.8rem 1.1rem;
}

.td-faq-drawer summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.84rem;
  font-weight: 600;
  color: #64748b;
  cursor: pointer;
}

.td-faq-drawer summary::-webkit-details-marker {
  display: none;
}

.td-faq-drawer[open] .td-faq-chevron {
  transform: rotate(180deg);
}

.td-faq-chevron {
  transition: transform 0.2s ease;
}

.td-faq-items {
  margin-top: 0.9rem;
  padding-top: 0.9rem;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.td-faq-row strong {
  display: block;
  font-size: 0.84rem;
  color: #0f172a;
  margin-bottom: 0.22rem;
}

.td-faq-row p {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.6;
  color: #64748b;
}

.td-not-found {
  padding: 3.5rem 1.5rem;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  text-align: center;
}

.td-not-found span {
  font-size: 2rem;
  font-weight: 800;
  color: #cbd5e1;
}

.td-not-found h2 {
  margin: 0.35rem 0 1rem;
  font-size: 1.1rem;
}

.td-not-found a {
  display: inline-block;
  padding: 0.5rem 1.15rem;
  border-radius: 999px;
  background: #0b1120;
  color: #ffffff;
  font-size: 0.84rem;
  text-decoration: none;
}
</style>
