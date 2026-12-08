/** 捲動位置小數造成的誤差：差 1px 以內仍算完整可見 */
const TOLERANCE_PX = 1

const overlap = (card, start, end) =>
  Math.max(0, Math.min(card.left + card.width, end) - Math.max(card.left, start))

/** 卡的左右兩邊都在可視範圍 [start, end] 內（容許 1px） */
export const isFullyVisible = (card, start, end) =>
  card.left >= start - TOLERANCE_PX && card.left + card.width <= end + TOLERANCE_PX

/**
 * 分組頁一排魚卡目前看到第幾到第幾條，以及「上一條」「下一條」能不能按、要捲到哪。
 * 沒有任何一張完整可見時，以占可視範圍最多的那張為 X。
 * @param {{ viewportWidth: number, scrollLeft: number, cards: Array<{ left: number, width: number }> }} input
 *   cards 的 left 是相對於捲動區開頭的位置
 */
export function rowPosition({ viewportWidth, scrollLeft, cards }) {
  const start = scrollLeft
  const end = scrollLeft + viewportWidth
  const visible = cards
    .map((card, index) => index)
    .filter((index) => isFullyVisible(cards[index], start, end))

  let firstIndex
  let lastIndex
  if (visible.length) {
    firstIndex = visible[0]
    lastIndex = visible[visible.length - 1]
  } else {
    firstIndex = cards.reduce(
      (best, card, index) =>
        overlap(card, start, end) > overlap(cards[best], start, end) ? index : best,
      0
    )
    lastIndex = firstIndex
  }

  const total = cards.length
  const first = firstIndex + 1
  const last = lastIndex + 1
  const range = first === last ? `${first}` : `${first}–${last}`
  const atStart = scrollLeft <= TOLERANCE_PX

  return {
    first,
    last,
    total,
    label: `第 ${range} 條，共 ${total} 條`,
    canPrev: !(first === 1 && atStart),
    canNext: !(visible.length && lastIndex === total - 1),
    prevLeft: cards[Math.max(0, firstIndex - 1)]?.left ?? 0,
    nextLeft: cards[Math.min(total - 1, firstIndex + 1)]?.left ?? 0,
  }
}
