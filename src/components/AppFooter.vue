<script setup lang="ts">
import BrandLogo from './BrandLogo.vue'

const emit = defineEmits<{
  navigate: [section: string]
  openAiAssistant: []
}>()
</script>

<template>
  <footer class="footer-wrap">
    <div class="footer-inner">
      <div class="footer-grid">
        <!-- Brand Column -->
        <div class="footer-brand">
          <a href="/" class="footer-brand-link" aria-label="NEXTIFY Home" @click.prevent="emit('navigate', 'home')">
            <BrandLogo variant="wordmark" size="md" />
          </a>
          <p class="footer-desc">
            Independent software studio crafting privacy-first browser utilities, smart travel planning, and engineering notes.
          </p>
          <span class="footer-studio-badge">Independent Software Studio</span>
        </div>

        <!-- Product Links -->
        <div class="footer-col">
          <span class="footer-col-title">Products</span>
          <ul class="footer-link-list">
            <li>
              <a href="/tools" @click.prevent="emit('navigate', 'tools')">NEXTIFY Tools</a>
            </li>
            <li>
              <a href="/trip" @click.prevent="emit('navigate', 'trip')">NEXTIFY Trip</a>
            </li>
            <li>
              <button type="button" class="footer-link-btn" @click="emit('openAiAssistant')">Ask AI</button>
            </li>
            <li>
              <a href="/downloads" @click.prevent="emit('navigate', 'downloads')">Downloads</a>
            </li>
          </ul>
        </div>

        <!-- Content Links -->
        <div class="footer-col">
          <span class="footer-col-title">Resources</span>
          <ul class="footer-link-list">
            <li>
              <a href="/" @click.prevent="emit('navigate', 'home')">Home</a>
            </li>
            <li>
              <a href="/blog" @click.prevent="emit('navigate', 'blog')">Notes (CN)</a>
            </li>
            <li>
              <a href="/quant-lab" @click.prevent="emit('navigate', 'quant-lab')">Quant Lab</a>
            </li>
            <li>
              <a href="/blog/guestbook" @click.prevent="emit('navigate', 'guestbook')">Guestbook</a>
            </li>
            <li>
              <a href="/rss">RSS Feed</a>
            </li>
          </ul>
        </div>

        <!-- Connect Links -->
        <div class="footer-col">
          <span class="footer-col-title">Connect</span>
          <ul class="footer-link-list">
            <li>
              <a href="https://github.com" target="_blank" rel="noopener noreferrer">GitHub</a>
            </li>
            <li>
              <a href="https://x.com" target="_blank" rel="noopener noreferrer">X (Twitter)</a>
            </li>
            <li>
              <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer">LinkedIn</a>
            </li>
            <li>
              <a href="mailto:support@nextifyos.com">support@nextifyos.com</a>
            </li>
            <li>
              <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>
            </li>
          </ul>
        </div>
      </div>

      <!-- Bottom Legal Bar -->
      <div class="footer-bottom">
        <span class="footer-copy">© 2026 NEXTIFY. All rights reserved.</span>
        <div class="footer-legal-links">
          <a href="/privacy" @click.prevent="emit('navigate', 'privacy')">Privacy Policy</a>
          <span class="footer-dot" aria-hidden="true">·</span>
          <a href="/terms" @click.prevent="emit('navigate', 'terms')">Terms of Service</a>
          <span class="footer-dot" aria-hidden="true">·</span>
          <a href="/refund" @click.prevent="emit('navigate', 'refund')">Refund Policy</a>
        </div>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.footer-wrap {
  background: #f8fafc;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  padding: 3.25rem 0 2.25rem;
}

.footer-inner {
  max-width: 1110px;
  margin: 0 auto;
  padding: 0 1.5rem;
}

.footer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) repeat(3, minmax(0, 1fr));
  gap: 2.5rem;
  padding-bottom: 2.5rem;
}

.footer-brand {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.footer-brand-link {
  display: inline-flex;
  text-decoration: none;
}

.footer-desc {
  max-width: 24rem;
  margin: 0.85rem 0 1rem;
  color: #64748b;
  font-size: 0.84rem;
  line-height: 1.7;
}

.footer-studio-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.04);
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #475569;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.footer-col {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  min-width: 0;
}

.footer-col-title {
  color: #0f172a;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.footer-link-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.58rem;
}

.footer-link-list a,
.footer-link-btn {
  display: inline-flex;
  align-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: #64748b;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition: color 0.18s ease;
}

.footer-link-list a:hover,
.footer-link-btn:hover {
  color: #0f172a;
}

.footer-bottom {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem 1.5rem;
  padding-top: 1.4rem;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
}

.footer-copy {
  font-size: 0.78rem;
  color: #64748b;
  font-weight: 500;
}

.footer-legal-links {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.78rem;
}

.footer-legal-links a {
  color: #64748b;
  text-decoration: none;
  font-weight: 500;
  transition: color 0.18s ease;
}

.footer-legal-links a:hover {
  color: #0f172a;
}

.footer-dot {
  color: #cbd5e1;
}

@media (max-width: 860px) {
  .footer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 2rem;
  }

  .footer-brand {
    grid-column: 1 / -1;
  }
}

@media (max-width: 640px) {
  .footer-wrap {
    padding: 1.75rem 0 calc(4.8rem + env(safe-area-inset-bottom, 0px));
  }

  .footer-inner {
    padding: 0 1rem;
  }

  .footer-grid {
    grid-template-columns: 1.18fr 0.78fr 1.16fr;
    gap: 1.15rem 0.65rem;
    padding-bottom: 1.2rem;
  }

  .footer-brand {
    grid-column: 1 / -1;
    align-items: flex-start;
    text-align: left !important;
  }

  .footer-brand :deep(.brand-logo) {
    gap: 0.42rem;
  }

  .footer-brand :deep(.brand-mark-svg) {
    width: 22px;
    height: 22px;
  }

  .footer-brand :deep(.brand-wordmark) {
    font-size: 0.8rem;
  }

  .footer-desc {
    text-align: left;
    margin: 0.5rem 0 0;
    font-size: 0.73rem;
    line-height: 1.55;
    max-width: 100%;
  }

  .footer-studio-badge {
    display: none;
  }

  .footer-col {
    gap: 0.45rem;
  }

  .footer-col-title {
    font-size: 0.7rem;
    letter-spacing: 0.02em;
  }

  .footer-link-list {
    gap: 0.28rem;
  }

  .footer-link-list a,
  .footer-link-btn {
    min-height: 24px;
    font-size: 0.69rem;
    line-height: 1.35;
    word-break: break-word;
  }

  .footer-bottom {
    flex-direction: row;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.4rem 0.85rem;
    padding-top: 0.9rem;
  }

  .footer-copy,
  .footer-legal-links {
    font-size: 0.68rem;
  }
}
</style>
