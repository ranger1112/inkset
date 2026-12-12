export function ThemePreview({ html }: { html: string }) {
  return (
    <div
      data-preview-paper
      className="mx-auto w-full max-w-[390px] overflow-hidden bg-white shadow-phone ring-1 ring-black/5"
    >
      <div className="theme-preview-content" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
