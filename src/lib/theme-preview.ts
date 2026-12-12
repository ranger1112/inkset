import { SAMPLE_TOKENS } from "./theme-defaults";
import { tokensSchema } from "./theme-schema";

/**
 * 画廊卡片真正用到的 token 子集。
 *
 * 列表接口不再下发完整 tokens（最坏情况下单条可达 64KB，一页最多 100 条），
 * 只保留卡片样张需要的颜色与边框；排版页需要完整 tokens，走各自的查询。
 */
export type PreviewTokens = {
  page: {
    background?: string;
    color?: string;
    fontFamily?: string;
    fontSize?: string;
    lineHeight?: string;
  };
  headings: { h2: { borderLeft?: string; fontSize?: string } };
  link: { color?: string };
  inlineCode: { color?: string };
  codeBlock: { background?: string; color?: string };
  blockquote: { borderLeft?: string; color?: string };
};

export function pickPreviewTokens(raw: unknown): PreviewTokens {
  const parsed = tokensSchema.safeParse(raw);
  // 历史记录不符合当前 schema 时退回默认样式，避免整卡崩溃
  const tokens = parsed.success ? parsed.data : SAMPLE_TOKENS;

  return {
    page: {
      background: tokens.page.background,
      color: tokens.page.color,
      fontFamily: tokens.page.fontFamily,
      fontSize: tokens.page.fontSize,
      lineHeight: tokens.page.lineHeight,
    },
    headings: {
      h2: {
        borderLeft: tokens.headings.h2.borderLeft,
        fontSize: tokens.headings.h2.fontSize,
      },
    },
    link: { color: tokens.link.color },
    inlineCode: { color: tokens.inlineCode.color },
    codeBlock: {
      background: tokens.codeBlock.background,
      color: tokens.codeBlock.color,
    },
    blockquote: {
      borderLeft: tokens.blockquote.borderLeft,
      color: tokens.blockquote.color,
    },
  };
}
