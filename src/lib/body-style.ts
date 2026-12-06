import type { ThemeTokens } from "./theme-schema";

/**
 * 「正文」实际生效的样式。
 *
 * 渲染器把 `paragraph` 的样式直接写到 `<p>` 上，而段落自己写了
 * fontSize / lineHeight / color 时，会盖掉 `page` 上的同名值。
 * 微调面板必须读这个合成值——直接读 `page.*` 会显示一个被覆盖掉的
 * 假值，改了也不生效（正是「调字号正文不动、只有列表项变」的原因：
 * listItem 没有 fontSize，才继承了 page）。
 */
export type BodyStyle = {
  fontSize: string | undefined;
  lineHeight: string | undefined;
  color: string | undefined;
};

export function resolveBodyStyle(tokens: ThemeTokens): BodyStyle {
  return {
    fontSize: tokens.paragraph.fontSize ?? tokens.page.fontSize,
    lineHeight: tokens.paragraph.lineHeight ?? tokens.page.lineHeight,
    color: tokens.paragraph.color ?? tokens.page.color,
  };
}

/**
 * 把「正文」改动同时写进 `page` 与 `paragraph`。
 *
 * 只写其中一层都会留下一份覆盖值：写 page 会被 paragraph 盖掉，
 * 写 paragraph 又会让没有单独声明的元素（列表、引用里的段落）
 * 与正文脱节。两层同步才是一致的。
 */
export function applyBodyStyle(
  tokens: ThemeTokens,
  patch: Partial<Record<keyof BodyStyle, string>>,
): ThemeTokens {
  const next = JSON.parse(JSON.stringify(tokens)) as ThemeTokens;

  if (patch.fontSize !== undefined) {
    next.page.fontSize = patch.fontSize;
    next.paragraph.fontSize = patch.fontSize;
  }
  if (patch.lineHeight !== undefined) {
    next.page.lineHeight = patch.lineHeight;
    next.paragraph.lineHeight = patch.lineHeight;
  }
  if (patch.color !== undefined) {
    next.page.color = patch.color;
    next.paragraph.color = patch.color;
  }

  return next;
}
