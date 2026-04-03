import { afterEach, describe, expect, mock, test } from 'bun:test'

import {
  clearGithubModelsToken,
  readGithubModelsToken,
  saveGithubModelsToken,
  validateGithubToken,
} from './githubModelsCredentials.js'

describe('readGithubModelsToken', () => {
  test('returns undefined in bare mode', () => {
    const prev = process.env.CLAUDE_CODE_SIMPLE
    process.env.CLAUDE_CODE_SIMPLE = '1'
    expect(readGithubModelsToken()).toBeUndefined()
    if (prev === undefined) {
      delete process.env.CLAUDE_CODE_SIMPLE
    } else {
      process.env.CLAUDE_CODE_SIMPLE = prev
    }
  })
})

describe('saveGithubModelsToken / clearGithubModelsToken', () => {
  test('save returns failure in bare mode', () => {
    const prev = process.env.CLAUDE_CODE_SIMPLE
    process.env.CLAUDE_CODE_SIMPLE = '1'
    const r = saveGithubModelsToken('abc')
    expect(r.success).toBe(false)
    expect(r.warning).toContain('Bare mode')
    if (prev === undefined) {
      delete process.env.CLAUDE_CODE_SIMPLE
    } else {
      process.env.CLAUDE_CODE_SIMPLE = prev
    }
  })

  test('clear succeeds in bare mode', () => {
    const prev = process.env.CLAUDE_CODE_SIMPLE
    process.env.CLAUDE_CODE_SIMPLE = '1'
    expect(clearGithubModelsToken().success).toBe(true)
    if (prev === undefined) {
      delete process.env.CLAUDE_CODE_SIMPLE
    } else {
      process.env.CLAUDE_CODE_SIMPLE = prev
    }
  })
})

describe('validateGithubToken', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('Valid token with 200 response returns valid:true with username', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ login: 'octocat' }),
          { status: 200 },
        ),
      ),
    )

    const result = await validateGithubToken('ghu_test_token')
    expect(result.valid).toBe(true)
    if (result.valid) {
      expect(result.username).toBe('octocat')
    }
  })

  test('Token rejection with 401 response returns valid:false', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ message: 'Bad credentials' }),
          { status: 401 },
        ),
      ),
    )

    const result = await validateGithubToken('invalid_token')
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.reason).toBe('Token expired or invalid')
    }
  })

  test('Token with insufficient permissions (403) returns valid:false', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ message: 'API rate limit exceeded' }),
          { status: 403 },
        ),
      ),
    )

    const result = await validateGithubToken('limited_token')
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.reason).toBe('Token expired or invalid')
    }
  })

  test('Network error (fetch throws) returns valid:false with appropriate message', async () => {
    globalThis.fetch = mock(() =>
      Promise.reject(new Error('Network error')),
    )

    const result = await validateGithubToken('ghu_test_token')
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.reason).toBe('Could not reach GitHub API')
    }
  })

  test('Timeout (signal aborts) returns valid:false with appropriate message', { timeout: 10000 }, async () => {
    globalThis.fetch = mock((url: string, options?: RequestInit) =>
      new Promise((resolve, reject) => {
        if (options?.signal) {
          options.signal.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }
        // Never resolve; timeout will abort
        setTimeout(() => {
          resolve(new Response(JSON.stringify({}), { status: 200 }))
        }, 10000)
      }),
    )

    const result = await validateGithubToken('ghu_test_token')
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.reason).toBe('Could not reach GitHub API')
    }
  })

  test('Sends correct Authorization header with Bearer token', async () => {
    let capturedHeaders: HeadersInit | undefined

    globalThis.fetch = mock((url: string, options?: RequestInit) => {
      capturedHeaders = options?.headers
      return Promise.resolve(
        new Response(
          JSON.stringify({ login: 'octocat' }),
          { status: 200 },
        ),
      )
    })

    await validateGithubToken('ghu_test_token_abc123')
    expect(capturedHeaders).toBeDefined()
    if (capturedHeaders && typeof capturedHeaders === 'object' && 'Authorization' in capturedHeaders) {
      expect((capturedHeaders as Record<string, string>).Authorization).toBe('Bearer ghu_test_token_abc123')
    }
  })

  test('Sends correct Accept header for GitHub API format', async () => {
    let capturedHeaders: HeadersInit | undefined

    globalThis.fetch = mock((url: string, options?: RequestInit) => {
      capturedHeaders = options?.headers
      return Promise.resolve(
        new Response(
          JSON.stringify({ login: 'octocat' }),
          { status: 200 },
        ),
      )
    })

    await validateGithubToken('ghu_test_token')
    expect(capturedHeaders).toBeDefined()
    if (capturedHeaders && typeof capturedHeaders === 'object' && 'Accept' in capturedHeaders) {
      expect((capturedHeaders as Record<string, string>).Accept).toBe('application/vnd.github+json')
    }
  })

  test('Calls correct GitHub API endpoint', async () => {
    let capturedUrl = ''

    globalThis.fetch = mock((url: string, options?: RequestInit) => {
      capturedUrl = url
      return Promise.resolve(
        new Response(
          JSON.stringify({ login: 'octocat' }),
          { status: 200 },
        ),
      )
    })

    await validateGithubToken('ghu_test_token')
    expect(capturedUrl).toBe('https://api.github.com/user')
  })
})

