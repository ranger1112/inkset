import { useId } from "react";

export function BrandMark({
  className = "h-9 w-9 shrink-0",
}: {
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const backMaskId = `inkset-back-${uid}`;
  const frontMaskId = `inkset-front-${uid}`;

  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={className}>
      <defs>
        <mask id={backMaskId}>
          <rect width="64" height="64" fill="#ffffff" />
          <rect x="6" y="5" width="38" height="50" rx="4.5" fill="#000000" />
        </mask>
        <mask id={frontMaskId}>
          <rect width="64" height="64" fill="#ffffff" />
          <rect x="16" y="17" width="18" height="5" rx="1" fill="#000000" />
          <rect x="16" y="26" width="12" height="5" rx="1" fill="#000000" />
          <circle cx="18" cy="43.5" r="3.2" fill="#000000" />
        </mask>
      </defs>
      <g mask={`url(#${backMaskId})`}>
        <rect
          x="14"
          y="8"
          width="28"
          height="40"
          rx="2.5"
          fill="var(--accent)"
          transform="rotate(24 18 43.5)"
        />
      </g>
      <rect
        x="10"
        y="9"
        width="30"
        height="43"
        rx="2.5"
        fill="var(--foreground)"
        mask={`url(#${frontMaskId})`}
      />
    </svg>
  );
}
