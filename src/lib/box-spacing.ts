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
      return { ...fallback };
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

/**
 * 给裸数字补 `px`。
 *
 * CSS 只允许 `0` 不带单位；`margin: 12 0 20px` 会让浏览器**整条声明失效**。
 * 输入框允许用户敲裸数字（比强制选单位顺手），写进 tokens 前必须补齐。
 * `0` 保持裸写——`0px` 也能用，但裸 `0` 更短，且不会和「无单位」的
 * 行高混淆。
 */
export function normalizeLength(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  // 纯数字 → 补 px
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return parseFloat(trimmed) === 0 ? "0" : `${trimmed}px`;
  }
  return trimmed;
}

/** 只回写指定边；保留其它三边的单位和 auto，也不修改 fallback。 */
export function withBoxSpacingEdge(
  spacing: string | undefined,
  fallback: BoxSpacing,
  edge: "top" | "bottom",
  value: string,
): string {
  const box = parseBoxSpacing(spacing, fallback);
  return formatBoxSpacing({ ...box, [edge]: normalizeLength(value) });
}

/** 段落历史换算只支持这些单位，不能扩大范围而改变旧主题的显示。 */
export function scaleSpacingLength(value: string, factor: number): string {
  const match = String(value).match(/^(-?\d+(?:\.\d+)?)(px|em|rem|%)$/);
  if (!match) return value;
  const scaled = Math.round(parseFloat(match[1]) * factor * 100) / 100;
  return `${scaled}${match[2]}`;
}

/** 把长度列表里每个裸数字都补上 px */
export function normalizeLengthList(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map(normalizeLength)
    .join(" ");
}

/**
 * 相邻段落之间的视觉间距。
 *
 * 相邻块级元素的 `margin-bottom` 和下一段的 `margin-top` 会**折叠**，
 * 取两者较大值而不是相加。所以「上边距 10 / 下边距 20」看起来和
 * 「上 0 / 下 20」一模一样——这正是用户反馈「调段间距没反应」的原因。
 *
 * 微调面板据此改成一个「段间距」值：它同时写进上下两边，
 * 折叠后仍是这个值，所见即所得。
 */
export function parsePxValue(raw: string | undefined): number | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const match = value.match(/^(-?\d+(?:\.\d+)?)(px)?$/);
  if (!match) return null;
  return parseFloat(match[1]);
}

/**
 * 把 margin 简写折叠后的上下间距取出来，作为单值输入框的显示值。
 *
 * 取 `max(top, bottom)` 才是用户真正看到的间距；两边都有值时
 * 显示较小的一边会让输入框显示一个「不生效」的数字。
 */
export function effectiveBlockSpacing(
  margin: string | undefined,
  fallback: BoxSpacing,
): string {
  const box = parseBoxSpacing(margin, fallback);
  const top = parsePxValue(box.top);
  const bottom = parsePxValue(box.bottom);

  if (top === null && bottom === null) return box.bottom;
  if (top === null) return box.bottom;
  if (bottom === null) return box.top;
  return top >= bottom ? box.top : box.bottom;
}

/** 把同一个间距同时写进上下两边，保持左右与其它值不变 */
export function withUniformBlockSpacing(
  margin: string | undefined,
  fallback: BoxSpacing,
  spacing: string,
): string {
  const box = parseBoxSpacing(margin, fallback);
  const value = normalizeLength(spacing);
  box.top = value;
  box.bottom = value;
  return normalizeLengthList(formatBoxSpacing(box));
}
