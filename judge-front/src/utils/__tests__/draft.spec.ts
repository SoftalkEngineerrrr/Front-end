import { beforeEach, describe, expect, it } from 'vitest'
import { clearAllDrafts, clearDraft, readDraft, writeDraft } from '../draft'

describe('draft storage utils', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('writes and reads drafts isolated by user, context, and version', () => {
    writeDraft('u1', 'practice', 'v1', 'int main() {}', 'CPP17')
    writeDraft('u1', 'exam-3001', 'v1', 'print(1)', 'PY3')
    writeDraft('u2', 'practice', 'v1', 'class Main {}', 'JAVA17')

    const d1 = readDraft('u1', 'practice', 'v1')
    expect(d1?.sourceCode).toBe('int main() {}')
    expect(d1?.language).toBe('CPP17')
    expect(typeof d1?.updatedAt).toBe('number')

    expect(readDraft('u1', 'exam-3001', 'v1')?.sourceCode).toBe('print(1)')
    expect(readDraft('u2', 'practice', 'v1')?.sourceCode).toBe('class Main {}')
  })

  it('returns null on missing or malformed draft payload', () => {
    expect(readDraft('u1', 'practice', 'missing')).toBeNull()
    localStorage.setItem('judge.draft.u1.practice.corrupt', '{not-json')
    expect(readDraft('u1', 'practice', 'corrupt')).toBeNull()
    localStorage.setItem('judge.draft.u1.practice.wrong', JSON.stringify({ updatedAt: 1 }))
    expect(readDraft('u1', 'practice', 'wrong')).toBeNull()
  })

  it('clears a single draft without touching others', () => {
    writeDraft('u1', 'practice', 'v1', 'a')
    writeDraft('u1', 'practice', 'v2', 'b')
    clearDraft('u1', 'practice', 'v1')

    expect(readDraft('u1', 'practice', 'v1')).toBeNull()
    expect(readDraft('u1', 'practice', 'v2')?.sourceCode).toBe('b')
  })

  it('clears all drafts for one user without affecting other users or unrelated keys', () => {
    localStorage.setItem('other.key', 'keep')
    writeDraft('u1', 'practice', 'v1', 'a')
    writeDraft('u1', 'exam-1', 'v2', 'b')
    writeDraft('u2', 'practice', 'v1', 'c')

    clearAllDrafts('u1')

    expect(readDraft('u1', 'practice', 'v1')).toBeNull()
    expect(readDraft('u1', 'exam-1', 'v2')).toBeNull()
    expect(readDraft('u2', 'practice', 'v1')?.sourceCode).toBe('c')
    expect(localStorage.getItem('other.key')).toBe('keep')
  })
})
