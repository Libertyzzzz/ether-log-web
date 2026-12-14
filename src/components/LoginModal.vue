<script setup lang="ts">
import type { LoginUser } from '../types/blog'
import { getLoginUserName } from '../utils/article'

defineProps<{
  email: string
  password: string
  loginError: string
  isLoggedIn: boolean
  isLoggingIn: boolean
  loginUser: Partial<LoginUser>
}>()

defineEmits<{
  close: []
  login: []
  logout: []
  'update:email': [value: string]
  'update:password': [value: string]
}>()
</script>

<template>
  <div class="modal-overlay" @click.self="$emit('close')">
    <div class="modal-card">
      <button class="modal-close" type="button" @click="$emit('close')">×</button>
      <div class="login-panel compact">
        <div class="login-intro">
          <span class="section-label">登录</span>
          <h2>进入数据面板</h2>
          <p>登录后即可访问文章管理、草稿与个人后台功能。</p>
        </div>

        <form class="login-form" @submit.prevent="$emit('login')">
          <label class="login-field">
            <span>邮箱</span>
            <input class="form-input" type="email" placeholder="example@nextifyos.com" :value="email" @input="$emit('update:email', ($event.target as HTMLInputElement).value)" />
          </label>

          <label class="login-field">
            <span>密码</span>
            <input class="form-input" type="password" placeholder="请输入密码" :value="password" @input="$emit('update:password', ($event.target as HTMLInputElement).value)" />
          </label>

          <button class="contact-button login-submit" type="submit" :disabled="isLoggingIn">
            {{ isLoggingIn ? '登录中...' : '登录' }}
          </button>

          <p v-if="loginError" class="form-error">{{ loginError }}</p>
          <p v-if="isLoggedIn" class="form-success">
            已登录为 <strong>{{ getLoginUserName(loginUser) }}</strong>。
            <button class="logout-link" @click.prevent="$emit('logout')">退出登录</button>
          </p>
          <p v-if="!isLoggedIn" class="login-account-tip">
            暂无账号？可前往留言板联系博主开通体验账号。
          </p>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-account-tip {
  margin: 0.75rem 0 0;
  font-size: 0.8rem;
  line-height: 1.5;
  color: rgba(100, 116, 139, 0.9);
  text-align: center;
}
</style>
