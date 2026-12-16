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
          <span class="section-label">Sign In</span>
          <h2>Access Workspace</h2>
          <p>Sign in to manage engineering notes, drafts, and workspace settings.</p>
        </div>

        <form class="login-form" @submit.prevent="$emit('login')">
          <label class="login-field">
            <span>Email</span>
            <input class="form-input" type="email" placeholder="example@nextifyos.com" :value="email" @input="$emit('update:email', ($event.target as HTMLInputElement).value)" />
          </label>

          <label class="login-field">
            <span>Password</span>
            <input class="form-input" type="password" placeholder="Enter your password" :value="password" @input="$emit('update:password', ($event.target as HTMLInputElement).value)" />
          </label>

          <button class="contact-button login-submit" type="submit" :disabled="isLoggingIn">
            {{ isLoggingIn ? 'Signing in...' : 'Sign In' }}
          </button>

          <p v-if="loginError" class="form-error">{{ loginError }}</p>
          <p v-if="isLoggedIn" class="form-success">
            Signed in as <strong>{{ getLoginUserName(loginUser) }}</strong>.
            <button class="logout-link" @click.prevent="$emit('logout')">Sign Out</button>
          </p>
          <p v-if="!isLoggedIn" class="login-account-tip">
            Need an account? Reach out via the Guestbook or email hello@nextifyos.com.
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
