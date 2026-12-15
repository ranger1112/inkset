"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BrandMark } from "@/components/BrandMark";
import { ClipboardButton } from "@/components/ClipboardButton";
import { IconButton } from "@/components/IconButton";
import { LoginDialog } from "@/components/auth/LoginDialog";
import { SiteNav } from "@/components/SiteNav";
import { ThemeFavoriteButton } from "@/components/ThemeFavoriteButton";
import { ThemePreview } from "@/components/ThemePreview";
import { ArticleMenu } from "@/components/typeset/ArticleMenu";
import { ImageMenu } from "@/components/typeset/ImageMenu";
import { ModuleMenu } from "@/components/typeset/ModuleMenu";
import { PublishCheckButton } from "@/components/typeset/PublishCheckButton";
import { WeChatSyncButton } from "@/components/typeset/WeChatSyncButton";
import { ThemePicker } from "@/components/typeset/ThemePicker";
import { TokenEditor, type TokenGroup } from "@/components/typeset/TokenEditor";
import { COLUMN_LIMITS, useColumnResize } from "@/components/typeset/useColumnResize";
import { useArticleImages } from "@/components/typeset/useArticleImages";
import {
  guestDraftTitle,
  newGuestDraftId,
  readStorage,
  replaceHistoryUrl,
  setTypesetQuery,
  themeVariantStorageKey,
  useArticleDraft,
  whenRouterStateReady,
  writeStorage,
  type CloudDraft,
  type GuestDraftSummary,
} from "@/components/typeset/useArticleDraft";
import {
  ChevronLeftIcon,
  CompareIcon,
  CrosshairIcon,
  EyeIcon,
  LocateIcon,
  PanelRightIcon,
  PencilIcon,
  PointerIcon,
  RedoIcon,
  RotateCcwIcon,
  SaveIcon,
  SlidersIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from "@/components/icons";
import { renderMarkdown } from "@/lib/render";
import { saveLocalImages } from "@/lib/local-images";
import { SAMPLE_MARKDOWN } from "@/lib/sample";
import { stableStringify } from "@/lib/stable-json";
import { countWords } from "@/lib/word-count";
import { markdownBlockRanges, type PublishIssue } from "@/lib/publish-check";
import { tokensSchema, type ThemeTokens } from "@/lib/theme-schema";
import { useFocusTrap } from "@/lib/use-focus-trap";

const STORAGE_VARIANT = "inkset:typeset-variant";

type MobileView = "editor" | "preview" | "tokens";
type PreviewWidth = "auto" | 360 | 390 | 430;

type TokenHistory = {
  past: ThemeTokens[];
  future: ThemeTokens[];
};

type BaseTheme = {
  slug: string;
  name: string;
  status: string;
  ownerName: string;
  ownerHandle: string | null;
  favorites: number;
  tokens: ThemeTokens;
};

type InitialVariant = {
  id: string;
  name: string;
  tokens: ThemeTokens;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  pending: "待审核",
  published: "已发布",
  rejected: "已驳回",
  taken_down: "已下架",
};

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-[#f4ecdc] text-[#8a6423]",
  pending: "bg-[#e5edf9] text-[#315d9a]",
  rejected: "bg-[#f7e4e2] text-[#9a3b33]",
  taken_down: "bg-[#eee9e2] text-[#6b645c]",
};

const GROUP_LABEL: Record<TokenGroup, string> = {
  body: "正文",
  headings: "标题",
  spacing: "间距",
  link: "链接",
  blockquote: "引用",
  inlineCode: "行内代码",
  codeBlock: "代码块",
};

const PREVIEW_BLOCK_SELECTOR = ".theme-preview-content section > *";

const PICKABLE_SELECTOR =
  "h1,h2,h3,h4,h5,h6,p,li,blockquote,a,pre,code,table,hr,img,strong,em,del";

type PickTarget = {
  group: TokenGroup;
  label: string;
  hint: string;
  fieldLabel?: string;
};

/** 预览元素 → 样式面板里的分组和优先聚焦字段。 */
function pickTargetFor(element: HTMLElement): PickTarget | null {
  if (element.closest("pre")) {
    return {
      group: "codeBlock",
      label: "代码块",
      hint: "修改将应用于全文代码块",
      fieldLabel: "圆角",
    };
  }
  if (element.closest("code")) {
    return {
      group: "inlineCode",
      label: "行内代码",
      hint: "修改将应用于全文行内代码",
      fieldLabel: "背景色值",
    };
  }
  const heading = element.closest("h1,h2,h3,h4,h5,h6");
  if (heading) {
    const tag = heading.tagName.toLowerCase();
    const map: Record<string, { label: string; fieldLabel: string }> = {
      h1: { label: "一级标题", fieldLabel: "一级标题字号" },
      h2: { label: "二级标题", fieldLabel: "二级标题字号" },
      h3: { label: "三级标题", fieldLabel: "三级标题字号" },
    };
    const target = map[tag];
    if (!target) return null;
    return {
      group: "headings",
      label: target.label,
      hint: `修改将应用于全文${target.label}`,
      fieldLabel: target.fieldLabel,
    };
  }
  if (element.closest("blockquote")) {
    return {
      group: "blockquote",
      label: "引用",
      hint: "修改将应用于全文引用",
      fieldLabel: "文字颜色色值",
    };
  }
  if (element.closest("a")) {
    return {
      group: "link",
      label: "链接",
      hint: "修改将应用于全文链接",
      fieldLabel: "链接颜色色值",
    };
  }
  if (element.closest("ul, ol, li")) {
    return {
      group: "spacing",
      label: "列表",
      hint: "列表间距在「区域间距」中调整",
    };
  }
  if (element.closest("table, hr, img")) {
    return {
      group: "spacing",
      label: "区域",
      hint: "该元素的间距在「区域间距」中调整",
    };
  }
  if (element.closest("p, strong, em, del")) {
    return {
      group: "body",
      label: "正文",
      hint: "修改将应用于全文正文",
      fieldLabel: "字号",
    };
  }
  return null;
}

function clearPickMarks() {
  document.querySelectorAll("[data-picked],[data-pick-hover]").forEach((node) => {
    node.removeAttribute("data-picked");
    node.removeAttribute("data-pick-hover");
  });
}

function isMobileLayout() {
  return window.matchMedia("(max-width: 1023.98px)").matches;
}

/** 全局开了 scroll-behavior: smooth；视图切换恢复位置必须瞬时完成。 */
function scrollPageTo(top: number) {
  window.scrollTo({ top, behavior: "instant" });
}

/** 顶栏展示的保存时间，只要时分 */
function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

function cloneTokens(value: ThemeTokens): ThemeTokens {
  return JSON.parse(JSON.stringify(value)) as ThemeTokens;
}

/** 只取「正文」分组真正控制的字段，段间距变化不点亮这一组。 */
function bodySnapshot(tokens: ThemeTokens) {
  return {
    fontFamily: tokens.page.fontFamily,
    fontSize: tokens.page.fontSize,
    lineHeight: tokens.page.lineHeight,
    color: tokens.page.color,
    background: tokens.page.background,
    paragraph: {
      fontSize: tokens.paragraph.fontSize,
      lineHeight: tokens.paragraph.lineHeight,
      color: tokens.paragraph.color,
    },
  };
}

function headingSnapshot(tokens: ThemeTokens) {
  return {
    h1: {
      fontSize: tokens.headings.h1.fontSize,
      color: tokens.headings.h1.color,
    },
    h2: {
      fontSize: tokens.headings.h2.fontSize,
      fontWeight: tokens.headings.h2.fontWeight,
      color: tokens.headings.h2.color,
      lineHeight: tokens.headings.h2.lineHeight,
    },
    h3: {
      fontSize: tokens.headings.h3.fontSize,
      color: tokens.headings.h3.color,
    },
  };
}

/** 区域间距编辑器横跨多个 token 子树，单独抽一份可比较的快照。 */
function spacingSnapshot(tokens: ThemeTokens) {
  return {
    page: tokens.page.padding,
    paragraph: tokens.paragraph.margin,
    headings: [
      tokens.headings.h1.margin,
      tokens.headings.h2.margin,
      tokens.headings.h3.margin,
      tokens.headings.h4.margin,
      tokens.headings.h5.margin,
      tokens.headings.h6.margin,
    ],
    blockquote: tokens.blockquote.margin,
    codeBlock: tokens.codeBlock.margin,
    table: tokens.table.margin,
    hr: tokens.hr.margin,
    image: tokens.image.margin,
    list: tokens.list.margin,
    listItem: tokens.listItem.margin,
  };
}

export function TypesetWorkspace({
  theme,
  themes,
  initialFavorited,
  initialMarkdown,
  initialDraft,
  requestedDraftId,
  localId,
  variant,
  user,
  initialSaveOpen,
}: {
  theme: BaseTheme;
  /** 主题切换下拉的数据源 */
  themes: { slug: string; name: string }[];
  initialFavorited: boolean;
  initialMarkdown: string;
  /** 服务端草稿；未登录或没带 ?draft= 时为 null */
  initialDraft: CloudDraft | null;
  requestedDraftId: string | null;
  localId: string | null;
  variant: InitialVariant | null;
  user: { id: string; name: string } | null;
  /** 登录后回到本页时自动续上「保存风格」 */
  initialSaveOpen: boolean;
}) {
  const router = useRouter();
  const { markdown, dirty: dirtyMarkdown, ready, canUndo, conflict, unavailable, restored, saveState,
    savedAt, draftError, localSaveFailed, changeMarkdown, resolveConflict, persistDraft, saveAsNew,
    stageLoginHandoff, loginHref, getLoginHref, guestId, guestDrafts, persistGuestNavigation,
    guestVariantFallback, finishGuestVariantMigration } =
    useArticleDraft(user?.id, theme.slug, initialMarkdown, initialDraft, requestedDraftId, localId);
  const [switching, setSwitching] = useState(false);
  // 当前正在编辑的风格。保存成功后要回写 id，否则再点保存会重复建副本。
  const [activeVariant, setActiveVariant] = useState<InitialVariant | null>(variant);
  // tokens 是当前值，previewTokens 是最后一次通过协议校验的值：
  // 输入中出现非法中间态时，预览继续用上一份合法 tokens 渲染。
  const [tokenState, setTokenState] = useState(() => {
    const initial = variant?.tokens ?? theme.tokens;
    return { tokens: initial, previewTokens: initial, persist: Boolean(variant) };
  });
  const tokens = tokenState.tokens;
  const previewTokens = tokenState.previewTokens;
  const [history, setHistory] = useState<TokenHistory>({ past: [], future: [] });
  // 分组重置 / 全部恢复后共用一个可见提示，附带撤销入口。
  const [styleNotice, setStyleNotice] = useState<TokenGroup | "all" | null>(null);
  // 未登录按文档隔离微调；登录用户沿用原按主题缓存的规则。
  const variantKey =
    user || guestId ? themeVariantStorageKey(theme.slug, guestId) : null;

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [nameDialogOpen, setNameDialogOpen] = useState(
    initialSaveOpen && Boolean(user),
  );
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  // 从「存成我的风格」进登录时，注册 / 找回密码也要带着 save=1 回来。
  const [loginNext, setLoginNext] = useState("");
  const [variantName, setVariantName] = useState(
    variant?.name ?? `${theme.name} · 我的版本`,
  );

  // 窄屏用三视图切换；1024–1279px 用右侧抽屉；≥1280px 三栏常驻。
  const [mobileView, setMobileView] = useState<MobileView>("editor");
  const [stylesOpen, setStylesOpen] = useState(false);
  // xl 以上三栏常驻，但允许把第三栏收起来给正文/预览让位。
  const [tokensCollapsed, setTokensCollapsed] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  // 触屏 / 键盘用的常驻对比；和桌面「按住看原样」共用同一套渲染。
  const [compareLocked, setCompareLocked] = useState(false);
  const compareActive = compareOriginal || compareLocked;
  // 固定排版宽度：按选定宽度换行，空间不足时等比缩小显示。
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>("auto");
  const [previewAvailable, setPreviewAvailable] = useState(0);
  // 预览点选模式：点中元素后只展开对应的样式分组。
  const [pickMode, setPickMode] = useState(false);
  const [pickHint, setPickHint] = useState("");
  // 模块保存/插入依赖最近一次选择；失焦后 textarea 的 selection 仍可读，
  // 但先记下来更稳，也方便菜单按钮在点击前知道选区长度。
  const [editorSelection, setEditorSelection] = useState({ start: 0, end: 0 });
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [savingImages, setSavingImages] = useState(false);
  const [imageError, setImageError] = useState("");
  const pickToggleRef = useRef<HTMLButtonElement>(null);
  // 编辑光标跟随：用户手动滚动预览后暂停，点「回到编辑位置」再恢复。
  const [followPreview, setFollowPreview] = useState(false);
  const [followPaused, setFollowPaused] = useState(false);
  const followScrollRef = useRef<number | undefined>(undefined);
  const highlightTimer = useRef<number | undefined>(undefined);
  const blockCache = useRef<{
    source: string;
    ranges: ReturnType<typeof markdownBlockRanges>;
  } | null>(null);
  // 预览纸面的实测宽度：390px 是上限，窄屏实际只有 348px 左右。
  const [paperWidth, setPaperWidth] = useState(390);

  const restoredRef = useRef(false);
  // 连续输入合并成一步撤销：2.2 不会拆成 2 → 2.2 两条历史。
  const lastTokensChangeAt = useRef(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  // 记录离开预览时视口顶部的段落及段内比例，重排后还能回到原段落。
  const previewAnchorRef = useRef<{ index: number; ratio: number } | null>(null);
  // 手机三视图各自保存 window 滚动位置；切回来不会被浏览器夹到较短的文档高度。
  const viewScrollRef = useRef<Record<MobileView, number>>({
    editor: 0,
    preview: 0,
    tokens: 0,
  });
  const nameDialogRef = useFocusTrap<HTMLDivElement>(nameDialogOpen);
  const { widths, onPointerDown, onPointerMove, onPointerUp, reset, adjust } =
    useColumnResize(gridRef);

  const capturePreviewAnchor = useCallback(() => {
    const container = previewScrollRef.current;
    if (!container || container.getClientRects().length === 0) return;
    const blocks = container.querySelectorAll<HTMLElement>(PREVIEW_BLOCK_SELECTOR);
    if (!blocks.length) return;
    const top = isMobileLayout() ? 0 : container.getBoundingClientRect().top;
    let index = blocks.length - 1;
    for (let i = 0; i < blocks.length; i += 1) {
      if (blocks[i].getBoundingClientRect().bottom > top) {
        index = i;
        break;
      }
    }
    const rect = blocks[index].getBoundingClientRect();
    previewAnchorRef.current = {
      index,
      ratio: Math.min(1, Math.max(0, (top - rect.top) / Math.max(1, rect.height))),
    };
  }, []);

  const restorePreviewAnchor = useCallback(() => {
    const anchor = previewAnchorRef.current;
    const container = previewScrollRef.current;
    if (!anchor || !container || container.getClientRects().length === 0) return false;
    const node = container.querySelectorAll<HTMLElement>(PREVIEW_BLOCK_SELECTOR)[anchor.index];
    if (!node) return false;
    const rect = node.getBoundingClientRect();
    const offset = anchor.ratio * Math.max(1, rect.height);
    // 目标是把段落顶边放回视口上方 offset 处，所以是加不是减。
    const mobile = isMobileLayout();
    const target = mobile
      ? window.scrollY + rect.top + offset
      : container.scrollTop + rect.top - container.getBoundingClientRect().top + offset;
    if (mobile) {
      scrollPageTo(target);
    } else {
      container.scrollTop = target;
    }
    previewAnchorRef.current = null;
    return true;
  }, []);

  function handleDividerKey(which: "preview" | "tokens") {
    return (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      // 分隔线向左拖 = 右侧栏变宽；键盘方向保持一致。
      adjust(which, event.key === "ArrowLeft" ? 20 : -20);
    };
  }

  function switchMobileView(next: MobileView) {
    if (next === mobileView) return;
    viewScrollRef.current[mobileView] = window.scrollY;
    if (mobileView === "preview" && next !== "preview") capturePreviewAnchor();
    setMobileView(next);
  }

  // 只在定位或开启跟随时解析，移动光标复用同一份块范围。
  function sourceBlocks(source: string) {
    if (blockCache.current?.source !== source) {
      blockCache.current = { source, ranges: markdownBlockRanges(source) };
    }
    return blockCache.current.ranges;
  }

  function scrollPreviewTo(container: HTMLElement, block: Element, center = false) {
    const rect = block.getBoundingClientRect();
    const inset = center ? (container.clientHeight - rect.height) / 2 : 24;
    container.scrollTop += rect.top - container.getBoundingClientRect().top - inset;
    // 程序滚动触发的 scroll 事件不要误判成用户手动滚动。
    window.clearTimeout(followScrollRef.current);
    followScrollRef.current = window.setTimeout(() => {
      followScrollRef.current = undefined;
    }, 120);
  }

  /** 把光标所在段落滚到预览顶部附近；force 用于开启 / 恢复跟随的瞬间。 */
  function followCaretIntoPreview(force = false) {
    if (!force && (!followPreview || followPaused)) return;
    const textarea = document.querySelector<HTMLTextAreaElement>(
      "textarea[aria-label='Markdown 正文']",
    );
    const container = previewScrollRef.current;
    if (!textarea || !container || container.getClientRects().length === 0) return;
    const position = textarea.selectionStart;
    const index = sourceBlocks(textarea.value).findIndex(
      ({ start, end }) => start <= position && position <= end,
    );
    const target = container.querySelector(".theme-preview-content > section")?.children[index];
    if (target) scrollPreviewTo(container, target);
  }

  function togglePickMode() {
    if (pickMode) {
      setPickMode(false);
      setPickHint("");
      clearPickMarks();
      return;
    }
    setPickMode(true);
    setPickHint("点选预览里的元素，直接跳到对应设置");
  }

  /** 把样式面板打开到目标分组，并聚焦最相关的输入。 */
  function focusStyleGroup(target: PickTarget) {
    if (isMobileLayout()) switchMobileView("tokens");
    if (window.matchMedia("(min-width: 1024px) and (max-width: 1279.98px)").matches) {
      setStylesOpen(true);
    }
    if (window.matchMedia("(min-width: 1280px)").matches) {
      setTokensCollapsed(false);
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const panel = document.getElementById("typeset-token-panel");
        if (!panel) return;
        const all = [...panel.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
          button.textContent?.includes("全部属性"),
        );
        if (all && all.getAttribute("aria-pressed") !== "true") all.click();
        requestAnimationFrame(() => {
          const details = panel.querySelector<HTMLDetailsElement>(
            `[data-style-group="${target.group}"]`,
          );
          if (details) {
            details.open = true;
            details.scrollIntoView({ block: "nearest", behavior: "instant" });
          }
          const field = target.fieldLabel
            ? (details?.querySelector<HTMLElement>(`[aria-label="${target.fieldLabel}"]`) ??
              panel.querySelector<HTMLElement>(`[aria-label="${target.fieldLabel}"]`))
            : details?.querySelector<HTMLElement>("input, select");
          field?.scrollIntoView({ block: "center", behavior: "instant" });
          field?.focus({ preventScroll: true });
        });
      });
    });
  }

  function handlePreviewPick(event: React.MouseEvent<HTMLDivElement>) {
    if (!pickMode) return;
    const element = (event.target as HTMLElement).closest<HTMLElement>(PICKABLE_SELECTOR);
    if (!element) return;
    const target = pickTargetFor(element);
    if (!target) {
      setPickHint("这个元素暂时没有可调整的样式");
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    clearPickMarks();
    element.setAttribute("data-picked", "true");
    setPickHint(`已选中${target.label} · ${target.hint}`);
    focusStyleGroup(target);
  }

  function handlePreviewHover(event: React.PointerEvent<HTMLDivElement>) {
    if (!pickMode) return;
    const element = (event.target as HTMLElement).closest<HTMLElement>(PICKABLE_SELECTOR);
    const content = previewScrollRef.current;
    if (!content) return;
    content.querySelectorAll("[data-pick-hover]").forEach((node) => {
      node.removeAttribute("data-pick-hover");
    });
    if (!element || element.hasAttribute("data-picked") || !pickTargetFor(element)) return;
    element.setAttribute("data-pick-hover", "true");
  }

  useEffect(() => {
    if (!pickMode) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setPickMode(false);
      setPickHint("");
      clearPickMarks();
      pickToggleRef.current?.focus();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickMode]);

  useEffect(() => {
    if (!isMobileLayout()) return;
    const frame = requestAnimationFrame(() => {
      if (mobileView === "preview" && restorePreviewAnchor()) return;
      scrollPageTo(viewScrollRef.current[mobileView] ?? 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [mobileView, restorePreviewAnchor]);

  /** 只把合法 tokens 记为「最后一次可用预览」，非法中间态只更新编辑值。 */
  function setTokens(next: ThemeTokens, { persist = true } = {}) {
    setTokenState((previous) => ({
      tokens: next,
      previewTokens: tokensSchema.safeParse(next).success ? next : previous.previewTokens,
      persist,
    }));
  }

  useEffect(() => {
    if (!variantKey || restoredRef.current || variant) return;
    restoredRef.current = true;
    // 未登录按文档读；登录用户仍兼容旧版单主题键。
    const savedVariant =
      readStorage(variantKey) ?? (user ? readStorage(STORAGE_VARIANT) : guestVariantFallback);
    if (!savedVariant) return;
    try {
      const parsed = JSON.parse(savedVariant) as { slug?: string; tokens?: ThemeTokens };
      if (parsed.slug === theme.slug && parsed.tokens) {
        const savedTokens = parsed.tokens;
        queueMicrotask(() => setTokens(savedTokens, { persist: false }));
      }
    } catch {
      // 损坏的风格缓存直接忽略
    }
  }, [theme.slug, user, variant, variantKey, guestVariantFallback]);

  // 微调结果按主题分别缓存：换主题再换回来，之前的调整还在。
  // 旧版单键也写一份，现有用户和测试不需要迁移就能继续读。
  // 基准是「当前风格的 tokens」而不是「原主题 tokens」——
  // 打开已保存风格时不该立刻被判成脏，也不该覆盖掉本地缓存。
  const baseTokens = activeVariant?.tokens ?? theme.tokens;
  const dirty = useMemo(
    () => stableStringify(tokens) !== stableStringify(baseTokens),
    [tokens, baseTokens],
  );
  const changedGroups = useMemo(() => {
    const differs = (a: unknown, b: unknown) =>
      stableStringify(a) !== stableStringify(b);
    return {
      body: differs(bodySnapshot(tokens), bodySnapshot(baseTokens)),
      headings: differs(headingSnapshot(tokens), headingSnapshot(baseTokens)),
      spacing: differs(spacingSnapshot(tokens), spacingSnapshot(baseTokens)),
      link: differs(tokens.link, baseTokens.link),
      blockquote: differs(
        {
          color: tokens.blockquote.color,
          background: tokens.blockquote.background,
          borderLeft: tokens.blockquote.borderLeft,
        },
        {
          color: baseTokens.blockquote.color,
          background: baseTokens.blockquote.background,
          borderLeft: baseTokens.blockquote.borderLeft,
        },
      ),
      inlineCode: differs(
        {
          background: tokens.inlineCode.background,
          color: tokens.inlineCode.color,
        },
        {
          background: baseTokens.inlineCode.background,
          color: baseTokens.inlineCode.color,
        },
      ),
      codeBlock: differs(
        {
          background: tokens.codeBlock.background,
          color: tokens.codeBlock.color,
          borderRadius: tokens.codeBlock.borderRadius,
          frame: tokens.codeBlock.frame,
          highlight: tokens.codeBlock.highlight,
        },
        {
          background: baseTokens.codeBlock.background,
          color: baseTokens.codeBlock.color,
          borderRadius: baseTokens.codeBlock.borderRadius,
          frame: baseTokens.codeBlock.frame,
          highlight: baseTokens.codeBlock.highlight,
        },
      ),
    };
  }, [tokens, baseTokens]);

  useEffect(() => {
    // 初始化和恢复只读缓存，避免先删掉已迁移的值，再因配额不足写不回去。
    if (!variantKey || !tokenState.persist) return;
    // 已保存风格的基准值也要缓存：换主题会丢掉 ?variant=，换回来时靠它恢复。
    const payload = dirty || activeVariant ? JSON.stringify({ slug: theme.slug, tokens }) : null;
    if (writeStorage(variantKey, payload) && guestVariantFallback) finishGuestVariantMigration();
    if (user) writeStorage(STORAGE_VARIANT, payload);
  }, [dirty, tokens, theme.slug, activeVariant, user, variantKey, tokenState.persist,
    guestVariantFallback, finishGuestVariantMigration]);

  // 登录后的 ?save=1 只负责打开一次保存弹窗，随后从地址栏清掉。
  useEffect(() => {
    if (!initialSaveOpen) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("save")) return;
    url.searchParams.delete("save");
    const current = window.location.pathname + window.location.search;
    whenRouterStateReady(() => {
      // 等待期间用户可能已经离开，别把地址栏改回旧页面。
      if (window.location.pathname + window.location.search !== current) return;
      replaceHistoryUrl(url);
    });
  }, [initialSaveOpen]);

  useEffect(() => {
    if (!nameDialogOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setNameDialogOpen(false);
      setSaveError("");
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [nameDialogOpen]);

  // 客户端直接渲染：renderMarkdown 是纯函数（marked + tokens，不碰 DB），
  // 没必要每次都发一轮 POST。敲字与拉色板都是 0ms 同步反馈，
  // 也不再需要「渲染中…」这类网络态。
  // 非法样式值时用 previewTokens 继续渲染，避免整个预览突然消失。
  const parsedTokens = useMemo(() => tokensSchema.safeParse(tokens), [tokens]);
  const previewParsed = useMemo(
    () => tokensSchema.safeParse(previewTokens),
    [previewTokens],
  );
  const originalParsed = useMemo(
    () => tokensSchema.safeParse(theme.tokens),
    [theme.tokens],
  );
  const rendered = useMemo(() => {
    // 按住「看原样」或常驻对比时直接用基准 tokens 渲染，退出后回到当前微调。
    if (compareActive) {
      if (!originalParsed.success) {
        return { html: "", error: "原始主题样式不可用" };
      }
      try {
        return {
          html: renderMarkdown(markdown, originalParsed.data, {
            mode: "wechat",
            breaks: true,
            localImages: true,
          }),
          error: "",
        };
      } catch (error) {
        return {
          html: "",
          error: error instanceof Error ? error.message : "渲染失败",
        };
      }
    }
    const source = parsedTokens.success
      ? parsedTokens.data
      : previewParsed.success
        ? previewParsed.data
        : null;
    if (!source) {
      return {
        html: "",
        error: "样式值不合法，且没有可用的上一次预览",
      };
    }
    const styleError = parsedTokens.success
      ? ""
      : "样式值不合法，预览保留上一次有效结果";
    try {
      return {
        html: renderMarkdown(markdown, source, { mode: "wechat", breaks: true, localImages: true }),
        error: styleError,
      };
    } catch (error) {
      return {
        html: "",
        error: error instanceof Error ? error.message : "渲染失败",
      };
    }
  }, [markdown, parsedTokens, previewParsed, originalParsed, compareActive]);

  const { preview: html, images, loading: loadingImages, missing } = useArticleImages(rendered.html);
  const copyDisabled = savingImages || loadingImages;
  const hasPreview = Boolean(html);
  const fixedPreviewWidth = previewWidth === "auto" ? null : previewWidth;
  const previewScale =
    fixedPreviewWidth && previewAvailable > 0
      ? Math.min(1, previewAvailable / fixedPreviewWidth)
      : 1;
  const previewSizeLabel = fixedPreviewWidth
    ? `${fixedPreviewWidth}px${
        previewScale < 0.995 ? ` · 显示 ${Math.round(previewScale * 100)}%` : ""
      }`
    : `${paperWidth}px`;

  // 排版值变化导致预览重排时，优先回到原段落，而不是让滚动位置随机漂移。
  useEffect(() => {
    restorePreviewAnchor();
  }, [html, restorePreviewAnchor]);

  // 可用的纸面宽度：固定宽度模式下用它计算等比缩放。
  useEffect(() => {
    const node = previewScrollRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      if (width > 0) setPreviewAvailable(width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // 切换宽度或可用空间变化后，仍回到正在阅读的段落。
  useEffect(() => {
    restorePreviewAnchor();
  }, [previewWidth, previewAvailable, restorePreviewAnchor]);

  // 标注实际纸面宽度，而不是永远写死 390px。
  useEffect(() => {
    if (!hasPreview || typeof ResizeObserver === "undefined") return;
    const paper = previewScrollRef.current?.querySelector<HTMLElement>("[data-preview-paper]");
    if (!paper) return;
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      if (width > 0) setPaperWidth(width);
    });
    observer.observe(paper);
    return () => observer.disconnect();
  }, [hasPreview]);

  const words = useMemo(() => countWords(markdown), [markdown]);

  const saveLabel = unavailable ? "云端草稿不可用" : conflict
    ? "待选择版本"
    : saveState === "saving"
      ? "保存中…"
      : saveState === "error"
        ? "保存失败"
        : dirtyMarkdown
          ? "未保存"
          : saveState === "saved" && savedAt
            ? `已保存 ${formatClock(savedAt)}`
            : "自动保存";

  // 编辑区里的草稿去向：每条提示都对应真实的本机 / 云端状态。
  const draftStatus = unavailable
    ? "云端草稿不可用"
    : conflict
      ? "待选择版本"
      : localSaveFailed
        ? "本机保存失败"
        : saveState === "saving"
          ? "正在保存…"
          : saveState === "error"
            ? "保存失败"
            : user
              ? dirtyMarkdown
                ? "已保存到本机，等待同步"
                : saveState === "saved" || initialDraft
                  ? "已同步到云端"
                  : "草稿已保存在本机"
              : "草稿已保存在本机";

  function updateTokens(
    next: ThemeTokens,
    options?: { forceHistory?: boolean },
  ) {
    if (stableStringify(next) === stableStringify(tokens)) return;
    // 先记住当前段落，等预览重排后按段落恢复，而不是留在随机滚动位置。
    capturePreviewAnchor();
    const now = Date.now();
    const coalesce = !options?.forceHistory && now - lastTokensChangeAt.current < 600;
    lastTokensChangeAt.current = now;
    setHistory((previous) =>
      coalesce
        ? { past: previous.past, future: [] }
        : { past: [...previous.past.slice(-49), tokens], future: [] },
    );
    setTokens(next);
    setStyleNotice(null);
    setSaveNotice("");
  }

  function undoStyles() {
    const previous = history.past[history.past.length - 1];
    if (!previous) return;
    lastTokensChangeAt.current = 0;
    setHistory({
      past: history.past.slice(0, -1),
      future: [tokens, ...history.future].slice(0, 50),
    });
    setTokens(previous);
    setStyleNotice(null);
    setSaveNotice("");
  }

  function redoStyles() {
    const next = history.future[0];
    if (!next) return;
    lastTokensChangeAt.current = 0;
    setHistory({
      past: [...history.past.slice(-49), tokens],
      future: history.future.slice(1),
    });
    setTokens(next);
    setStyleNotice(null);
    setSaveNotice("");
  }

  /** 只把某一组属性恢复到当前风格的基准值，其它组保持不动。 */
  function resetGroup(group: TokenGroup) {
    const next = cloneTokens(tokens);
    switch (group) {
      case "body":
        next.page.fontFamily = baseTokens.page.fontFamily;
        next.page.fontSize = baseTokens.page.fontSize;
        next.page.lineHeight = baseTokens.page.lineHeight;
        next.page.color = baseTokens.page.color;
        next.page.background = baseTokens.page.background;
        next.paragraph.fontSize = baseTokens.paragraph.fontSize;
        next.paragraph.lineHeight = baseTokens.paragraph.lineHeight;
        next.paragraph.color = baseTokens.paragraph.color;
        break;
      case "headings":
        for (const key of ["h1", "h2", "h3"] as const) {
          next.headings[key].fontSize = baseTokens.headings[key].fontSize;
          next.headings[key].color = baseTokens.headings[key].color;
        }
        next.headings.h2.fontWeight = baseTokens.headings.h2.fontWeight;
        next.headings.h2.lineHeight = baseTokens.headings.h2.lineHeight;
        break;
      case "spacing":
        next.page.padding = baseTokens.page.padding;
        next.paragraph.margin = baseTokens.paragraph.margin;
        for (const key of ["h1", "h2", "h3", "h4", "h5", "h6"] as const) {
          next.headings[key].margin = baseTokens.headings[key].margin;
        }
        next.blockquote.margin = baseTokens.blockquote.margin;
        next.codeBlock.margin = baseTokens.codeBlock.margin;
        next.table.margin = baseTokens.table.margin;
        next.hr.margin = baseTokens.hr.margin;
        next.image.margin = baseTokens.image.margin;
        next.list.margin = baseTokens.list.margin;
        next.listItem.margin = baseTokens.listItem.margin;
        break;
      case "link":
        next.link = { ...baseTokens.link };
        break;
      case "blockquote":
        next.blockquote.color = baseTokens.blockquote.color;
        next.blockquote.background = baseTokens.blockquote.background;
        next.blockquote.borderLeft = baseTokens.blockquote.borderLeft;
        break;
      case "inlineCode":
        next.inlineCode.background = baseTokens.inlineCode.background;
        next.inlineCode.color = baseTokens.inlineCode.color;
        break;
      case "codeBlock":
        next.codeBlock.background = baseTokens.codeBlock.background;
        next.codeBlock.color = baseTokens.codeBlock.color;
        next.codeBlock.borderRadius = baseTokens.codeBlock.borderRadius;
        next.codeBlock.frame = baseTokens.codeBlock.frame;
        next.codeBlock.highlight = baseTokens.codeBlock.highlight;
        break;
    }
    // 分组重置本身必须是一条独立历史：紧跟在输入后点重置时也不能被 600ms 合并掉。
    lastTokensChangeAt.current = 0;
    updateTokens(next);
    setStyleNotice(group);
  }

  function resetStyles() {
    if (!dirty) return;
    lastTokensChangeAt.current = 0;
    setHistory((previous) => ({
      past: [...previous.past.slice(-49), tokens],
      future: [],
    }));
    setTokens(baseTokens);
    setStyleNotice("all");
    setSaveNotice("");
  }

  async function switchTheme(nextSlug: string) {
    if (nextSlug === theme.slug || switching || conflict || unavailable) return;
    setSwitching(true);

    let savedId: string | null = null;
    if (user) {
      const saved = await persistDraft(nextSlug);
      if (!saved.ok) {
        setSwitching(false);
        return;
      }
      savedId = saved.id;
    } else if (!persistGuestNavigation(nextSlug)) {
      // 本机写入失败时留在当前页，不能带着“已保存”的错觉换主题。
      setSwitching(false);
      return;
    }

    const url = new URL(window.location.href);
    url.pathname = `/typeset/${nextSlug}`;
    // 风格仅适用于当前主题；其余查询参数和文章随主题切换。
    url.searchParams.delete("variant");
    if (savedId) url.searchParams.set("draft", savedId);
    else url.searchParams.delete("draft");
    router.push(url.pathname + url.search + url.hash);
  }

  /**
   * 菜单切稿前只保存真正有内容的当前稿：
   * 首次进入的示例正文或刚新建的空白稿不必强行塞进「最近草稿」。
   */
  function prepareGuestMenuNavigation(): boolean {
    if (user) return true;
    const hasSummary = guestId
      ? guestDrafts.some((draft) => draft.id === guestId)
      : false;
    if (!hasSummary && (markdown.trim() === "" || markdown === initialMarkdown)) {
      return true;
    }
    return persistGuestNavigation();
  }

  function startGuestArticle(cloneStyle: boolean) {
    if (user || !prepareGuestMenuNavigation()) return;
    const id = newGuestDraftId();
    if (cloneStyle) {
      writeStorage(
        themeVariantStorageKey(theme.slug, id),
        JSON.stringify({ slug: theme.slug, tokens }),
      );
    }
    router.push(`/typeset/${theme.slug}?local=${id}`);
  }

  function openGuestArticle(draft: GuestDraftSummary) {
    if (!prepareGuestMenuNavigation()) return;
    router.push(`/typeset/${draft.themeSlug}?local=${draft.id}`);
  }

  function captureEditorSelection(
    event?: React.SyntheticEvent<HTMLTextAreaElement>,
  ) {
    const target =
      event?.currentTarget ??
      document.querySelector<HTMLTextAreaElement>(
        "textarea[aria-label='Markdown 正文']",
      );
    if (!target) return;
    setEditorSelection({
      start: target.selectionStart,
      end: target.selectionEnd,
    });
  }

  function insertMarkdownBlock(text: string, range?: { start: number; end: number }) {
    const block = text.trim();
    if (!block) return;
    const textarea = editorRef.current;
    if (!textarea || textarea.readOnly) return;
    const start = range?.start ?? textarea.selectionStart ?? editorSelection.start;
    const end = range?.end ?? textarea.selectionEnd ?? editorSelection.end;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    const lead = before
      ? before.endsWith("\n\n")
        ? ""
        : before.endsWith("\n")
          ? "\n"
          : "\n\n"
      : "";
    const trail = after
      ? after.startsWith("\n\n")
        ? ""
        : after.startsWith("\n")
          ? "\n"
          : "\n\n"
      : "";
    const insertion = `${lead}${block}${trail}`;
    const next = `${before}${insertion}${after}`;
    const caret = before.length + insertion.length;

    changeMarkdown(next, "replace");
    requestAnimationFrame(() => {
      const element = editorRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(caret, caret);
      setEditorSelection({ start: caret, end: caret });
      const line = next.slice(0, caret).split("\n").length - 1;
      const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight) || 24;
      element.scrollTop = Math.max(0, line * lineHeight - element.clientHeight / 2);
    });
  }

  function insertMarkdownModule(text: string) {
    insertMarkdownBlock(text);
  }

  async function insertImages(files: File[], replaceSelection = true) {
    const textarea = editorRef.current;
    if (!files.length || !textarea || textarea.readOnly) return;
    if (savingImages) {
      setImageError("上一批图片正在保存，请稍后再插入。");
      return;
    }
    const { value, selectionStart, selectionEnd } = textarea;
    setSavingImages(true);
    setImageError("");
    try {
      const saved = await saveLocalImages(files);
      const blocks = saved.map(({ name, id }) => {
        const alt = name.replace(/\.[^.]+$/, "").replace(/[\r\n]/g, " ").replace(/[\\[\]]/g, "\\$&");
        return `![${alt || "图片"}](inkset-image:${id})`;
      });
      // 只替换选图时的选区。期间正文有变化时，保留新内容并在光标处插入。
      const end = textarea.value === value ? selectionEnd : textarea.selectionEnd;
      const start = replaceSelection && textarea.value === value ? selectionStart : end;
      insertMarkdownBlock(blocks.join("\n\n"), { start, end });
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "图片插入失败，请重新选择。");
    } finally {
      setSavingImages(false);
    }
  }

  /** 检查项定位：桌面同时高亮预览块并选中 Markdown 原段；手机切回正文视图。 */
  function locatePublishIssue(issue: PublishIssue) {
    const mobile = isMobileLayout();
    const container = previewScrollRef.current;
    const article = container?.querySelector(".theme-preview-content > section");
    const block = article?.children[issue.blockIndex];
    if (block && container) {
      window.clearTimeout(highlightTimer.current);
      article.querySelector("[data-publish-check]")?.removeAttribute("data-publish-check");
      block.setAttribute("data-publish-check", "true");
      highlightTimer.current = window.setTimeout(() => block.removeAttribute("data-publish-check"), 2400);
      if (!mobile) scrollPreviewTo(container, block, true);
    }

    const textarea = document.querySelector<HTMLTextAreaElement>(
      "textarea[aria-label='Markdown 正文']",
    );
    if (!textarea) return;
    const range = sourceBlocks(textarea.value)[issue.blockIndex];
    if (!range) return;

    if (mobile) switchMobileView("editor");
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(range.start, range.end);
      const line = textarea.value.slice(0, range.start).split("\n").length - 1;
      const lineHeight = Number.parseFloat(getComputedStyle(textarea).lineHeight) || 24;
      textarea.scrollTop = Math.max(0, line * lineHeight - textarea.clientHeight / 3);
    });
  }

  async function ensureWeChatDraft() {
    if (!user) return null;
    const saved = await persistDraft();
    if (!saved.ok || !saved.id) return null;
    const response = await fetch(`/api/drafts/${saved.id}`, { credentials: "same-origin" });
    if (!response.ok) return null;
    const data = (await response.json()) as { draft?: { updatedAt?: string } };
    return data.draft?.updatedAt ? { id: saved.id, updatedAt: data.draft.updatedAt } : null;
  }

  async function save(mode: "create" | "update") {
    setSaving(true);
    setSaveError("");
    setSaveNotice("");

    try {
      const payload = { name: variantName.trim(), baseSlug: theme.slug, tokens };
      const response =
        mode === "update" && activeVariant
          ? await fetch(`/api/variants/${activeVariant.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            })
          : await fetch("/api/variants", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const details =
          data.details?.fieldErrors && typeof data.details.fieldErrors === "object"
            ? Object.values(data.details.fieldErrors as Record<string, string[]>)
                .flat()
                .join("；")
            : "";
        setSaveError(
          details || (typeof data.error === "string" ? data.error : "保存失败"),
        );
        return;
      }

      if (mode === "update" && activeVariant) {
        // 更新后本地基准同步到刚保存的 tokens，脏标记应立即归零
        setActiveVariant({ ...activeVariant, name: payload.name, tokens });
        setSaveNotice("已更新到「我的风格」");
      } else {
        const created: InitialVariant = {
          id: typeof data.id === "string" ? data.id : "",
          name: payload.name,
          tokens,
        };
        setActiveVariant(created.id ? created : null);
        // 地址栏跟上，刷新后还能落回同一个风格；不触发重新渲染
        if (created.id) setTypesetQuery("variant", created.id);
        setSaveNotice("已保存到「我的风格」");
      }

      setNameDialogOpen(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  function requestSave() {
    if (!user) {
      // 先把未登录正文交给登录后的账号会话，避免登录刷新后回到示例文章。
      if (!stageLoginHandoff()) {
        setSaveError("浏览器无法暂存当前文章，请先复制正文再登录。");
        return;
      }
      // 从注册 / 找回密码绕一圈回来时，也要继续打开命名确认框。
      // 回程从 getLoginHref() 取，保证首帧也带着未登录文档 id。
      const nextPath = new URL(getLoginHref(), window.location.origin).searchParams.get("next");
      if (nextPath) {
        const url = new URL(nextPath, window.location.origin);
        url.searchParams.set("save", "1");
        setLoginNext(url.pathname + url.search + url.hash);
      }
      setLoginDialogOpen(true);
      return;
    }
    setSaveError("");
    setNameDialogOpen(true);
  }

  /** 顶栏登录：先交接正文，登录后回到当前文档；不触发保存弹窗。 */
  function handleTopLogin(event: React.MouseEvent<HTMLAnchorElement>): boolean {
    const staged = stageLoginHandoff();
    // 修饰键 / 中键交给浏览器开新标签；普通点击用现算的回程地址。
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return true;
    }
    if (!staged) {
      setSaveError("浏览器无法暂存当前文章，请先复制正文再登录。");
      return false;
    }
    router.push(getLoginHref());
    return false;
  }

  /** 登录成功后整页回来：文章从交接记录恢复，保存弹窗自动续上。 */
  function resumeAfterLogin() {
    const nextPath = new URL(getLoginHref(), window.location.origin).searchParams.get("next");
    if (!nextPath) {
      window.location.reload();
      return;
    }
    const url = new URL(nextPath, window.location.origin);
    url.searchParams.set("save", "1");
    window.location.assign(url.toString());
  }

  return (
    // 桌面端整页占满视口、自身不滚动，滚动交给三栏各自处理；
    // 小屏（< lg）退回整页自然滚动，底部留出视图切换栏的高度。
    <div className="typeset-shell flex min-h-[100dvh] flex-col pb-16 lg:h-[100dvh] lg:min-h-0 lg:pb-0">
      {/* 合并后的顶栏：品牌、返回、主题与全部工作台动作都在一条上 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-3 py-2 sm:px-5 sm:py-2.5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link
            href="/"
            aria-label="Inkset 首页"
            className="inline-flex min-h-9 shrink-0 items-center gap-2 pr-1 transition hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <BrandMark className="h-7 w-7 shrink-0" />
            <span className="display hidden text-sm font-bold tracking-tight sm:inline">
              Inkset
            </span>
          </Link>
          <span className="h-4 w-px shrink-0 bg-line" />
          <Link
            href="/"
            aria-label="返回画廊"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 pr-1 text-xs text-ink-soft transition hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">返回画廊</span>
          </Link>
          <span className="hidden h-4 w-px shrink-0 bg-line sm:block" />
          <ThemePicker
            current={{ slug: theme.slug, name: theme.name }}
            themes={themes}
            disabled={!ready || switching || conflict || unavailable}
            onSelect={(slug) => void switchTheme(slug)}
          />
          {theme.status !== "published" ? (
            <span
              className={`hidden shrink-0 px-2 py-0.5 text-[10px] sm:inline ${
                STATUS_STYLE[theme.status] ?? "bg-[#eee9e2] text-[#6b645c]"
              }`}
            >
              {STATUS_LABEL[theme.status] ?? theme.status}
            </span>
          ) : null}
          <span className="hidden shrink-0 text-[10px] text-muted md:inline">
            {theme.ownerHandle ? (
              <Link
                href={`/u/${theme.ownerHandle}`}
                className="transition hover:text-accent"
              >
                {theme.ownerName}
              </Link>
            ) : (
              theme.ownerName
            )}
          </span>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {/* 1024–1279px：样式面板放不下第三栏，改成抽屉 */}
          <span className="hidden lg:inline-flex xl:hidden">
            <IconButton
              onClick={() => setStylesOpen((open) => !open)}
              aria-expanded={stylesOpen}
              aria-controls="typeset-token-panel"
              label={stylesOpen ? "关闭样式面板" : "打开样式面板"}
              hint={stylesOpen ? "关闭样式面板" : "打开样式面板"}
              active={stylesOpen}
            >
              <SlidersIcon className="h-4 w-4" />
            </IconButton>
          </span>


          {theme.status === "published" ? (
            <ThemeFavoriteButton
              slug={theme.slug}
              initialCount={theme.favorites}
              initialFavorited={initialFavorited}
              variant="compact"
            />
          ) : null}

          {/* 样式改动可撤销；正文的撤销仍在编辑区底部 */}
          <div className="hidden shrink-0 items-stretch border border-line sm:flex">
            <button
              type="button"
              onClick={undoStyles}
              disabled={!history.past.length}
              aria-label="撤销样式修改"
              title="撤销样式修改"
              className="inline-flex h-9 w-9 items-center justify-center text-ink-soft transition hover:bg-card hover:text-foreground disabled:opacity-30"
            >
              <UndoIcon className="h-4 w-4" />
            </button>
            <span className="w-px bg-line" />
            <button
              type="button"
              onClick={redoStyles}
              disabled={!history.future.length}
              aria-label="重做样式修改"
              title="重做样式修改"
              className="inline-flex h-9 w-9 items-center justify-center text-ink-soft transition hover:bg-card hover:text-foreground disabled:opacity-30"
            >
              <RedoIcon className="h-4 w-4" />
            </button>
          </div>

          {dirty ? (
            <span className="hidden lg:inline-flex">
              <IconButton
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setCompareOriginal(true);
                }}
                onPointerUp={() => setCompareOriginal(false)}
                onPointerCancel={() => setCompareOriginal(false)}
                onLostPointerCapture={() => setCompareOriginal(false)}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter") {
                    event.preventDefault();
                    setCompareOriginal(true);
                  }
                }}
                onKeyUp={() => setCompareOriginal(false)}
                onBlur={() => setCompareOriginal(false)}
                aria-pressed={compareOriginal}
                label="按住看原样"
                hint={compareOriginal ? "原样预览中，松开恢复" : "按住查看主题原始样式"}
                active={compareOriginal}
              >
                <EyeIcon className="h-4 w-4" />
              </IconButton>
            </span>
          ) : null}

          <IconButton
            ref={pickToggleRef}
            onClick={togglePickMode}
            aria-pressed={pickMode}
            label="点选样式"
            hint={
              pickMode
                ? "退出点选"
                : "在预览中点选元素，直接跳到对应样式设置"
            }
            active={pickMode}
          >
            <PointerIcon className="h-4 w-4" />
          </IconButton>

          <IconButton
            disabled={!dirty}
            onClick={() => {
              capturePreviewAnchor();
              setCompareLocked((locked) => !locked);
            }}
            aria-pressed={compareLocked}
            label="对比原样"
            hint={
              compareLocked
                ? "退出对比"
                : "常驻对比主题原始样式，适合触屏和键盘"
            }
            active={compareLocked}
          >
            <CompareIcon className="h-4 w-4" />
          </IconButton>

          <PublishCheckButton html={html} onLocate={locatePublishIssue} />

          {user ? (
            <WeChatSyncButton
              markdown={markdown}
              tokens={tokens}
              images={images}
              missing={missing}
              userName={user.name}
              ensureDraft={ensureWeChatDraft}
            />
          ) : null}

          {/* 复制是全局主操作，始终放在顶栏；移动端顶栏会自然换行 */}
          <ClipboardButton html={html} images={images} disabled={copyDisabled} compact />

          <div className="flex items-center gap-2 font-mono text-[11px] text-muted sm:gap-3">
            <span className="hidden md:inline">{words} 字</span>
            {user ? (
              <span className="flex items-center gap-2">
                <span
                  title={draftError || undefined}
                  className={
                    saveState === "error"
                      ? "text-red-600"
                      : dirtyMarkdown
                        ? "text-[#8a6423]"
                        : "text-muted"
                  }
                >
                  {saveLabel}
                </span>
                <IconButton
                  onClick={() => void persistDraft()}
                  disabled={
                    unavailable ||
                    conflict ||
                    switching ||
                    saveState === "saving" ||
                    !dirtyMarkdown
                  }
                  label="保存草稿"
                  hint="保存草稿（Ctrl/Cmd + S）"
                >
                  <SaveIcon className="h-4 w-4" />
                </IconButton>
              </span>
            ) : null}
          </div>
          <SiteNav loginHref={loginHref} onLoginClick={handleTopLogin} />
        </div>
      </div>

      {/*
       * 三栏：各自独立滚动，分隔线可拖拽调宽。
       * 宽度用内联 grid-template-columns —— Tailwind 的任意值类
       * 表达不了运行时变量。小屏（< lg）退回单列，拖拽隐藏。
       */}
      <div
        ref={gridRef}
        data-styles-collapsed={tokensCollapsed ? "true" : "false"}
        className="typeset-grid grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[minmax(0,1fr)]"
        style={
          {
            "--col-preview": `${widths.preview}px`,
            "--col-tokens": `${widths.tokens}px`,
          } as React.CSSProperties
        }
      >
        {/* 编辑区：桌面端占满整栏高度，textarea 吃掉剩余空间；小屏一次只看一个视图 */}
        <div
          data-typeset-panel="editor"
          className={`min-h-0 min-w-0 flex-col ${
            mobileView === "editor" ? "flex" : "hidden"
          } lg:flex`}
        >
          {unavailable ? (
            <div role="status" className="border-b border-line bg-card px-4 py-2 text-xs text-ink-soft">
              <p>云端草稿不可用。本机正文仍可编辑，另存后可继续同步。</p>
              <button type="button" onClick={saveAsNew} className="min-h-9 underline underline-offset-4">
                另存为新草稿
              </button>
            </div>
          ) : null}
          {conflict ? (
            <div role="status" className="border-b border-line bg-card px-4 py-2 text-xs text-ink-soft">
              <p>云端正文有更新，编辑框显示云端版本。这台设备还有一份未同步的正文。</p>
              <div className="mt-1 flex gap-4">
                <button type="button" onClick={() => resolveConflict(true)} className="min-h-9 underline underline-offset-4">
                  恢复本地版本
                </button>
                <button type="button" onClick={() => resolveConflict(false)} className="min-h-9 underline underline-offset-4">
                  保留云端版本
                </button>
              </div>
            </div>
          ) : null}
          <textarea
            ref={editorRef}
            value={markdown}
            readOnly={!ready || switching || conflict}
            onChange={(event) => changeMarkdown(event.target.value)}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (!files.some((file) => file.type.startsWith("image/"))) return;
              event.preventDefault();
              void insertImages(files);
            }}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) event.preventDefault();
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              void insertImages(Array.from(event.dataTransfer.files), false);
            }}
            onSelect={(event) => {
              captureEditorSelection(event);
              followCaretIntoPreview();
            }}
            onKeyUp={(event) => {
              captureEditorSelection(event);
              followCaretIntoPreview();
            }}
            onClick={(event) => {
              captureEditorSelection(event);
              followCaretIntoPreview();
            }}
            spellCheck={false}
            aria-label="Markdown 正文"
            className="typeset-editor min-h-[340px] w-full flex-1 resize-none bg-card p-4 font-mono text-[13px] leading-6 outline-none transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent lg:min-h-0"
          />

          {imageError ? (
            <div role="alert" className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-4 py-1 text-xs text-red-600">
              <span className="break-all">{imageError}</span>
              <IconButton label="关闭图片提示" size="sm" variant="ghost" onClick={() => setImageError("")}>
                <XIcon className="h-4 w-4" />
              </IconButton>
            </div>
          ) : null}
          {savingImages || loadingImages || missing > 0 || images.length > 0 ? (
            <p role="status" className={`shrink-0 border-t border-line px-4 py-1.5 text-[11px] ${missing ? "text-red-600" : "text-muted"}`}>
              {savingImages || loadingImages ? "正在读取图片…" : missing
                ? `本机缺少 ${missing} 张图片，复制时将标出位置。可在发布前检查中定位。`
                : `${images.length} 张图片仅保存在当前浏览器`}
            </p>
          ) : null}
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            {!user ? (
              <ArticleMenu
                title={guestDraftTitle(markdown)}
                currentId={guestId}
                drafts={guestDrafts}
                themes={themes}
                onNew={() => startGuestArticle(false)}
                onClone={() => startGuestArticle(true)}
                onOpen={openGuestArticle}
              />
            ) : null}
            <ModuleMenu
              markdown={markdown}
              selection={editorSelection}
              onInsert={insertMarkdownModule}
            />
            <ImageMenu
              disabled={!ready || switching || conflict || savingImages}
              images={images}
              onFiles={insertImages}
              onInsert={insertMarkdownBlock}
            />
            <IconButton
              disabled={!ready || switching || conflict}
              onClick={() => changeMarkdown(SAMPLE_MARKDOWN, "replace")}
              label="恢复示例正文"
              hint="恢复示例"
            >
              <RotateCcwIcon className="h-4 w-4" />
            </IconButton>
            <IconButton
              disabled={!ready || switching || conflict}
              onClick={() => changeMarkdown("", "replace")}
              label="清空正文"
              hint="清空正文"
              tone="danger"
            >
              <TrashIcon className="h-4 w-4" />
            </IconButton>
            {canUndo ? (
              <IconButton
                disabled={!ready || switching || conflict}
                onClick={() => changeMarkdown("", "undo")}
                label="撤销整篇替换"
                hint="恢复上次替换前的正文"
              >
                <UndoIcon className="h-4 w-4" />
              </IconButton>
            ) : null}
            <span className="hidden lg:inline-flex">
              <IconButton
                className="relative"
                onClick={() => {
                  const next = !followPreview;
                  setFollowPreview(next);
                  setFollowPaused(false);
                  if (next) requestAnimationFrame(() => followCaretIntoPreview(true));
                }}
                aria-pressed={followPreview}
                label="预览跟随"
                hint={
                  followPreview
                    ? followPaused
                      ? "预览跟随已暂停，点击回到编辑位置"
                      : "关闭预览跟随"
                    : "编辑时让预览跟随当前段落；手动滚动预览会暂停"
                }
                active={followPreview}
              >
                <CrosshairIcon className="h-4 w-4" />
                {followPreview && followPaused ? (
                  <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#b7791f]" />
                ) : null}
              </IconButton>
            </span>
            {followPreview && followPaused ? (
              <IconButton
                onClick={() => {
                  setFollowPaused(false);
                  requestAnimationFrame(() => followCaretIntoPreview(true));
                }}
                label="回到编辑位置"
                hint="恢复跟随并回到当前编辑段落"
              >
                <LocateIcon className="h-4 w-4" />
              </IconButton>
            ) : null}
            <span
              role="status"
              aria-live="polite"
              className={`ml-auto text-[11px] ${
                localSaveFailed || saveState === "error" ? "text-red-600" : "text-muted"
              }`}
            >
              {draftStatus}
              {restored && !dirtyMarkdown ? (
                <span className="ml-1 text-muted">· 已恢复本地草稿</span>
              ) : null}
              {saveState === "error" && user ? (
                <button
                  type="button"
                  onClick={() => void persistDraft()}
                  className="ml-2 underline underline-offset-4"
                >
                  重试
                </button>
              ) : null}
            </span>
          </div>

          {rendered.error ? (
            <p
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              {rendered.error}
            </p>
          ) : null}

          {draftError ? (
            <p
              role="alert"
              className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700"
            >
              草稿保存失败：{draftError}
            </p>
          ) : null}
        </div>

        {/* 分隔线 1：编辑区 ↔ 预览 */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整预览栏宽度"
          aria-valuenow={widths.preview}
          aria-valuemin={COLUMN_LIMITS.min.preview}
          aria-valuemax={COLUMN_LIMITS.max}
          aria-valuetext={`${widths.preview}px`}
          tabIndex={0}
          onKeyDown={handleDividerKey("preview")}
          onPointerDown={onPointerDown("preview")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onDoubleClick={reset}
          className="typeset-divider hidden cursor-col-resize touch-none items-center justify-center bg-line transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent lg:flex"
        >
          <span className="h-8 w-px bg-line-strong" />
        </div>

        {/* 预览：独立滚动，改值后往上翻也能看到 */}
        <div
          data-typeset-panel="preview"
          className={`min-h-0 flex-col border-t border-line lg:flex lg:border-t-0 ${
            mobileView === "preview" ? "flex" : "hidden"
          }`}
        >
          <div className="relative min-h-0 flex-1">
            {pickMode ? (
              <div className="absolute left-3 top-2 z-10 flex max-w-[calc(100%-11rem)] flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={togglePickMode}
                  className="border border-rule bg-foreground px-2 py-1 text-[11px] font-medium text-background transition hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  正在点选 · 退出
                </button>
                {pickHint ? (
                  <p
                    role="status"
                    className="pointer-events-none border border-[#dcc3a0] bg-background/90 px-2 py-1 text-[11px] leading-4 text-[#8a6423]"
                  >
                    {pickHint}
                  </p>
                ) : null}
              </div>
            ) : pickHint ? (
              <p
                role="status"
                className="pointer-events-none absolute left-3 top-2 z-10 max-w-[calc(100%-5.5rem)] border border-[#dcc3a0] bg-background/90 px-2 py-1 text-[11px] leading-4 text-[#8a6423]"
              >
                {pickHint}
              </p>
            ) : null}
            {compareActive ? (
              compareLocked ? (
                <button
                  type="button"
                  onClick={() => {
                    capturePreviewAnchor();
                    setCompareLocked(false);
                  }}
                  className="absolute left-1/2 top-2 z-10 -translate-x-1/2 whitespace-nowrap border border-rule bg-foreground px-2 py-1 text-[10px] font-medium text-background transition hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  查看原样 · 返回微调
                </button>
              ) : (
                <span className="pointer-events-none absolute left-1/2 top-2 z-10 -translate-x-1/2 border border-rule bg-background/90 px-2 py-0.5 text-[10px] font-medium text-foreground">
                  主题原样
                </span>
              )
            ) : null}
            <div className="absolute right-3 top-2 z-10 flex items-center gap-1">
              <select
                aria-label="预览宽度"
                value={previewWidth}
                onChange={(event) => {
                  capturePreviewAnchor();
                  const value = event.target.value;
                  setPreviewWidth(
                    value === "auto" ? "auto" : (Number(value) as 360 | 390 | 430),
                  );
                }}
                className="h-6 border border-line bg-background/90 px-1 font-mono text-[10px] text-muted outline-none focus-visible:outline-2 focus-visible:outline-accent"
              >
                <option value="auto">自适应</option>
                <option value="360">360px</option>
                <option value="390">390px</option>
                <option value="430">430px</option>
              </select>
              <span
                aria-label={`预览纸面宽度 ${previewSizeLabel}`}
                title="公众号正文参考宽度上限 390px；固定宽度时按选定宽度换行，空间不足再等比缩小"
                className="pointer-events-none border border-line bg-background/85 px-1.5 py-0.5 font-mono text-[10px] text-muted"
              >
                {previewSizeLabel}
              </span>
            </div>
            <div
              ref={previewScrollRef}
              onClickCapture={handlePreviewPick}
              onPointerOver={handlePreviewHover}
              onScroll={() => {
                if (!followPreview || followScrollRef.current) return;
                setFollowPaused(true);
              }}
              onPointerLeave={() => {
                previewScrollRef.current
                  ?.querySelectorAll("[data-pick-hover]")
                  .forEach((node) => node.removeAttribute("data-pick-hover"));
              }}
              className={`h-full overflow-y-auto bg-[#e8e3d7] p-4 ${
                pickMode ? "typeset-pick" : ""
              }`}
            >
              {rendered.error ? (
                <p
                  role="alert"
                  className="mx-auto mb-3 w-full max-w-[390px] border border-[#dcc3a0] bg-[#faf1e3] px-3 py-2 text-xs leading-5 text-[#8a6423]"
                >
                  {rendered.error}
                </p>
              ) : null}
              {html ? (
                <>
                  <ThemePreview
                    html={html}
                    width={fixedPreviewWidth ?? undefined}
                    zoom={previewScale}
                  />
                  {/* 长文末尾的就近复制入口；位于正文之后，不遮最后一行 */}
                  <div data-preview-copy className="mx-auto mt-4 w-full max-w-[390px] pb-2">
                    <ClipboardButton html={html} images={images} disabled={copyDisabled} label="复制全文" className="w-full" />
                  </div>
                </>
              ) : (
                <div className="mx-auto flex h-full min-h-[360px] w-full max-w-[390px] items-center justify-center bg-white text-xs text-muted">
                  {rendered.error ? "上一次有效预览为空" : "渲染中…"}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 分隔线 2：预览 ↔ 微调 */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="调整微调栏宽度"
          aria-valuenow={widths.tokens}
          aria-valuemin={COLUMN_LIMITS.min.tokens}
          aria-valuemax={COLUMN_LIMITS.max}
          aria-valuetext={`${widths.tokens}px`}
          tabIndex={0}
          onKeyDown={handleDividerKey("tokens")}
          data-typeset-divider="tokens"
          onPointerDown={onPointerDown("tokens")}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onLostPointerCapture={onPointerUp}
          onDoubleClick={reset}
          className="typeset-divider hidden cursor-col-resize touch-none items-center justify-center bg-line transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent xl:flex"
        >
          <span className="h-8 w-px bg-line-strong" />
        </div>

        {/* 微调面板：xl 常驻第三栏；1024–1279px 是右侧抽屉；小屏是独立视图 */}
        <div
          id="typeset-token-panel"
          data-typeset-panel="tokens"
          data-open={stylesOpen ? "true" : "false"}
          className={`typeset-token-panel min-h-0 min-w-0 flex-col border-t border-line lg:border-t-0 xl:flex ${
            mobileView === "tokens" ? "flex" : "hidden"
          }`}
        >
          {/* 只有 1024–1279px 的抽屉需要一个关闭入口；xl 用顶栏收起，小屏用底部切换 */}
          <div className="hidden shrink-0 items-center justify-between border-b border-line px-4 py-2 lg:flex xl:hidden">
            <span className="eyebrow">样式设置</span>
            <IconButton
              size="sm"
              variant="ghost"
              onClick={() => setStylesOpen(false)}
              label="关闭样式抽屉"
            >
              <XIcon className="h-4 w-4" />
            </IconButton>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <TokenEditor
              tokens={tokens}
              baseTokens={baseTokens}
              onChange={updateTokens}
              onResetGroup={resetGroup}
              changedGroups={changedGroups}
              onCollapse={() => {
                setTokensCollapsed(true);
                requestAnimationFrame(() =>
                  document.querySelector<HTMLButtonElement>("#style-expand")?.focus(),
                );
              }}
            />
          </div>

          <div className="shrink-0 border-t border-line px-3 py-2">
            {/* 手机端顶栏的撤销/重做被隐藏，这里提供常驻入口 */}
            <div className="mb-2 flex items-stretch border border-line sm:hidden">
              <button
                type="button"
                data-mobile-undo
                onClick={undoStyles}
                disabled={!history.past.length}
                aria-label="撤销样式修改"
                title="撤销样式修改"
                className="inline-flex h-9 flex-1 items-center justify-center text-ink-soft transition hover:bg-card hover:text-foreground disabled:opacity-30"
              >
                <UndoIcon className="h-4 w-4" />
              </button>
              <span className="w-px bg-line" />
              <button
                type="button"
                data-mobile-redo
                onClick={redoStyles}
                disabled={!history.future.length}
                aria-label="重做样式修改"
                title="重做样式修改"
                className="inline-flex h-9 flex-1 items-center justify-center text-ink-soft transition hover:bg-card hover:text-foreground disabled:opacity-30"
              >
                <RedoIcon className="h-4 w-4" />
              </button>
            </div>
            {styleNotice ? (
              <div
                role="status"
                className="mb-2 flex items-center justify-between gap-2 border border-[#bcded0] bg-[#eef6f1] px-3 py-2 text-xs text-[#23624f]"
              >
                <span>
                  {styleNotice === "all" ? "已恢复原样" : `已重置${GROUP_LABEL[styleNotice]}`}
                </span>
                <button
                  type="button"
                  onClick={undoStyles}
                  disabled={!history.past.length}
                  className="min-h-8 underline underline-offset-4 disabled:opacity-40"
                >
                  撤销
                </button>
              </div>
            ) : null}
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-muted">
              <span>{dirty ? "已微调" : "原始样式"}</span>
              <button
                type="button"
                onClick={resetStyles}
                disabled={!dirty}
                className="min-h-8 px-1 underline-offset-4 transition hover:text-foreground hover:underline disabled:opacity-40"
              >
                恢复原样
              </button>
            </div>
            <button
              type="button"
              onClick={requestSave}
              disabled={saving}
              className="h-10 w-full border border-rule bg-foreground text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
            >
              {activeVariant ? "保存到我的风格" : "存成我的风格"}
            </button>
            <p className="mt-1.5 text-[11px] leading-4 text-muted">
              {user
                ? "只保存样式，不含正文；之后可继续编辑或投稿到画廊"
                : "只保存样式，不含正文；未登录时暂存在这台设备"}
            </p>
          </div>

          {/* 保存失败只在弹窗里展示；弹窗关闭时用一个不显眼的提示兜底 */}
          {!nameDialogOpen && saveError ? (
            <p
              role="alert"
              className="mx-3 mb-2 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {saveError}
            </p>
          ) : null}
          {saveNotice ? (
            <p
              role="status"
              className="mx-3 mb-2 border border-[#bcded0] bg-[#eef6f1] px-3 py-2 text-xs text-[#23624f]"
            >
              {saveNotice}
            </p>
          ) : null}
        </div>

        {stylesOpen ? (
          <button
            type="button"
            aria-label="关闭样式面板"
            onClick={() => setStylesOpen(false)}
            className="typeset-drawer-backdrop"
          />
        ) : null}

        {/* 收起第三栏后，右侧贴边留一个拉手；只在 xl 宽屏出现 */}
        {tokensCollapsed ? (
          <button
            id="style-expand"
            data-style-expand
            type="button"
            aria-label="展开样式面板"
            aria-expanded={false}
            aria-controls="typeset-token-panel"
            title="展开样式面板"
            onClick={() => {
              setTokensCollapsed(false);
              requestAnimationFrame(() =>
                document.querySelector<HTMLButtonElement>("#style-collapse")?.focus(),
              );
            }}
            className="absolute right-0 top-1/2 z-30 hidden h-20 w-7 -translate-y-1/2 items-center justify-center border border-r-0 border-line bg-card text-ink-soft shadow-lift transition hover:bg-background hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent xl:flex"
          >
            <PanelRightIcon collapsed className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {loginDialogOpen ? (
        <LoginDialog
          onClose={() => setLoginDialogOpen(false)}
          onSuccess={resumeAfterLogin}
          next={loginNext}
          title="登录后保存风格"
          description="登录后可以把当前微调结果存成自己的风格，随时继续编辑或投稿。"
        />
      ) : null}

      {nameDialogOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="保存风格"
          className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-5"
        >
          <div
            ref={nameDialogRef}
            className="w-full max-w-sm border border-rule bg-card p-6 shadow-lift"
          >
            <p className="eyebrow">保存风格</p>
            <h2 className="display mt-2 text-xl font-bold">给它起个名字</h2>
            <input
              type="text"
              value={variantName}
              onChange={(event) => setVariantName(event.target.value)}
              maxLength={60}
              data-autofocus
              aria-label="风格名称"
              className="mt-4 h-10 w-full border border-line bg-background px-3 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            />

            {/* 错误必须在弹窗内部可见——渲染在遮罩外面会被完全盖住 */}
            {saveError ? (
              <p
                role="alert"
                className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {saveError}
              </p>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => save(activeVariant ? "update" : "create")}
                disabled={saving || !variantName.trim()}
                className="h-10 flex-1 border border-rule bg-foreground px-3 text-sm font-medium text-background transition hover:bg-accent-strong disabled:opacity-60"
              >
                {saving
                  ? "保存中…"
                  : activeVariant
                    ? "更新当前风格"
                    : "保存"}
              </button>
              {activeVariant ? (
                <button
                  type="button"
                  onClick={() => save("create")}
                  disabled={saving || !variantName.trim()}
                  className="h-10 border border-line px-3 text-sm text-ink-soft transition hover:border-rule hover:text-foreground disabled:opacity-60"
                >
                  另存为新风格
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setNameDialogOpen(false);
                  setSaveError("");
                }}
                className="h-10 border border-line px-3 text-sm text-ink-soft transition hover:border-rule hover:text-foreground"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 小屏三视图：切换时各面板保持挂载，滚动位置不会丢 */}
      <nav
        aria-label="排版视图"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-rule bg-background/95 backdrop-blur-sm lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {(
          [
            ["editor", "正文", PencilIcon],
            ["preview", "预览", EyeIcon],
            ["tokens", "样式", SlidersIcon],
          ] as const
        ).map(([view, label, Icon]) => (
          <button
            key={view}
            type="button"
            onClick={() => switchMobileView(view)}
            aria-pressed={mobileView === view}
            className={`flex min-h-12 flex-col items-center justify-center gap-0.5 border-t-2 text-xs font-medium transition ${
              mobileView === view
                ? "border-accent text-foreground"
                : "border-transparent text-ink-soft hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
