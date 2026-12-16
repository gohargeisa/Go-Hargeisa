import Link from "next/link";
import { branchConsoleText } from "@/lib/i18n/branch-console-messages";

export type CentralSection = "overview" | "catalogue" | "orders" | "returns" | "loyalty" | "staff" | "unassigned";

const ITEMS: { key: CentralSection; href: string; label: Parameters<typeof branchConsoleText>[0] }[] = [
  { key: "overview", href: "", label: "navOverview" },
  { key: "catalogue", href: "/catalogue", label: "navCatalogue" },
  { key: "orders", href: "/orders", label: "navOrders" },
  { key: "returns", href: "/returns", label: "navReturns" },
  { key: "loyalty", href: "/loyalty", label: "navLoyalty" },
  { key: "staff", href: "/staff", label: "navStaff" },
  { key: "unassigned", href: "/unassigned", label: "unassignedTitle" },
];

/** Navigation of the central supervisor dashboard (/branches/*). Shown only to central roles. */
export function CentralNav({ locale, active, query = "" }: { locale: string; active: CentralSection; query?: string }) {
  return (
    <nav className="mt-5 flex gap-1 overflow-x-auto border-b border-ink/8 dark:border-white/10" aria-label={branchConsoleText("centralTitle", locale)} data-testid="central-nav">
      {ITEMS.map((it) => (
        <Link
          key={it.key}
          href={`/${locale}/branches${it.href}${query}`}
          aria-current={it.key === active ? "page" : undefined}
          className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold ${it.key === active ? "border-primary text-primary" : "border-transparent text-ink/60 hover:text-ink dark:text-sand/60"}`}
          data-central-nav={it.key}
        >
          {branchConsoleText(it.label, locale)}
        </Link>
      ))}
    </nav>
  );
}
