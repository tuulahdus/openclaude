import { afterEach, describe, expect, mock, test } from 'bun:test'

import { listGithubModels, mapModelCapabilities } from './modelCatalog.js'

const TOKEN = 'test-token-abc'

function makeCopilotModel(overrides: Record<string, unknown> = {}) {
  return {
    model_picker_enabled: true,
    id: 'gpt-4o',
    name: 'GPT-4o',
    version: 'gpt-4o-2024-11-20',
    capabilities: {
      family: 'gpt-4o',
      limits: {
        max_context_window_tokens: 128000,
        max_output_tokens: 16384,
        max_prompt_tokens: 128000,
      },
      supports: {
        streaming: true,
        tool_calls: true,
        vision: true,
      },
    },
    ...overrides,
  }
}

function copilotResponse(models: unknown[]) {
  return new Response(JSON.stringify({ data: models }), { status: 200 })
}

describe('listGithubModels', () => {
  const originalFetch = globalThis.fetch

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('empty token returns [] without fetching', async () => {
    let fetchCalled = false
    globalThis.fetch = mock(() => {
      fetchCalled = true
      return Promise.resolve(copilotResponse([]))
    })

    const models = await listGithubModels('')
    expect(models).toEqual([])
    expect(fetchCalled).toBe(false)
  })

  test('successful fetch returns mapped GitHubModelCatalogEntry array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        copilotResponse([
          makeCopilotModel({
            id: 'gpt-4o',
            name: 'GPT-4o',
            capabilities: {
              family: 'gpt-4o',
              limits: { max_context_window_tokens: 128000, max_output_tokens: 16384, max_prompt_tokens: 128000 },
              supports: { streaming: true, tool_calls: true, vision: true },
            },
          }),
          makeCopilotModel({
            id: 'claude-sonnet-4-5',
            name: 'Claude Sonnet 4.5',
            capabilities: {
              family: 'claude',
              limits: { max_context_window_tokens: 200000, max_output_tokens: 8192, max_prompt_tokens: 200000 },
              supports: { streaming: true, tool_calls: true, vision: false },
            },
          }),
        ]),
      ),
    )

    const models = await listGithubModels(TOKEN)
    expect(models.length).toBe(2)

    expect(models[0].id).toBe('gpt-4o')
    expect(models[0].name).toBe('GPT-4o')
    expect(models[0].publisher).toBe('gpt-4o')
    expect(models[0].capabilities).toContain('tool-calling')
    expect(models[0].capabilities).toContain('streaming')
    expect(models[0].limits.max_input_tokens).toBe(128000)
    expect(models[0].limits.max_output_tokens).toBe(16384)
    expect(models[0].supported_input_modalities).toContain('text')
    expect(models[0].supported_input_modalities).toContain('image')
    expect(models[0].supported_output_modalities).toEqual(['text'])
    expect(models[0].rate_limit_tier).toBe('unknown')

    expect(models[1].id).toBe('claude-sonnet-4-5')
    expect(models[1].publisher).toBe('claude')
    expect(models[1].supported_input_modalities).toEqual(['text'])
  })

  test('model_picker_enabled: false entries are filtered out', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        copilotResponse([
          makeCopilotModel({ id: 'gpt-4o', model_picker_enabled: true }),
          makeCopilotModel({ id: 'hidden-model', model_picker_enabled: false }),
          makeCopilotModel({ id: 'another-hidden', model_picker_enabled: false }),
        ]),
      ),
    )

    const models = await listGithubModels(TOKEN)
    expect(models.length).toBe(1)
    expect(models[0].id).toBe('gpt-4o')
  })

  test('fetches correct endpoint with Authorization header', async () => {
    let capturedUrl = ''
    let capturedHeaders: Record<string, string> = {}

    globalThis.fetch = mock((url: string, options?: RequestInit) => {
      capturedUrl = url
      capturedHeaders = (options?.headers ?? {}) as Record<string, string>
      return Promise.resolve(copilotResponse([]))
    })

    await listGithubModels(TOKEN)
    expect(capturedUrl).toBe('https://api.githubcopilot.com/models')
    expect(capturedHeaders['Authorization']).toBe(`Bearer ${TOKEN}`)
  })

  test('network failure returns empty array', async () => {
    globalThis.fetch = mock(() => Promise.reject(new Error('Network error')))

    const models = await listGithubModels(TOKEN)
    expect(models).toEqual([])
  })

  test('non-200 response returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response('Internal Server Error', { status: 500 })),
    )

    const models = await listGithubModels(TOKEN)
    expect(models).toEqual([])
  })

  test('malformed JSON returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response('not valid json{', { status: 200 })),
    )

    const models = await listGithubModels(TOKEN)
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
          resolve(copilotResponse([]))
        }, 10000)
      }),
    )

    const models = await listGithubModels(TOKEN)
    expect(models).toEqual([])
  })

  test('response with no data field returns empty array', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response(JSON.stringify({}), { status: 200 })),
    )

    const models = await listGithubModels(TOKEN)
    expect(models).toEqual([])
  })

  test('reasoning_effort capability is mapped to reasoning', async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(
        copilotResponse([
          makeCopilotModel({
            id: 'o1',
            capabilities: {
              family: 'openai-o1',
              limits: { max_context_window_tokens: 200000, max_output_tokens: 100000, max_prompt_tokens: 200000 },
              supports: { streaming: false, tool_calls: false, reasoning_effort: ['low', 'medium', 'high'] },
            },
          }),
        ]),
      ),
    )

    const models = await listGithubModels(TOKEN)
    expect(models[0].capabilities).toContain('reasoning')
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
