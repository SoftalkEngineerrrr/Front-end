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
  { lang: 'C++17', cmd: 'g++ -O2 -std=c++17', note: '默认推荐，含标准库' },
  { lang: 'C11', cmd: 'gcc -O2 -std=c11 -lm', note: '标准 C 语言环境' },
  { lang: 'Python 3', cmd: 'python3 -I', note: '隔离模式执行' },
  { lang: 'Java 17', cmd: 'javac / java -Xmx', note: '主类名需为 Main' }
]

const canSubmit = computed(() => username.value.trim().length > 0 && password.value.length > 0)

function fill(account: string) {
  username.value = account
  password.value = 'demo1234'
  error.value = ''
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
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
    const fallback = ROLE_HOME[(auth.role as Role) ?? 'STUDENT'] ?? '/problems'
    await router.replace(redirect || fallback)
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
          <span class="portal__badge">OJ</span>
          <strong>在线编程评测与考试平台</strong>
        </div>
        <div class="portal__bar-meta">
          <span v-if="USE_MOCK" class="badge badge--ce mono">MOCK 演示模式</span>
          <span v-else class="badge badge--brand mono">LIVE 评测环境</span>
        </div>
      </div>
    </header>

    <main class="portal__main">
      <section class="portal__info">
        <div class="card">
          <div class="card__head">
            <span class="card__title">
              <span class="title-bar" aria-hidden="true" />
              评测环境与编译器说明
            </span>
            <span class="small muted mono">Sandbox Isolated</span>
          </div>
          <div class="table-wrap">
            <table class="table table--compact">
              <thead>
                <tr>
                  <th style="width: 96px">语言</th>
                  <th>编译 / 运行命令</th>
                  <th>说明</th>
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
        </div>

        <div class="card mt-12">
          <div class="card__head">
            <span class="card__title">
              <span class="title-bar title-bar--pink" aria-hidden="true" />
              使用与考试规则
            </span>
          </div>
          <div class="card__body">
            <ul class="notice-list">
              <li>
                <span class="notice-tag">账号</span>
                <span>系统仅限校内课程使用，账号由管理员统一开通，不开放公开注册。</span>
              </li>
              <li>
                <span class="notice-tag">评测</span>
                <span>源码上限 64 KB；提交进入异步队列后在隔离环境中编译与运行，支持 AC / WA / CE / TLE / MLE / RE / OLE 判定。</span>
              </li>
              <li>
                <span class="notice-tag">考试</span>
                <span>开考与截止一律以服务端时间为准；考试期间按 VERDICT_ONLY 策略反馈最终判定，不泄露隐藏测试点。</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section class="portal__login">
        <div class="login-box card">
          <div class="login-box__tabs">
            <span class="login-box__tab login-box__tab--active">密码登录</span>
            <span class="small faint">仅限已分配账户</span>
          </div>

          <form class="stack login-box__form" @submit.prevent="onSubmit">
            <label class="field">
              <span class="field__label">登录名</span>
              <input
                v-model="username"
                class="input"
                name="username"
                autocomplete="username"
                placeholder="请输入学号 / 工号 / 用户名"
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
              {{ auth.pending ? '正在验证…' : '登 录' }}
            </button>
          </form>

          <div v-if="USE_MOCK" class="login-box__demo">
            <div class="row row--between">
              <span class="small muted">快捷填充（Mock 密码 <code>demo1234</code>）</span>
            </div>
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
                <small>{{ item.role }}</small>
              </button>
            </div>
          </div>

          <p class="login-box__note small faint">
            登录失败不区分账户不存在与密码错误；如忘记密码请联系管理员重置。
          </p>
        </div>
      </section>
    </main>

    <footer class="portal__foot">
      <span>在线编程评测与考试平台 · 课程练习与机试系统</span>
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
  border-top: 2px solid var(--accent);
  border-bottom: 1px solid var(--border);
}

.portal__bar-inner {
  max-width: 1020px;
  margin: 0 auto;
  height: 54px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.portal__brand {
  display: flex;
  align-items: center;
  gap: 9px;
}

.portal__badge {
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
}

.portal__brand strong {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.portal__main {
  flex: 1 1 auto;
  width: 100%;
  max-width: 1020px;
  margin: 0 auto;
  padding: 36px 20px 48px;
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) 360px;
  gap: 20px;
  align-items: start;
}

.title-bar {
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: var(--brand);
  display: inline-block;
}

.title-bar--pink {
  background: var(--accent);
}

.notice-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.notice-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 12.5px;
  color: var(--ink-soft);
  line-height: 1.6;
}

.notice-tag {
  flex: none;
  padding: 1px 6px;
  margin-top: 2px;
  border-radius: 3px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 600;
}

.login-box {
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.login-box__tabs {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
}

.login-box__tab {
  position: relative;
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.login-box__tab--active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -11px;
  height: 2px;
  background: var(--brand);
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
  gap: 1px;
  padding: 7px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  text-align: left;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.demo-chip:hover {
  border-color: var(--brand);
  background: var(--brand-soft);
}

.demo-chip strong {
  font-size: 12px;
  color: var(--ink);
}

.demo-chip span {
  font-size: 11.5px;
  color: var(--brand-strong);
}

.demo-chip small {
  font-size: 10.5px;
  color: var(--ink-faint);
}

.login-box__note {
  line-height: 1.5;
}

.portal__foot {
  border-top: 1px solid var(--border);
  background: var(--surface);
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
