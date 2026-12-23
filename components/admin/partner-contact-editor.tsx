"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Link2, Plus, Trash2 } from "lucide-react";
import { SOCIAL_ICON } from "@/lib/config/social-links";
import { ToastViewport, useToast } from "@/components/shared/toast";
import { WeeklyScheduleEditor } from "@/components/admin/weekly-schedule-editor";
import { savePartnerContactProfile } from "@/lib/actions/partner-contact";
import { formatDate } from "@/lib/i18n/format-date";
import {
  LIMITS,
  SOCIAL_PLATFORM_KEYS,
  groupsToWeeklyHours,
  newItemId,
  validatePartnerContactProfile,
  weeklyHoursToGroups,
  type ContactFieldError,
  type ContactKind,
  type PartnerContactItem,
  type PartnerContactProfile,
  type PartnerListingType,
  type PartnerSocialAccount,
  type PartnerSocialPlatform,
} from "@/lib/partners/contact-profile";
import type { WeeklyHoursDay } from "@/types";

type Draft = Omit<PartnerContactProfile, "weeklyHours"> & { days: WeeklyHoursDay[] };

const toDraft = (p: PartnerContactProfile): Draft => ({ ...p, days: groupsToWeeklyHours(p.weeklyHours) });
const toProfile = (d: Draft): PartnerContactProfile => {
  const { days, ...rest } = d;
  return { ...rest, weeklyHours: weeklyHoursToGroups(days) };
};

const inputCls =
  "w-full rounded-lg border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-primary disabled:opacity-60 aria-[invalid=true]:border-red-500 dark:border-white/15 dark:bg-ink dark:text-sand";

/**
 * Universal editor for ONE partner's contact methods, social accounts,
 * weekly hours and optional business info. Same component for every partner;
 * the page remounts it per partner (key), so nothing can leak between them.
 * Validation is the shared validator (also re-run on the server).
 */
