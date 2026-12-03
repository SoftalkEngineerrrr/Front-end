import type { RunLimits } from '../types'
import { hash, iso, now } from './helpers'
import type { MockCase, MockProblem } from './data'

export const DEFAULT_LIMITS: RunLimits = {
  timeLimitMs: 1000,
  wallLimitMs: 3000,
  memoryLimitKb: 262144,
  outputLimitBytes: 1048576
}

export const DEFAULT_ENV_DIGEST = 'gcc:13.2|python:3.11|jdk:17@sha256:5f1c…a91'

const STATEMENT_AB = `## 题目描述

给定两个整数 $a$ 与 $b$，输出它们的和。

## 输入格式

一行两个整数 $a, b$，满足 $-10^9 \\le a, b \\le 10^9$。

## 输出格式

一行一个整数，表示 $a + b$。

## 数据范围

- 所有输入均为 64 位整数范围内；
- 答案可能超出 32 位整数，请使用 \`long long\`。

## 提示

本题只用于跑通评测链路：提交后请观察排队、编译、运行三个阶段的推进，以及最终判定。`

const STATEMENT_SUM = `## 题目描述

给定长度为 $n$ 的整数序列 $a_1 \\dots a_n$ 与 $q$ 次询问，每次询问区间 $[l, r]$ 的元素和。请使用前缀和在 $O(n + q)$ 内完成。

## 输入格式

第一行两个整数 $n, q$（$1 \\le n, q \\le 2 \\times 10^5$）。
第二行 $n$ 个整数。
接下来 $q$ 行，每行两个整数 $l, r$（$1 \\le l \\le r \\le n$）。

## 输出格式

对每次询问输出一行一个整数。

## 提示

直接对每次询问求和会超时，请预处理前缀和数组 \`pre[i] = pre[i-1] + a[i]\`。`

const STATEMENT_LIS = `## 题目描述

给定长度为 $n$ 的序列，求最长严格上升子序列（LIS）的长度。

## 输入格式

第一行一个整数 $n$（$1 \\le n \\le 10^5$），第二行 $n$ 个整数。

## 输出格式

输出最长严格上升子序列的长度。

## 提示

$O(n^2)$ 的朴素做法会超时，请使用维护最小末尾元素的 $O(n \\log n)$ 做法。`

const STATEMENT_EXAM = `## 题目描述

给定 $n$ 个整数，请输出其中的最大值。

## 输入格式

第一行一个整数 $n$（$1 \\le n \\le 10^5$），第二行 $n$ 个整数。

## 输出格式

输出最大值。

> 本题为考试题：题面与判定在考试开始前不可读，隐藏测试点内容不返回。`

export function makeCase(ordinal: number, isSample: boolean, input: string, expected: string): MockCase {
  return {
    id: `${ordinal}${Math.floor(Math.random() * 900 + 100)}`,
    ordinal,
    isSample,
    inputBytes: new TextEncoder().encode(input).length,
    expectedBytes: new TextEncoder().encode(expected).length,
    inputHash: hash(input),
    expectedHash: hash(expected),
    input,
    expected
  }
}

