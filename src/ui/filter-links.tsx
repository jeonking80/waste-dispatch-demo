import { PaneLink } from "./pane";

export function FilterLinks<T>({ label, current, options }: { label: string; current: T; options: { value: T; label: string; href: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5 @md:gap-2" aria-label={label}>
      {options.map(({ value, label: text, href }) => (
        <li key={href}>
          <PaneLink
            className={`flex min-h-11 items-center rounded-full border px-2.5 text-sm font-semibold @md:px-4 @md:text-base ${value === current ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-ink-soft hover:border-slate-400"}`}
            href={href}
            aria-current={value === current}
          >
            {text}
          </PaneLink>
        </li>
      ))}
    </ul>
  );
}