export function PartnerContactEditor({
  listingType,
  listingId,
  partnerName,
  initialProfile,
  source,
  ready,
  canEdit,
  updatedAt,
  locale,
}: {
  listingType: PartnerListingType;
  listingId: string;
  partnerName: string;
  initialProfile: PartnerContactProfile;
  source: "saved" | "listing";
  ready: boolean;
  canEdit: boolean;
  updatedAt: string | null;
  locale: string;
}) {
  const t = useTranslations("partnerContactAdmin");
  const tp = useTranslations("partnerContact");
  const [base, setBase] = useState<Draft>(() => toDraft(initialProfile));
  const [draft, setDraft] = useState<Draft>(base);
  const [errors, setErrors] = useState<ContactFieldError[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(updatedAt);
  const [savedOnce, setSavedOnce] = useState(source === "saved");
  const [pending, startTransition] = useTransition();
  const { toast, showToast, dismiss } = useToast();
  const disabled = !canEdit || pending;
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(base), [draft, base]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const err = (path: string) => {
    const e = errors.find((x) => x.path === path);
    return e ? t(`err_${e.code}`) : undefined;
  };
  const hourErrors = Object.fromEntries(errors.filter((e) => e.path.startsWith("hours.")).map((e) => [e.path.slice(6), t(`err_${e.code}`)])) as Partial<Record<WeeklyHoursDay["day"], string>>;

  const setContacts = (fn: (c: PartnerContactItem[]) => PartnerContactItem[]) => setDraft((d) => ({ ...d, contacts: fn(d.contacts) }));
  const setSocials = (fn: (s: PartnerSocialAccount[]) => PartnerSocialAccount[]) => setDraft((d) => ({ ...d, socials: fn(d.socials) }));
  const addContact = (kind: ContactKind) => setContacts((c) => [...c, { id: newItemId(), kind, label: "", value: "", isPublic: true }]);
  const addSocial = () => setSocials((s) => [...s, { id: newItemId(), platform: "instagram", username: "", url: "", label: "", isPublic: true }]);

  function onSave() {
    const profile = toProfile(draft);
    const checked = validatePartnerContactProfile(profile);
    if (!checked.ok) {
      setErrors(checked.errors);
      showToast("error", t("error_invalid"));
      return;
    }
    setErrors([]);
    startTransition(async () => {
      try {
        const r = await savePartnerContactProfile(listingType, listingId, checked.profile);
        if (r.ok) {
          const next = toDraft(checked.profile);
          setBase(next);
          setDraft(next);
          setSavedAt(r.updatedAt);
          setSavedOnce(true);
          showToast("success", t("saved"));
        } else {
          if (r.fields) setErrors(r.fields);
          showToast("error", t(`error_${r.error}`));
        }
      } catch {
        showToast("error", t("error_failed"));
      }
    });
  }

  function onCancel() {
    setDraft(base);
    setErrors([]);
  }

  return (
    <div className="mt-8" data-testid="partner-contact-editor" data-partner={`${listingType}:${listingId}`}>
      <h2 className="font-display text-xl font-semibold">{partnerName}</h2>
      {savedAt && <p className="mt-1 text-xs text-ink/50 dark:text-sand/50">{t("lastSaved", { date: formatDate(savedAt, locale, { dateStyle: "medium", timeStyle: "short" }) })}</p>}

      <div className="mt-4 space-y-2">
        {!ready && <Notice tone="warn">{t("notReady")}</Notice>}
        {!canEdit && <Notice tone="info">{t("readOnly")}</Notice>}
        {ready && !savedOnce && <Notice tone="info">{t("sourceListing")}</Notice>}
      </div>

      {/* Contact methods */}
      <Section title={t("sectionContacts")}>
        {errors.some((e) => e.path === "contacts") && <p className="mb-2 text-xs text-red-600">{err("contacts")}</p>}
        {draft.contacts.length === 0 && <p className="text-sm text-ink/50 dark:text-sand/50">{t("noItems")}</p>}
        <ul className="space-y-3">
          {draft.contacts.map((c, i) => (
            <li key={c.id} className="rounded-xl border border-ink/10 p-3 dark:border-white/10" data-kind={c.kind}>
              <div className="grid gap-3 sm:grid-cols-[9rem_1fr_1fr]">
                <Field label={t("kindLabel")}>
                  {(id) => (
                    <select
                      id={id}
                      value={c.kind}
                      disabled={disabled}
                      onChange={(e) => setContacts((all) => all.map((x) => (x.id === c.id ? { ...x, kind: e.target.value as ContactKind } : x)))}
                      className={inputCls}
                    >
                      {(["phone", "whatsapp", "email", "website", "custom"] as const).map((k) => (
                        <option key={k} value={k}>
                          {tp(`kind_${k}`)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
                <Field label={t(`value_${c.kind}`)} error={err(`contacts.${i}.value`)}>
                  {(id, describedBy) => (
                    <input
                      id={id}
                      value={c.value}
                      disabled={disabled}
                      maxLength={LIMITS.value}
                      inputMode={c.kind === "phone" || c.kind === "whatsapp" ? "tel" : c.kind === "email" ? "email" : c.kind === "website" ? "url" : undefined}
                      dir={c.kind === "custom" ? undefined : "ltr"}
                      aria-invalid={!!err(`contacts.${i}.value`) || undefined}
                      aria-describedby={describedBy}
                      onChange={(e) => setContacts((all) => all.map((x) => (x.id === c.id ? { ...x, value: e.target.value } : x)))}
                      className={inputCls}
                    />
                  )}
                </Field>
                <Field label={c.kind === "custom" ? t("label") : t("labelOptional")} error={err(`contacts.${i}.label`)}>
                  {(id, describedBy) => (
                    <input
                      id={id}
                      value={c.label}
                      disabled={disabled}
                      maxLength={LIMITS.label}
                      aria-invalid={!!err(`contacts.${i}.label`) || undefined}
                      aria-describedby={describedBy}
                      onChange={(e) => setContacts((all) => all.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)))}
                      className={inputCls}
                    />
                  )}
                </Field>
              </div>
              <ItemFooter
                isPublic={c.isPublic}
                disabled={disabled}
                onPublic={(v) => setContacts((all) => all.map((x) => (x.id === c.id ? { ...x, isPublic: v } : x)))}
                onRemove={() => setContacts((all) => all.filter((x) => x.id !== c.id))}
                removeLabel={t("removeAria", { item: c.label || c.value || tp(`kind_${c.kind}`) })}
              />
            </li>
          ))}
        </ul>
        {canEdit && (
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["phone", "addPhone"],
                ["whatsapp", "addWhatsapp"],
                ["email", "addEmail"],
                ["website", "addWebsite"],
                ["custom", "addCustom"],
              ] as const
            ).map(([kind, label]) => (
              <AddButton key={kind} onClick={() => addContact(kind)} disabled={disabled || draft.contacts.length >= LIMITS.items}>
                {t(label)}
              </AddButton>
            ))}
          </div>
        )}
      </Section>

      {/* Social media */}
      <Section title={t("sectionSocials")}>
        {errors.some((e) => e.path === "socials") && <p className="mb-2 text-xs text-red-600">{err("socials")}</p>}
        {draft.socials.length === 0 && <p className="text-sm text-ink/50 dark:text-sand/50">{t("noItems")}</p>}
        <ul className="space-y-3">
          {draft.socials.map((s, i) => {
            const Icon = s.platform === "other" ? Link2 : SOCIAL_ICON[s.platform];
            return (
              <li key={s.id} className="rounded-xl border border-ink/10 p-3 dark:border-white/10" data-platform={s.platform}>
                <div className="grid gap-3 sm:grid-cols-[11rem_1fr_1fr]">
                  <Field label={t("platform")}>
                    {(id) => (
                      <div className="flex items-center gap-2">
                        <Icon size={18} aria-hidden="true" className="shrink-0" />
                        <select
                          id={id}
                          value={s.platform}
                          disabled={disabled}
                          onChange={(e) => setSocials((all) => all.map((x) => (x.id === s.id ? { ...x, platform: e.target.value as PartnerSocialPlatform } : x)))}
                          className={inputCls}
                        >
                          {SOCIAL_PLATFORM_KEYS.map((p) => (
                            <option key={p} value={p}>
                              {tp(`platform_${p}`)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </Field>
                  {s.platform === "other" ? (
                    <Field label={t("platformName")} error={err(`socials.${i}.label`)}>
                      {(id, describedBy) => (
                        <input
                          id={id}
                          value={s.label}
                          disabled={disabled}
                          maxLength={LIMITS.label}
                          aria-invalid={!!err(`socials.${i}.label`) || undefined}
                          aria-describedby={describedBy}
                          onChange={(e) => setSocials((all) => all.map((x) => (x.id === s.id ? { ...x, label: e.target.value } : x)))}
                          className={inputCls}
                        />
                      )}
                    </Field>
                  ) : (
                    <Field label={t("username")} error={err(`socials.${i}.username`)} hint={t("usernameOrUrl")}>
                      {(id, describedBy) => (
                        <input
                          id={id}
                          value={s.username}
                          disabled={disabled}
                          maxLength={LIMITS.username}
                          dir="ltr"
                          aria-invalid={!!err(`socials.${i}.username`) || undefined}
                          aria-describedby={describedBy}
                          onChange={(e) => setSocials((all) => all.map((x) => (x.id === s.id ? { ...x, username: e.target.value } : x)))}
                          className={inputCls}
                        />
                      )}
                    </Field>
                  )}
                  <Field label={t("profileUrl")} error={err(`socials.${i}.url`)}>
                    {(id, describedBy) => (
                      <input
                        id={id}
                        value={s.url}
                        disabled={disabled}
                        maxLength={LIMITS.url}
                        inputMode="url"
                        dir="ltr"
                        placeholder="https://"
                        aria-invalid={!!err(`socials.${i}.url`) || undefined}
                        aria-describedby={describedBy}
                        onChange={(e) => setSocials((all) => all.map((x) => (x.id === s.id ? { ...x, url: e.target.value } : x)))}
                        className={inputCls}
                      />
                    )}
                  </Field>
                </div>
                <ItemFooter
                  isPublic={s.isPublic}
                  disabled={disabled}
                  onPublic={(v) => setSocials((all) => all.map((x) => (x.id === s.id ? { ...x, isPublic: v } : x)))}
                  onRemove={() => setSocials((all) => all.filter((x) => x.id !== s.id))}
                  removeLabel={t("removeAria", { item: s.platform === "other" ? s.label || tp("platform_other") : tp(`platform_${s.platform}`) })}
                />
              </li>
            );
          })}
        </ul>
        {canEdit && (
          <div className="mt-3">
            <AddButton onClick={addSocial} disabled={disabled || draft.socials.length >= LIMITS.items}>
              {t("addSocial")}
            </AddButton>
          </div>
        )}
      </Section>

      {/* Working hours */}
      <Section title={t("sectionHours")}>
        <p className="mb-2 text-xs font-medium text-ink/60 dark:text-sand/60" data-testid="hours-public-hint">{t("publicHint")}</p>
        <WeeklyScheduleEditor value={draft.days} onChange={(days) => setDraft((d) => ({ ...d, days }))} errors={hourErrors} disabled={disabled} />
      </Section>

      {/* Additional business info */}
      <Section title={t("sectionBusiness")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Field label={`${t("address")} (${t("optional")})`} error={err("address")} hint={draft.addressPublic ? t("publicHint") : t("addressHiddenHint")}>
              {(id, describedBy) => (
                <input id={id} value={draft.address} disabled={disabled} maxLength={LIMITS.address} aria-describedby={describedBy} onChange={(e) => setDraft((d) => ({ ...d, address: e.target.value }))} className={inputCls} />
              )}
            </Field>
            <VisibilityToggle checked={draft.addressPublic} disabled={disabled} label={t("addressPublic")} testId="address-public" onChange={(v) => setDraft((d) => ({ ...d, addressPublic: v }))} />
          </div>
          <Field label={`${t("mapsUrl")} (${t("optional")})`} error={err("mapsUrl")} hint={t("publicHint")}>
            {(id, describedBy) => (
              <input
                id={id}
                value={draft.mapsUrl}
                disabled={disabled}
                maxLength={LIMITS.url}
                inputMode="url"
                dir="ltr"
                placeholder="https://"
                aria-invalid={!!err("mapsUrl") || undefined}
                aria-describedby={describedBy}
                onChange={(e) => setDraft((d) => ({ ...d, mapsUrl: e.target.value }))}
                className={inputCls}
              />
            )}
          </Field>
          <Field label={`${t("deliveryInfo")} (${t("optional")})`} error={err("deliveryInfo")} hint={t("publicHint")}>
            {(id, describedBy) => (
              <textarea id={id} rows={3} value={draft.deliveryInfo} disabled={disabled} maxLength={LIMITS.text} aria-describedby={describedBy} onChange={(e) => setDraft((d) => ({ ...d, deliveryInfo: e.target.value }))} className={inputCls} />
            )}
          </Field>
          <div>
            <Field label={`${t("notes")} (${t("optional")})`} error={err("notes")} hint={draft.notesPublic ? t("publicHint") : t("notesPrivateHint")}>
              {(id, describedBy) => (
                <textarea id={id} rows={3} value={draft.notes} disabled={disabled} maxLength={LIMITS.text} aria-describedby={describedBy} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} className={inputCls} />
              )}
            </Field>
            <VisibilityToggle checked={draft.notesPublic} disabled={disabled} label={t("notesPublic")} testId="notes-public" onChange={(v) => setDraft((d) => ({ ...d, notesPublic: v }))} />
          </div>
        </div>
      </Section>

      {canEdit && (
        <div className="sticky bottom-0 z-10 -mx-4 mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-ink/10 bg-white/95 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-ink/95">
          {dirty && <span className="me-auto text-xs font-medium text-amber-700 dark:text-amber-400">{t("unsaved")}</span>}
          <button
            type="button"
            onClick={onCancel}
            disabled={!dirty || pending}
            className="rounded-full border border-ink/15 px-5 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/15"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={!dirty || pending || !ready}
            className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-white disabled:opacity-50"
            data-testid="partner-contact-save"
          >
            {pending ? t("saving") : t("save")}
          </button>
        </div>
      )}
      <ToastViewport toast={toast} onDismiss={dismiss} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8 rounded-2xl border border-ink/8 p-4 dark:border-white/10 sm:p-5">
      <h3 className="mb-4 font-display text-lg font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => React.ReactNode }) {
  const id = useId();
  const errId = `${id}-err`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-ink/70 dark:text-sand/70">
        {label}
      </label>
      {children(id, describedBy)}
      {hint && !error && (
        <p id={hintId} className="mt-1 text-[11px] text-ink/45 dark:text-sand/45">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function ItemFooter({ isPublic, disabled, onPublic, onRemove, removeLabel }: { isPublic: boolean; disabled: boolean; onPublic: (v: boolean) => void; onRemove: () => void; removeLabel: string }) {
  const t = useTranslations("partnerContactAdmin");
  return (
    <div className="mt-3 flex items-center justify-between gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isPublic} disabled={disabled} onChange={(e) => onPublic(e.target.checked)} className="h-4 w-4 accent-primary" />
        {t("isPublic")}
      </label>
      {!disabled && (
        <button type="button" onClick={onRemove} aria-label={removeLabel} className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10">
          <Trash2 size={14} aria-hidden="true" /> {t("remove")}
        </button>
      )}
    </div>
  );
}

/** Field-level "show on storefront" switch (address: default on; notes: default off). */
function VisibilityToggle({ checked, disabled, label, testId, onChange }: { checked: boolean; disabled: boolean; label: string; testId: string; onChange: (v: boolean) => void }) {
  return (
    <label className="mt-2 flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary" data-testid={testId} />
      {label}
    </label>
  );
}

function AddButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-50"
    >
      <Plus size={14} aria-hidden="true" /> {children}
    </button>
  );
}

function Notice({ tone, children }: { tone: "info" | "warn"; children: React.ReactNode }) {
  return (
    <p
      role="status"
      className={`rounded-xl px-4 py-2.5 text-sm ${tone === "warn" ? "bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" : "bg-ink/5 text-ink/75 dark:bg-white/10 dark:text-sand/75"}`}
    >
      {children}
    </p>
  );
}
