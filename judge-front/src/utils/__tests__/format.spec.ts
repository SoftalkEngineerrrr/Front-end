import { describe, expect, it } from 'vitest'
import {
  describeEnvironment,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatMbFromBytes,
  formatMemory,
  formatMs,
  formatRelative,
  formatScore,
  formatSpan,
  fromLocalInput,
  truncate,
  utf8ByteLength
} from '../format'

describe('format utils', () => {
  it('formats UTC ISO timestamps in Asia/Shanghai', () => {
    expect(formatDateTime('2026-05-01T00:00:00Z')).toBe('2026-05-01 08:00:00')
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime('not-a-date')).toBe('—')
  })

  it('formats countdown durations as mm:ss or hh:mm:ss', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(-5000)).toBe('00:00')
    expect(formatDuration(65_000)).toBe('01:05')
    expect(formatDuration(3661_000)).toBe('01:01:01')
  })

  it('formats exam span durations', () => {
    expect(formatSpan('2026-05-01T00:00:00Z', '2026-05-01T02:00:00Z')).toBe('2 小时')
    expect(formatSpan('2026-05-01T00:00:00Z', '2026-05-01T01:30:00Z')).toBe('1 小时 30 分')
    expect(formatSpan('2026-05-01T00:00:00Z', '2026-05-01T00:45:00Z')).toBe('45 分钟')
    expect(formatSpan('2026-05-01T02:00:00Z', '2026-05-01T01:00:00Z')).toBe('—')
  })

  it('formats bytes, ms, memory, and scores', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(65536)).toBe('64 KB')
    expect(formatBytes(1048576)).toBe('1 MB')
    expect(formatBytes(null)).toBe('—')

    expect(formatMs(120)).toBe('120 ms')
    expect(formatMs(1500)).toBe('1.5 s')
    expect(formatMs(null)).toBe('—')

    expect(formatMemory(262144)).toBe('256 MB')
    expect(formatMemory(null)).toBe('—')

    expect(formatMbFromBytes(1048576)).toBe('1 MB')

    expect(formatScore(100)).toBe('100')
    expect(formatScore(42.5)).toBe('42.50')
    expect(formatScore(null)).toBe('—')
  })

  it('computes UTF-8 byte length accurately for ASCII and CJK', () => {
    expect(utf8ByteLength('')).toBe(0)
    expect(utf8ByteLength('hello')).toBe(5)
    expect(utf8ByteLength('你好')).toBe(6)
  })

  it('truncates long strings and parses environment digest', () => {
    expect(truncate('short', 10)).toBe('short')
    expect(truncate('0123456789abcdef', 10)).toContain('已截断')

    const info = describeEnvironment('gcc:13.2|python:3.11|jdk:17@sha256:abc123')
    expect(info.label).toBe('GCC 13.2 · Python 3.11 · OpenJDK 17')
    expect(info.hash).toBe('sha256:abc123')
    expect(describeEnvironment(null).label).toBe('—')
  })

  it('formats relative time for past and future timestamps', () => {
    const past = new Date(Date.now() - 30_000).toISOString()
    expect(formatRelative(past)).toContain('秒前')
    const future = new Date(Date.now() + 120_000).toISOString()
    expect(formatRelative(future)).toContain('分钟后')
  })

  it('safely returns empty string for invalid datetime-local input', () => {
    expect(fromLocalInput('')).toBe('')
    expect(fromLocalInput('invalid-date')).toBe('')
    expect(fromLocalInput('2026-05-01T10:00')).toMatch(/Z$/)
  })
})
