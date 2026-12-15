export type WeChatImage = {
  bytes: Buffer;
  mime: string;
  filename: string;
};

export type WeChatArticle = {
  title: string;
  author: string;
  digest: string;
  content: string;
  thumbMediaId: string;
};

export type RemoteDraft = {
  mediaId: string;
  article: WeChatArticle;
};

export interface WeChatProvider {
  uploadBodyImage(image: WeChatImage): Promise<{ url: string }>;
  uploadCover(image: WeChatImage): Promise<{ mediaId: string; url?: string }>;
  addDraft(article: WeChatArticle): Promise<{ mediaId: string }>;
  getDraft(mediaId: string): Promise<RemoteDraft | null>;
  updateDraft(mediaId: string, article: WeChatArticle): Promise<void>;
}

export class WeChatError extends Error {
  constructor(
    message: string,
    readonly status = 502,
    readonly code = "wechat_error",
  ) {
    super(message);
  }
}
