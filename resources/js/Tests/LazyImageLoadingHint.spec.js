import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import LazyImage from '@/Components/UI/LazyImage.vue'

vi.mock('@inertiajs/vue3', () => ({ usePage: () => ({ props: {} }) }))

const mountImage = (props = {}) =>
  mount(LazyImage, { props: { src: '/a.jpg', alt: '照片', ...props } })

describe('LazyImage 載入中提示的報讀', () => {
  it('預設維持原行為：提示文字在無障礙樹內（其他畫面不受影響）', () => {
    const hint = mountImage().get('.absolute.inset-0')

    expect(hint.text()).toContain('資料載入中...')
    expect(hint.attributes('aria-hidden')).toBeUndefined()
  })

  it('hideLoadingHint 開啟時，提示對報讀隱藏', () => {
    const hint = mountImage({ hideLoadingHint: true }).get('.absolute.inset-0')

    expect(hint.attributes('aria-hidden')).toBe('true')
  })
})
