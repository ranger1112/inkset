"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "inkset:typeset-columns";

/** 每一列的宽度（px）。editor 固定为 null——它吃掉剩余空间 */
export type ColumnWidths = {
  editor: null;
  preview: number;
  tokens: number;
};

/** 默认宽度：右两栏比旧版更宽，编辑区仍保留足够写作空间 */
export const DEFAULT_WIDTHS: ColumnWidths = {
  editor: null,
  preview: 460,
  tokens: 340,
};

const MIN = {
  editor: 320,
  preview: 320,
  tokens: 260,
};

const MAX = 900;

/** 键盘调宽与读屏需要知道边界，和拖拽共用同一组限制。 */
export const COLUMN_LIMITS = { min: MIN, max: MAX } as const;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitize(raw: unknown): ColumnWidths {
  const parsed = (raw ?? {}) as Partial<ColumnWidths>;
  return {
    editor: null,
    preview: clamp(Number(parsed.preview) || DEFAULT_WIDTHS.preview, MIN.preview, MAX),
    tokens: clamp(Number(parsed.tokens) || DEFAULT_WIDTHS.tokens, MIN.tokens, MAX),
  };
}

/**
 * 三栏宽度状态。
 *
 * 只在客户端生效：服务端与首帧都用默认值，挂载后一次性应用
 * 本地保存的宽度。这样不会出现 hydration 不匹配，也不用在
 * effect 里同步 setState。
 */
