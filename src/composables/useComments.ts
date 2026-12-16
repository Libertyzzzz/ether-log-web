import { ref } from 'vue'
import axios from 'axios'
import type {
  BackendCommentVO,
  CommentItem,
  CommentSubmitRequest,
  LoginUser,
} from '../types/blog'
import { formatTime } from '../utils/format'
import {
  fetchComments as apiFetchComments,
  fetchPendingComments as apiFetchPendingComments,
  reviewComment as apiReviewComment,
  deleteComment as apiDeleteComment,
  submitComment as apiSubmitComment,
  isForbiddenError,
} from '../api'

const LS_KEY_ID = 'anonymousCommentId'
const LS_KEY_NICK = 'anonymousNickname'
const LS_KEY_EMAIL = 'anonymousEmail'
const LS_KEY_SITE = 'anonymousWebsite'

function mapComments(vos: BackendCommentVO[] | null | undefined): CommentItem[] {
  if (!vos || !Array.isArray(vos)) return []
  return vos.map((v) => ({
    id: v.id,
    author: v.nickname || 'Guest',
    nickname: v.nickname || undefined,
    avatar: v.avatarUrl || undefined,
    articleTitle: v.articleTitle || undefined,
    articleId: v.articleId || undefined,
    content: v.content,
    status:
      v.status === 1
        ? 'approved'
        : v.status === 0
          ? 'pending'
          : v.status === 2
            ? 'rejected'
            : 'approved',
    createTime: formatTime(v.createTime),
    website: v.website || undefined,
    parentNickname: v.parentNickname || undefined,
    children: v.children && v.children.length ? mapComments(v.children) : undefined,
  }))
}

function ensureAnonymousId(): string {
  let id = localStorage.getItem(LS_KEY_ID)
  if (!id) {
    id = 'anon_' + Math.random().toString(36).slice(2, 10)
    localStorage.setItem(LS_KEY_ID, id)
  }
  return id
}

function isAnonymousProfileReady(): boolean {
  return (
    !!localStorage.getItem(LS_KEY_ID) &&
    !!localStorage.getItem(LS_KEY_NICK) &&
    !!localStorage.getItem(LS_KEY_EMAIL)
  )
}

function saveAnonymousProfile(nickname: string, email: string, website: string): void {
  localStorage.setItem(LS_KEY_NICK, nickname)
  localStorage.setItem(LS_KEY_EMAIL, email)
  localStorage.setItem(LS_KEY_SITE, website || '')
}

function clearAnonymousProfile(): void {
  localStorage.removeItem(LS_KEY_ID)
  localStorage.removeItem(LS_KEY_NICK)
  localStorage.removeItem(LS_KEY_EMAIL)
  localStorage.removeItem(LS_KEY_SITE)
}

function loadAnonymousProfile(): { nickname: string; email: string; website: string } {
  return {
    nickname: localStorage.getItem(LS_KEY_NICK) || '',
    email: localStorage.getItem(LS_KEY_EMAIL) || '',
    website: localStorage.getItem(LS_KEY_SITE) || '',
  }
}

export function useComments() {
  const comments = ref<CommentItem[]>([])
  const pendingComments = ref<CommentItem[]>([])
  const isLoading = ref(false)
  const isLoadingPending = ref(false)
  const error = ref('')

  async function fetchComments(articleId: number): Promise<void> {
    isLoading.value = true
    error.value = ''
    try {
      const data = await apiFetchComments(articleId)
      comments.value = mapComments(data)
    } catch (err) {
      error.value =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Comments are temporarily unavailable. Please try again later.'
      comments.value = []
    } finally {
      isLoading.value = false
    }
  }

  async function fetchPendingComments(silent = false): Promise<void> {
    isLoadingPending.value = true
    error.value = ''
    try {
      const data = await apiFetchPendingComments(silent)
      pendingComments.value = mapComments(data)
    } catch (err) {
      error.value =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Comment moderation is temporarily unavailable. Please try again later.'
      pendingComments.value = []
    } finally {
      isLoadingPending.value = false
    }
  }

  async function reviewComment(commentId: number, status: number): Promise<boolean> {
    try {
      return await apiReviewComment(commentId, status)
    } catch (err) {
      error.value =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Action failed. Please try again later.'
      return false
    }
  }

  async function deleteComment(commentId: number): Promise<boolean> {
    try {
      return await apiDeleteComment(commentId)
    } catch (err) {
      if (isForbiddenError(err)) return false
      error.value =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Delete failed. Please try again later.'
      return false
    }
  }

  async function submitComment(
    payload: Omit<CommentSubmitRequest, 'nickname' | 'avatarUrl' | 'email' | 'website' | 'anonymousId'> & {
      nickname?: string
      avatarUrl?: string
      email?: string
      website?: string
      anonymousId?: string
    },
    isLoggedIn: boolean,
    loginUser: Partial<LoginUser>,
    anonymousNickname: string,
    anonymousEmail: string,
    anonymousWebsite: string,
    saveProfile?: (nickname: string, email: string, website: string) => void,
    getAnonymousId?: () => string,
  ): Promise<boolean> {
    const body: CommentSubmitRequest = {
      articleId: payload.articleId,
      content: payload.content,
    }
    if (payload.parentId) body.parentId = payload.parentId

    if (isLoggedIn) {
      body.nickname = loginUser.nickname || loginUser.username || undefined
      body.avatarUrl = loginUser.avatar || undefined
    } else {
      body.nickname = anonymousNickname.trim()
      body.email = anonymousEmail.trim()
      body.website = anonymousWebsite.trim() || undefined
      body.anonymousId = getAnonymousId ? getAnonymousId() : ensureAnonymousId()
      if (saveProfile) {
        saveProfile(anonymousNickname.trim(), anonymousEmail.trim(), anonymousWebsite.trim())
      } else {
        saveAnonymousProfile(anonymousNickname.trim(), anonymousEmail.trim(), anonymousWebsite.trim())
      }
    }

    try {
      return await apiSubmitComment(body)
    } catch (err) {
      error.value =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Submit failed. Please try again later.'
      return false
    }
  }

  return {
    comments,
    pendingComments,
    isLoading,
    isLoadingPending,
    error,
    fetchComments,
    fetchPendingComments,
    reviewComment,
    deleteComment,
    submitComment,
    ensureAnonymousId,
    isAnonymousProfileReady,
    saveAnonymousProfile,
    clearAnonymousProfile,
    loadAnonymousProfile,
  }
}