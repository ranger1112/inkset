import assert from "node:assert/strict";
import type { Page } from "puppeteer-core";

const editor = 'textarea[aria-label="Markdown 正文"]';

export async function replaceMarkdown(page: Page, text: string) {
  // fill() 先清空 DOM 再聚焦，React 可能在输入前把旧正文写回受控文本框。
  await page.waitForSelector(`${editor}:not([readonly])`);
  await page.focus(editor);
  await page.$eval(editor, (el) => (el as HTMLTextAreaElement).select());
  await page.keyboard.sendCharacter(text);
  const actual = await page.$eval(editor, (el) => (el as HTMLTextAreaElement).value);
  assert.equal(actual, text, "应整篇替换 Markdown 正文");
}
