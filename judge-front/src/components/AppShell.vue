<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ROLE_HOME } from '@/router'
import { USE_MOCK } from '@/api/http'
import type { Role } from '@/api/types'

defineProps<{ flush?: boolean }>()

interface NavItem {
  label: string
  to: string
  roles: Role[]
  group: 'main' | 'manage'
}

const navItems: NavItem[] = [
  { label: '题库', to: '/problems', roles: ['STUDENT', 'TEACHER', 'ADMIN'], group: 'main' },
  { label: '考试', to: '/exams', roles: ['STUDENT', 'TEACHER', 'ADMIN'], group: 'main' },
  { label: '提交记录', to: '/submissions', roles: ['STUDENT', 'TEACHER', 'ADMIN'], group: 'main' },
  { label: '题库管理', to: '/teacher/problems', roles: ['TEACHER', 'ADMIN'], group: 'manage' },
  { label: '试卷', to: '/teacher/papers', roles: ['TEACHER', 'ADMIN'], group: 'manage' },
  { label: '考试管理', to: '/teacher/exams', roles: ['TEACHER', 'ADMIN'], group: 'manage' },
  { label: '评测运维', to: '/admin/tasks', roles: ['ADMIN', 'TEACHER'], group: 'manage' },
  { label: '账户', to: '/admin/users', roles: ['ADMIN'], group: 'manage' }
]

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const menuOpen = ref(false)

const mainNav = computed(() =>
  auth.role ? navItems.filter((item) => item.group === 'main' && item.roles.includes(auth.role as Role)) : []
)

const manageNav = computed(() =>
  auth.role ? navItems.filter((item) => item.group === 'manage' && item.roles.includes(auth.role as Role)) : []
)

const roleLabel = computed(() => {
  switch (auth.role) {
    case 'STUDENT':
      return '学生'
    case 'TEACHER':
      return '教师'
    case 'ADMIN':
      return '管理员'
    default:
      return ''
  }
})

const avatarClass = computed(() => {
  if (auth.role === 'ADMIN') return 'user__avatar--admin'
  if (auth.role === 'TEACHER') return 'user__avatar--teacher'
  return 'user__avatar--student'
})

const isActive = (to: string) => route.path === to || route.path.startsWith(`${to}/`)

async function onLogout() {
  menuOpen.value = false
  await auth.logout()
  await router.push({ name: 'login' })
}

function goHome() {
  if (!auth.role) return
  router.push(ROLE_HOME[auth.role as Role] ?? '/problems')
}
</script>

<template>
  <div class="shell">
    <header class="shell__nav">
      <div class="shell__nav-inner" :class="{ 'shell__nav-inner--flush': flush }">
        <button class="brand" type="button" @click="goHome">
          <span class="brand__badge" aria-hidden="true">OJ</span>
          <span class="brand__name">在线编程评测</span>
        </button>

        <nav class="nav" aria-label="主导航">
          <RouterLink
            v-for="item in mainNav"
            :key="item.to"
            :to="item.to"
            class="nav__link"
            :class="{ 'nav__link--active': isActive(item.to) }"
          >
            {{ item.label }}
          </RouterLink>

          <span v-if="manageNav.length > 0" class="nav__sep" aria-hidden="true" />

          <RouterLink
            v-for="item in manageNav"
            :key="item.to"
            :to="item.to"
            class="nav__link"
            :class="{ 'nav__link--active': isActive(item.to) }"
          >
            {{ item.label }}
          </RouterLink>
        </nav>

        <div class="shell__right">
          <span v-if="USE_MOCK" class="mock-tag" title="当前为内置 Mock 数据，未连接后端">
            MOCK
          </span>

          <div class="user">
            <button class="user__btn" type="button" @click="menuOpen = !menuOpen">
              <span class="user__avatar" :class="avatarClass" aria-hidden="true">
                {{ auth.displayName.slice(0, 1) || '?' }}
              </span>
              <span class="user__name">{{ auth.displayName }}</span>
              <span class="user__role">{{ roleLabel }}</span>
              <span class="user__caret" aria-hidden="true">▾</span>
            </button>

            <div v-if="menuOpen" class="user__menu" @mouseleave="menuOpen = false">
              <div class="user__menu-head">
                <strong>{{ auth.displayName }}</strong>
                <span class="muted small mono">{{ auth.user?.username }} · {{ roleLabel }}</span>
              </div>
              <RouterLink v-if="auth.role === 'STUDENT'" to="/submissions" class="user__menu-item" @click="menuOpen = false">
                我的提交记录
              </RouterLink>
              <RouterLink v-else to="/teacher/problems" class="user__menu-item" @click="menuOpen = false">
                进入教学管理
              </RouterLink>
              <button class="user__menu-item user__menu-item--danger" type="button" @click="onLogout">
                退出登录
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <main class="shell__main" :class="{ 'shell__main--flush': flush }">
      <slot />
    </main>

    <footer v-if="!flush" class="shell__foot">
      <div class="shell__foot-inner">
        <span>在线编程评测与考试平台</span>
        <span class="foot-sep">·</span>
        <span class="mono">C++17 / C11 / Python 3 / Java 17</span>
        <span class="foot-sep">·</span>
        <span>服务端时间裁决 · 隔离沙箱评测</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

