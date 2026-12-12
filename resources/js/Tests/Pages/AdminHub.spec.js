import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminHub from '@/Pages/Admin/Hub.vue'

vi.mock('@inertiajs/vue3', () => ({
  Head: { template: '<div><slot /></div>' },
  Link: { template: '<a :href="href"><slot /></a>', props: ['href'] },
}))

vi.mock('@/Layouts/AdminLayout.vue', () => ({
  default: { template: '<main><slot /></main>', props: ['title'] },
}))

describe('後台控制台', () => {
  it('使用者管理說明涵蓋所有角色', () => {
    const wrapper = mount(AdminHub, {
      props: {
        stats: { fishCount: 0, captureRecordCount: 0, referenceCount: 0 },
        pendingUsers: 0,
      },
    })

    expect(wrapper.text()).toContain('管理訪客、使用者、田調人員與管理者角色')
  })

  it('在文獻管理後顯示主題導覽入口與主題總數', () => {
    const wrapper = mount(AdminHub, {
      props: {
        stats: { fishCount: 0, audioCoverage: 0, pendingAudio: 0, monthlyNew: 0, topicCount: 4 },
        pendingUsers: 0,
      },
    })

    const links = wrapper.findAll('a')
    const topicLink = links.find(link => link.attributes('href') === '/admin/topics')

    expect(topicLink).toBeTruthy()
    expect(topicLink.text()).toContain('主題導覽')
    expect(topicLink.text()).toContain('管理四個主題分類與項目內容')
    expect(topicLink.find('.hub-card__stat-num').text()).toBe('4')
    expect(topicLink.find('.hub-card__stat-label').text()).toBe('個主題')
    expect(links.findIndex(link => link.attributes('href') === '/admin/topics'))
      .toBeLessThan(links.findIndex(link => link.attributes('href') === '/fish-report'))
  })
})

describe('後台控制台：魚類分組入口（#315）', () => {
  it('管理者看得到「魚類分組」卡片，連到管理頁', () => {
    const wrapper = mount(AdminHub, {
      props: {
        stats: { fishCount: 0, audioCoverage: 0, pendingAudio: 0, monthlyNew: 0, topicCount: 0 },
        pendingUsers: 0,
      },
    })

    const card = wrapper.findAll('a').find((link) => link.attributes('href') === '/admin/fish-groups')

    expect(card).toBeTruthy()
    expect(card.text()).toContain('魚類分組')
    expect(card.text()).toContain('管理總稱與底下的魚')
  })

  it('卡片的裝飾圖示對報讀隱藏，報讀只念標題與說明', () => {
    const wrapper = mount(AdminHub, {
      props: {
        stats: { fishCount: 0, audioCoverage: 0, pendingAudio: 0, monthlyNew: 0, topicCount: 0 },
        pendingUsers: 0,
      },
    })

    const card = wrapper.findAll('a').find((link) => link.attributes('href') === '/admin/fish-groups')
    const icon = card.get('.hub-card__icon > span')

    expect(icon.attributes('aria-hidden')).toBe('true')
    expect(card.find('.hub-card__title').text()).toBe('魚類分組')
    expect(card.find('.hub-card__desc').text()).toBe('管理總稱與底下的魚')

    // 可存取名稱 = 沒被 aria-hidden 隱藏的文字，且連結沒有覆蓋名稱的 aria-label／aria-labelledby
    const clone = card.element.cloneNode(true)
    clone.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove())
    expect(clone.textContent.trim()).toBe('魚類分組管理總稱與底下的魚')
    expect(card.attributes('aria-label')).toBeUndefined()
    expect(card.attributes('aria-labelledby')).toBeUndefined()
  })
})