export function createInitialProblems(): MockProblem[] {
  return [
    {
      id: '1001',
      title: '两数之和',
      ownerId: '20',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      currentVersionId: '9001',
      updatedAt: now() - 86400000 * 3,
      versions: [
        {
          id: '9001',
          problemId: '1001',
          versionNo: 1,
          status: 'READY',
          revision: 4,
          statementMarkdown: STATEMENT_AB,
          difficulty: 'EASY',
          checkerType: 'TOKENS',
          limits: { ...DEFAULT_LIMITS },
          cases: [
            makeCase(1, true, '1 2\n', '3\n'),
            makeCase(2, true, '100 -50\n', '50\n'),
            makeCase(3, false, '1000000000 1000000000\n', '2000000000\n'),
            makeCase(4, false, '-1000000000 -1000000000\n', '-2000000000\n'),
            makeCase(5, false, '0 0\n', '0\n')
          ],
          contentHash: hash('1001:v1'),
          validationSubmissionId: '7001',
          validationNote: null,
          readyAt: iso(now() - 86400000 * 3),
          validatingSince: null
        },
        {
          id: '9002',
          problemId: '1001',
          versionNo: 2,
          status: 'DRAFT',
          revision: 1,
          statementMarkdown: STATEMENT_AB + '\n\n## 扩展\n\n新增 $a - b$ 的说明（草稿，未发布）。',
          difficulty: 'EASY',
          checkerType: 'TOKENS',
          limits: { ...DEFAULT_LIMITS },
          cases: [makeCase(1, true, '1 2\n', '3\n')],
          contentHash: null,
          validationSubmissionId: null,
          validationNote: null,
          readyAt: null,
          validatingSince: null
        }
      ]
    },
    {
      id: '1002',
      title: '区间求和',
      ownerId: '20',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      currentVersionId: '9011',
      updatedAt: now() - 86400000 * 2,
      versions: [
        {
          id: '9011',
          problemId: '1002',
          versionNo: 1,
          status: 'READY',
          revision: 2,
          statementMarkdown: STATEMENT_SUM,
          difficulty: 'MEDIUM',
          checkerType: 'TOKENS',
          limits: { ...DEFAULT_LIMITS, timeLimitMs: 1500, wallLimitMs: 4000 },
          cases: [
            makeCase(1, true, '5 3\n1 2 3 4 5\n1 5\n2 3\n4 4\n', '15\n5\n4\n'),
            makeCase(2, false, '3 1\n1 1 1\n1 3\n', '3\n'),
            makeCase(3, false, '1 1\n100\n1 1\n', '100\n')
          ],
          contentHash: hash('1002:v1'),
          validationSubmissionId: '7002',
          validationNote: null,
          readyAt: iso(now() - 86400000 * 2),
          validatingSince: null
        }
      ]
    },
    {
      id: '1003',
      title: '最长上升子序列',
      ownerId: '20',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      currentVersionId: '9021',
      updatedAt: now() - 86400000,
      versions: [
        {
          id: '9021',
          problemId: '1003',
          versionNo: 1,
          status: 'READY',
          revision: 3,
          statementMarkdown: STATEMENT_LIS,
          difficulty: 'HARD',
          checkerType: 'EXACT',
          limits: { ...DEFAULT_LIMITS, timeLimitMs: 2000, wallLimitMs: 5000 },
          cases: [
            makeCase(1, true, '6\n1 7 2 8 3 9\n', '4\n'),
            makeCase(2, false, '5\n5 4 3 2 1\n', '1\n')
          ],
          contentHash: hash('1003:v1'),
          validationSubmissionId: '7003',
          validationNote: null,
          readyAt: iso(now() - 86400000),
          validatingSince: null
        }
      ]
    },
    {
      id: '1004',
      title: '序列最大值（考试题）',
      ownerId: '20',
      visibility: 'PRIVATE',
      status: 'ACTIVE',
      currentVersionId: '9031',
      updatedAt: now() - 3600_000 * 5,
      versions: [
        {
          id: '9031',
          problemId: '1004',
          versionNo: 1,
          status: 'READY',
          revision: 5,
          statementMarkdown: STATEMENT_EXAM,
          difficulty: 'EASY',
          checkerType: 'TOKENS',
          limits: { ...DEFAULT_LIMITS },
          cases: [
            makeCase(1, true, '5\n3 9 2 7 4\n', '9\n'),
            makeCase(2, false, '1\n7\n', '7\n'),
            makeCase(3, false, '4\n-1 -9 -2 -7\n', '-1\n')
          ],
          contentHash: hash('1004:v1'),
          validationSubmissionId: '7004',
          validationNote: null,
          readyAt: iso(now() - 3600_000 * 6),
          validatingSince: null
        }
      ]
    }
  ]
}
