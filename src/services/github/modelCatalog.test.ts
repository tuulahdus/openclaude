import { afterEach, describe, expect, mock, test } from 'bun:test'

import { listGithubModels } from './modelCatalog.js'

describe('listGithubModels', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('successful fetch returns array of GitHubModelCatalogEntry', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            {
              id: 'openai/gpt-4o',
              name: 'OpenAI GPT-4o',
              publisher: 'OpenAI',
              capabilities: ['agents', 'streaming', 'tool-calling'],
              limits: {
                max_input_tokens: 128000,
                max_output_tokens: 16384,
              },
              supported_input_modalities: ['text', 'image'],
              supported_output_modalities: ['text'],
              rate_limit_tier: 'high',
            },
            {
              id: 'meta/llama-3.1-70b',
              name: 'Meta Llama 3.1 70B',
              publisher: 'Meta',
              capabilities: ['streaming'],
              limits: {
                max_input_tokens: 131072,
                max_output_tokens: 4096,
              },
              supported_input_modalities: ['text'],
              supported_output_modalities: ['text'],
              rate_limit_tier: 'low',
            },
          ]),
          { status: 200 },
        ),
      ),
    )

    const models = await listGithubModels()
    expect(models.length).toBe(2)
    expect(models[0].id).toBe('openai/gpt-4o')
    expect(models[0].name).toBe('OpenAI GPT-4o')
    expect(models[0].publisher).toBe('OpenAI')
    expect(models[0].capabilities).toEqual(['agents', 'streaming', 'tool-calling'])
    expect(models[0].limits.max_input_tokens).toBe(128000)
    expect(models[0].limits.max_output_tokens).toBe(16384)
    expect(models[0].supported_input_modalities).toEqual(['text', 'image'])
    expect(models[0].rate_limit_tier).toBe('high')
    expect(models[1].id).toBe('meta/llama-3.1-70b')
  })

  test('network failure returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.reject(new Error('Network error')),
    )

    const models = await listGithubModels()
    expect(models).toEqual([])
  })

  test('non-200 response returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response('Internal Server Error', { status: 500 })),
    )

    const models = await listGithubModels()
    expect(models).toEqual([])
  })

  test('malformed JSON returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response('not valid json{', { status: 200 }),
      ),
    )

    const models = await listGithubModels()
    expect(models).toEqual([])
  })

  test('timeout/abort returns empty array', { timeout: 10000 }, async () => {
    globalThis.fetch = mock((url: string, options?: RequestInit) =>
      new Promise((resolve, reject) => {
        if (options?.signal) {
          options.signal.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }
        setTimeout(() => {
          resolve(new Response(JSON.stringify([]), { status: 200 }))
        }, 10000)
      }),
    )

    const models = await listGithubModels()
    expect(models).toEqual([])
  })

  test('filters out embedding-only models', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            {
              id: 'openai/gpt-4o',
              name: 'OpenAI GPT-4o',
              publisher: 'OpenAI',
              capabilities: ['agents', 'streaming'],
              limits: {
                max_input_tokens: 128000,
                max_output_tokens: 16384,
              },
              supported_input_modalities: ['text', 'image'],
              supported_output_modalities: ['text'],
              rate_limit_tier: 'high',
            },
            {
              id: 'cohere/embed-v3',
              name: 'Cohere Embed v3',
              publisher: 'Cohere',
              capabilities: ['embedding'],
              limits: {
                max_input_tokens: 512,
                max_output_tokens: 0,
              },
              supported_input_modalities: ['text'],
              supported_output_modalities: ['embedding'],
              rate_limit_tier: 'low',
            },
            {
              id: 'openai/text-embedding-3-small',
              name: 'OpenAI text-embedding-3-small',
              publisher: 'OpenAI',
              capabilities: ['embedding'],
              limits: {
                max_input_tokens: 8191,
                max_output_tokens: 0,
              },
              supported_input_modalities: ['text'],
              supported_output_modalities: ['embedding'],
              rate_limit_tier: 'low',
            },
          ]),
          { status: 200 },
        ),
      ),
    )

    const models = await listGithubModels()
    expect(models.length).toBe(1)
    expect(models[0].id).toBe('openai/gpt-4o')
    expect(models[0].supported_output_modalities).toEqual(['text'])
  })

  test('fetches from correct endpoint without auth', async () => {
    let capturedUrl = ''
    let capturedHeaders: HeadersInit | undefined

    globalThis.fetch = mock((url: string, options?: RequestInit) => {
      capturedUrl = url
      capturedHeaders = options?.headers
      return Promise.resolve(
        new Response(JSON.stringify([]), { status: 200 }),
      )
    })

    await listGithubModels()
    expect(capturedUrl).toBe('https://models.github.ai/catalog/models')
    expect(capturedHeaders).toBeUndefined()
  })
})
