"use client";

import { useState } from "react";

/** 无单位长度按 px 编辑，只有行高等显式允许无单位的字段例外。 */
function splitLength(
  value: string | undefined,
  fallback: string,
  unitLess: boolean,
) {
  const raw = (value ?? fallback).trim();
  if (raw === "auto") return { number: "0", unit: "auto" };
  const match = raw.match(/^(-?\d+(?:\.\d+)?)(px|em|rem|%|vh|vw)?$/);
  if (!match) return { number: fallback.replace(/[^\d.]/g, ""), unit: "px" };
  return { number: match[1], unit: match[2] ?? (unitLess ? "" : "px") };
}

function decimalValue(value: string, min?: number): string | null {
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  if (min !== undefined && Number(value) < min) return null;
  return value.replace(/^\./, "0.").replace(/^-\./, "-0.").replace(/\.$/, "");
}

export function LengthInput({
  label,
  value,
  onChange,
  units = ["px", "em", "rem"],
  syncKey,
  min,
  step,
}: {
  label: string;
  value: string | undefined;
  onChange: (next: string) => void;
  units?: string[];
  syncKey?: object;
  min?: number;
  step?: number;
}) {
  const unitLess = units.includes("");
  const parsed = splitLength(value, "16px", unitLess);
  const [unit, setUnit] = useState(parsed.unit);
  const [draft, setDraft] = useState(parsed.number);
  const [syncedValue, setSyncedValue] = useState(value);
  const [syncedKey, setSyncedKey] = useState(syncKey);
  // 历史值的单位即使不在当前选项中，也必须准确显示，不能回落成另一单位。
  const availableUnits = units.includes(unit) ? units : [...units, unit];
  // 行高这类无单位值需要更细的步进；px 用 1，em/rem 用 0.1 更顺手。
  const effectiveStep =
    step ?? (unit === "" ? 0.05 : unit === "em" || unit === "rem" ? 0.1 : 1);

  // 同值回传时保留 1.0 等编辑草稿；外部恢复空值或不同值时同步单位。
  if (value !== syncedValue || syncKey !== syncedKey) {
    setSyncedValue(value);
    setSyncedKey(syncKey);
    if (draft === "" || Number(draft) !== Number(parsed.number) || unit !== parsed.unit) {
      setDraft(parsed.number);
      setUnit(parsed.unit);
    }
  }

  return (
    <span className="block">
      <span className="mb-1 block text-xs text-ink-soft">{label}</span>
      <div className="flex border border-line bg-background focus-within:border-accent focus-within:outline-solid focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
        <input
          type={unit === "auto" ? "text" : "number"}
          step={effectiveStep}
          min={min}
          aria-label={label}
          disabled={unit === "auto"}
          value={unit === "auto" ? "auto" : draft}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            const number = decimalValue(next, min);
            if (number !== null) onChange(`${number}${unit}`);
          }}
          onBlur={() => {
            if (decimalValue(draft, min) === null) {
              setDraft(parsed.number);
              setUnit(parsed.unit);
            }
          }}
          onKeyDown={(event) => {
            if (unit === "auto") return;
            if (event.key === "Escape") {
              event.preventDefault();
              setDraft(parsed.number);
              setUnit(parsed.unit);
              return;
            }
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const current = Number(decimalValue(draft, min) ?? parsed.number);
            // Shift 走 10 倍步进；Esc 放弃未提交的草稿值。
            const delta =
              effectiveStep *
              (event.shiftKey ? 10 : 1) *
              (event.key === "ArrowUp" ? 1 : -1);
            const next = Number((current + delta).toFixed(4));
            if (min !== undefined && next < min) return;
            const text = String(next);
            setDraft(text);
            onChange(`${text}${unit}`);
          }}
          className="h-10 min-w-0 flex-1 bg-transparent px-2 font-mono text-sm outline-none"
        />
        <select
          aria-label={`${label}单位`}
          value={unit}
          onChange={(event) => {
            const next = event.target.value;
            setUnit(next);
            if (next === "auto") {
              if (units.includes("auto")) {
                setDraft("0");
                onChange("auto");
              }
            } else if (unit === "auto") {
              setDraft("0");
              onChange(`0${next}`);
            } else {
              const number = decimalValue(draft, min);
              if (number !== null) onChange(`${number}${next}`);
            }
          }}
          className="h-10 shrink-0 border-l border-line bg-transparent px-1 font-mono text-xs outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          {availableUnits.map((item) => (
            <option key={item} value={item}>
              {item === "" ? "无单位" : item}
            </option>
          ))}
        </select>
      </div>
    </span>
  );
}
