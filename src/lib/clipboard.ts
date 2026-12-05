/**
 * 把 HTML 写进剪贴板。
 *
 * 微信公众号编辑器只认富文本粘贴，因此必须同时写 text/html 和 text/plain：
 * - 支持 ClipboardItem 的浏览器直接写多格式
 * - 否则退回到 contenteditable + execCommand("copy") 的老办法
 */
export async function copyRichHtml(html: string): Promise<boolean> {
  const plain = stripTags(html);

  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
      return true;
    } catch {
      // 继续尝试兜底方案
    }
  }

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

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  selection?.removeAllRanges();
  container.remove();
  return copied;
}

function stripTags(html: string) {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent ?? "";
}
