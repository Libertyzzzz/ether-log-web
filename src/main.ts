import { createApp } from 'vue'
import { createHead } from '@unhead/vue/client'
import './style.css'
import './app.css'
import Root from './Root.vue'
import router from './router'
import { setupPermissionDirectives } from './directives/permission'
import { initSplashClient } from './utils/splash'

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      registrations.forEach((registration) => {
        void registration.unregister()
      })
    })
    .catch(() => {})
  if ('caches' in window) {
    caches
      .keys()
      .then((keys) => {
        keys
          .filter((key) => key.startsWith('workbox-'))
          .forEach((key) => {
            void caches.delete(key)
          })
      })
      .catch(() => {})
  }
}

const app = createApp(Root)
const head = createHead()

setupPermissionDirectives(app)
app.use(router)
app.use(head)
app.mount('#app')
initSplashClient()

