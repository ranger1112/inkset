export function ThemePreview({
  html,
  width,
  zoom = 1,
}: {
  html: string;
  /** 固定排版宽度；自适应时留空。 */
  width?: number;
  /** 空间不足时的显示比例，只影响显示，不改变换行宽度。 */
  zoom?: number;
}) {
  return (
    <div
      data-preview-paper
      style={
        width
          ? ({ width, maxWidth: "none", zoom } as React.CSSProperties)
          : undefined
      }
      className="mx-auto w-full max-w-[390px] overflow-hidden bg-white shadow-phone ring-1 ring-black/5"
    >
      <div className="theme-preview-content" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
