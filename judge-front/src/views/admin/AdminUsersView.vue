<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { adminApi } from '@/api/client'
import { describeError } from '@/api/http'
import ListState from '@/components/ListState.vue'
import PagerBar from '@/components/PagerBar.vue'
import StateTag from '@/components/StateTag.vue'
import { usePagedList } from '@/composables/usePagedList'
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_BYTES, type Role, type UserSummary } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { utf8ByteLength } from '@/utils/format'
import { toast } from '@/stores/toast'

const auth = useAuthStore()
const showForm = ref(false)
const creating = ref(false)
const pendingId = ref<string | null>(null)

const form = ref({
  username: '',
  displayName: '',
  role: 'STUDENT' as Role,
  initialPassword: ''
})

const roleLabel: Record<Role, string> = { STUDENT: '学生', TEACHER: '教师', ADMIN: '管理员' }

const { page, size, total, rows: users, loading, error, load, setPage } = usePagedList<UserSummary>(
  (p, s) => adminApi.users({ page: p, size: s }),
  { size: 50 }
)

onMounted(() => void load())

async function createUser() {
  const trimmedUser = form.value.username.trim()
  if (trimmedUser.length < 3 || trimmedUser.length > 64) {
    toast.warn('登录名需为 3–64 个字符')
    return
  }
  const pwd = form.value.initialPassword
  if (pwd.length < MIN_PASSWORD_LENGTH || utf8ByteLength(pwd) > MAX_PASSWORD_BYTES) {
    toast.warn(`初始密码需为 ${MIN_PASSWORD_LENGTH}–${MAX_PASSWORD_BYTES} 字节`)
    return
  }
  creating.value = true
  try {
    const created = await adminApi.createUser({
      username: trimmedUser,
      displayName: form.value.displayName.trim() || trimmedUser,
      role: form.value.role,
      initialPassword: pwd
    })
    toast.success('账户已创建', `${created.displayName}（${roleLabel[created.role]}）`)
    form.value.username = ''
    form.value.displayName = ''
    form.value.initialPassword = ''
    showForm.value = false
    await load()
  } catch (e) {
    toast.error('创建失败', describeError(e))
  } finally {
    creating.value = false
  }
}

async function toggleStatus(user: UserSummary) {
  if (user.id === auth.user?.id && user.status === 'ACTIVE') {
    toast.warn('不能停用当前登录的管理员账户')
    return
  }
  const next = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
  if (next === 'DISABLED' && !window.confirm(`停用 ${user.displayName}？停用会立即撤销其全部会话。`)) return
  pendingId.value = user.id
  try {
    await adminApi.setUserStatus(user.id, next)
    toast.success(next === 'DISABLED' ? '账户已停用' : '账户已启用', '操作已写入审计日志')
    await load()
  } catch (e) {
    toast.error('操作失败', describeError(e))
  } finally {
    pendingId.value = null
  }
}
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div class="page-head__main">
        <h1>账户管理</h1>
        <p class="page-head__sub">
          账户由管理员创建，本期不开放公开注册。停用账户会撤销其全部会话；历史提交与考试记录永久保留。
        </p>
      </div>
      <div class="btn-row">
        <button class="btn btn--sm" type="button" :disabled="loading" @click="load()">刷新</button>
        <button class="btn btn--primary" type="button" @click="showForm = !showForm">
          {{ showForm ? '收起' : '创建账户' }}
        </button>
      </div>
    </header>

    <div v-if="showForm" class="card mb-16">
      <div class="card__head">
        <span class="card__title">创建账户</span>
        <span class="small muted">登录名归一化后唯一；密码只存哈希</span>
      </div>
      <div class="card__body">
        <div class="form-grid">
          <label class="field">
            <span class="field__label">登录名</span>
            <input v-model="form.username" class="input" placeholder="3—64 个字符" />
          </label>
          <label class="field">
            <span class="field__label">显示名</span>
            <input v-model="form.displayName" class="input" placeholder="例如：张同学" />
          </label>
          <label class="field">
            <span class="field__label">主角色</span>
            <select v-model="form.role" class="select">
              <option value="STUDENT">学生</option>
              <option value="TEACHER">教师</option>
              <option value="ADMIN">管理员</option>
            </select>
            <span class="field__hint">每个账户只有一个主角色</span>
          </label>
          <label class="field">
            <span class="field__label">初始密码</span>
            <input
              v-model="form.initialPassword"
              class="input"
              type="password"
              autocomplete="new-password"
              placeholder="至少 8 位高强度密码"
            />
            <span class="field__hint">至少 8 字符（不超过 72 字节），请设置非默认强密码并线下通知</span>
          </label>
        </div>
        <div class="btn-row mt-16">
          <button class="btn btn--primary" type="button" :disabled="creating" @click="createUser">
            <span v-if="creating" class="spinner" aria-hidden="true" />
            创建
          </button>
          <button class="btn" type="button" @click="showForm = false">取消</button>
        </div>
      </div>
    </div>

    <ListState
      :loading="loading"
      :error="error"
      :empty="users.length === 0"
      error-title="账户列表加载失败"
      empty-title="还没有账户"
      empty-hint="创建初始管理员与测试账户后再开始发布题目。"
      @retry="load()"
    >
      <div class="table-wrap">
        <table class="table table--qoj">
          <thead>
            <tr>
              <th class="col-w-84 text-center">#</th>
              <th>姓名 / 登录名</th>
              <th class="col-w-96 text-center">角色</th>
              <th class="col-w-96 text-center">状态</th>
              <th class="col-w-110 text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.id">
              <td class="mono small muted nowrap text-center">#{{ user.id }}</td>
              <td>
                <div class="row gap-8">
                  <strong>{{ user.displayName }}</strong>
                  <span class="mono small faint">{{ user.username }}</span>
                </div>
              </td>
              <td class="text-center">
                <StateTag kind="role" :value="user.role" />
              </td>
              <td class="text-center">
                <StateTag kind="account" :value="user.status" />
              </td>
              <td class="text-center">
                <button
                  class="btn btn--sm"
                  :class="{ 'btn--danger': user.status === 'ACTIVE' }"
                  type="button"
                  :disabled="pendingId === user.id || (user.id === auth.user?.id && user.status === 'ACTIVE')"
                  :title="user.id === auth.user?.id ? '当前登录账户不允许停用自身' : ''"
                  @click="toggleStatus(user)"
                >
                  {{ user.status === 'ACTIVE' ? '停用' : '启用' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PagerBar :page="page" :size="size" :total="total" :disabled="loading" @change="setPage" />
    </ListState>
  </div>
</template>
