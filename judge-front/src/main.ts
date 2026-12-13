import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { setUnauthorizedHandler } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'
import './styles/base.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

let redirectingLogin = false
setUnauthorizedHandler(() => {
  const auth = useAuthStore(pinia)
  const hadSession = auth.isAuthenticated
  auth.clearLocalSession()
  if (redirectingLogin || router.currentRoute.value.name === 'login') return
  redirectingLogin = true
  if (hadSession) {
    toast.warn('登录状态已失效', '请重新登录')
  }
  const currentPath = router.currentRoute.value.fullPath
  void router
    .replace({ name: 'login', query: currentPath && currentPath !== '/login' ? { redirect: currentPath } : undefined })
    .finally(() => {
      redirectingLogin = false
    })
})

app.mount('#app')
