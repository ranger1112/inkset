export function BrandMark() {
  return (
    <span
      aria-hidden
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#23201c] shadow-soft transition-transform duration-300 group-hover:-rotate-6"
    >
      <span className="flex h-4 w-4 flex-col justify-between">
        <span className="h-1 w-full rounded-full bg-[#7fc8bd]" />
        <span className="h-1 w-full rounded-full bg-[#7aa5f9]" />
        <span className="h-1 w-full rounded-full bg-[#f2a16d]" />
      </span>
    </span>
  );
}
