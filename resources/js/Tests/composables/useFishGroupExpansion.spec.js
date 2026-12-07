import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  FISH_GROUP_EXPANSION_KEY,
  clearFishGroupExpansion,
} from '@/composables/useFishGroupExpansion'

beforeEach(() => {
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('clearFishGroupExpansion', () => {
  it('清掉分組頁的展開狀態', () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify([1]))

    clearFishGroupExpansion()

    expect(sessionStorage.getItem(FISH_GROUP_EXPANSION_KEY)).toBeNull()
  })

  it('瀏覽器不能存時不丟錯', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })

    expect(() => clearFishGroupExpansion()).not.toThrow()
  })
})
