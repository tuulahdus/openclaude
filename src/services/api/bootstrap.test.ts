import { afterEach, describe, expect, test } from 'bun:test'
import { getGlobalConfig, saveGlobalConfig } from '../../utils/config.js'

type FetchType = typeof globalThis.fetch
const originalFetch = globalThis.fetch
const originalUseGithub = process.env.CLAUDE_CODE_USE_GITHUB

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalUseGithub === undefined) {
    delete process.env.CLAUDE_CODE_USE_GITHUB
  } else {
    process.env.CLAUDE_CODE_USE_GITHUB = originalUseGithub
  }
  saveGlobalConfig(current => ({
    ...current,
    additionalModelOptionsCache: undefined,
  }))
})

describe('fetchBootstrapData - GitHub catalog integration', () => {
  test('Test A: CLAUDE_CODE_USE_GITHUB=1 with catalog data saves correct ModelOption[] to config', async () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    const mockCatalog = [
      {
        id: 'openai/gpt-4.1',
        name: 'GPT-4.1',
        publisher: 'Microsoft',
        capabilities: [],
        limits: { max_input_tokens: 128000, max_output_tokens: 4096 },
        supported_input_modalities: ['text'],
        supported_output_modalities: ['text'],
        rate_limit_tier: 'free',
      },
      {
        id: 'meta/llama-3.3-70b-instruct',
        name: 'Llama 3.3 70B Instruct',
        publisher: 'Meta',
        capabilities: [],
        limits: { max_input_tokens: 128000, max_output_tokens: 4096 },
        supported_input_modalities: ['text'],
        supported_output_modalities: ['text'],
        rate_limit_tier: 'free',
      },
    ]

    globalThis.fetch = (async () =>
      new Response(JSON.stringify(mockCatalog), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as FetchType

    const { fetchBootstrapData } = await import('./bootstrap.js')
    await fetchBootstrapData()

    const config = getGlobalConfig()
    expect(config.additionalModelOptionsCache).toBeDefined()
    expect(config.additionalModelOptionsCache).toHaveLength(2)
    expect(config.additionalModelOptionsCache![0]).toEqual({
      value: 'openai/gpt-4.1',
      label: 'GPT-4.1',
      description: 'GitHub Models (Microsoft)',
    })
    expect(config.additionalModelOptionsCache![1]).toEqual({
      value: 'meta/llama-3.3-70b-instruct',
      label: 'Llama 3.3 70B Instruct',
      description: 'GitHub Models (Meta)',
    })
  })

  test('Test B: CLAUDE_CODE_USE_GITHUB=1 with empty catalog saves fallback GPT-4.1 option', async () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    globalThis.fetch = (async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as FetchType

    const { fetchBootstrapData } = await import('./bootstrap.js')
    await fetchBootstrapData()

    const config = getGlobalConfig()
    expect(config.additionalModelOptionsCache).toBeDefined()
    expect(config.additionalModelOptionsCache).toHaveLength(1)
    expect(config.additionalModelOptionsCache![0]).toEqual({
      value: 'openai/gpt-4.1',
      label: 'GPT-4.1',
      description: 'GitHub Models default',
    })
  })

  test('Test C: CLAUDE_CODE_USE_GITHUB not set — GitHub branch NOT entered, config unchanged', async () => {
    delete process.env.CLAUDE_CODE_USE_GITHUB

    let fetchCalled = false
    globalThis.fetch = (async () => {
      fetchCalled = true
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as FetchType

    const { fetchBootstrapData } = await import('./bootstrap.js')
    await fetchBootstrapData()

    const config = getGlobalConfig()
    expect(config.additionalModelOptionsCache).toBeUndefined()
  })
})
