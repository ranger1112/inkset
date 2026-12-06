/**
 * 字数统计。
 *
 * 中文公众号文章几乎不用空格分词，`split(/\s+/)` 会把整篇算成 1 个字。
 * 这里按排版领域通行的口径统计：
 * - 中日韩文字按**字符**计
 * - 连续的拉丁字母 / 数字按**词**计（`state-of-the-art` 算 1 个）
 * - Markdown 标记符号与代码块不计入
 */
const CJK = /[぀-ヿ㐀-䶿一-鿿豈-﫿가-힯]/g;
const LATIN_WORD = /[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g;

function stripMarkdown(markdown: string): string {
  return (
    markdown
      // 围栏代码块整块剔除（行内代码的文字保留）
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/~~~[\s\S]*?~~~/g, " ")
      // 图片语法只保留 alt 文本
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
      // 链接语法只保留文字
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      // 分隔线整行剔除（否则 `---` 会被拆成字母）
      .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, " ")
      // 列表标记只去行首那一个，不碰词中间的连字符
      .replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gm, " ")
      // 标题井号、引用符
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, " ")
      .replace(/^[ \t]*>[ \t]?/gm, " ")
      // 强调与行内代码的包裹符
      .replace(/[*_~`]/g, " ")
  );
}

export function countWords(markdown: string): number {
  const plain = stripMarkdown(markdown);
  const cjk = plain.match(CJK)?.length ?? 0;
  const latin = plain.replace(CJK, " ").match(LATIN_WORD)?.length ?? 0;
  return cjk + latin;
}
