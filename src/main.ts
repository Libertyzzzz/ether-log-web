import { createApp } from 'vue'
import { createHead } from '@unhead/vue/client'
import './style.css'
import './app.css'
import Root from './Root.vue'
import router from './router'
import { setupPermissionDirectives } from './directives/permission'
import { initSplashClient } from './utils/splash'

const app = createApp(Root)
const head = createHead()

setupPermissionDirectives(app)
app.use(router)
app.use(head)
app.mount('#app')
initSplashClient()

