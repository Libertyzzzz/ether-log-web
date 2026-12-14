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
          <span>返回首页</span>
        </a>
        <div class="legal-switcher">
          <a
            href="/privacy"
            :class="{ active: type === 'privacy' }"
            @click.prevent="emit('navigate', 'privacy')"
          >隐私政策</a>
          <span class="legal-sep">/</span>
          <a
            href="/terms"
            :class="{ active: type === 'terms' }"
            @click.prevent="emit('navigate', 'terms')"
          >使用条款</a>
          <span class="legal-sep">/</span>
          <a
            href="/refund"
            :class="{ active: type === 'refund' }"
            @click.prevent="emit('navigate', 'refund')"
          >退款政策</a>
        </div>
      </div>

      <article v-if="type === 'privacy'" class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">PRIVACY POLICY</span>
          <h1>隐私政策 · Privacy Policy</h1>
          <p class="legal-meta">最后更新：2026 年 12 月 14 日 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. 我们收集的信息 · Information We Collect</h2>
          <p>
            NEXTIFY 是集技术写作、本地效率工具、量化看板与旅行手账于一体的在线数字工作台。普通访客无需登录即可浏览公开文章与免费工具：
          </p>
          <ul>
            <li><strong>本地浏览器存储：</strong>主题偏好、Quant Lab 自动刷新开关及「场外基金择时」个人持仓/阈值配置仅保存在您浏览器的 <code>localStorage</code> 中，不会上传至后台。</li>
            <li><strong>账号与互动信息：</strong>若您主动注册/登录账号，或在博客与留言板发布评论，系统会存储必要的用户名、邮箱标识与留言内容用于身份鉴权与展示。</li>
            <li><strong>基础访问日志：</strong>服务端可能记录标准 HTTP 访问日志与匿名流量统计，仅用于安全防护与站点稳定性监控。</li>
          </ul>
        </section>

        <section>
          <h2>2. 第三方数据与 AI 服务 · Third-Party &amp; AI Services</h2>
          <p>
            部分实验模块（例如 AI 助手、NEXTIFY Trip、Quant Lab 公开市场行情看板）会将您主动输入的问题或查询标的转发至相应的模型接口或公开行情接口以生成实时结果，我们不会出售或向无关第三方分享您的个人信息。
          </p>
        </section>

        <section>
          <h2>3. 支付与订单信息 · Payment Processing (Merchant of Record)</h2>
          <p>
            自愿打赏及 NEXTIFY Trip 超出免费配额后的一次性扩展使用结账，均由合规记录商户（Merchant of Record，包括 Creem）统一处理并代扣适用税费。NEXTIFY <strong>绝不访问、收集或存储您的银行卡号、支付密码或完整支付凭据</strong>；仅保留兑现权益与客服对账所需的订单号（Order ID）、下单邮箱及订单状态记录。
          </p>
        </section>

        <section>
          <h2>4. 您的权利与联系方式 · Contact &amp; Privacy Requests</h2>
          <p>
            您可以随时在浏览器设置中清除本地存储，或发送邮件联系我们查询、更正或删除账号及订单关联记录：
          </p>
          <ul>
            <li>客服、订单与隐私请求：<a href="mailto:support@nextifyos.com">support@nextifyos.com</a></li>
            <li>一般咨询与合作交流：<a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a></li>
          </ul>
        </section>
      </article>

      <article v-else-if="type === 'terms'" class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">TERMS OF USE</span>
          <h1>使用条款 · Terms of Service</h1>
          <p class="legal-meta">最后更新：2026 年 12 月 14 日 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. 内容版权与署名 · Intellectual Property</h2>
          <p>
            除非另有标注，本站所有原创技术文章、界面设计、代码实验与工具产物均保留版权（© 2026 NEXTIFY）。转载或引用原创文章请注明出处与原文链接。
          </p>
        </section>

        <section>
          <h2>2. 工具与 AI 生成内容免责声明 · Disclaimers</h2>
          <p>
            本站 <strong>Quant Lab 量化实验室</strong>、<strong>Tools 在线工具箱</strong> 与 <strong>NEXTIFY Trip 旅行手账</strong> 均为效率工具与技术研究产物：
          </p>
          <ul>
            <li>Quant Lab 展示的指数点位、回撤测算与信号标签<strong>不构成任何形式的投资建议或收益保证</strong>；</li>
            <li>NEXTIFY Trip 生成的酒店参考价、天气与路线动线供行程规划参考，实际房态、票价与出行安排请以预订平台和官方机构实时信息为准。</li>
          </ul>
        </section>

        <section>
          <h2>3. 自愿打赏与 Trip 扩展使用说明 · Creator Support &amp; Trip Extended Usage</h2>
          <p>
            本站 10 款浏览器本地工具、技术博客与 NEXTIFY Trip 每日基础行程规划均免费开放使用。NEXTIFY <strong>不提供任何周期性自动扣费订阅，也不从事第三方模型 API 中转转售</strong>：
          </p>
          <ul>
            <li><strong>自愿一次性打赏（Creator Support / Tip Jar）：</strong>支持者可自愿通过单次结账请作者喝咖啡，以支持网站服务器带宽与持续迭代。</li>
            <li><strong>NEXTIFY Trip 扩展使用：</strong>当免费体验次数用完后，页面将弹出可选的一次性付费解锁提示（无自动续费），解锁后可继续使用顺路路线规划与高清长图生成功能。</li>
            <li>所有上述一次性付款均由合规记录商户（Merchant of Record, Creem）处理，适用本网站 <a href="/refund" @click.prevent="emit('navigate', 'refund')">退款政策（/refund）</a>。</li>
          </ul>
        </section>

        <section>
          <h2>4. 合理使用与联系客服 · Acceptable Use &amp; Support</h2>
          <p>
            请勿对本站接口执行恶意高频抓取、注入或未授权自动化攻击。如对服务条款、自愿打赏、Trip 扩展使用或订单存在疑问，请联系客服邮箱 <a href="mailto:support@nextifyos.com">support@nextifyos.com</a> 或一般咨询邮箱 <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>。
          </p>
        </section>
      </article>

      <article v-else class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">REFUND POLICY</span>
          <h1>退款政策 · Refund Policy</h1>
          <p class="legal-meta">最后更新：2026 年 12 月 14 日 · NEXTIFY</p>
        </header>

        <section>
          <h2>1. 14 天无忧退款 · 14-Day Refund Window</h2>
          <p>
            对于在 NEXTIFY 完成的 NEXTIFY Trip 一次性扩展使用购买或自愿支持者打赏，自订单支付成功之日起 <strong>14 个自然日内</strong>，若对应的 Trip 扩展使用次数尚未消耗，您可申请全额退款。
          </p>
        </section>

        <section>
          <h2>2. 异常扣款与未到账保障 · Billing Errors &amp; Non-Delivery</h2>
          <p>
            若因网络波动、支付网关回调延迟或系统异常导致重复扣款，或支付成功后 24 小时内仍未正常生效对应权益，请及时联系客服核实，我们承诺 <strong>100% 补发或原路全额退款</strong>。
          </p>
        </section>

        <section>
          <h2>3. 如何申请退款 · How to Request a Refund</h2>
          <p>
            请使用您的下单邮箱或站内绑定邮箱，发送邮件至 <a href="mailto:support@nextifyos.com">support@nextifyos.com</a>，并在正文中提供以下信息：
          </p>
          <ul>
            <li>订单编号（Order ID，可在支付成功邮件回执中查看）</li>
            <li>购买时填写的邮箱及站内用户名</li>
            <li>简短的退款原因说明（便于我们持续改进产品体验）</li>
          </ul>
          <p>
            我们将在收到邮件后的 <strong>2 个工作日内</strong> 完成核验并回复确认；审核通过后，款项将由支付处理方（Merchant of Record, Creem）原路退回至您的原支付账户（具体到账时间视发卡行或支付宝渠道而定，通常为 3–7 个工作日）。一般咨询也可联系 <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a>。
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
