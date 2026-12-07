import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import FishGroupDeleteDialog from '@/Components/Admin/FishGroupDeleteDialog.vue'

const mountDialog = (props = {}) =>
  mount(FishGroupDeleteDialog, {
    props: { groupName: '總稱甲', fishCount: 3, ...props },
    attachTo: document.body,
  })

describe('FishGroupDeleteDialog 刪除確認視窗', () => {
  it('是 alertdialog，報讀念出「刪除總稱〈名稱〉，底下 N 條魚會變成未分組」', () => {
    const wrapper = mountDialog()
    const dialog = wrapper.get('[role="alertdialog"]')

    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe(
      '刪除總稱「總稱甲」？'
    )
    expect(wrapper.get(`#${dialog.attributes('aria-describedby')}`).text()).toContain(
      '底下 3 條魚會變成未分組'
    )
    expect(wrapper.get(`#${dialog.attributes('aria-describedby')}`).text()).toContain(
      '魚本身、照片和紀錄都不會動'
    )
  })

  it('底下 0 條魚時寫「底下 0 條魚會變成未分組」，不省略', () => {
    const wrapper = mountDialog({ fishCount: 0 })

    expect(wrapper.text()).toContain('底下 0 條魚會變成未分組')
  })

  it('開啟時焦點進入視窗並停在「取消」', async () => {
    const wrapper = mountDialog()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('[data-testid="delete-cancel"]').element)
  })

  it('Esc 與「取消」都送出 cancel，「確認刪除」送出 confirm', async () => {
    const wrapper = mountDialog()

    await wrapper.get('[role="alertdialog"]').trigger('keydown', { key: 'Escape' })
    await wrapper.get('[data-testid="delete-cancel"]').trigger('click')
    await wrapper.get('[data-testid="delete-confirm"]').trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(2)
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('Tab 只在視窗內循環：最後一個回第一個，第一個按 Shift+Tab 到最後一個', async () => {
    const wrapper = mountDialog()
    await nextTick()
    const cancel = wrapper.get('[data-testid="delete-cancel"]').element
    const confirm = wrapper.get('[data-testid="delete-confirm"]').element
    const dialog = wrapper.get('[role="alertdialog"]')

    confirm.focus()
    await dialog.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(cancel)

    await dialog.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(confirm)
  })

  it('失敗原因放在 role=alert，視窗保持開啟可重試；處理中停用確認鈕', async () => {
    const wrapper = mountDialog({
      failure: '還不確定有沒有刪除成功：總稱有可能已經刪除。',
      processing: true,
    })

    expect(wrapper.get('[data-testid="delete-failure"]').attributes('role')).toBe('alert')
    expect(wrapper.get('[data-testid="delete-failure"]').text()).toContain('還不確定有沒有刪除成功')
    expect(wrapper.get('[data-testid="delete-confirm"]').attributes('disabled')).toBeDefined()
  })

  it('失敗提示附「回到列表確認」，按了送出 recheck', async () => {
    const wrapper = mountDialog({ failure: '還不確定有沒有刪除成功：總稱有可能已經刪除。' })

    const button = wrapper.get('[data-testid="delete-failure"] [data-testid="failure-recheck"]')
    expect(button.text()).toBe('回到列表確認')
    await button.trigger('click')

    expect(wrapper.emitted('recheck')).toHaveLength(1)
  })

  it('關掉（卸載）後焦點回到打開前的按鈕', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const wrapper = mountDialog()
    await nextTick()

    wrapper.unmount()

    expect(document.activeElement).toBe(opener)
  })
})
