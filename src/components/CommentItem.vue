<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import type { CommentItem as CommentItemType, LoginUser } from '../types/blog'
import { useComments } from '../composables/useComments'

const props = defineProps<{
  comment: CommentItemType
  articleId: number
  isLoggedIn: boolean
  loginUser: Partial<LoginUser>
  variant?: 'card' | 'inline'
}>()
const emit = defineEmits<{ (e: 'comment-posted'): void }>()

const {
  isLoading: _isLoading,
  error,
  submitComment,
  ensureAnonymousId,
  isAnonymousProfileReady,
  saveAnonymousProfile,
  clearAnonymousProfile,
  loadAnonymousProfile,
} = useComments()

const collapsed = ref(false)
const showReplyBox = ref(false)
const replyContent = ref('')
const anonymousNickname = ref('')
const anonymousEmail = ref('')
const anonymousWebsite = ref('')
const isSubmitting = ref(false)
const errorMsg = ref('')

const hasChildren = computed(() => props.comment.children && props.comment.children.length > 0)
const childCount = computed(() => props.comment.children?.length || 0)
const anonymousProfileReadyItem = computed(() => isAnonymousProfileReady())
const avatarFailed = ref(false)
const authorDisplayName = computed(() => props.comment.nickname || props.comment.author || 'Guest')
const authorInitial = computed(() => authorDisplayName.value.trim().charAt(0).toUpperCase())

function toggleCollapse() {
  collapsed.value = !collapsed.value
}

function openReply() {
  showReplyBox.value = true
  const stored = loadAnonymousProfile()
  anonymousNickname.value = stored.nickname
  anonymousEmail.value = stored.email
  anonymousWebsite.value = stored.website
  nextTick(() => {
    const ta = document.querySelector(`.reply-box-${props.comment.id} textarea`) as HTMLTextAreaElement | null
    if (ta) ta.focus()
  })
}

function cancelReply() {
  showReplyBox.value = false
  replyContent.value = ''
  errorMsg.value = ''
}

function clearAnonymousProfileItem() {
  clearAnonymousProfile()
  anonymousNickname.value = ''
  anonymousEmail.value = ''
  anonymousWebsite.value = ''
}

async function submitReply(): Promise<boolean> {
  if (!replyContent.value.trim()) {
    errorMsg.value = 'Reply cannot be empty.'
    return false
  }
  if (!props.isLoggedIn && !anonymousNickname.value.trim()) {
    errorMsg.value = 'Please enter a display name.'
    return false
  }
  if (!props.isLoggedIn && !anonymousEmail.value.trim()) {
    errorMsg.value = 'Please enter an email address.'
    return false
  }

  isSubmitting.value = true
  errorMsg.value = ''

  const ok = await submitComment(
    { articleId: props.articleId, content: replyContent.value.trim(), parentId: props.comment.id },
    props.isLoggedIn,
    props.loginUser,
    anonymousNickname.value,
    anonymousEmail.value,
    anonymousWebsite.value,
    (nick, email, site) => saveAnonymousProfile(nick, email, site),
    () => ensureAnonymousId()
  )

  if (ok) {
    showReplyBox.value = false
    replyContent.value = ''
    anonymousEmail.value = ''
    anonymousWebsite.value = ''
    emit('comment-posted')
  } else {
    errorMsg.value = error.value || 'Failed to submit reply. Please try again.'
  }

  isSubmitting.value = false
  return ok
}
</script>

