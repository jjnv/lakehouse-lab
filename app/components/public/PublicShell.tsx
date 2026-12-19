"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import LanguageSwitcher from "../LanguageSwitcher";
import ThemeSwitcher from "../ThemeSwitcher";
import { PROJECT_NAME, PROJECT_REPOSITORY_URL } from "../../project-info";
import { publicShellText } from "../../i18n/dictionaries";
import type { Locale } from "../../i18n/config";

type PublicArea =
  | "home"
  | "route"
  | "foundations"
  | "simulacros"
  | "glossary"
  | "about"
  | "methodology"
  | "changelog"
  | "privacy"
  | "terms";

type PublicShellProps = {
  children: ReactNode;
  accountHref?: string;
  accountLabel?: string;
  locale?: Locale;
  active?: PublicArea;
};

function PublicNavigationLinks({ locale, active, onNavigate }: { locale: Locale; active?: PublicArea; onNavigate: () => void }) {
  return (
    <>
      <Link href="/ruta" aria-current={active === "route" ? "page" : undefined} onClick={onNavigate}>{locale === "en" ? "Learn" : "Aprender"}</Link>
      <Link href="/fundamentos" aria-current={active === "foundations" ? "page" : undefined} onClick={onNavigate}>{locale === "en" ? "Foundations" : "Fundamentos"}</Link>
      <Link href="/catalogo" onClick={onNavigate}>{locale === "en" ? "Curriculum" : "Temario"}</Link>
      <Link href="/simulacros" aria-current={active === "simulacros" ? "page" : undefined} onClick={onNavigate}>{locale === "en" ? "Practice exams" : "Simulacros"}</Link>
      <Link href="/playground" onClick={onNavigate}>Playground</Link>
      <Link href="/sql-lab" onClick={onNavigate}>SQL Lab</Link>
    </>
  );
}

// Transición de vista en la navegación cliente de las páginas públicas. Next 16.2 no la dispara
// por sí solo, así que el clic en un enlace interno envuelve router.push en startViewTransition;
// la captura se suelta cuando esta cabecera se desmonta o vuelve a montarse (o a los 2,5 s).
// Sin soporte o con movimiento reducido, el enlace navega como siempre.
let releaseTransition: (() => void) | null = null;
const release = () => {
  releaseTransition?.();
  releaseTransition = null;
};

export default function PublicShell({
  children,
  accountHref = "/inicio",
  accountLabel,
  locale = "es",
  active,
}: PublicShellProps) {
  const router = useRouter();
  useLayoutEffect(() => {
    release();
    return release;
  }, []);
  const navigateWithTransition = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as HTMLElement).closest("a");
    if (!anchor || anchor.target || anchor.hasAttribute("download") || !anchor.href) return;
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
    if (typeof document.startViewTransition !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();
    closeMenu();
    document.startViewTransition(() => new Promise<void>((resolve) => {
      releaseTransition = resolve;
      window.setTimeout(resolve, 2500);
      router.push(url.pathname + url.search + url.hash);
    }));
  };
  const text = publicShellText[locale];
  const effectiveAccountLabel = accountLabel ?? text.accountDefault;
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuDialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1080px)");
    const updateNavigationMode = () => {
      const isMobile = media.matches;
      setMobileNavigation(isMobile);
      if (!isMobile && menuDialogRef.current?.open) menuDialogRef.current.close();
    };
    updateNavigationMode();
    media.addEventListener("change", updateNavigationMode);
    return () => media.removeEventListener("change", updateNavigationMode);
  }, []);

  const openMenu = () => {
    const dialog = menuDialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setMenuOpen(true);
    requestAnimationFrame(() => closeButtonRef.current?.focus());
  };

  const closeMenu = () => {
    const dialog = menuDialogRef.current;
    if (dialog?.open) {
      setMenuOpen(false);
      dialog.close();
    }
  };

  return (
    <div className="public-site" onClickCapture={navigateWithTransition}>
      <a className="public-skip" href="#public-main">{text.skip}</a>
      <header className="public-header">
        <Link className="public-brand" href="/" aria-label={`${PROJECT_NAME}, ${locale === "en" ? "go to homepage" : "ir a la portada"}`}>
          <Image className="public-brand-logo" src="/logo-mark.svg" alt="" aria-hidden="true" width={32} height={32} priority />
          <span className="public-brand-copy"><strong>{PROJECT_NAME}</strong></span>
        </Link>

        {mobileNavigation ? (
          <button
            ref={menuButtonRef}
            className="public-secondary"
            type="button"
            aria-controls="public-navigation-dialog"
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            onClick={openMenu}
          >
            {locale === "en" ? "Menu" : "Menú"}
          </button>
        ) : (
          <nav aria-label={text.publicNav}><PublicNavigationLinks locale={locale} active={active} onNavigate={closeMenu} /></nav>
        )}

        <ThemeSwitcher locale={locale} compact />
        <a className="public-header-action" href={accountHref}>{effectiveAccountLabel}</a>

        {mobileNavigation ? (
          <dialog
            ref={menuDialogRef}
            id="public-navigation-dialog"
            className="public-recommended-route"
            aria-labelledby="public-navigation-title"
            hidden={!menuOpen}
            onCancel={(event) => {
              event.preventDefault();
              closeMenu();
            }}
            onClose={() => {
              setMenuOpen(false);
              menuButtonRef.current?.focus();
            }}
          >
            <div>
              <strong id="public-navigation-title">{text.publicNav}</strong>
              <button ref={closeButtonRef} className="public-secondary" type="button" onClick={closeMenu}>
                {locale === "en" ? "Close" : "Cerrar"}
              </button>
            </div>
            <nav aria-label={text.publicNav}><div><PublicNavigationLinks locale={locale} active={active} onNavigate={closeMenu} /></div></nav>
            <LanguageSwitcher locale={locale} compact />
            <ThemeSwitcher locale={locale} compact />
          </dialog>
        ) : null}
      </header>
      {children}
      <footer className="public-footer">
        <div className="public-footer-colophon">
          <Link className="public-brand" href="/">
            <Image className="public-brand-logo" src="/logo-mark.svg" alt="" aria-hidden="true" width={32} height={32} />
            <span className="public-brand-copy"><strong>{PROJECT_NAME}</strong><small>{text.projectIndependent}</small></span>
          </Link>
          <p>{text.footerDisclaimer}</p>
        </div>
        <div className="public-footer-settings">
          <LanguageSwitcher locale={locale} compact />
          <ThemeSwitcher locale={locale} />
        </div>
        <nav aria-label={text.projectInfo}>
          <Link href="/metodologia">{text.links.methodology}</Link>
          <Link href="/glosario">{text.links.glossary}</Link>
          <Link href="/acerca-de">{locale === "en" ? "About" : "Acerca de"}</Link>
          <Link href="/privacidad">{text.links.privacy}</Link>
          <Link href="/terminos">{text.links.terms}</Link>
          {PROJECT_REPOSITORY_URL ? <a href={PROJECT_REPOSITORY_URL} rel="noreferrer">GitHub</a> : null}
        </nav>
      </footer>
    </div>
  );
}
