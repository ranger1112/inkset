"use client";

import { useState } from "react";
import { LengthInput } from "@/components/LengthInput";
import {
  getRegionSpacing,
  SPACING_REGIONS,
  updateRegionSpacing,
  type SpacingRegion,
} from "@/lib/region-spacing";
import type { ThemeTokens } from "@/lib/theme-schema";

export function RegionSpacingEditor({
  tokens,
  onChange,
}: {
  tokens: ThemeTokens;
  onChange: (next: ThemeTokens) => void;
}) {
  const [region, setRegion] = useState<SpacingRegion>("h2");
  const selected = SPACING_REGIONS.find((item) => item.id === region)!;
  const spacing = getRegionSpacing(tokens, region);
  const isPadding = region === "page" || region === "paragraph";
  const units = ["px", "em", "rem", "%", "vh", "vw"];
  if (!isPadding) units.push("auto");
  const topLabel =
    region === "page"
      ? "页面顶部内留白"
      : region === "paragraph"
        ? "正文段前留白"
        : `${selected.label}上间距`;
  const bottomLabel =
    region === "page"
      ? "页面底部内留白"
      : region === "paragraph"
        ? "正文段后留白"
        : `${selected.label}下间距`;

  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="col-span-2 block">
        <span className="mb-1 block text-[11px] text-ink-soft">区域</span>
        <select
          aria-label="间距区域"
          value={region}
          onChange={(event) => setRegion(event.target.value as SpacingRegion)}
          className="h-10 w-full border border-line bg-background px-2 text-[11px] outline-none focus-visible:border-accent focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {SPACING_REGIONS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <LengthInput
        key={`${region}-top`}
        syncKey={tokens}
        units={units}
        min={isPadding ? 0 : undefined}
        label={topLabel}
        value={spacing.top}
        onChange={(value) =>
          onChange(updateRegionSpacing(tokens, region, "top", value))
        }
      />
      <LengthInput
        key={`${region}-bottom`}
        syncKey={tokens}
        units={units}
        min={isPadding ? 0 : undefined}
        label={bottomLabel}
        value={spacing.bottom}
        onChange={(value) =>
          onChange(updateRegionSpacing(tokens, region, "bottom", value))
        }
      />
      <p className="col-span-2 text-[10px] leading-4 text-muted">
        {region === "page"
          ? "调整文章顶部和底部的内留白，不改变左右留白。"
          : region === "paragraph"
            ? "显示正文段落实际采用的段前、段后留白，渲染为内边距，不参与外边距折叠。"
            : "修改的是该区域外边距，相邻区域的外边距可能折叠，最终间距不一定相加。"}
      </p>
    </div>
  );
}
