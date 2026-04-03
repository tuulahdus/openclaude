import { afterEach, describe, expect, mock, test } from 'bun:test'

import { listGithubModels, mapModelCapabilities } from './modelCatalog.js'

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

describe('mapModelCapabilities', () => {
  test('entry with image modality returns supportsVision true', () => {
    const entry = {
      id: 'openai/gpt-4o',
      name: 'OpenAI GPT-4o',
      publisher: 'OpenAI',
      capabilities: [],
      limits: { max_input_tokens: 128000, max_output_tokens: 16384 },
      supported_input_modalities: ['text', 'image'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'high',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsVision).toBe(true)
  })

  test('entry with text-only modality returns supportsVision false', () => {
    const entry = {
      id: 'meta/llama-3.1-70b',
      name: 'Meta Llama 3.1 70B',
      publisher: 'Meta',
      capabilities: [],
      limits: { max_input_tokens: 131072, max_output_tokens: 4096 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'low',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsVision).toBe(false)
  })

  test('entry with tools capability returns supportsTools true', () => {
    const entry = {
      id: 'openai/gpt-4o',
      name: 'OpenAI GPT-4o',
      publisher: 'OpenAI',
      capabilities: ['tools'],
      limits: { max_input_tokens: 128000, max_output_tokens: 16384 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'high',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsTools).toBe(true)
  })

  test('entry with function_calling capability returns supportsTools true', () => {
    const entry = {
      id: 'anthropic/claude-3.5-sonnet',
      name: 'Claude 3.5 Sonnet',
      publisher: 'Anthropic',
      capabilities: ['function_calling'],
      limits: { max_input_tokens: 200000, max_output_tokens: 8192 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'high',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsTools).toBe(true)
  })

  test('entry with empty capabilities returns supportsTools false', () => {
    const entry = {
      id: 'meta/llama-3.1-70b',
      name: 'Meta Llama 3.1 70B',
      publisher: 'Meta',
      capabilities: [],
      limits: { max_input_tokens: 131072, max_output_tokens: 4096 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'low',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsTools).toBe(false)
  })

  test('entry with limits returns correct token counts', () => {
    const entry = {
      id: 'anthropic/claude-3.5-sonnet',
      name: 'Claude 3.5 Sonnet',
      publisher: 'Anthropic',
      capabilities: [],
      limits: { max_input_tokens: 200000, max_output_tokens: 8192 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'high',
    }

    const result = mapModelCapabilities(entry)
    expect(result.maxInputTokens).toBe(200000)
    expect(result.maxOutputTokens).toBe(8192)
  })

  test('o1 model ID returns supportsReasoning true', () => {
    const entry = {
      id: 'openai/o1',
      name: 'OpenAI o1',
      publisher: 'OpenAI',
      capabilities: [],
      limits: { max_input_tokens: 200000, max_output_tokens: 100000 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'high',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsReasoning).toBe(true)
  })

  test('entry with reasoning capability returns supportsReasoning true', () => {
    const entry = {
      id: 'google/gemini-2.0-flash-thinking-exp',
      name: 'Gemini 2.0 Flash Thinking',
      publisher: 'Google',
      capabilities: ['reasoning'],
      limits: { max_input_tokens: 32768, max_output_tokens: 8192 },
      supported_input_modalities: ['text'],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'low',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsReasoning).toBe(true)
  })

  test('entry with all defaults returns safe fallback values', () => {
    const entry = {
      id: 'unknown/model',
      name: 'Unknown Model',
      publisher: 'Unknown',
      capabilities: [],
      limits: { max_input_tokens: 0, max_output_tokens: 0 },
      supported_input_modalities: [],
      supported_output_modalities: ['text'],
      rate_limit_tier: 'unknown',
    }

    const result = mapModelCapabilities(entry)
    expect(result.supportsVision).toBe(false)
    expect(result.supportsTools).toBe(false)
    expect(result.supportsReasoning).toBe(false)
    expect(result.maxInputTokens).toBe(0)
    expect(result.maxOutputTokens).toBe(0)
  })
})