.shell__nav {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--surface);
  border-top: 2px solid var(--accent);
  border-bottom: 1px solid var(--border);
  box-shadow: 0 1px 2px rgba(24, 25, 28, 0.03);
}

.shell__nav-inner {
  max-width: var(--page-max);
  margin: 0 auto;
  height: calc(var(--nav-h) - 2px);
  padding: 0 20px;
  display: flex;
  align-items: center;
  gap: 18px;
}

.shell__nav-inner--flush {
  max-width: none;
  padding: 0 14px;
}

.shell__main {
  flex: 1 1 auto;
  min-height: 0;
}

.shell__main--flush {
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--nav-h));
  min-height: 520px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  flex: none;
}

.brand__badge {
  display: inline-grid;
  place-items: center;
  height: 24px;
  padding: 0 7px;
  border-radius: 4px;
  background: var(--accent);
  color: #fff;
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.brand__name {
  font-size: 14.5px;
  font-weight: 700;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.nav {
  display: flex;
  align-items: stretch;
  height: 100%;
  gap: 2px;
  overflow-x: auto;
  flex: 1 1 auto;
  scrollbar-width: none;
}

.nav::-webkit-scrollbar {
  display: none;
}

.nav__sep {
  align-self: center;
  width: 1px;
  height: 16px;
  background: var(--border);
  margin: 0 6px;
  flex: none;
}

.nav__link {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 0 11px;
  color: var(--ink-soft);
  font-size: 13.5px;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
  transition: color 0.12s ease;
}

.nav__link:hover {
  color: var(--brand);
  text-decoration: none;
}

.nav__link--active {
  color: var(--brand);
  font-weight: 600;
}

.nav__link--active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  background: var(--brand);
  border-radius: 2px 2px 0 0;
}

.shell__right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.mock-tag {
  padding: 2px 6px;
  border-radius: 3px;
  background: var(--ce-soft);
  border: 1px solid #f5d896;
  color: #9e6200;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.user {
  position: relative;
}

.user__btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 3px 8px 3px 4px;
  background: none;
  border: 1px solid transparent;
  border-radius: var(--radius);
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease;
}

.user__btn:hover {
  border-color: var(--border);
  background: var(--bg);
}

.user__avatar {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  font-size: 12px;
  font-weight: 700;
  flex: none;
}

.user__avatar--student {
  background: var(--brand-soft);
  color: var(--brand-strong);
  border: 1px solid var(--brand-line);
}

.user__avatar--teacher {
  background: var(--accent-soft);
  color: var(--accent-strong);
  border: 1px solid var(--accent-line);
}

.user__avatar--admin {
  background: var(--ink);
  color: #fff;
  border: 1px solid var(--ink);
}

.user__name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.user__role {
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--bg-subtle);
  color: var(--ink-muted);
  font-size: 11px;
}

.user__caret {
  font-size: 10px;
  color: var(--ink-faint);
}

.user__menu {
  position: absolute;
  right: 0;
  top: calc(100% + 6px);
  width: 192px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow-lg);
  padding: 5px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 50;
}

.user__menu-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 9px 9px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 3px;
}

.user__menu-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 6px 9px;
  border: none;
  background: none;
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  color: var(--ink-soft);
  cursor: pointer;
  text-decoration: none;
}

.user__menu-item:hover {
  background: var(--bg);
  color: var(--brand);
  text-decoration: none;
}

.user__menu-item--danger {
  color: var(--wa);
}

.user__menu-item--danger:hover {
  background: var(--wa-soft);
  color: var(--wa);
}

.shell__foot {
  border-top: 1px solid var(--border);
  background: var(--surface);
}

.shell__foot-inner {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: 12px 20px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-faint);
}

.foot-sep {
  color: var(--border-strong);
}

@media (max-width: 900px) {
  .brand__name,
  .user__name,
  .user__role {
    display: none;
  }
  .shell__nav-inner {
    gap: 10px;
    padding: 0 12px;
  }
}
</style>
