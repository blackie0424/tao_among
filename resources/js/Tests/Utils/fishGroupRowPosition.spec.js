import { describe, expect, it } from 'vitest'
import { rowPosition } from '@/utils/fishGroupRowPosition'

// 每張卡的 { left, width }：left 是相對於捲動區開頭的位置
const cardsAt = (width, gap, count) =>
  Array.from({ length: count }, (_, i) => ({ left: i * (width + gap), width }))

// 手機：可視 352px、卡寬 352−48=304、間距 12
const phone = cardsAt(304, 12, 4)
// 寬畫面：可視 900px、卡寬 280、間距 12
const wide = cardsAt(280, 12, 4)

describe('rowPosition 第 X–Y 條與上一條／下一條', () => {
  it('手機開頭：只看到第 1 張完整，上一條停用', () => {
    expect(rowPosition({ viewportWidth: 352, scrollLeft: 0, cards: phone })).toEqual({
      first: 1,
      last: 1,
      total: 4,
      label: '第 1 條，共 4 條',
      canPrev: false,
      canNext: true,
      prevLeft: 0,
      nextLeft: 316,
    })
  })

  it('手機中間：第 2 張，兩個按鈕都能按', () => {
    expect(rowPosition({ viewportWidth: 352, scrollLeft: 316, cards: phone })).toMatchObject({
      label: '第 2 條，共 4 條',
      canPrev: true,
      canNext: true,
      prevLeft: 0,
      nextLeft: 632,
    })
  })

  it('手機捲到底：最後一張完整、右邊不再露出，下一條停用', () => {
    expect(rowPosition({ viewportWidth: 352, scrollLeft: 900, cards: phone })).toMatchObject({
      first: 4,
      last: 4,
      label: '第 4 條，共 4 條',
      canPrev: true,
      canNext: false,
      prevLeft: 632,
    })
  })

  it('寬畫面同時完整看到好幾張', () => {
    expect(rowPosition({ viewportWidth: 900, scrollLeft: 0, cards: wide })).toMatchObject({
      label: '第 1–3 條，共 4 條',
      canPrev: false,
      canNext: true,
      nextLeft: 292,
    })
    expect(rowPosition({ viewportWidth: 900, scrollLeft: 256, cards: wide })).toMatchObject({
      label: '第 2–4 條，共 4 條',
      canPrev: true,
      canNext: false,
      prevLeft: 0,
    })
  })

  it('沒有任何一張完整可見時，以占可視範圍最多的那張為 X', () => {
    expect(rowPosition({ viewportWidth: 200, scrollLeft: 100, cards: phone })).toMatchObject({
      first: 1,
      last: 1,
      label: '第 1 條，共 4 條',
      canPrev: true,
      canNext: true,
      prevLeft: 0,
      nextLeft: 316,
    })
    expect(rowPosition({ viewportWidth: 200, scrollLeft: 250, cards: phone })).toMatchObject({
      label: '第 2 條，共 4 條',
    })
  })

  it('容許 1px 誤差（縮放時捲動位置有小數）', () => {
    expect(rowPosition({ viewportWidth: 352, scrollLeft: 0.6, cards: phone })).toMatchObject({
      label: '第 1 條，共 4 條',
      canPrev: false,
    })
  })

  it('只有一張時兩個按鈕都停用', () => {
    expect(
      rowPosition({ viewportWidth: 352, scrollLeft: 0, cards: cardsAt(304, 12, 1) })
    ).toMatchObject({ label: '第 1 條，共 1 條', canPrev: false, canNext: false })
  })
})
