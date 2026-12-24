"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";

/**
 * Service cards open the service in a dialog that has its own URL.
 *
 * - A plain left click (or Enter) on a card opens the dialog and pushes the service's standalone URL
 *   (/ar/services/<slug>/) with history.pushState, so the address bar always shows a real page.
 * - Back closes the dialog and restores the previous URL; Forward reopens it.
 * - Close button, Escape and a click on the backdrop go back if the dialog pushed the entry.
 * - Loading or sharing the URL renders the full standalone page (app/[lang]/services/[slug]).
 * - Cards stay real links, so crawlers, new tabs and modified clicks keep working.
 */

export type ServiceDialogEntry = {
  slug: string;
  /** Standalone page of the service, e.g. /ar/services/heart-valves/ */
  href: string;
  /** id of the heading inside `content` that names the dialog. */
  titleId: string;
  /** Server-rendered detail (same component as the standalone page). */
  content: React.ReactNode;
};

type Ctx = { open: (slug: string) => boolean };
const ServiceDialogContext = createContext<Ctx | null>(null);

/** Key stored in history.state for entries pushed by the dialog. */
const STATE_KEY = "__hhServiceDialog";

const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);

export function ServiceDialogProvider({
  entries,
  basePath,
  closeLabel,
  children,
}: {
  entries: ServiceDialogEntry[];
  /** URL of the page the cards live on (used when the dialog did not push the current entry). */
  basePath: string;
  closeLabel: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  // The dashboard preview renders the same sections; keep plain links there.
  const enabled = !pathname.startsWith("/admin");
  // `active` follows the URL; `shown` keeps the last service rendered while the dialog fades out.
  const [{ active, shown }, setView] = useState<{ active: string | null; shown: string | null }>({ active: null, shown: null });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const activeRef = useRef<string | null>(null);
  const closingRef = useRef(false);

  const byPath = useMemo(() => new Map(entries.map((e) => [trim(e.href), e])), [entries]);
  const bySlug = useMemo(() => new Map(entries.map((e) => [e.slug, e])), [entries]);
  const entry = shown ? bySlug.get(shown) : undefined;

  const show = useCallback((slug: string | null) => setView((v) => ({ active: slug, shown: slug ?? v.shown })), []);

  // Sync the dialog with the URL: on mount (e.g. Back from another page) and on Back/Forward.
  useEffect(() => {
    if (!enabled) return;
    const sync = () => {
      closingRef.current = false;
      show(byPath.get(trim(window.location.pathname))?.slug ?? null);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [enabled, byPath, show]);

  // Show / hide the native modal dialog (focus moves in, the page behind becomes inert).
  useEffect(() => {
    activeRef.current = active;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (active && !dialog.open) dialog.showModal();
    if (!active && dialog.open) dialog.close();
  }, [active]);

  const open = useCallback(
    (slug: string) => {
      const target = bySlug.get(slug);
      if (!enabled || !target) return false;
      window.history.pushState({ [STATE_KEY]: slug }, "", target.href);
      closingRef.current = false;
      show(slug);
      return true;
    },
    [enabled, bySlug, show],
  );

  const requestClose = useCallback(() => {
    if (!activeRef.current || closingRef.current) return;
    closingRef.current = true;
    const state = window.history.state as Record<string, unknown> | null;
    if (state?.[STATE_KEY]) {
      // popstate → sync() hides the dialog and restores the previous URL.
      window.history.back();
    } else {
      show(null);
      router.replace(basePath, { scroll: false });
    }
  }, [router, basePath, show]);

  const ctx = useMemo<Ctx>(() => ({ open }), [open]);

  return (
    <ServiceDialogContext.Provider value={ctx}>
      {children}
      {enabled ? (
        <dialog
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={entry?.titleId}
          onCancel={(e) => {
            // Escape: close through history so the URL follows.
            e.preventDefault();
            requestClose();
          }}
          onClose={() => {
            // Closed by the browser while the URL still shows the service: bring the URL back too.
            if (activeRef.current) requestClose();
            // Return focus to the card that opened the dialog.
            if (shown) document.querySelector<HTMLElement>(`[data-service-card="${shown}"]`)?.focus({ preventScroll: true });
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) requestClose();
          }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 opacity-0 transition-[opacity,display,overlay] duration-300 transition-discrete backdrop:bg-plum-950/55 backdrop:backdrop-blur-[3px] open:opacity-100 starting:open:opacity-0 sm:m-auto sm:h-fit sm:max-h-[min(90dvh,60rem)] sm:w-[calc(100%-2.5rem)] sm:max-w-3xl sm:rounded-[2.25rem] sm:shadow-lift"
        >
          {entry ? (
            <div className="surface-dawn relative h-full overflow-y-auto overscroll-contain sm:max-h-[min(90dvh,60rem)]">
              <div className="pointer-events-none sticky top-0 z-10 flex justify-end p-3 sm:p-4">
                <button
                  type="button"
                  onClick={requestClose}
                  aria-label={closeLabel}
                  autoFocus
                  className="pointer-events-auto grid size-11 place-items-center rounded-full bg-plum-700 text-white shadow-lift transition-colors hover:bg-crimson"
                >
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              <div className="-mt-17 px-4 pb-8 sm:-mt-19 sm:px-8 sm:pb-10">{entry.content}</div>
            </div>
          ) : null}
        </dialog>
      ) : null}
    </ServiceDialogContext.Provider>
  );
}

/**
 * Card link: a normal link to the standalone service page. A plain left click (or Enter) opens the
 * dialog instead; modified clicks (new tab/window, download) keep the browser's default behaviour.
 */
export function ServiceCardLink({ slug, href, className, children }: { slug: string; href: string; className?: string; children: React.ReactNode }) {
  const ctx = useContext(ServiceDialogContext);
  return (
    <Link
      href={href}
      prefetch={false}
      data-service-card={slug}
      className={className}
      onClick={(e) => {
        if (!ctx || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (ctx.open(slug)) e.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}
