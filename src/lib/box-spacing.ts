/**
 * CSS `margin` / `padding` 简写的展开与回写。
 *
 * 规则（CSS 1~4 值）：
 * - 1 值：四边相同
 * - 2 值：上下 / 左右
 * - 3 值：上 / 左右 / 下
 * - 4 值：上 / 右 / 下 / 左
 *
 * 微调面板里「段间距（上）」必须改 top，「段间距（下）」必须改 bottom；
 * 早期版本用 `split(/\s+/).slice(-1)` 取「下」，两值写法时改的其实是
 * 左右边距，四值写法时改的是左内边距——全错。
 */
export type BoxSpacing = {
  top: string;
  right: string;
  bottom: string;
  left: string;
};

export function parseBoxSpacing(raw: string | undefined, fallback: BoxSpacing): BoxSpacing {
  const parts = (raw ?? "").trim().split(/\s+/).filter(Boolean);
  switch (parts.length) {
    case 1:
      return { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
    case 2:
      return { top: parts[0], right: parts[1], bottom: parts[0], left: parts[1] };
    case 3:
      return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[1] };
    case 4:
      return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
    default:
      return fallback;
  }
}

/** 回写成最简写法，避免四值全等时把样式写成 `16px 16px 16px 16px` */
export function formatBoxSpacing(box: BoxSpacing): string {
  const { top, right, bottom, left } = box;
  if (top === right && right === bottom && bottom === left) return top;
  if (top === bottom && right === left) return `${top} ${right}`;
  if (right === left) return `${top} ${right} ${bottom}`;
  return `${top} ${right} ${bottom} ${left}`;
}
