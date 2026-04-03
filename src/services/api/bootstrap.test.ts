import { afterEach, describe, expect, test } from 'bun:test'
import { getGlobalConfig, saveGlobalConfig } from '../../utils/config.js'

type FetchType = typeof globalThis.fetch
const originalFetch = globalThis.fetch
const originalUseGithub = process.env.CLAUDE_CODE_USE_GITHUB
const originalGithubToken = process.env.GITHUB_TOKEN

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalUseGithub === undefined) {
    delete process.env.CLAUDE_CODE_USE_GITHUB
  } else {
    process.env.CLAUDE_CODE_USE_GITHUB = originalUseGithub
  }
  if (originalGithubToken === undefined) {
    delete process.env.GITHUB_TOKEN
  } else {
    process.env.GITHUB_TOKEN = originalGithubToken
  }
  saveGlobalConfig(current => ({
    ...current,
    additionalModelOptionsCache: undefined,
  }))
})

function makeCopilotEntry(id: string, name: string, family: string) {
  return {
    model_picker_enabled: true,
    id,
    name,
    version: id,
    capabilities: {
      family,
      limits: { max_context_window_tokens: 128000, max_output_tokens: 4096, max_prompt_tokens: 128000 },
      supports: { streaming: true, tool_calls: false },
    },
  }
}

describe('fetchBootstrapData - GitHub catalog integration', () => {
  test('Test A: CLAUDE_CODE_USE_GITHUB=1 with catalog data saves correct ModelOption[] to config', async () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'
    process.env.GITHUB_TOKEN = 'test-token'

    const mockCatalog = {
      data: [
        makeCopilotEntry('openai/gpt-4.1', 'GPT-4.1', 'gpt-4.1'),
        makeCopilotEntry('meta/llama-3.3-70b-instruct', 'Llama 3.3 70B Instruct', 'meta'),
      ],
    }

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
      description: 'GitHub Models (gpt-4.1)',
    })
    expect(config.additionalModelOptionsCache![1]).toEqual({
      value: 'meta/llama-3.3-70b-instruct',
      label: 'Llama 3.3 70B Instruct',
      description: 'GitHub Models (meta)',
    })
  })

  test('Test B: CLAUDE_CODE_USE_GITHUB=1 with empty catalog saves fallback GPT-4.1 option', async () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'
    process.env.GITHUB_TOKEN = 'test-token'

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ data: [] }), {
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
      return new Response(JSON.stringify({ data: [] }), {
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