<template>
  <div :class="['comment-tree-item', `variant-${variant || 'card'}`]">
    <div class="comment-main">
      <div class="comment-header">
        <img
          v-if="comment.avatar && !avatarFailed"
          :src="comment.avatar"
          alt=""
          class="comment-avatar"
          @error="avatarFailed = true"
        />
        <span v-else class="comment-avatar-fallback">{{ authorInitial }}</span>
        <span class="comment-author">{{ authorDisplayName }}</span>
        <span v-if="comment.parentNickname" class="comment-reply-to">@{{ comment.parentNickname }}</span>
        <span class="comment-time">{{ comment.createTime }}</span>
        <button type="button" class="comment-reply-btn" @click="openReply">Reply</button>
      </div>
      <p class="comment-content">{{ comment.content }}</p>

      <div v-if="showReplyBox" :class="['reply-box', `reply-box-${comment.id}`]">
        <div class="reply-box-header">
          Replying to <span class="reply-box-target">@{{ comment.nickname || comment.author }}</span>
        </div>
        <div v-if="!isLoggedIn && !anonymousProfileReadyItem" class="anonymous-form">
          <input
            v-model="anonymousNickname"
            type="text"
            placeholder="Name (required)"
            :disabled="isSubmitting"
          />
          <input v-model="anonymousEmail" type="email" placeholder="Email (required)" :disabled="isSubmitting" />
          <input
            v-model="anonymousWebsite"
            type="text"
            placeholder="Website (optional)"
            :disabled="isSubmitting"
          />
        </div>
        <div v-else-if="!isLoggedIn && anonymousProfileReadyItem" class="anonymous-identity-hint">
          <span>Replying as <b>{{ anonymousNickname }}</b></span>
          <span class="identity-switch" @click="clearAnonymousProfileItem">Switch</span>
        </div>
        <textarea
          v-model="replyContent"
          placeholder="Write your reply..."
          rows="3"
          :disabled="isSubmitting"
        ></textarea>
        <div class="composer-actions">
          <button @click="submitReply" :disabled="isSubmitting || !replyContent.trim()">Post Reply</button>
          <button @click="cancelReply" type="button">Cancel</button>
        </div>
        <div v-if="errorMsg" class="comment-error">{{ errorMsg }}</div>
      </div>
    </div>

    <div v-if="hasChildren" class="comment-children-wrapper">
      <div class="comment-collapse-bar" @click="toggleCollapse">
        <span class="collapse-icon">{{ collapsed ? '▸' : '▾' }}</span>
        <span class="collapse-text"
          >{{ collapsed ? `Show ${childCount} ${childCount === 1 ? 'reply' : 'replies'}` : `Hide ${childCount} ${childCount === 1 ? 'reply' : 'replies'}` }}</span
        >
      </div>
      <div v-if="!collapsed" class="comment-children">
        <CommentItem
          v-for="child in comment.children"
          :key="child.id"
          :comment="child"
          :article-id="articleId"
          :is-logged-in="isLoggedIn"
          :login-user="loginUser"
          :variant="variant || 'card'"
          @comment-posted="emit('comment-posted')"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.comment-tree-item { margin-bottom: 0; }
