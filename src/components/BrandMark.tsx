export function BrandMark() {
  return (
    <span
      aria-hidden
      className="relative grid h-9 w-9 shrink-0 place-items-center border border-rule bg-foreground text-background"
    >
      <span className="display text-[19px] font-bold leading-none">T</span>
      <span className="absolute -right-1 -top-1 h-2 w-2 bg-accent" />
    </span>
  );
}
