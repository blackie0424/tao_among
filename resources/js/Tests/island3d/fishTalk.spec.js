import { describe, expect, it } from 'vitest'
import { comparisonRows, FROM_PLAYERS, NOT_RECORDED, NOBODY_SAID } from '@/island3d/fishTalk'

// #232 AC 10、#285：「你記的／我們部落說」並排與「改成…」；家人講的值（rows）由後端 family 給

const row = (question, values, source) => ({ question, values, source })

describe('comparisonRows（你記的／我們部落說）', () => {
  it('分類一列、處理方式一列；家人講的值與來源照後端給的，自己的選擇在裡面就不算不一樣', () => {
    const rows = comparisonRows({
      my: { food_category: 'oyod', processing_method: '剝皮' },
      rows: [
        row('food_category', ['oyod'], 'field'),
        row('processing_method', ['剝皮', '去魚鱗'], 'players'),
      ],
    })

    expect(rows).toEqual([
      {
        question: 'food_category',
        mine: 'oyod',
        values: ['oyod'],
        source: 'field',
        differs: false,
      },
      {
        question: 'processing_method',
        mine: '剝皮',
        values: ['剝皮', '去魚鱗'],
        source: 'players',
        differs: false,
      },
    ])
  })

  it('自己的選擇不在家人講的值裡才算不一樣（出現「改成…」），不管家人講的是田調還是玩家說的', () => {
    const rows = comparisonRows({
      my: { food_category: 'rahet', processing_method: '剝皮' },
      rows: [
        row('food_category', ['oyod'], 'field'),
        row('processing_method', ['去魚鱗'], 'players'),
      ],
    })

    expect(rows.map((item) => item.differs)).toEqual([true, true])
  })

  it('自己沒記的那一題不算不一樣（畫面寫「還沒記」）', () => {
    const rows = comparisonRows({
      my: {},
      rows: [row('food_category', ['oyod'], 'field'), row('processing_method', ['剝皮'], 'field')],
    })

    expect(rows.map((item) => [item.mine, item.differs])).toEqual([
      [null, false],
      [null, false],
    ])
    expect(NOT_RECORDED).toBe('還沒記')
  })

  it('家人沒有講（沒有田調也沒有玩家說法）：值為空（畫面寫「還沒有人說」），自己記了也不算不一樣', () => {
    const rows = comparisonRows({
      my: { food_category: 'oyod', processing_method: '剝皮' },
      rows: [row('food_category', [], 'none'), row('processing_method', [], 'none')],
    })

    expect(rows).toEqual([
      { question: 'food_category', mine: 'oyod', values: [], source: 'none', differs: false },
      { question: 'processing_method', mine: '剝皮', values: [], source: 'none', differs: false },
    ])
    expect(NOBODY_SAID).toBe('還沒有人說')
  })

  it('玩家說的標示是「（玩家說的）」', () => {
    expect(FROM_PLAYERS).toBe('（玩家說的）')
  })
})
