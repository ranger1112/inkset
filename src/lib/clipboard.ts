import { imageDataUrl, type LocalImage } from "./local-images";

/** 清除与公众号自带留白重复的外层边距，并用普通段落导出列表。 */
function wechatClipboardContent(source: string, imageUrls?: Map<string, string>) {
  const template = document.createElement("template");
  template.innerHTML = source;
  const root = template.content.firstElementChild;
  if (template.content.childElementCount === 1 && root?.tagName === "SECTION") {
    const article = root as HTMLElement;
    article.style.paddingLeft = "0";
    article.style.paddingRight = "0";
    // 公众号正文自带顶部位置，保留主题上内边距会在首段前留下删不掉的空白。
    article.style.paddingTop = "0";
    article.style.marginLeft = "0";
    article.style.marginRight = "0";
    article.style.marginTop = "0";
  }
  const lists = Array.from(template.content.querySelectorAll<HTMLOListElement | HTMLUListElement>("ol, ul"));
  // 先处理子列表。外层缩进和主题边距留在各自的 section 上，自然保留嵌套层级。
  const paragraphBreaks: Element[] = [];
  for (const list of lists.reverse()) {
    const group = document.createElement("section");
    group.style.margin = list.style.margin;
    group.style.paddingLeft = list.style.paddingLeft;
    const ordered = list.tagName === "OL";
    const start = ordered ? Number(list.getAttribute("start") ?? 1) : 1;
    for (const [index, item] of Array.from(list.children).entries()) {
      if (item.tagName === "LI") {
        appendListItem(group, item as HTMLLIElement, ordered ? `${start + index}. ` : "• ", paragraphBreaks);
      }
    }
    list.replaceWith(group);
  }

  for (const img of template.content.querySelectorAll<HTMLImageElement>("img[data-inkset-image]")) {
    const url = imageUrls?.get(img.dataset.inksetImage!);
    if (url) {
      img.src = url;
      img.removeAttribute("data-inkset-image");
    } else {
      img.replaceWith(`【缺图 · ${img.alt}】`);
    }
  }

  // 在生成纯文本前保留富文本，确保 br 和 img 在 text/html 中仍是原来的元素。
  const html = template.innerHTML;
  for (const block of paragraphBreaks) block.before("\n");
  for (const br of template.content.querySelectorAll("br")) br.replaceWith("\n");
  for (const img of template.content.querySelectorAll("img")) img.replaceWith(img.alt);
  return { html, plain: template.content.textContent ?? "" };
}

function unwrapListText(span: Element | null) {
  // 这是 renderMarkdown 给列表行内正文添加的包装，内部的强调、链接和代码样式原样保留。
  if (span?.matches('span[style="display:inline"]')) span.replaceWith(...Array.from(span.childNodes));
}

function appendListItem(group: HTMLElement, item: HTMLLIElement, marker: string, paragraphBreaks: Element[]) {
  let row: HTMLParagraphElement | undefined;
  let needsMarker = true;

  function appendBlock(block: Element) {
    if (group.childElementCount) paragraphBreaks.push(block);
    group.append(block);
  }

  function startRow(p = document.createElement("p")) {
    if (!p.hasAttribute("style")) p.style.cssText = item.style.cssText;
    else if (needsMarker && item.style.margin) p.style.margin = item.style.margin;
    if (needsMarker) p.prepend(marker);
    needsMarker = false;
    appendBlock(p);
    return p;
  }

  unwrapListText(item.firstElementChild);
  for (const node of Array.from(item.childNodes)) {
    // 仅用 Element 的类型断言读取模板节点，template.content 有自己的 ownerDocument。
    const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : null;
    if (element?.tagName === "P") {
      unwrapListText(element.firstElementChild);
      startRow(element as HTMLParagraphElement);
      row = undefined;
    } else if (element?.matches("section, blockquote, pre, table, hr, h1, h2, h3, h4, h5, h6, div")) {
      if (needsMarker) startRow();
      appendBlock(element);
      row = undefined;
    } else {
      row ??= startRow();
      row.append(node);
    }
  }
  if (needsMarker) startRow();
}

async function embedImages(source: string, images: LocalImage[]) {
  const urls = new Map<string, string>();
  for (const { id, blob } of images) urls.set(id, await imageDataUrl(blob));
  return wechatClipboardContent(source, urls);
}

export async function copyRichHtml(source: string, images: LocalImage[] = []): Promise<boolean> {
  const content = images.length ? embedImages(source, images) : wechatClipboardContent(source);
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      // 在点击事件内写入剪贴板，图片编码由 ClipboardItem 等待。
      const format = (key: "html" | "plain") => {
        const encode = (text: string) => new Blob([text], { type: `text/${key}` });
        return content instanceof Promise ? content.then((result) => encode(result[key])) : encode(content[key]);
      };
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": format("html"),
          "text/plain": format("plain"),
        }),
      ]);
      return true;
    } catch {
      // 继续尝试兜底方案
    }
  }

  const result = content instanceof Promise ? await content.catch(() => null) : content;
  if (!result) return false;
  const { html, plain } = result;
  const container = document.createElement("div");
  container.contentEditable = "true";
  container.innerHTML = html;
  container.style.position = "fixed";
  container.style.left = "-9999px";
  container.style.top = "0";
  document.body.appendChild(container);

  const range = document.createRange();
  range.selectNodeContents(container);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);

  // 原生选区复制会按布局重写 HTML。允许写入事件数据时，两条路径使用相同的内容。
  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData("text/html", html);
    event.clipboardData.setData("text/plain", plain);
    event.preventDefault();
  };
  document.addEventListener("copy", onCopy);
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", onCopy);
    selection?.removeAllRanges();
    container.remove();
  }
}
