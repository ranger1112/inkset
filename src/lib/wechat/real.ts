import { WeChatError, type RemoteDraft, type WeChatArticle, type WeChatImage, type WeChatProvider } from "./types";

const API = "https://api.weixin.qq.com/cgi-bin";
type TokenCache = { appId: string; token: string; expiresAt: number };
const globalForToken = globalThis as unknown as { __inksetWeChatToken?: TokenCache };

async function json(response: Response) {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    errcode?: number;
    errmsg?: string;
  };
  if (!response.ok || (typeof data.errcode === "number" && data.errcode !== 0)) {
    throw new WeChatError(
      typeof data.errmsg === "string" ? data.errmsg : `微信接口返回 ${response.status}`,
    );
  }
  return data;
}

async function accessToken(appId: string, appSecret: string) {
  const cached = globalForToken.__inksetWeChatToken;
  if (cached && cached.appId === appId && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }
  const response = await fetch(
    `${API}/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`,
    { cache: "no-store" },
  );
  const data = await json(response);
  if (typeof data.access_token !== "string") throw new WeChatError("微信未返回 access_token");
  globalForToken.__inksetWeChatToken = {
    appId,
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in) || 7200) * 1000,
  };
  return data.access_token;
}

function form(image: WeChatImage) {
  const data = new FormData();
  data.append(
    "media",
    new Blob([new Uint8Array(image.bytes)], { type: image.mime }),
    image.filename,
  );
  return data;
}

export function createRealWeChatProvider(appId: string, appSecret: string): WeChatProvider {
  async function token() {
    return accessToken(appId, appSecret);
  }

  return {
    async uploadBodyImage(image) {
      const response = await fetch(
        `${API}/media/uploadimg?access_token=${encodeURIComponent(await token())}`,
        { method: "POST", body: form(image) },
      );
      const data = await json(response);
      if (typeof data.url !== "string") throw new WeChatError("微信未返回正文图片地址");
      return { url: data.url };
    },
    async uploadCover(image) {
      const response = await fetch(
        `${API}/material/add_material?access_token=${encodeURIComponent(await token())}&type=image`,
        { method: "POST", body: form(image) },
      );
      const data = await json(response);
      if (typeof data.media_id !== "string") throw new WeChatError("微信未返回封面素材 ID");
      return {
        mediaId: data.media_id,
        url: typeof data.url === "string" ? data.url : undefined,
      };
    },
    async addDraft(article) {
      const response = await fetch(
        `${API}/draft/add?access_token=${encodeURIComponent(await token())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ articles: [draftPayload(article)] }),
        },
      );
      const data = await json(response);
      if (typeof data.media_id !== "string") throw new WeChatError("微信未返回草稿 media_id");
      return { mediaId: data.media_id };
    },
    async getDraft(mediaId): Promise<RemoteDraft | null> {
      const response = await fetch(
        `${API}/draft/get?access_token=${encodeURIComponent(await token())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ media_id: mediaId }),
        },
      );
      const data = await json(response);
      const item = Array.isArray(data.news_item) ? data.news_item[0] : null;
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      return {
        mediaId,
        article: {
          title: String(row.title ?? ""),
          author: String(row.author ?? ""),
          digest: String(row.digest ?? ""),
          content: String(row.content ?? ""),
          thumbMediaId: String(row.thumb_media_id ?? ""),
        },
      };
    },
    async updateDraft(mediaId, article) {
      const response = await fetch(
        `${API}/draft/update?access_token=${encodeURIComponent(await token())}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ media_id: mediaId, index: 0, articles: draftPayload(article) }),
        },
      );
      await json(response);
    },
  };
}

function draftPayload(article: WeChatArticle) {
  return {
    title: article.title,
    author: article.author,
    digest: article.digest,
    content: article.content,
    thumb_media_id: article.thumbMediaId,
    need_open_comment: 0,
    only_fans_can_comment: 0,
  };
}
