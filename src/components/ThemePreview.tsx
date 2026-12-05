export function ThemePreview({ html }: { html: string }) {
  return (
    <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-2xl bg-white shadow-[0_18px_50px_rgba(35,32,28,0.16)]">
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
