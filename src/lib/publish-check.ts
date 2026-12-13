export type PublishIssueKind = "list" | "table" | "link" | "code";

export type PublishIssue = {
  id: string;
  kind: PublishIssueKind;
  level: "info" | "warning";
  title: string;
  detail: string;
  /** 对应预览根 section 下的第几个块，用来定位原文。 */
  blockIndex: number;
  /** 在 Markdown 里也能搜到的一小段文字，用来定位编辑区光标。 */
  anchor: string;
};

function textOf(element: Element | null) {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function anchorOf(element: Element | null) {
  return textOf(element).slice(0, 32);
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
        anchor: anchorOf(lists[0].querySelector("li")),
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
          anchor: anchorOf(table.querySelector("th, td")),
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
        anchor: linkTargets[0].slice(0, 48),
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
          anchor: lines.find((line) => line.length > 48)?.trim().slice(0, 32) ?? "",
        });
      }
    }
  });

  return issues;
}
