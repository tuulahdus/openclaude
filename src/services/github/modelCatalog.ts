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

export async function listGithubModels(): Promise<GitHubModelCatalogEntry[]> {
  const { signal, clear } = withTimeoutSignal(5000)
  try {
    const response = await fetch('https://models.github.ai/catalog/models', {
      method: 'GET',
      signal,
    })

    if (!response.ok) {
      return []
    }

    const data = (await response.json()) as Array<{
      id?: string
      name?: string
      publisher?: string
      capabilities?: string[]
      limits?: { max_input_tokens?: number; max_output_tokens?: number }
      supported_input_modalities?: string[]
      supported_output_modalities?: string[]
      rate_limit_tier?: string
    }>

    return data
      .filter(model => {
        if (!model.id || !model.name || !model.publisher) {
          return false
        }

        const outputModalities = model.supported_output_modalities ?? []
        return outputModalities.includes('text')
      })
      .map(model => ({
        id: model.id!,
        name: model.name!,
        publisher: model.publisher!,
        capabilities: model.capabilities ?? [],
        limits: {
          max_input_tokens: model.limits?.max_input_tokens ?? 0,
          max_output_tokens: model.limits?.max_output_tokens ?? 0,
        },
        supported_input_modalities: model.supported_input_modalities ?? [],
        supported_output_modalities: model.supported_output_modalities ?? [],
        rate_limit_tier: model.rate_limit_tier ?? 'unknown',
      }))
  } catch (err) {
    console.warn('Failed to fetch GitHub model catalog:', err)
    return []
  } finally {
    clear()
  }
}
