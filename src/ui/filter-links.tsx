import { PaneLink } from "./pane";

export function FilterLinks<T>({ label, current, options }: { label: string; current: T; options: { value: T; label: string; href: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {options.map(({ value, label: text, href }) => (
        <li key={href}>
          <PaneLink
            className={`flex min-h-11 items-center rounded-md border px-3 ${value === current ? "border-emerald-800 bg-emerald-800 text-white" : "border-stone-300 bg-white"}`}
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
