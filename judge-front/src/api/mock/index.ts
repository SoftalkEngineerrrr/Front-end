/**
 * 开发期 Mock 后端入口（与 §6.1 接口契约一致）。
 *
 * 拆分为 data / judge / handlers(-student/-teacher/-admin) / helpers，
 * 保持与旧 mock.ts 相同的 handleMock 导出签名。
 */
import { tickValidation } from './data'
import { routeMockRequest } from './handlers'
import { MockError, sleep, type MockRequest } from './helpers'
import { ensureSeededSubmissions } from './judge'

ensureSeededSubmissions()

export async function handleMock(
  req: MockRequest
): Promise<{ status: number; body: unknown; retryAfterMs?: number }> {
  await sleep(120 + Math.random() * 180)
  tickValidation()

  const seg = req.path.split('/').filter(Boolean)

  try {
    const result = routeMockRequest(req.method, seg, req.query, req.body, req.headers)
    return { status: 200, body: result }
  } catch (e) {
    if (e instanceof MockError) {
      return {
        status: e.status,
        body: { code: e.code, message: e.message, requestId: req.requestId },
        retryAfterMs: e.retryAfterMs
      }
    }
    return {
      status: 500,
      body: { code: 'INTERNAL', message: (e as Error).message, requestId: req.requestId }
    }
  }
}
