export function ThemePreview({ html }: { html: string }) {
  return (
    <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-[1.75rem] bg-white shadow-phone ring-1 ring-black/5">
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
