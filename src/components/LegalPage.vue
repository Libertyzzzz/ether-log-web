<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'

defineProps<{
  type: 'privacy' | 'terms' | 'refund'
}>()

const emit = defineEmits<{
  navigate: [section: string]
}>()
</script>

<template>
  <main class="legal-page">
    <div class="legal-inner">
      <div class="legal-topbar">
        <a href="/" class="legal-back" @click.prevent="emit('navigate', 'home')">
          <ArrowLeft :size="15" />
          <span>Back to Home</span>
        </a>
        <div class="legal-switcher">
          <a
            href="/privacy"
            :class="{ active: type === 'privacy' }"
            @click.prevent="emit('navigate', 'privacy')"
          >Privacy</a>
          <span class="legal-sep">/</span>
          <a
            href="/terms"
            :class="{ active: type === 'terms' }"
            @click.prevent="emit('navigate', 'terms')"
          >Terms</a>
          <span class="legal-sep">/</span>
          <a
            href="/refund"
            :class="{ active: type === 'refund' }"
            @click.prevent="emit('navigate', 'refund')"
          >Refund</a>
        </div>
      </div>

      <article v-if="type === 'privacy'" class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">PRIVACY POLICY</span>
          <h1>Privacy Policy</h1>
          <p class="legal-meta">Last updated: December 14, 2026 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. Information We Collect</h2>
          <p>
            NEXTIFY is a web studio offering client-side browser utilities, travel route planning, quantitative tools, and engineering notes. Most public pages and all 10 browser tools work without an account:
          </p>
          <ul>
            <li><strong>Local-First Tool Data:</strong> Files processed in NEXTIFY Tools (Excel/CSV spreadsheets, PDFs, images, QR codes, JWTs, timestamps, hashes) stay 100% inside your browser memory and are never uploaded to our servers. Preferences such as theme settings or Quant Lab watchlists are saved strictly in your browser <code>localStorage</code>.</li>
            <li><strong>Account &amp; Community Data:</strong> If you sign in or post comments in the blog or guestbook, we store your username, email identifier, and submitted content for authentication and display.</li>
            <li><strong>Standard Server Logs:</strong> Our servers may log standard HTTP request metadata and anonymized traffic metrics solely for security protection and service reliability.</li>
          </ul>
        </section>

        <section>
          <h2>2. Third-Party &amp; AI Services</h2>
          <p>
            Interactive features such as the AI Assistant, NEXTIFY Trip route planning, and Quant Lab market quotes forward your explicit queries or tickers to upstream model or market-data providers to generate real-time results. We never sell or share your personal data with unrelated third parties.
          </p>
        </section>

        <section>
          <h2>3. Payment Processing (Merchant of Record)</h2>
          <p>
            Voluntary creator tips and optional one-time extended usage unlocks for NEXTIFY Trip are processed through a Merchant of Record (including Creem), which handles checkout, tax collection, and compliance. NEXTIFY <strong>never accesses, collects, or stores your card number, bank credentials, or full payment method details</strong>. We retain only the Order ID, checkout email, and entitlement status required for fulfillment and customer support.
          </p>
        </section>

        <section>
          <h2>4. Contact &amp; Privacy Requests</h2>
          <p>
            You can clear local browser storage at any time via browser settings, or contact us to access, update, or delete any account or order records:
          </p>
          <ul>
            <li>Billing, orders &amp; privacy requests: <a href="mailto:support@nextifyos.com">support@nextifyos.com</a></li>
            <li>General inquiries: <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></li>
          </ul>
        </section>
      </article>

      <article v-else-if="type === 'terms'" class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">TERMS OF USE</span>
          <h1>Terms of Service</h1>
          <p class="legal-meta">Last updated: December 14, 2026 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. Intellectual Property</h2>
          <p>
            Unless stated otherwise, all original software tools, interface designs, articles, and graphics on NEXTIFY are copyright © 2026 NEXTIFY. Please credit NEXTIFY with a link back when quoting or referencing original content.
          </p>
        </section>

        <section>
          <h2>2. Disclaimers</h2>
          <p>
            <strong>NEXTIFY Tools</strong>, <strong>NEXTIFY Trip</strong>, and <strong>Quant Lab</strong> are productivity utilities and technical research software:
          </p>
          <ul>
            <li>Market indicators, drawdown math, and backtest metrics in Quant Lab or the DCA Calculator are provided strictly for informational purposes and <strong>do not constitute financial or investment advice</strong>.</li>
            <li>Hotel price estimates, weather snapshots, and suggested routes in NEXTIFY Trip are planning references; always verify live availability, fares, and opening hours with official providers before booking.</li>
          </ul>
        </section>

        <section>
          <h2>3. Creator Support &amp; NEXTIFY Trip Extended Usage</h2>
          <p>
            All 10 local browser tools, engineering notes, and daily starter runs on NEXTIFY Trip are free to use without sign-up. NEXTIFY <strong>does not offer recurring auto-renewing subscriptions and does not resell third-party AI API access or proxy tokens</strong>:
          </p>
          <ul>
            <li><strong>Voluntary Creator Support (Tip Jar):</strong> Supporters may make an optional one-time contribution to help cover hosting, bandwidth, and ongoing tool development.</li>
            <li><strong>NEXTIFY Trip Extended Usage:</strong> Once free trial runs are used, visitors may optionally unlock extended one-time usage of NEXTIFY Trip route planning and itinerary poster export. There are no recurring charges.</li>
            <li>All one-time payments are processed by our Merchant of Record (Creem) and are covered by our <a href="/refund" @click.prevent="emit('navigate', 'refund')">Refund Policy (/refund)</a>.</li>
          </ul>
        </section>

        <section>
          <h2>4. Acceptable Use &amp; Support</h2>
          <p>
            You agree not to abuse, scrape, overload, or launch automated attacks against NEXTIFY endpoints. For questions regarding these terms, orders, or support, contact <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> or <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>.
          </p>
        </section>
      </article>

      <article v-else class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">REFUND POLICY</span>
          <h1>Refund Policy</h1>
          <p class="legal-meta">Last updated: December 14, 2026 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. 14-Day Refund Window</h2>
          <p>
            For any one-time NEXTIFY Trip extended usage purchase or voluntary creator support tip completed on NEXTIFY, you may request a full refund within <strong>14 calendar days</strong> of the successful payment date if the corresponding Trip extended usage has not been consumed.
          </p>
        </section>

        <section>
          <h2>2. Billing Errors &amp; Non-Delivery Guarantee</h2>
          <p>
            If a network interruption or webhook delay causes a duplicate charge, or if purchased access is not activated within 24 hours of payment, contact us right away—we guarantee a <strong>100% fulfillment fix or full refund</strong> back to your original payment method.
          </p>
        </section>

        <section>
          <h2>3. How to Request a Refund</h2>
          <p>
            Email <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> from your checkout email address (or include it in your message) with:
          </p>
          <ul>
            <li>Your <strong>Order ID</strong> (from your payment receipt email)</li>
            <li>The checkout email address and account username (if signed in)</li>
            <li>A brief note on the reason for your request (to help us improve)</li>
          </ul>
          <p>
            We review and respond to all refund requests within <strong>2 business days</strong>. Approved refunds are issued via our Merchant of Record (Creem) to your original payment method and typically appear within 3–7 business days depending on your card issuer or payment provider. For general inquiries, you can also reach <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>.
          </p>
        </section>
      </article>
    </div>
  </main>
