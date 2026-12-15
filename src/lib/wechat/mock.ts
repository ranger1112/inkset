import { createHash, randomUUID } from "node:crypto";
import type { RemoteDraft, WeChatArticle, WeChatImage, WeChatProvider } from "./types";

type MockStore = Map<string, WeChatArticle>;

const globalForMock = globalThis as unknown as { __inksetWeChatMock?: MockStore };
const store = (globalForMock.__inksetWeChatMock ??= new Map());

function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 24);
}

export const mockWeChatProvider: WeChatProvider = {
  async uploadBodyImage(image: WeChatImage) {
    return { url: `https://mmbiz.qpic.cn/mock/body-${digest(image.bytes)}.${image.mime.split("/")[1]}` };
  },
  async uploadCover(image: WeChatImage) {
    const key = digest(image.bytes);
    return {
      mediaId: `mock-cover-${key}`,
      url: `https://mmbiz.qpic.cn/mock/cover-${key}.${image.mime.split("/")[1]}`,
    };
  },
  async addDraft(article) {
    const mediaId = `mock-draft-${randomUUID()}`;
    store.set(mediaId, { ...article });
    return { mediaId };
  },
  async getDraft(mediaId): Promise<RemoteDraft | null> {
    const article = store.get(mediaId);
    return article ? { mediaId, article: { ...article } } : null;
  },
  async updateDraft(mediaId, article) {
    if (!store.has(mediaId)) throw new Error("微信草稿不存在");
    store.set(mediaId, { ...article });
  },
};

/** 仅用于本地/CI 模拟“作者在微信后台改了稿”。 */
export function editMockDraft(mediaId: string, patch: Partial<WeChatArticle>) {
  const current = store.get(mediaId);
  if (!current) return false;
  store.set(mediaId, { ...current, ...patch });
  return true;
}
