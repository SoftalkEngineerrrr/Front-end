import { handleAdminRoute } from './handlers-admin'
import { handleStudentRoute } from './handlers-student'
import { handleTeacherRoute } from './handlers-teacher'
import { MockError } from './helpers'

export function routeMockRequest(
  method: string,
  seg: string[],
  query: URLSearchParams,
  body: unknown,
  headers: Record<string, string>
): unknown {
  const student = handleStudentRoute(method, seg, query, body, headers)
  if (student.handled) return student.value

  const teacher = handleTeacherRoute(method, seg, query, body)
  if (teacher.handled) return teacher.value

  const admin = handleAdminRoute(method, seg, query, body, headers)
  if (admin.handled) return admin.value

  throw new MockError(404, 'NO_ROUTE', `Mock 未实现该接口：${method} ${seg.join('/')}`)
}