</template>

<style scoped>
.legal-page {
  min-height: 70vh;
  padding: calc(76px + 2.5rem) 1.5rem 4rem;
  background: #ffffff;
  color: #0f172a;
}

.legal-inner {
  max-width: 760px;
  margin: 0 auto;
}

.legal-topbar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.65rem 1rem;
  margin-bottom: 2.5rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
}

.legal-back {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: #475569;
  text-decoration: none;
  transition: color 0.2s;
}

.legal-back:hover {
  color: #0f172a;
}

.legal-switcher {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.82rem;
}

.legal-switcher a {
  color: #64748b;
  text-decoration: none;
  font-weight: 600;
}

.legal-switcher a.active {
  color: #2563eb;
}

.legal-sep {
  color: #cbd5e1;
}

.legal-header {
  margin-bottom: 2.2rem;
}

.legal-kicker {
  display: inline-block;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  color: #2563eb;
  margin-bottom: 0.6rem;
}

.legal-header h1 {
  margin: 0 0 0.5rem;
  font-size: 2rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.legal-meta {
  margin: 0;
  font-size: 0.85rem;
  color: #64748b;
}

.legal-article section {
  margin-bottom: 2rem;
}

.legal-article h2 {
  margin: 0 0 0.75rem;
  font-size: 1.12rem;
  font-weight: 700;
  color: #0f172a;
}

.legal-article p,
.legal-article li {
  font-size: 0.94rem;
  line-height: 1.8;
  color: #334155;
}

.legal-article ul {
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 0.45rem;
}

.legal-article code {
  padding: 0.1rem 0.35rem;
  border-radius: 5px;
  background: #f1f5f9;
  font-size: 0.85em;
}

.legal-article a {
  color: #2563eb;
  text-decoration: none;
}

.legal-article a:hover {
  text-decoration: underline;
}
</style>