export function useColumnResize(containerRef: React.RefObject<HTMLDivElement | null>) {
  const [widths, setWidths] = useState<ColumnWidths>(DEFAULT_WIDTHS);
  const dragRef = useRef<{ which: "preview" | "tokens"; startX: number; startW: number } | null>(
    null,
  );

  // 挂载后读一次本地设置。用 requestAnimationFrame 把写入挪出
  // effect 的同步阶段，既满足 lint 规则，也避免首帧闪烁。
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        setWidths(sanitize(JSON.parse(raw)));
      } catch {
        // 损坏的本地设置直接忽略
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // 窗口缩窄时把两栏压回可用范围：宽屏存下的值可能在窄窗口里
  // 把编辑区挤到负数宽。用 ResizeObserver 而不是 window.resize，
  // 侧边栏/缩放等布局变化同样能覆盖到。
  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      const total = node.clientWidth;
      if (total <= 0) return;

      setWidths((prev) => {
        // 编辑区下限 + 两条分隔线（只在 lg+ 存在）
        const available = total - MIN.editor - 10;
        if (available <= 0) return prev;

        let { preview, tokens } = prev;
        const overflow = preview + tokens - available;
        if (overflow <= 0) return prev;

        // 先压预览，压到下限后再压微调栏
        const previewCut = Math.min(overflow, Math.max(0, preview - MIN.preview));
        preview -= previewCut;
        tokens = Math.max(MIN.tokens, tokens - (overflow - previewCut));

        if (preview === prev.preview && tokens === prev.tokens) return prev;
        return { ...prev, preview, tokens };
      });
    });

    observer.observe(node);
    return () => observer.disconnect();
  }, [containerRef]);

  // 宽度变化后写回本地（拖拽结束和挂载读入都会触发，幂等）
  const persist = useCallback((next: ColumnWidths) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式下写不进去，不影响使用
    }
  }, []);

  const onPointerDown = useCallback(
    (which: "preview" | "tokens") => (event: React.PointerEvent) => {
      // 只接管左键；右键菜单不会稳定触发 pointerup，会把样式留在 body 上。
      if (event.button !== 0) return;
      event.preventDefault();
      const target = event.currentTarget as HTMLElement;
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // 指针捕获失败时仍可拖拽，收尾监听会兜底。
      }
      dragRef.current = {
        which,
        startX: event.clientX,
        startW: which === "preview" ? widths.preview : widths.tokens,
      };
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [widths],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const total = containerRef.current?.clientWidth ?? 0;
      // 往左拖 → 变宽，所以取反向差值
      const delta = drag.startX - event.clientX;

      setWidths((prev) => {
        const other = drag.which === "preview" ? prev.tokens : prev.preview;
        // 容器总宽 − 另一侧固定栏 − 编辑区下限 − 两条分隔线
        const ceiling = total > 0 ? total - other - MIN.editor - 10 : MAX;
        const next = { ...prev };

        if (drag.which === "preview") {
          next.preview = clamp(drag.startW + delta, MIN.preview, Math.min(MAX, Math.max(MIN.preview, ceiling)));
        } else {
          next.tokens = clamp(drag.startW + delta, MIN.tokens, Math.min(MAX, Math.max(MIN.tokens, ceiling)));
        }

        return next;
      });
    },
    [containerRef],
  );

  /** 收尾：清掉拖拽期间挂在 body 上的全局光标与选择锁 */
  const releaseDragStyles = useCallback(() => {
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  }, []);

  const endDrag = useCallback(
    (event: React.PointerEvent) => {
      if (!dragRef.current) return;
      const target = event.currentTarget as HTMLElement;
      // 先清状态：releasePointerCapture 会同步触发 lostpointercapture。
      dragRef.current = null;
      if (target.hasPointerCapture(event.pointerId)) {
        target.releasePointerCapture(event.pointerId);
      }
      releaseDragStyles();
      setWidths((prev) => {
        persist(prev);
        return prev;
      });
    },
    [persist, releaseDragStyles],
  );

  // 兜底：指针在窗口外松开、窗口失焦、或者分隔线在拖拽中被卸载（窄屏）
  // 时，上面的 endDrag 不会触发。少了这一步，`cursor: col-resize` 和
  // `user-select: none` 会一直挂在 body 上——编辑区看起来就像「鼠标不见了」。
  useEffect(() => {
    function release() {
      if (!dragRef.current) return;
      dragRef.current = null;
      releaseDragStyles();
      setWidths((prev) => {
        persist(prev);
        return prev;
      });
    }

    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    // 指针捕获被浏览器收回时不会再有 pointerup，也要还原光标。
    window.addEventListener("lostpointercapture", release);

    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      window.removeEventListener("lostpointercapture", release);
      // 组件卸载时也要还原，否则切走页面后光标样式会留在 body 上
      releaseDragStyles();
    };
  }, [persist, releaseDragStyles]);

  // 最后一道保险：任何不在拖拽中的指针移动/按下，都把残留的全局光标清掉。
  // 这样即使某个浏览器漏发了 pointerup/lostpointercapture，鼠标进入编辑区
  // 也不会继续顶着 col-resize 或 user-select: none。
  useEffect(() => {
    function healStuckStyles() {
      if (dragRef.current) return;
      if (document.body.style.cursor || document.body.style.userSelect) {
        releaseDragStyles();
      }
    }

    window.addEventListener("pointermove", healStuckStyles, { passive: true });
    window.addEventListener("pointerdown", healStuckStyles, true);
    return () => {
      window.removeEventListener("pointermove", healStuckStyles);
      window.removeEventListener("pointerdown", healStuckStyles, true);
    };
  }, [releaseDragStyles]);

  const reset = useCallback(() => {
    setWidths(DEFAULT_WIDTHS);
    persist(DEFAULT_WIDTHS);
  }, [persist]);

  /** 键盘调宽：每次 20px，边界与拖拽一致。 */
  const adjust = useCallback(
    (which: "preview" | "tokens", delta: number) => {
      setWidths((prev) => {
        const total = containerRef.current?.clientWidth ?? 0;
        const other = which === "preview" ? prev.tokens : prev.preview;
        const ceiling = total > 0 ? total - other - MIN.editor - 10 : MAX;
        const min = which === "preview" ? MIN.preview : MIN.tokens;
        const current = which === "preview" ? prev.preview : prev.tokens;
        const value = clamp(current + delta, min, Math.min(MAX, Math.max(min, ceiling)));
        if (value === current) return prev;
        const next = { ...prev, [which]: value };
        persist(next);
        return next;
      });
    },
    [containerRef, persist],
  );

  return {
    widths,
    onPointerDown,
    onPointerMove,
    onPointerUp: endDrag,
    reset,
    adjust,
  };
}