.comment-main {
  background: #ffffff;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 14px;
  padding: 1rem 1.15rem;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.comment-main:hover {
  border-color: rgba(0, 0, 0, 0.15);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.03);
}
.comment-header { display: flex; align-items: center; margin-bottom: 0.65rem; gap: 0.6rem; }
.comment-avatar {
  width: 34px; height: 34px; border-radius: 50%; object-fit: cover;
  border: 1px solid rgba(0, 0, 0, 0.08); background: #f8fafc; flex-shrink: 0;
}
.comment-avatar-fallback {
  width: 34px; height: 34px; border-radius: 50%;
  background: #111111; color: #ffffff;
  font-size: 0.82rem; font-weight: 800;
  display: inline-flex; align-items: center; justify-content: center;
  flex-shrink: 0;
}
.comment-author { font-weight: 750; color: #111111; font-size: 0.88rem; }
.comment-reply-to {
  padding: 0.1rem 0.45rem; border-radius: 999px;
  background: #f1f5f9; color: #475569; font-size: 0.72rem; font-weight: 600;
}
.comment-time { font-size: 0.75rem; color: #94a3b8; }
.comment-reply-btn {
  margin-left: auto; font-size: 0.75rem; font-weight: 650; color: #475569;
  background: #ffffff; border: 1px solid rgba(0, 0, 0, 0.08);
  cursor: pointer; padding: 0.24rem 0.7rem; border-radius: 999px;
  transition: all 0.15s ease;
}
.comment-reply-btn:hover { background: #111111; border-color: #111111; color: #ffffff; }
.comment-content { color: #334155; line-height: 1.65; font-size: 0.88rem; margin: 0; }

.comment-children-wrapper { margin-top: 12px; }
.comment-collapse-bar {
  display: flex; align-items: center; gap: 6px; font-size: 12px;
  color: #2563eb; cursor: pointer; padding: 4px 8px; border-radius: 4px;
  margin-bottom: 8px; transition: background 0.15s; background: #f1f5f9;
}
.comment-collapse-bar:hover { background: #dbeafe; }
.collapse-icon { font-size: 10px; }
.comment-children { display: flex; flex-direction: column; gap: 8px; }

.reply-box {
  margin-top: 12px; padding: 12px; background: #f8fafc;
  border-radius: 6px; border: 1px solid #e6eef6;
}
.reply-box-header { font-size: 13px; color: #475569; margin-bottom: 8px; }
.reply-box-target { color: #2563eb; font-weight: 600; }
.reply-box textarea {
  width: 100%; padding: 8px; border: 1px solid #e6eef6;
  border-radius: 6px; min-height: 80px; resize: vertical;
  margin-bottom: 8px; font-size: 14px; outline: none;
  transition: border-color 0.15s;
}
.reply-box textarea:focus { border-color: #2563eb; }

.anonymous-form { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 8px; }
.anonymous-form input {
  padding: 8px 10px; border: 1px solid #e6eef6; border-radius: 6px;
  font-size: 14px; outline: none; transition: border-color 0.15s;
}
.anonymous-form input:focus { border-color: #2563eb; }

.anonymous-identity-hint {
  display: flex; align-items: center; gap: 12px; padding: 8px 12px;
  background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 6px;
  font-size: 14px; color: #0c4a6e; margin-bottom: 8px;
}
.anonymous-identity-hint b { color: #0c4a6e; font-weight: 600; }
.identity-switch {
  margin-left: auto; color: #2563eb; cursor: pointer;
  text-decoration: underline; font-size: 13px;
}
.identity-switch:hover { color: #1d4ed8; }

.composer-actions { display: flex; gap: 8px; justify-content: flex-end; }
.composer-actions button {
  padding: 6px 12px; font-size: 13px; border-radius: 6px;
  border: none; cursor: pointer;
}
.composer-actions button:first-child { background: #2563eb; color: white; }
.composer-actions button:first-child:hover:not(:disabled) { background: #1d4ed8; }
.composer-actions button:first-child:disabled { background: #93c5fd; cursor: not-allowed; }
.composer-actions button:last-child { background: #e6eef6; color: #334155; }
.composer-actions button:last-child:hover { background: #dbeafe; }

.comment-error { color: #ef4444; font-size: 13px; margin-top: 8px; }

/* ════════════════════════════════
   iOS 移动端评论项
   ════════════════════════════════ */
@media (max-width: 720px) {
  .anonymous-form { grid-template-columns: 1fr; gap: 0.5rem; }
  .anonymous-form input {
    min-height: 44px;
    padding: 0.55rem 0.75rem;
    font-size: 0.95rem;
    border-radius: 10px;
  }
  .comment-children-wrapper { margin-left: 0.5rem; padding-left: 0.5rem; }
  .composer-actions button {
    min-height: 44px;
    padding: 0.55rem 1.1rem;
    font-size: 0.9rem;
    border-radius: 12px;
    font-weight: 600;
  }
  .composer-expanded textarea {
    min-height: 100px;
    padding: 0.75rem;
    font-size: 0.95rem;
    border-radius: 12px;
  }
}

/* ════════════════════════════════
   inline 极简内嵌样式（文章详情页）
   ════════════════════════════════ */
.variant-inline.comment-tree-item {
  margin-bottom: 0;
}

.variant-inline .comment-main {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 1.1rem 0;
  border-bottom: 1px solid #f1f5f9;
}

.variant-inline .comment-children-wrapper {
  margin-top: 0.6rem;
  margin-left: 2.8rem;
  padding-left: 1rem;
  border-left: 2px solid #f1f5f9;
}

.variant-inline .comment-collapse-bar {
  background: transparent;
  padding: 4px 0;
}

.variant-inline .comment-children {
  gap: 0;
}

.variant-inline .reply-box {
  background: #f8fafc;
  border: 1px solid #f1f5f9;
}
</style>