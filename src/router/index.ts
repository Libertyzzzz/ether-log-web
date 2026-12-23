import { createRouter, createWebHistory } from 'vue-router'
import App from '../App.vue'
import { hasAuthToken } from '../api'
import { hasPermission, hasRole } from '../composables/useAuth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: App,
      meta: { page: 'home' }
    },
    {
      path: '/notes',
      name: 'blog',
      component: App,
      meta: { page: 'blog' }
    },
    {
      path: '/notes/guestbook',
      name: 'blog-guestbook',
      component: App,
      meta: { page: 'guestbook' }
    },
    {
      path: '/blog',
      redirect: '/notes'
    },
    {
      path: '/blog/guestbook',
      redirect: '/notes/guestbook'
    },
    {
      path: '/resources',
      name: 'resources',
      component: App,
      meta: { page: 'resources' }
    },
    {
      path: '/downloads',
      redirect: '/resources'
    },
    {
      path: '/posts',
      redirect: '/notes'
    },
    {
      path: '/guestbook',
      redirect: '/notes/guestbook'
    },
    {
      path: '/profile',
      name: 'profile',
      component: App,
      meta: { page: 'profile', requiresAuth: true, permission: 'profile' }
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: App,
      meta: {
        page: 'dashboard',
        requiresAuth: true,
        permission: [
          'dashboard',
          'dashboard:article',
          'dashboard:category',
          'dashboard:tag',
          'dashboard:comment',
          'dashboard:media',
          'dashboard:sensitive',
          'dashboard:knowledge',
          'dashboard:ai-quota',
          'system',
          'system:user',
          'system:role',
          'system:permission',
        ],
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN', 'ROLE_EDITOR'],
      }
    },
    {
      path: '/dashboard/article',
      name: 'dashboard-article',
      component: App,
      meta: {
        page: 'dashboard-article',
        requiresAuth: true,
        permission: 'dashboard:article',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN', 'ROLE_EDITOR'],
      }
    },
    {
      path: '/dashboard/category',
      name: 'dashboard-category',
      component: App,
      meta: {
        page: 'dashboard-category',
        requiresAuth: true,
        permission: 'dashboard:category',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN', 'ROLE_EDITOR'],
      }
    },
    {
      path: '/dashboard/tag',
      name: 'dashboard-tag',
      component: App,
      meta: {
        page: 'dashboard-tag',
        requiresAuth: true,
        permission: 'dashboard:tag',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN', 'ROLE_EDITOR'],
      }
    },
    {
      path: '/dashboard/comment',
      name: 'dashboard-comment',
      component: App,
      meta: {
        page: 'dashboard-comment',
        requiresAuth: true,
        permission: 'dashboard:comment',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN', 'ROLE_EDITOR'],
      }
    },
    {
      path: '/dashboard/media',
      name: 'dashboard-media',
      component: App,
      meta: {
        page: 'dashboard-media',
        requiresAuth: true,
        permission: 'dashboard:media',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/dashboard/sensitive-words',
      name: 'dashboard-sensitive-words',
      component: App,
      meta: {
        page: 'dashboard-sensitive-words',
        requiresAuth: true,
        permission: 'dashboard:sensitive',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/dashboard/knowledge',
      name: 'dashboard-knowledge',
      component: App,
      meta: {
        page: 'dashboard-knowledge',
        requiresAuth: true,
        permission: 'dashboard:knowledge',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/dashboard/ai-quota',
      name: 'dashboard-ai-quota',
      component: App,
      meta: {
        page: 'dashboard-ai-quota',
        requiresAuth: true,
        permission: 'dashboard:ai-quota',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/system/user',
      name: 'system-user',
      component: App,
      meta: {
        page: 'system-user',
        requiresAuth: true,
        permission: 'system:user',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/system/role',
      name: 'system-role',
      component: App,
      meta: {
        page: 'system-role',
        requiresAuth: true,
        permission: 'system:role',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/system/permission',
      name: 'system-permission',
      component: App,
      meta: {
        page: 'system-permission',
        requiresAuth: true,
        permission: 'system:permission',
        roles: ['ROLE_SUPER_ADMIN', 'ROLE_ADMIN'],
      }
    },
    {
      path: '/publish',
      name: 'publish',
      component: App,
      meta: { page: 'publish', requiresAuth: true, permission: 'dashboard:article:add' }
    },
    {
      path: '/publish/:articleId',
      name: 'publish-edit',
      component: App,
      meta: { page: 'publish', requiresAuth: true, permission: 'dashboard:article:edit' }
    },
    {
      path: '/notes/:articleSlug',
      name: 'post-detail',
      component: App,
      meta: { page: 'post-detail' }
    },
    {
      path: '/post/:articleSlug',
      redirect: (to) => `/notes/${to.params.articleSlug}`
    },
    {
      path: '/notes/post/:articleSlug',
      redirect: (to) => `/notes/${to.params.articleSlug}`
    },
    {
      path: '/blog/post/:articleSlug',
      redirect: (to) => `/notes/${to.params.articleSlug}`
    },
    {
      path: '/quant-lab',
      name: 'quant-lab',
      component: App,
      meta: { page: 'quant-lab' }
    },
    {
      path: '/tools',
      name: 'tools',
      component: App,
      meta: { page: 'tools' }
    },
    {
      path: '/tools/:toolSlug',
      name: 'tool-detail',
      component: App,
      meta: { page: 'tool-detail' }
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: App,
      meta: { page: 'privacy' }
    },
    {
      path: '/terms',
      name: 'terms',
      component: App,
      meta: { page: 'terms' }
    },
    {
      path: '/refund',
      name: 'refund',
      component: App,
      meta: { page: 'refund' }
    },
    {
      path: '/trip',
      name: 'trip',
      component: App,
      meta: { page: 'trip' }
    },
    {
      path: '/trip/s/:shareId',
      name: 'trip-share',
      component: App,
      meta: { page: 'trip' }
    },
    {
      path: '/trip/guides/:guideSlug',
      name: 'trip-guide',
      component: App,
      meta: { page: 'trip-guide' }
    },
    {
      path: '/kitchen',
      name: 'kitchen',
      component: App,
      meta: { page: 'kitchen' }
    },
    {
      path: '/shred',
      name: 'shred',
      component: App,
      meta: { page: 'shred' }
    },
    {
      path: '/relax',
      redirect: '/shred'
    },
    {
      path: '/assessment',
      redirect: '/trip'
    },
    {
      path: '/assessment/:pathMatch(.*)*',
      redirect: '/trip'
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: App,
      meta: { page: 'not-found' }
    }
  ]
})

router.beforeEach((to, _from, next) => {
  const requiresAuth = to.meta?.requiresAuth
  const requiredRole = to.meta?.role as string | string[] | undefined
  const requiredRoles = to.meta?.roles as string[] | undefined
  const requiredPermission = to.meta?.permission as string | string[] | undefined

  if (requiresAuth && !hasAuthToken()) {
    window.dispatchEvent(new CustomEvent('auth:need-login', { detail: { message: 'Please sign in to access this page.' } }))
    return next({ path: '/' })
  }

  if (requiredRole || requiredRoles || requiredPermission) {
    const roleMatched =
      (requiredRole ? hasRole(requiredRole) : false) ||
      (requiredRoles ? hasRole(requiredRoles) : false)
    const permMatched = requiredPermission ? hasPermission(requiredPermission) : false

    // 如果路由同时配置了角色和权限（如后台路由），满足对应细粒度权限或具备对应角色即可放行
    if (requiredPermission && (requiredRole || requiredRoles)) {
      if (!permMatched && !roleMatched) {
        return next({ path: '/' })
      }
    } else if (requiredPermission && !permMatched) {
      return next({ path: '/' })
    } else if ((requiredRole || requiredRoles) && !roleMatched) {
      return next({ path: '/' })
    }
  }

  next()
})

export default router