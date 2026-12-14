<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'

defineProps<{
  type: 'privacy' | 'terms'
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
        </div>
      </div>

      <article v-if="type === 'privacy'" class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">PRIVACY POLICY</span>
          <h1>隐私政策</h1>
          <p class="legal-meta">最后更新：2026 年 12 月 10 日 · NEXTIFY (Cassian)</p>
        </header>

        <section>
          <h2>1. 我们收集的信息</h2>
          <p>
            NEXTIFY 定位为 Cassian 的个人主页、技术博客与轻量实验工作台。普通访客无需登录即可浏览公开文章与行情数据：
          </p>
          <ul>
            <li><strong>本地浏览器存储：</strong>主题偏好、Quant Lab 自动刷新开关及「场外基金择时」个人持仓/阈值配置仅保存在您浏览器的 <code>localStorage</code> 中，不会上传至后台。</li>
            <li><strong>账号与互动信息：</strong>若您主动注册/登录账号，或在博客与留言板发布评论，系统会存储必要的用户名、邮箱标识与留言内容用于身份鉴权与展示。</li>
            <li><strong>基础访问日志：</strong>服务端可能记录标准 HTTP 访问日志与匿名流量统计，仅用于安全防护与站点稳定性监控。</li>
          </ul>
        </section>

        <section>
          <h2>2. 第三方数据与 AI 服务</h2>
          <p>
            部分实验模块（例如 AI 助手、Quant Lab 公开市场行情看板）会将您主动输入的问题或查询标的转发至相应的模型接口或公开行情接口以生成实时结果，我们不会出售或向无关第三方分享您的个人信息。
          </p>
        </section>

        <section>
          <h2>3. 您的权利与联系方式</h2>
          <p>
            您可以随时在浏览器设置中清除本地存储，或通过留言板及邮箱 <a href="mailto:hello@nextifyos.com">hello@nextifyos.com</a> 联系 Cassian 查询、更正或删除相关账号留言记录。
          </p>
        </section>
      </article>

      <article v-else class="legal-article">
        <header class="legal-header">
          <span class="legal-kicker">TERMS OF USE</span>
          <h1>使用条款</h1>
          <p class="legal-meta">最后更新：2026 年 12 月 10 日 · NEXTIFY (Cassian)</p>
        </header>

        <section>
          <h2>1. 内容版权与署名</h2>
          <p>
            除非另有标注，本站所有原创技术文章、界面设计、代码实验与工具产物均由 Cassian 创作并保留版权（© 2026 NEXTIFY）。转载或引用原创文章请注明出处与原文链接。
          </p>
        </section>

        <section>
          <h2>2. 量化实验与 AI 工具免责声明</h2>
          <p>
            本站 <strong>Quant Lab 量化实验室</strong>（含策略回测、SWCS 系统、小红书指数及场外基金择时）与 <strong>Aether Valuation</strong> 等工具均属于技术验证与个人研究展示：
          </p>
          <ul>
            <li>展示的指数点位、回撤测算、信号标签与 AI 生成内容<strong>不构成任何形式的投资建议、证券买卖邀约或收益保证</strong>。</li>
            <li>历史回测与公开接口行情可能受延迟或口径差异影响，实际投资决策请结合官方净值与自身风险承受能力独立判断。</li>
          </ul>
        </section>

        <section>
          <h2>3. 合理使用与外链说明</h2>
          <p>
            请勿对本站接口执行恶意高频抓取、注入或未授权自动化攻击。本站可能包含指向 GitHub、X、LinkedIn 或第三方资讯源的外部链接，其内容与隐私实践由对应第三方自行负责。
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
  justify-content: space-between;
  align-items: center;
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
