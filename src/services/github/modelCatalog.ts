export interface GitHubModelCatalogEntry {
  id: string
  name: string
  publisher: string
  capabilities: string[]
  limits: { max_input_tokens: number; max_output_tokens: number }
  supported_input_modalities: string[]
  supported_output_modalities: string[]
  rate_limit_tier: string
}

export type GitHubModelCapabilities = {
  supportsVision: boolean
  supportsTools: boolean
  supportsReasoning: boolean
  maxInputTokens: number
  maxOutputTokens: number
}

export function mapModelCapabilities(entry: GitHubModelCatalogEntry): GitHubModelCapabilities {
  return {
    supportsVision: entry.supported_input_modalities.includes('image'),
    supportsTools:
      entry.capabilities.includes('tools') || entry.capabilities.includes('function_calling'),
    supportsReasoning:
      entry.capabilities.includes('reasoning') || /o[1-9]/.test(entry.id),
    maxInputTokens: entry.limits.max_input_tokens,
    maxOutputTokens: entry.limits.max_output_tokens,
  }
}

function withTimeoutSignal(timeoutMs: number): {
  signal: AbortSignal
  clear: () => void
} {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timeout),
  }
}

type CopilotModel = {
  model_picker_enabled?: boolean
  id?: string
  name?: string
  version?: string
  capabilities?: {
    family?: string
    limits?: {
      max_context_window_tokens?: number
      max_output_tokens?: number
      max_prompt_tokens?: number
    }
    supports?: {
      streaming?: boolean
      tool_calls?: boolean
      vision?: boolean
      reasoning_effort?: string[]
      adaptive_thinking?: boolean
    }
  }
}

function mapCopilotModel(model: CopilotModel): GitHubModelCatalogEntry {
  const supports = model.capabilities?.supports ?? {}
  const limits = model.capabilities?.limits ?? {}

  const caps: string[] = []
  if (supports.tool_calls) caps.push('tool-calling')
  if (supports.streaming) caps.push('streaming')
  if (supports.reasoning_effort?.length) caps.push('reasoning')

  const inputModalities = ['text']
  if (supports.vision) inputModalities.push('image')

  return {
    id: model.id!,
    name: model.name!,
    publisher: model.capabilities?.family ?? '',
    capabilities: caps,
    limits: {
      max_input_tokens: limits.max_prompt_tokens ?? 0,
      max_output_tokens: limits.max_output_tokens ?? 0,
    },
    supported_input_modalities: inputModalities,
    supported_output_modalities: ['text'],
    rate_limit_tier: 'unknown',
  }
}

export async function listGithubModels(token: string): Promise<GitHubModelCatalogEntry[]> {
  if (!token) return []

  const { signal, clear } = withTimeoutSignal(5000)
  try {
    const response = await fetch('https://api.githubcopilot.com/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal,
    })

    if (!response.ok) {
      return []
    }

    const json = (await response.json()) as { data?: CopilotModel[] }
    const data = json.data ?? []

    return data
      .filter(model => model.model_picker_enabled === true && model.id && model.name)
      .map(mapCopilotModel)
  } catch (err) {
    console.warn('Failed to fetch GitHub model catalog:', err)
    return []
  } finally {
    clear()
  }
}
