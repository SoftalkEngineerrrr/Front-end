<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { describeError, USE_MOCK } from '@/api/http'
import { ROLE_HOME } from '@/router'
import type { Role } from '@/api/types'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

const username = ref('')
const password = ref('')
const error = ref('')
const usernameError = ref('')

const demoAccounts: { label: string; username: string; role: string }[] = [
  { label: '学生', username: 'student', role: '刷题 · 考试' },
  { label: '教师', username: 'teacher', role: '出题 · 组卷' },
  { label: '管理员', username: 'admin', role: '账户 · 运维' }
]

const compilers = [
  { lang: 'C++17', cmd: 'g++ -O2 -std=c++17', note: '推荐，含标准库' },
  { lang: 'C11', cmd: 'gcc -O2 -std=c11 -lm', note: '标准 C 环境' },
  { lang: 'Python 3', cmd: 'python3 -I', note: '隔离模式执行' },
  { lang: 'Java 17', cmd: 'javac / java -Xmx', note: '主类名需为 Main' }
]

const canSubmit = computed(() => username.value.trim().length > 0 && password.value.length > 0)

function fill(account: string) {
  username.value = account
  password.value = 'demo1234'
  error.value = ''
}

function resolveSafeRedirect(raw: unknown, role: Role): string {
  const fallback = ROLE_HOME[role] ?? '/problems'
  if (typeof raw !== 'string') return fallback
  const target = raw.trim()
  if (!target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\') || target.startsWith('/login')) {
    return fallback
  }
  const resolved = router.resolve(target)
  if (!resolved.matched.length || resolved.name === 'not-found' || resolved.name === 'forbidden') {
    return fallback
  }
  const required = resolved.meta.roles
  if (required && !required.includes(role)) {
    return fallback
  }
  return resolved.fullPath
}

async function onSubmit() {
  error.value = ''
  usernameError.value = ''
  if (!username.value.trim()) {
    usernameError.value = '请输入登录名'
    return
  }
  try {
    await auth.login(username.value.trim(), password.value)
    const currentRole = (auth.role as Role) ?? 'STUDENT'
    await router.replace(resolveSafeRedirect(route.query.redirect, currentRole))
  } catch (e) {
    error.value = describeError(e)
  }
}
</script>

<template>
  <div class="portal">
    <header class="portal__bar">
      <div class="portal__bar-inner">
        <div class="portal__brand">
          <span class="portal__logo"><span class="portal__se">SE</span>OJ</span>
          <span class="portal__sub">在线编程评测与考试平台</span>
        </div>
        <span class="small muted mono">{{ USE_MOCK ? 'Mock 模式' : '在线评测环境' }}</span>
      </div>
    </header>

    <main class="portal__main">
      <section class="portal__info">
        <h2 class="sec-title">评测环境与编译器</h2>
        <div class="table-wrap">
          <table class="table table--qoj table--compact">
            <thead>
              <tr>
                <th class="col-w-96">语言</th>
                <th>编译 / 运行命令</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in compilers" :key="item.lang">
                <td class="strong">{{ item.lang }}</td>
                <td class="mono small">{{ item.cmd }}</td>
                <td class="small muted">{{ item.note }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2 class="sec-title mt-24">使用说明</h2>
        <ul class="notice-list">
          <li>系统仅限校内课程使用，账号由管理员统一分配，不开放公开注册。</li>
          <li>源码上限 64 KB；提交进入异步队列后在隔离沙箱中编译与运行，支持 AC / WA / CE / TLE / MLE / RE / OLE 判定。</li>
          <li>考试开考与截止一律以服务端时间为准；考试期间按 VERDICT_ONLY 策略仅反馈最终判定，不泄露隐藏测试点。</li>
        </ul>
      </section>

      <section class="portal__login">
        <div class="login-box">
          <div class="login-box__head">
            <h2>账号登录</h2>
          </div>

          <form class="stack" @submit.prevent="onSubmit">
            <label class="field">
              <span class="field__label">登录名</span>
              <input
                v-model="username"
                class="input"
                name="username"
                autocomplete="username"
                placeholder="学号 / 工号 / 用户名"
                :aria-invalid="Boolean(usernameError)"
              />
              <span v-if="usernameError" class="field__error">{{ usernameError }}</span>
            </label>

            <label class="field">
              <span class="field__label">密码</span>
              <input
                v-model="password"
                class="input"
                name="password"
                type="password"
                autocomplete="current-password"
                placeholder="请输入密码"
              />
            </label>

            <div v-if="error" class="alert alert--danger" role="alert">
              <span class="alert__icon">!</span>
              <span>{{ error }}</span>
            </div>

            <button class="btn btn--primary btn--lg btn--block" type="submit" :disabled="!canSubmit || auth.pending">
              <span v-if="auth.pending" class="spinner" aria-hidden="true" />
              {{ auth.pending ? '正在登录…' : '登录' }}
            </button>
          </form>

          <div v-if="USE_MOCK" class="login-box__demo">
            <span class="small muted">快捷填充（Mock 密码 <code>demo1234</code>）</span>
            <div class="demo-grid">
              <button
                v-for="item in demoAccounts"
                :key="item.username"
                type="button"
                class="demo-chip"
                @click="fill(item.username)"
              >
                <strong>{{ item.label }}</strong>
                <span class="mono">{{ item.username }}</span>
              </button>
            </div>
          </div>

          <p class="small faint">
            登录失败不区分账户不存在与密码错误；忘记密码请联系管理员。
          </p>
        </div>
      </section>
    </main>

    <footer class="portal__foot">
      <span>SEOJ · 在线编程评测与考试平台</span>
    </footer>
  </div>
</template>

<style scoped>
.portal {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.portal__bar {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
}

.portal__bar-inner {
  max-width: 1020px;
  margin: 0 auto;
  height: 52px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.portal__brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.portal__logo {
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.03em;
}

.portal__se {
  color: var(--brand);
}

.portal__sub {
  font-size: 13.5px;
  color: var(--ink-muted);
}

.portal__main {
  flex: 1 1 auto;
  width: 100%;
  max-width: 1020px;
  margin: 0 auto;
  padding: 40px 20px 56px;
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) 348px;
  gap: 32px;
  align-items: start;
}

.sec-title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 10px;
}

.notice-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 13px;
  color: var(--ink-soft);
  line-height: 1.65;
}

.login-box {
  border: 1px solid var(--border-table);
  border-radius: var(--radius);
  padding: 20px;
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login-box__head {
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
}

.login-box__head h2 {
  font-size: 15.5px;
}

.login-box__demo {
  border-top: 1px solid var(--border);
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.demo-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.demo-chip {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  text-align: left;
  transition: background 0.1s ease, border-color 0.1s ease;
}

.demo-chip:hover {
  background: var(--bg-subtle);
  border-color: var(--border-strong);
}

.demo-chip strong {
  font-size: 12px;
  color: var(--ink);
}

.demo-chip span {
  font-size: 11.5px;
  color: var(--link);
}

.portal__foot {
  border-top: 1px solid var(--border);
  background: var(--surface-sunken);
  padding: 12px 20px;
  text-align: center;
  font-size: 12px;
  color: var(--ink-faint);
}

@media (max-width: 840px) {
  .portal__main {
    grid-template-columns: minmax(0, 1fr);
    padding: 20px 14px 36px;
  }
  .portal__login {
    order: -1;
  }
}
</style>
