/**
 * Branch console (/[locale]/branches/*) — premium Navy #101D35 / Gold #C49A43 identity.
 * Presentation only: a wrapper the scoped CSS in app/globals.css ("Branch console premium theme")
 * hangs off. No data, no access checks here — every page keeps its own guard and renders its own
 * not-found / could-not-verify views (a throwing layout crashed production builds; see
 * InlineAuthUnavailable), so this layout must never fetch or throw.
 */
export default function BranchConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-console-theme="premium" className="gh-console">
      {children}
    </div>
  );
}
