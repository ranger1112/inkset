import { marked } from "marked";

export type PublishIssueKind = "list" | "table" | "link" | "code" | "image";

export type PublishIssue = {
  id: string;
  kind: PublishIssueKind;
  level: "info" | "warning";
  title: string;
  detail: string;
  /** 对应预览根 section 下的第几个块，用来定位原文。 */
  blockIndex: number;
};

function textOf(element: Element | null) {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** 输入取 textarea.value，与 marked 一样使用 LF 换行，偏移可直接用于选区。 */
export function markdownBlockRanges(source: string) {
  const ranges: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const token of marked.lexer(source, { gfm: true, breaks: true })) {
    // 重复的链接定义可能被 lexer 略过，按原文顺序定位完整块。
    const start = source.indexOf(token.raw, cursor);
    if (start < 0) break;
    cursor = start + token.raw.length;
    // renderMarkdown 将原始 HTML 转成文本，这三类都不占 article.children 的位置。
    if (token.type === "space" || token.type === "def" || token.type === "html") continue;
    ranges.push({ start, end: start + token.raw.replace(/\n+$/, "").length });
  }
  return ranges;
}

/**
 * 发布前检查只读复制用的 HTML，不改内容，也不往复制结果里写标记。
 *
 * 表格宽度是估算：公众号正文实际宽度、字体和客户端都可能影响换行，
 * 所以这里用“列数 + 每列最长文本”给出风险提示，而不是断言一定溢出。
 */
export function inspectPublishHtml(html: string): PublishIssue[] {
  if (!html) return [];

  const template = document.createElement("template");
  template.innerHTML = html;
  const article = template.content.firstElementChild;
  if (!article) return [];

  const issues: PublishIssue[] = [];

  Array.from(article.children).forEach((block, blockIndex) => {
    const images = block.querySelectorAll("img");
    if (images.length) {
      const missing = block.querySelectorAll("img[data-inkset-image]:not([src])").length;
      issues.push({
        id: `image-${blockIndex}`,
        kind: "image",
        level: missing ? "warning" : "info",
        title: missing ? "本机缺少图片" : "粘贴后核对图片",
        detail: missing
          ? `此处有 ${missing} 张图片在当前浏览器中无法读取，复制时会保留缺图标记。`
          : `此处有 ${images.length} 张图片。请在公众号草稿中核对，缺图可从「图片」面板单独复制或下载本机原图。`,
        blockIndex,
      });
    }

    const lists = Array.from(block.querySelectorAll("ul, ol"));
    if (block.matches("ul, ol")) lists.unshift(block);
    if (lists.length) {
      const items = lists.reduce(
        (total, list) => total + list.querySelectorAll(":scope > li").length,
        0,
      );
      issues.push({
        id: `list-${blockIndex}`,
        kind: "list",
        level: "info",
        title: "列表会转换为段落",
        detail: `${items} 个列表项会导出为带符号的段落，缩进保留，但公众号里不再是列表结构。`,
        blockIndex,
      });
    }

    const table = block.querySelector("table");
    if (table) {
      const rows = Array.from(table.querySelectorAll("tr"));
      const columns = Math.max(0, ...rows.map((row) => row.children.length));
      const widths = Array.from({ length: columns }, () => 4);
      rows.forEach((row) => {
        Array.from(row.children).forEach((cell, index) => {
          widths[index] = Math.max(
            widths[index] ?? 4,
            Math.min(28, textOf(cell).length),
          );
        });
      });
      const estimate = widths.reduce((sum, width) => sum + width * 7 + 18, 0);
      const tooWide = estimate > 330;
      const tooManyColumns = columns > 5 && !tooWide;
      if (tooWide || tooManyColumns) {
        issues.push({
          id: `table-${blockIndex}`,
          kind: "table",
          level: "warning",
          title: tooWide ? "表格可能放不下窄屏" : "表格列数较多",
          detail: tooWide
            ? `约 ${columns} 列，估算最小宽度 ${Math.round(estimate)}px；公众号正文可能横向裁切。`
            : `约 ${columns} 列，窄屏下每列会很窄，复制后可能挤压或横向裁切。`,
          blockIndex,
        });
      }
    }

    const externalLinks = Array.from(block.querySelectorAll("a[href]"))
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => {
        if (!/^https?:/i.test(href)) return false;
        try {
          return new URL(href).hostname !== "mp.weixin.qq.com";
        } catch {
          return true;
        }
      });

    // 公众号模式把链接渲染成「文字 (URL)」的 span，没有 <a>；从可见文本再补一遍。
    const textOutsideCode = block.cloneNode(true) as Element;
    textOutsideCode.querySelectorAll("pre").forEach((node) => node.remove());
    const visibleUrls = Array.from(
      (textOutsideCode.textContent ?? "").matchAll(/https?:\/\/[^\s）)]+/g),
      (match) => match[0].replace(/[.,;:!?。，；：！？]+$/, ""),
    ).filter((href) => {
      try {
        return new URL(href).hostname !== "mp.weixin.qq.com";
      } catch {
        return true;
      }
    });

    const linkTargets = Array.from(new Set([...externalLinks, ...visibleUrls]));
    if (linkTargets.length) {
      issues.push({
        id: `link-${blockIndex}`,
        kind: "link",
        level: "warning",
        title: "外链可能无法点击",
        detail: `${linkTargets.length} 个外链会以「文字 + URL」展示，公众号可能改写或去掉跳转，建议把链接放到文末。`,
        blockIndex,
      });
    }

    const pre = block.querySelector("pre");
    if (pre) {
      const lines = (pre.textContent ?? "").split("\n");
      const longest = Math.max(0, ...lines.map((line) => line.length));
      if (longest > 48) {
        issues.push({
          id: `code-${blockIndex}`,
          kind: "code",
          level: "warning",
          title: "代码长行可能溢出",
          detail: `最长一行 ${longest} 个字符，公众号不会保留代码横向滚动，建议手动换行。`,
          blockIndex,
        });
      }
    }
  });

  return issues;
}
