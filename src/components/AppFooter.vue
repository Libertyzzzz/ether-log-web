<script setup lang="ts">
import BrandLogo from './BrandLogo.vue'

const emit = defineEmits<{
  navigate: [section: string]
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
            Privacy-first browser tools, smart travel planning, and engineering notes.
          </p>
        </div>

        <!-- Product Links -->
        <div class="footer-col">
          <span class="footer-col-title">Products</span>
          <ul class="footer-link-list">
            <li>
              <a href="/notes" @click.prevent="emit('navigate', 'blog')">Notes</a>
            </li>
            <li>
              <a href="/tools" @click.prevent="emit('navigate', 'tools')">NEXTIFY Tools</a>
            </li>
            <li>
              <a href="/trip" @click.prevent="emit('navigate', 'trip')">NEXTIFY Trip</a>
            </li>
            <li>
              <a href="/resources" @click.prevent="emit('navigate', 'resources')">Resources</a>
            </li>
            <li>
              <a href="/shred" @click.prevent="emit('navigate', 'shred')">Stress Shredder</a>
            </li>
          </ul>
        </div>

        <!-- Contact Links -->
        <div class="footer-col">
          <span class="footer-col-title">Contact</span>
          <ul class="footer-link-list">
            <li>
              <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>
            </li>
            <li>
              <a href="mailto:support@nextifyos.com">support@nextifyos.com</a>
            </li>
          </ul>
        </div>
      </div>

      <!-- Bottom Legal Bar -->
      <div class="footer-bottom">
        <span class="footer-copy">© 2026 NEXTIFY.<span class="footer-copy-extra"> All rights reserved.</span></span>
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
  padding: 2.5rem 0 1.85rem;
}

.footer-inner {
  max-width: 1110px;
  margin: 0 auto;
  padding: 0 1.5rem;
}

.footer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.75fr) minmax(0, 0.9fr) minmax(0, 1fr);
  gap: 2.5rem;
  padding-bottom: 2rem;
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
  margin: 0.75rem 0 0;
  color: #64748b;
  font-size: 0.84rem;
  line-height: 1.7;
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

.footer-link-list a {
  display: inline-flex;
  align-items: center;
  color: #64748b;
  font-size: 0.82rem;
  font-weight: 500;
  text-decoration: none;
  transition: color 0.18s ease;
}

.footer-link-list a:hover {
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

@media (max-width: 860px) and (min-width: 769px) {
  .footer-grid {
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr) minmax(0, 1fr);
    gap: 1.75rem;
  }
}

@media (max-width: 768px) {
  .footer-wrap {
    padding: 1.4rem 0 calc(5.2rem + env(safe-area-inset-bottom, 0px));
  }

  .footer-inner {
    padding: 0 1.25rem;
  }

  .footer-grid {
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    gap: 0.95rem 1.25rem;
    padding-bottom: 1rem;
  }

  .footer-brand {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 0.65rem;
    text-align: left !important;
    padding-bottom: 0.85rem;
    border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  }

  .footer-brand-link {
    flex-shrink: 0;
  }

  .footer-brand :deep(.brand-logo) {
    gap: 0.34rem;
  }

  .footer-brand :deep(.brand-logo.is-md .brand-mark-svg) {
    width: 18px;
    height: 18px;
  }

  .footer-brand :deep(.brand-logo.is-md .brand-wordmark) {
    font-size: 0.72rem;
  }

  .footer-desc {
    flex: 1;
    min-width: 0;
    text-align: left;
    margin: 0;
    padding-left: 0.65rem;
    border-left: 1px solid rgba(15, 23, 42, 0.1);
    font-size: 0.6875rem;
    font-weight: 400;
    line-height: 1.38;
    color: #6e6e73;
    max-width: none;
  }

  .footer-col {
    gap: 0.45rem;
  }

  .footer-col-title {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    color: #1d1d1f;
  }

  .footer-link-list {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.38rem;
  }

  .footer-link-list a {
    font-size: 0.75rem;
    font-weight: 400;
    line-height: 1.4;
    color: #515154;
    padding: 0.08rem 0;
    white-space: nowrap;
  }

  .footer-bottom {
    flex-direction: row;
    flex-wrap: nowrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.45rem;
    padding-top: 0.85rem;
  }

  .footer-copy {
    font-size: 0.65625rem;
    font-weight: 400;
    color: #86868b;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .footer-copy-extra {
    display: none;
  }

  .footer-legal-links {
    flex-wrap: nowrap;
    gap: 0.32rem;
    font-size: 0.65625rem;
    min-width: 0;
  }

  .footer-legal-links a {
    font-weight: 400;
    color: #515154;
    white-space: nowrap;
  }

  .footer-dot {
    color: #d2d2d7;
  }
}

@media (max-width: 360px) {
  .footer-copy,
  .footer-legal-links {
    font-size: 0.625rem;
  }

  .footer-legal-links {
    gap: 0.22rem;
  }
}
</style>
