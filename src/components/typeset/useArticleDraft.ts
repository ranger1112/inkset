"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";

export type CloudDraft = { id: string; markdown: string; themeSlug: string; updatedAt: string };
type Pending = {
  markdown: string;
  base: string;
  edit: string;
  creationKey?: string;
  attempted?: string | boolean; // 旧本地记录仅标记是否尝试过保存。
};
type SaveState = "idle" | "saving" | "saved" | "error";
type SaveResult = { ok: true; id: string | null } | { ok: false };
const SAVE_DELAY = 1500;

/**
 * 未登录用户的正文与主题解耦：换主题只换皮肤，文章始终是同一篇。
 * 旧版本按 slug 分键存稿，读取时迁移一次，避免升级后丢稿。
 */
export const GUEST_ARTICLE_KEY = "inkset:draft";
const GUEST_DRAFT_PREFIX = "inkset:guest:draft:";
const GUEST_INDEX_KEY = "inkset:guest:draft-index";
const GUEST_INDEX_LIMIT = 30;
const LEGACY_VARIANT_KEY = "inkset:typeset-variant";

export type GuestDraftSummary = {
  id: string;
  title: string;
  themeSlug: string;
  updatedAt: string;
  pendingVariant?: { slug: string; value: string };
};

export function readStorage(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function readPending(key: string): Pending | null {
  try {
    const item = JSON.parse(readStorage(key) ?? "null");
    if (typeof item?.markdown !== "string" || typeof item.base !== "string" || typeof item.edit !== "string") {
      return null;
    }
    if (item.creationKey !== undefined && typeof item.creationKey !== "string") return null;
    return item;
  } catch {
    return null;
  }
}

function moveJournal(from: string, to: string, pending: Pending | null, undo: string | null) {
  const movedText = !pending || writeStorage(to, JSON.stringify(pending));
  const movedUndo = undo === null || writeStorage(`${to}:undo`, undo);
  if (movedText && movedUndo && (readPending(from)?.edit ?? null) === (pending?.edit ?? null)) {
    writeStorage(from, null);
    writeStorage(`${from}:undo`, null);
  }
}

function editId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function newGuestDraftId() {
  return editId();
}

export function guestDraftKey(id: string) {
  return `${GUEST_DRAFT_PREFIX}${id}`;
}

/** 每个未登录文档在每个主题下有自己的微调缓存，A/B 两篇不会互相覆盖。 */
export function themeVariantStorageKey(slug: string, guestId?: string | null) {
  return guestId
    ? `inkset:typeset-variant:guest:${guestId}:${slug}`
    : `inkset:typeset-variant:${slug}`;
}

export function guestDraftTitle(markdown: string) {
  const line = markdown.split(/\r?\n/).map((item) => item.trim()).find(Boolean) ?? "";
  const title = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/[*_`~>]/g, "")
    .trim();
  return (title || "无标题文章").slice(0, 60);
}

function readGuestIndex(): GuestDraftSummary[] {
  try {
    const parsed = JSON.parse(readStorage(GUEST_INDEX_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is GuestDraftSummary =>
        Boolean(item) &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.themeSlug === "string" &&
        typeof item.updatedAt === "string",
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, GUEST_INDEX_LIMIT);
  } catch {
    return [];
  }
}

function touchGuestIndex(summary: GuestDraftSummary) {
  const index = readGuestIndex();
  const next = [
    { ...index.find((item) => item.id === summary.id), ...summary },
    ...index.filter((item) => item.id !== summary.id),
  ].slice(0, GUEST_INDEX_LIMIT);
  return writeStorage(GUEST_INDEX_KEY, JSON.stringify(next));
}

function readLegacyVariant(slug: string) {
  const themed = readStorage(themeVariantStorageKey(slug));
  if (themed) return themed;
  const global = readStorage(LEGACY_VARIANT_KEY);
  try {
    return global && JSON.parse(global)?.slug === slug ? global : null;
  } catch {
    return null;
  }
}

function readLegacyGuestDraft(slug: string) {
  for (const key of [GUEST_ARTICLE_KEY, `inkset:draft:${slug}`, "inkset:studio-markdown"]) {
    const markdown = readStorage(key);
    if (markdown !== null) return { key, markdown, slug, variant: readLegacyVariant(slug) };
  }
  return null;
}

function storeGuestArticle(
  id: string, themeSlug: string, markdown: string, legacy: ReturnType<typeof readLegacyGuestDraft>,
) {
  // 索引不可写期间，刷新仍要从旧入口找回最新正文。保留其他标签页写入的版本。
  if (legacy && markdown !== legacy.markdown && readStorage(legacy.key) === legacy.markdown &&
      writeStorage(legacy.key, markdown)) {
    legacy.markdown = markdown;
  }
  const key = guestDraftKey(id);
  if (!writeStorage(key, markdown)) return false;
  const indexed = touchGuestIndex({
    id, themeSlug, title: guestDraftTitle(markdown), updatedAt: new Date().toISOString(),
    ...(legacy?.variant && { pendingVariant: { slug: legacy.slug, value: legacy.variant } }),
  });
  if (!indexed) {
    // 首次接管失败时保留旧入口，下次带 local 打开也能重新迁移。
    if (legacy && readStorage(legacy.key) === markdown && readStorage(key) === markdown) {
      writeStorage(key, null);
    }
    return false;
  }
  if (legacy && readStorage(legacy.key) === legacy.markdown) writeStorage(legacy.key, null);
  return true;
}

function clearLegacyVariant(slug: string, value: string) {
  for (const key of [themeVariantStorageKey(slug), LEGACY_VARIANT_KEY]) {
    if (readStorage(key) === value) writeStorage(key, null);
  }
}

/** 微调写入失败时，仅在原稿原主题下读取旧值，等下次打开时重试。 */
function migrateGuestVariant(summary: GuestDraftSummary, slug: string) {
  const pending = summary.pendingVariant;
  if (pending?.slug !== slug || typeof pending.value !== "string") return null;
  const key = themeVariantStorageKey(slug, summary.id);
  const saved = readStorage(key);
  if (saved === null && !writeStorage(key, pending.value)) return pending.value;
  if (saved === null || saved === pending.value) clearLegacyVariant(slug, pending.value);
  touchGuestIndex({ ...summary, pendingVariant: undefined });
  return null;
}

/**
 * 只改地址、不新增历史条目。
 *
 * 必须把 Next.js 写在 `history.state` 里的路由树原样带回去：
 * 传 `null` 会让后退/前进时路由器认不出目标条目，地址变了但页面
 * 还停在旧主题上（F01）。`setTypesetQuery` 和清理一次性参数都要走这里。
 */
export function replaceHistoryUrl(url: URL | string) {
  window.history.replaceState(window.history.state, "", url);
}

/**
 * 等 Next.js 把 `__NA` / 路由树写进 history.state 后再改地址。
 *
 * App Router 的 history 补丁是 hydration 之后的 effect 里安装的；
 * 首帧就 replaceState 会赶在补丁前把上一条历史写成 null，后退时
 * 路由器认不出条目。轮询几帧，拿到内部状态后再替换。
 */
export function whenRouterStateReady(callback: () => void, attempts = 120) {
  const tick = () => {
    if (window.history.state?.__NA || attempts <= 0) {
      callback();
      return;
    }
    attempts -= 1;
    window.setTimeout(tick, 16);
  };
  tick();
}

export function setTypesetQuery(name: "draft" | "local" | "variant", value: string) {
  const url = new URL(window.location.href);
  if (name === "draft") url.searchParams.delete("local");
  if (name === "local") url.searchParams.delete("draft");
  url.searchParams.set(name, value);
  replaceHistoryUrl(url);
}

function localDraftKey(owner: string, id: string) {
  return `inkset:article:${owner}:local:${id}`;
}

function readGuestHandoff(id: string, slug: string): { markdown: string; undo: string | null } | null {
  try {
    const snapshot = JSON.parse(readStorage(`inkset:guest-handoff:${id}`) ?? "null");
    if (snapshot?.slug === slug && typeof snapshot.markdown === "string" &&
        (snapshot.undo === null || typeof snapshot.undo === "string")) return snapshot;
  } catch { /* 无效的交接记录直接忽略。 */ }
  return null;
}

export function useArticleDraft(
  owner: string | undefined, slug: string, initialText: string, initial: CloudDraft | null,
  requestedDraftId: string | null, localId: string | null,
) {
  const guestKey = GUEST_ARTICLE_KEY;
  const keyForId = useCallback((id: string) => `inkset:article:${owner}:draft:${id}`, [owner]);
  // 排版页按账号、草稿和主题重挂载。每个实例只处理自己的请求和缓存。
  const doc = useRef({
    key: owner && requestedDraftId ? keyForId(requestedDraftId) : guestKey,
    id: owner ? requestedDraftId : null,
    localId: null as string | null,
    legacy: null as ReturnType<typeof readLegacyGuestDraft>,
    base: initialText,
    version: initial?.updatedAt,
    savedTheme: initial?.themeSlug ?? slug,
    targetTheme: slug,
    text: initialText,
    pending: null as Pending | null,
    undo: null as string | null,
    restored: false,
    conflict: false,
    unavailable: false,
    ready: false,
    request: null as Promise<boolean> | null,
  });
  const active = useRef(false);
  const [markdown, setMarkdown] = useState(initialText);
  const [canUndo, setCanUndo] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [restored, setRestored] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [draftError, setDraftError] = useState("");
  // 本机 localStorage 写入失败时不能再显示「已保存在本机」。
  const [localSaveFailed, setLocalSaveFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [guestVariantFallback, setGuestVariantFallback] = useState<string | null>(null);
  const [guestDrafts, setGuestDrafts] = useState<GuestDraftSummary[]>([]);
  const [loginHref, setLoginHref] = useState(`/login?next=/typeset/${slug}`);

  const finishGuestVariantMigration = useCallback(() => {
    if (!guestId || !guestVariantFallback) return;
    const legacy = doc.current.legacy;
    if (legacy) {
      if (legacy.variant !== guestVariantFallback || readStorage(legacy.key) !== legacy.markdown) return;
      legacy.variant = null;
    } else {
      const summary = readGuestIndex().find((item) => item.id === guestId);
      if (summary?.pendingVariant?.slug !== slug || summary.pendingVariant.value !== guestVariantFallback) return;
      touchGuestIndex({ ...summary, pendingVariant: undefined });
    }
    clearLegacyVariant(slug, guestVariantFallback);
    setGuestVariantFallback(null);
  }, [guestId, guestVariantFallback, slug]);

  const showDocument = useCallback(() => {
    if (!active.current) return;
    const d = doc.current;
    setMarkdown(d.text);
    setCanUndo(d.undo !== null);
    setConflict(d.conflict);
    setUnavailable(d.unavailable);
    setDirty(d.pending !== null);
  }, []);

  // 响应晚到时，只更新属于当前编辑记录的缓存，保留其他标签页随后写入的版本。
  const acknowledge = useCallback((base: string) => {
    const d = doc.current;
    if (!d.pending) return;
    const previous = d.pending;
    d.pending = previous.markdown === base ? null : { ...previous, base, attempted: undefined };
    if (readPending(d.key)?.edit === previous.edit) {
      writeStorage(d.key, d.pending && JSON.stringify(d.pending));
    }
  }, []);

  useLayoutEffect(() => {
    active.current = true;
    const d = doc.current;
    if (!d.ready) {
      if (owner) {
        if (d.id) {
          d.pending = readPending(d.key);
          d.unavailable = !initial && d.pending !== null;
          if (!initial && !d.unavailable) d.id = null;
        }
        if (!d.id) {
          d.localId = (!requestedDraftId && localId) || editId();
          d.key = localDraftKey(owner, d.localId);
          setTypesetQuery("local", d.localId);
          if (!localId && !requestedDraftId) {
            const oldKey = `inkset:article:${owner}:new:${slug}`;
            moveJournal(oldKey, d.key, readPending(oldKey), readStorage(`${oldKey}:undo`));
          }
          d.pending = readPending(d.key);
          const guest = localId && !requestedDraftId ? readGuestHandoff(localId, slug) : null;
          if (guest && !d.pending) {
            d.pending = { markdown: guest.markdown, base: d.base, edit: editId(), creationKey: d.localId };
            d.undo = guest.undo;
            const movedText = writeStorage(d.key, JSON.stringify(d.pending));
            const movedUndo = d.undo === null || writeStorage(`${d.key}:undo`, d.undo);
            if (movedText && movedUndo) writeStorage(`inkset:guest-handoff:${localId}`, null);
            // 未登录时按文档存的微调也要接到账号风格上，否则登录后正文回来了、样式丢了。
            const guestVariant = readStorage(themeVariantStorageKey(slug, localId));
            const ownerVariantKey = themeVariantStorageKey(slug);
            if (guestVariant && readStorage(ownerVariantKey) === null) {
              writeStorage(ownerVariantKey, guestVariant);
            }
          }
        }
        if (d.pending) {
          if (initial && d.pending.markdown === d.base) acknowledge(d.base);
          else if (initial && d.pending.base !== d.base && d.pending.attempted !== d.base) d.conflict = true;
          else {
            d.text = d.pending.markdown;
            if (initial && d.pending.attempted === d.base) acknowledge(d.base);
          }
        }
      } else {
        // 未登录文档按 local id 独立存；没有 local 参数时优先接管旧版单稿，
        // 否则老用户会以为升级后正文丢了。
        d.localId = localId ?? editId();
        d.key = guestDraftKey(d.localId);
        const saved = localId ? readStorage(d.key) : null;
        const legacy = saved === null ? readLegacyGuestDraft(slug) : null;
        // 首次使用才给示例，显式新建或已有其他草稿时从空白正文开始。
        d.text = saved ?? legacy?.markdown ?? (localId || readGuestIndex().length ? "" : initialText);
        d.restored = Boolean(d.text) && d.text !== initialText;
        setGuestId(d.localId);
        if (legacy && !storeGuestArticle(d.localId, slug, d.text, legacy)) {
          d.legacy = legacy;
          setGuestVariantFallback(legacy.variant);
          setLocalSaveFailed(true);
        } else {
          const summary = readGuestIndex().find((item) => item.id === d.localId);
          if (summary) {
            const current = { ...summary, themeSlug: slug };
            if (summary.themeSlug !== slug) touchGuestIndex(current);
            setGuestVariantFallback(migrateGuestVariant(current, slug));
          }
        }
        setGuestDrafts(readGuestIndex());
      }
      d.undo ??= readStorage(`${d.key}:undo`);
      d.ready = true;
    }
    queueMicrotask(() => {
      if (!active.current) return;
      showDocument();
      if (!owner && d.localId) {
        // 把未登录 id 同步进地址栏：登录弹窗成功后需要带着它回来取交接正文。
        // 必须等 Next 的路由状态就绪，否则后退会落在没有 history.state 的条目上。
        const id = d.localId;
        whenRouterStateReady(() => {
          if (!active.current) return;
          setTypesetQuery("local", id);
          const url = new URL(window.location.href);
          setLoginHref(`/login?next=${encodeURIComponent(url.pathname + url.search + url.hash)}`);
        });
      }
      if (owner) d.restored = d.text !== initialText;
      setRestored(d.restored && !d.conflict);
      setReady(true);
    });
    return () => { active.current = false; };
  }, [acknowledge, guestKey, initial, initialText, localId, owner, requestedDraftId, showDocument, slug]);

  function changeMarkdown(next: string, action?: "replace" | "undo" | "recover") {
    const d = doc.current;
    if (!d.ready || d.conflict) return;
    if (action === "replace" && next === d.text) return;
    if (action === "undo") {
      if (d.undo === null) return;
      next = d.undo;
      d.undo = null;
      writeStorage(`${d.key}:undo`, null);
    } else if (action === "replace" || (action === "recover" && d.undo === null)) {
      d.undo = d.text;
      writeStorage(`${d.key}:undo`, d.undo);
    }
    d.text = next;
    if (owner) {
      const edit = editId();
      // 有请求在途或曾失败时，改回原文也需要确认服务端实际保存的版本。
      const needsSave = next !== d.base || d.unavailable || d.request || d.pending?.attempted !== undefined;
      d.pending = needsSave ? {
        markdown: next,
        base: d.base,
        edit,
        attempted: action === "recover" ? undefined : d.pending?.attempted,
        creationKey: d.id ? undefined : d.pending?.creationKey ?? d.localId ?? edit,
      } : null;
      const stored = d.pending
        ? writeStorage(d.key, JSON.stringify(d.pending))
        : writeStorage(d.key, null);
      setLocalSaveFailed(!stored);
    } else if (d.localId) {
      const stored = storeGuestArticle(d.localId, slug, next, d.legacy);
      setLocalSaveFailed(!stored);
      if (stored) {
        d.legacy = null;
        setGuestDrafts(readGuestIndex());
      }
    }
    setDraftError("");
    if (!d.request) setSaveState("idle");
    showDocument();
  }

  function resolveConflict(useLocal: boolean) {
    const d = doc.current;
    if (!d.pending || !d.conflict) return;
    d.conflict = false;
    const local = d.pending.markdown;
    if (useLocal) {
      // 保留清空或恢复示例前的撤销点；没有撤销点时，暂存被替换的云端正文。
      changeMarkdown(local, "recover");
    } else {
      if (readPending(d.key)?.edit === d.pending.edit) writeStorage(d.key, null);
      d.pending = null;
      showDocument();
    }
  }

  const persistDraft = useCallback(async (nextTheme?: string): Promise<SaveResult> => {
    const d = doc.current;
    if (!owner) return { ok: true, id: null };
    if (!d.ready) return { ok: false };
    if (nextTheme) d.targetTheme = nextTheme;
    while (active.current && !d.conflict && !d.unavailable) {
      if (d.request) {
        if (!(await d.request)) return { ok: false };
        continue;
      }
      const targetTheme = d.targetTheme;
      if (!d.pending && (!d.id || d.savedTheme === targetTheme)) return { ok: true, id: d.id };
      const sent = d.pending;
      if (sent && typeof sent.attempted !== "string") {
        sent.attempted = sent.markdown;
        if (readPending(d.key)?.edit === sent.edit) writeStorage(d.key, JSON.stringify(sent));
      }
      const id = d.id;
      // 上一笔可能已写入，只丢了回执。先重试当时的正文，确认基线后再发后续编辑。
      const text = typeof sent?.attempted === "string" ? sent.attempted : d.base;
      const save = async () => {
        setSaveState("saving");
        setDraftError("");
        try {
          const response = await fetch(id ? `/api/drafts/${id}` : "/api/drafts", {
            method: id ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json", "x-draft-owner": owner },
            body: JSON.stringify({ markdown: text, themeSlug: targetTheme,
              ...(id ? { baseUpdatedAt: d.version } : { creationKey: sent?.creationKey }),
            }),
          });
          if (!active.current) return false;
          if (id && response.status === 404) {
            d.unavailable = true;
            d.targetTheme = slug;
            if (!d.pending) {
              d.pending = { markdown: d.text, base: d.base, edit: editId() };
              writeStorage(d.key, JSON.stringify(d.pending));
            }
            setSaveState("idle");
            showDocument();
            return false;
          }
          // 400/413 在写库前拒绝了请求。保留当前编辑，解除这份旧正文的重发标记。
          // 在读取响应正文前处理，代理返回非 JSON 的 413 时也能恢复。
          if (response.status === 400 || response.status === 413) {
            const pending = d.pending;
            if (pending && pending.attempted === text) {
              delete pending.attempted;
              if (readPending(d.key)?.edit === pending.edit) writeStorage(d.key, JSON.stringify(pending));
              if (pending.markdown !== text) return true; // 等回包时已改稿，保存循环直接处理最新版。
            }
          }
          const data = await response.json();
          const remote: CloudDraft | undefined = response.status === 409 ? data.current : data.existing;
          if (!response.ok && !remote) throw new Error(data.error || "草稿保存失败");
          const version = remote?.updatedAt ?? data.updatedAt;
          if (typeof version !== "string" || (!id && typeof data.id !== "string")) throw new Error("未收到草稿保存确认");
          // 若页面已离开，下次打开会将缓存与新的云端正文核对。
          if (!active.current) return false;
          if (!id) {
            d.id = data.id as string;
            const oldKey = d.key;
            d.key = keyForId(d.id);
            moveJournal(oldKey, d.key, d.pending, d.undo);
            setTypesetQuery("draft", d.id);
            d.localId = null;
          }
          d.version = version;
          d.base = remote?.markdown ?? text;
          d.savedTheme = remote?.themeSlug ?? targetTheme;
          if (remote && d.pending && remote.markdown !== text &&
              remote.markdown !== d.pending.markdown && remote.markdown !== d.pending.base) {
            d.text = remote.markdown;
            d.conflict = true;
            d.targetTheme = slug;
            setSaveState("idle");
            showDocument();
            return false;
          }
          if (remote && !d.pending) d.text = remote.markdown;
          acknowledge(d.base);
          showDocument();
          setSaveState("saved");
          setSavedAt(new Date());
          return true;
        } catch (error) {
          d.targetTheme = slug;
          if (active.current) {
            setSaveState("error");
            setDraftError(error instanceof Error ? error.message : String(error));
          }
          return false;
        } finally {
          d.request = null;
        }
      };
      d.request = save();
      if (!(await d.request)) return { ok: false };
    }
    return { ok: false };
  }, [acknowledge, keyForId, owner, showDocument, slug]);

  function saveAsNew() {
    const d = doc.current;
    if (!owner || !d.unavailable || !d.pending) return;
    const oldKey = d.key;
    d.id = null;
    d.version = undefined;
    d.unavailable = false;
    d.localId = editId();
    d.key = localDraftKey(owner, d.localId);
    d.pending = { markdown: d.text, base: d.base, edit: d.pending.edit, creationKey: d.localId };
    moveJournal(oldKey, d.key, d.pending, d.undo);
    setTypesetQuery("local", d.localId);
    showDocument();
    void persistDraft();
  }

  /**
   * 离开当前未登录文档前落盘：换主题、新建、打开最近草稿都走这里。
   * 返回 false 表示浏览器写不进去，调用方应停下并保留当前编辑页。
   */
  const persistGuestNavigation = useCallback((nextTheme?: string): boolean => {
    const d = doc.current;
    if (owner || !d.ready || !d.localId) return false;
    const stored = storeGuestArticle(d.localId, nextTheme ?? slug, d.text, d.legacy);
    setLocalSaveFailed(!stored);
    if (!stored) return false;
    d.legacy = null;
    setGuestDrafts(readGuestIndex());
    return true;
  }, [owner, slug]);

  /** 登录前把未登录正文交给下一个账号会话；登录成功后由 owner 分支取回。 */
  function stageLoginHandoff(): boolean {
    const d = doc.current;
    if (owner || !d.ready || !d.localId) return false;
    const snapshot = JSON.stringify({ slug, markdown: d.text, undo: d.undo });
    return writeStorage(`inkset:guest-handoff:${d.localId}`, snapshot);
  }

  /** 点击登录时现算回程地址，避免首帧 href 还没带上 local 参数。 */
  function getLoginHref(): string {
    const url = new URL(window.location.href);
    const id = doc.current.localId;
    if (!owner && id) url.searchParams.set("local", id);
    return `/login?next=${encodeURIComponent(url.pathname + url.search + url.hash)}`;
  }

  function loginWithDraft(event: MouseEvent<HTMLAnchorElement>) {
    if (event.type === "auxclick" && event.button !== 1) return;
    if (owner) {
      event.preventDefault();
      return;
    }
    if (!stageLoginHandoff()) {
      event.preventDefault();
      setDraftError("浏览器无法暂存登录前的正文，请先复制文章。");
    }
  }

  useEffect(() => {
    if (!dirty || conflict || unavailable) return;
    const timer = setTimeout(() => { void persistDraft(); }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [markdown, dirty, conflict, unavailable, persistDraft]);

  // 「已恢复本地草稿」是载入时的一次性提示，不跟着状态栏常驻。
  useEffect(() => {
    if (!restored) return;
    const timer = setTimeout(() => setRestored(false), 2500);
    return () => clearTimeout(timer);
  }, [restored]);

  useEffect(() => {
    if (!owner) return;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void persistDraft();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [owner, persistDraft]);

  return { markdown, dirty, ready, canUndo, conflict, unavailable, restored, saveState, savedAt, draftError,
    localSaveFailed, changeMarkdown, resolveConflict, persistDraft, saveAsNew, loginWithDraft,
    stageLoginHandoff, loginHref, getLoginHref, guestId, guestDrafts, persistGuestNavigation,
    guestVariantFallback, finishGuestVariantMigration };
}
