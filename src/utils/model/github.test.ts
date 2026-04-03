/**
 * Tests for GitHub Models provider model string resolution.
 * Level: Unit — no real network calls.
 * SUT: getModelStrings(), getDefaultMainLoopModelSetting(), parseUserSpecifiedModel()
 * Fixture: env var override + state reset between tests.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { resetModelStringsForTestingOnly } from 'src/bootstrap/state.js'
import { getDefaultMainLoopModelSetting } from './model.js'
import { getModelStrings } from './modelStrings.js'
import { parseUserSpecifiedModel } from './model.js'

const originalEnv = {
  CLAUDE_CODE_USE_GITHUB: process.env.CLAUDE_CODE_USE_GITHUB,
  OPENAI_MODEL: process.env.OPENAI_MODEL,
}

beforeEach(() => {
  resetModelStringsForTestingOnly()
  delete process.env.CLAUDE_CODE_USE_GITHUB
  delete process.env.OPENAI_MODEL
})

afterEach(() => {
  resetModelStringsForTestingOnly()
  process.env.CLAUDE_CODE_USE_GITHUB = originalEnv.CLAUDE_CODE_USE_GITHUB
  process.env.OPENAI_MODEL = originalEnv.OPENAI_MODEL
})

describe('GitHub Models provider — model string resolution', () => {
  test('getModelStrings returns no undefined values when CLAUDE_CODE_USE_GITHUB=1', () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    const strings = getModelStrings()

    for (const [key, value] of Object.entries(strings)) {
      expect(value, `getModelStrings().${key} must not be undefined`).not.toBeUndefined()
      expect(value, `getModelStrings().${key} must be a string`).toBeTypeOf('string')
    }
  })

  test('getDefaultMainLoopModelSetting returns a non-undefined string when CLAUDE_CODE_USE_GITHUB=1', () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    const setting = getDefaultMainLoopModelSetting()

    expect(setting).not.toBeUndefined()
    expect(setting).not.toBeNull()
    expect(typeof setting).toBe('string')
    expect((setting as string).length).toBeGreaterThan(0)
  })

  test('getDefaultMainLoopModelSetting uses OPENAI_MODEL env when set in GitHub mode', () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'
    process.env.OPENAI_MODEL = 'openai/gpt-4o-mini'

    const setting = getDefaultMainLoopModelSetting()

    expect(setting).toBe('openai/gpt-4o-mini')
  })

  test('getDefaultMainLoopModelSetting falls back to openai/gpt-4.1 in GitHub mode', () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    const setting = getDefaultMainLoopModelSetting()

    expect(setting).toBe('openai/gpt-4.1')
  })

  test('parseUserSpecifiedModel does not crash with GitHub mode default model setting', () => {
    process.env.CLAUDE_CODE_USE_GITHUB = '1'

    const setting = getDefaultMainLoopModelSetting()

    // This must not throw "Cannot read properties of undefined (reading 'trim')"
    expect(() => parseUserSpecifiedModel(setting)).not.toThrow()
    const parsed = parseUserSpecifiedModel(setting)
    expect(typeof parsed).toBe('string')
    expect(parsed.length).toBeGreaterThan(0)
  })
})
