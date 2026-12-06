import type { ReactNode } from "react";

export type CardStatus = { on: boolean; label: string };

/** One settings card: title with its status at a glance, a short explanation, then the form. */
export function SettingsCard({
  id,
  title,
  status,
  desc,
  wide,
  children,
}: {
  id?: string;
  title: string;
  status?: CardStatus;
  desc?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className={`panel flex scroll-mt-20 flex-col gap-3 p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-bold">{title}</h2>
        {status && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              status.on ? "bg-ok-soft text-ok" : "bg-card-2 text-muted"
            }`}
          >
            <span aria-hidden className={`size-2 rounded-full ${status.on ? "bg-ok" : "border border-current"}`} />
            {status.label}
          </span>
        )}
      </div>
      {desc && <p className="text-sm text-muted">{desc}</p>}
      {children}
    </section>
  );
}
