import { createHash } from "node:crypto";
import { z } from "zod";
import { getDraft } from "@/lib/drafts";
import { prisma } from "@/lib/prisma";
import { renderMarkdown } from "@/lib/render";
import { tokensSchema } from "@/lib/theme-schema";
import { canUseWeChat, getWeChatConfig } from "./config";
import { getWeChatProvider } from "./index";
import { WeChatError, type WeChatArticle, type WeChatImage } from "./types";

const imageDataSchema = z.object({
  id: z.string().regex(/^[a-f0-9-]{36}$/),
  dataUrl: z.string().startsWith("data:image/"),
  name: z.string().max(120).optional(),
});

export const wechatSyncSchema = z.object({
  draftId: z.string().min(1),
  title: z.string().trim().min(1).max(32),
  author: z.string().trim().max(16),
  digest: z.string().trim().max(120),
  coverImageId: z.string().min(1),
  removeFirstHeading: z.boolean().default(true),
  tokens: tokensSchema,
  images: z.array(imageDataSchema).max(20),
  forceNew: z.boolean().optional(),
});

export class SyncError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function firstHeading(markdown: string) {
  const match = /^\s*#\s+(.+)$/m.exec(markdown);
  return match ? match[1].replace(/[*_`~]/g, "").trim().slice(0, 32) : "";
}

function withoutFirstHeading(markdown: string) {
  return markdown.replace(/^\s*#\s+[^\n]*(?:\r?\n)+/, "");
}

function decodeImage(dataUrl: string, name?: string): WeChatImage {
  const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([a-zA-Z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new SyncError("图片数据不合法", 400, "invalid_image");
  const mime = match[1];
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > 1024 * 1024) {
    throw new SyncError(`图片「${name ?? "未命名"}」超过 1 MB`, 413, "image_too_large");
  }
  if (bytes.length === 0) throw new SyncError("图片数据为空", 400, "invalid_image");
  const extension = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
  return { bytes, mime, filename: `${(name ?? "image").replace(/\.[^.]+$/, "")}.${extension}` };
}

function digestArticle(article: WeChatArticle) {
  return sha256(JSON.stringify({
    title: article.title,
    author: article.author,
    digest: article.digest,
    content: article.content,
    thumb: article.thumbMediaId,
  }));
}

function escapeAttr(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

async function uploadImage(
  provider: ReturnType<typeof getWeChatProvider>,
  appId: string,
  kind: "body" | "cover",
  image: WeChatImage,
) {
  const digest = sha256(image.bytes);
  const existing = await prisma.weChatAsset.findUnique({
    where: { appId_kind_digest: { appId, kind, digest } },
  });
  if (existing) return existing;
  if (kind === "body") {
    const uploaded = await provider.uploadBodyImage(image);
    return prisma.weChatAsset.create({
      data: { appId, kind, digest, remoteId: uploaded.url, url: uploaded.url },
    });
  }
  const uploaded = await provider.uploadCover(image);
  return prisma.weChatAsset.create({
    data: { appId, kind, digest, remoteId: uploaded.mediaId, url: uploaded.url },
  });
}

export async function syncWeChatDraft(userId: string, input: z.infer<typeof wechatSyncSchema>) {
  const config = getWeChatConfig();
  if (!canUseWeChat(config, userId)) {
    throw new SyncError("当前账号没有公众号同步权限", 403, "forbidden");
  }
  const draft = await getDraft(userId, input.draftId);
  if (!draft) throw new SyncError("草稿不存在", 404, "draft_not_found");

  const provider = getWeChatProvider(config);
  const key = { draftId_appId: { draftId: draft.id, appId: config.appId } };
  const title = input.title.trim() || firstHeading(draft.markdown) || "无标题文章";
  const author = input.author.trim();
  const digest = input.digest.trim();
  const markdown = input.removeFirstHeading ? withoutFirstHeading(draft.markdown) : draft.markdown;
  const imagePayload = new Map(input.images.map((image) => [image.id, image]));

  // 先保证有一行，再用条件 UPDATE 抢锁；多标签页同时点击时只有一个能写微信。
  let record = await prisma.weChatDraftSync.upsert({
    where: key,
    create: {
      userId,
      draftId: draft.id,
      appId: config.appId,
      accountName: config.accountName,
      title,
      author,
      digest,
      status: "idle",
    },
    update: {},
  });
  if (record.status === "syncing" && Date.now() - record.updatedAt.getTime() < 120_000) {
    throw new SyncError("这篇稿正在同步，请稍后再试", 409, "syncing");
  }
  if (record.status === "pending_check" && !input.forceNew) {
    throw new SyncError("上次同步结果待核对，请先在微信草稿箱确认或另存新稿", 409, "pending_check");
  }

  const staleBefore = new Date(Date.now() - 120_000);
  const locked = await prisma.weChatDraftSync.updateMany({
    where: {
      id: record.id,
      OR: [{ status: { not: "syncing" } }, { updatedAt: { lt: staleBefore } }],
    },
    data: { userId, accountName: config.accountName, title, author, digest, status: "syncing", error: null },
  });
  if (locked.count === 0) {
    throw new SyncError("这篇稿正在同步，请稍后再试", 409, "syncing");
  }
  record = await prisma.weChatDraftSync.findUniqueOrThrow({ where: { id: record.id } });

  let creating = false;
  try {
    if (record.mediaId && !input.forceNew) {
      const remote = await provider.getDraft(record.mediaId);
      if (!remote) {
        await prisma.weChatDraftSync.update({
          where: { id: record.id },
          data: { status: "error", error: "微信草稿已不存在" },
        });
        throw new SyncError("微信草稿已被删除或发布，请另存为新草稿", 409, "remote_missing");
      }
      const remoteDigest = digestArticle(remote.article);
      if (record.remoteDigest && remoteDigest !== record.remoteDigest) {
        await prisma.weChatDraftSync.update({
          where: { id: record.id },
          data: { status: "conflict", remoteDigest },
        });
        throw new SyncError("微信端已有改动，请查看后另存新稿", 409, "remote_changed", {
          mediaId: record.mediaId,
        });
      }
    }

    let html = renderMarkdown(markdown, input.tokens, {
      mode: "wechat",
      breaks: true,
      localImages: true,
      stripTopPadding: true,
    });
    const imageIds = Array.from(
      new Set(Array.from(html.matchAll(/data-inkset-image="([^"]+)"/g), (match) => match[1])),
    );
    const missing = imageIds.filter((id) => !imagePayload.has(id));
    if (missing.length) {
      throw new SyncError(`缺少 ${missing.length} 张正文图片，请在本机图片面板重新插入`, 422, "missing_images", { missing });
    }

    for (const id of imageIds) {
      const image = decodeImage(imagePayload.get(id)!.dataUrl, imagePayload.get(id)!.name);
      const asset = await uploadImage(provider, config.appId, "body", image);
      if (!asset.url) throw new SyncError("微信正文图片地址缺失", 502, "wechat_error");
      html = html.replaceAll(`data-inkset-image="${id}"`, `src="${escapeAttr(asset.url)}"`);
    }
    if (html.length > 20_000) {
      throw new SyncError(`正文约 ${html.length} 字符，超过公众号 2 万字符上限`, 413, "content_too_long", { length: html.length });
    }
    if (Buffer.byteLength(html, "utf8") > 1024 * 1024) {
      throw new SyncError("正文 HTML 超过 1 MB，请缩短或拆分文章", 413, "content_too_large");
    }

    const coverPayload = imagePayload.get(input.coverImageId);
    if (!coverPayload) throw new SyncError("请选择一张本机图片作为封面", 422, "missing_cover");
    const cover = await uploadImage(
      provider,
      config.appId,
      "cover",
      decodeImage(coverPayload.dataUrl, coverPayload.name),
    );

    const article: WeChatArticle = {
      title,
      author,
      digest,
      content: html,
      thumbMediaId: cover.remoteId,
    };
    const submittedDigest = digestArticle(article);
    let mediaId = record.mediaId;
    if (mediaId && !input.forceNew) {
      await provider.updateDraft(mediaId, article);
    } else {
      creating = true;
      mediaId = (await provider.addDraft(article)).mediaId;
      creating = false;
    }
    const remote = await provider.getDraft(mediaId).catch(() => null);
    const saved = await prisma.weChatDraftSync.update({
      where: { id: record.id },
      data: {
        mediaId,
        coverMediaId: cover.remoteId,
        title,
        author,
        digest,
        status: "synced",
        submittedDigest,
        remoteDigest: remote ? digestArticle(remote.article) : submittedDigest,
        lastSyncedAt: new Date(),
        error: null,
      },
    });
    return {
      mediaId,
      accountName: config.accountName,
      status: saved.status,
      lastSyncedAt: saved.lastSyncedAt,
      mock: config.mock,
    };
  } catch (error) {
    const status = error instanceof SyncError ? error.status : 502;
    const code = error instanceof SyncError ? error.code : error instanceof WeChatError ? error.code : "wechat_error";
    const message = error instanceof Error ? error.message : "同步失败";
    await prisma.weChatDraftSync.update({
      where: { id: record.id },
      data: {
        status: creating ? "pending_check" : code === "remote_changed" ? "conflict" : "error",
        error: message.slice(0, 300),
      },
    }).catch(() => undefined);
    if (error instanceof SyncError) throw error;
    throw new SyncError(message, status, code);
  }
}

export async function getWeChatSyncState(userId: string, draftId: string) {
  const config = getWeChatConfig();
  if (!canUseWeChat(config, userId)) return null;
  return prisma.weChatDraftSync.findFirst({
    where: { draftId, appId: config.appId, userId },
    select: {
      mediaId: true,
      status: true,
      title: true,
      author: true,
      digest: true,
      lastSyncedAt: true,
      error: true,
    },
  });
}
