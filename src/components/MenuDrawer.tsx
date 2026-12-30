import React, { useEffect, useRef } from 'react';
import { audioManager } from '../audio/audioManager';
import { useLocale, type StringKey } from '../locale';
import { LitCan } from './LitCan';

export interface MenuItem {
  key: StringKey;
  href: string;
  onSelect: () => void;
  /** A place on the home page rather than a page of its own: listed small, under the pages. */
  minor?: boolean;
}

interface MenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** Contact scrolls to the footer. */
  onContact: () => void;
  items: MenuItem[];
  /** The item for where the visitor is now (route or home section): marked, and announced as the current location. */
  activeKey?: string;
  /** The flavor on stage now: its can stands in the panel. */
  canSlug: string;
}

/**
 * The site menu: the pages in the display face with the current flavor's can beside them, the home page's sections and
 * the language switch under a hairline. A panel under the MENU button on wide screens, the whole screen under the header
 * on phones. Escape or a click outside closes it; focus moves in on open and returns on close.
 */
export const MenuDrawer: React.FC<MenuDrawerProps> = ({ isOpen, onClose, onContact, items, activeKey, canSlug }) => {
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const { t, locale, setLocale } = useLocale();

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if ((target as HTMLElement).closest?.('.menu-toggle')) return;
      onCloseRef.current();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (panelRef.current?.contains(target) || target.closest?.('.menu-toggle')) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      opener?.focus?.();
    };
  }, [isOpen]);

  const link = (item: MenuItem, className: string) => (
    <a
      className={`${className} ${item.key === activeKey ? 'is-current' : ''}`}
      aria-current={item.key === activeKey ? 'location' : undefined}
      href={item.href}
      onClick={(event) => {
        event.preventDefault();
        audioManager.play('click');
        onClose();
        item.onSelect();
      }}
    >
      {t(item.key)}
    </a>
  );

  return (
    <nav id="site-menu" ref={panelRef} className={`site-menu ${isOpen ? 'is-open' : ''}`} aria-label="Main navigation" hidden={!isOpen}>
      <ul className="site-menu__list">
        {items.filter((item) => !item.minor).map((item, index) => (
          <li key={item.key} style={{ '--i': index } as React.CSSProperties}>{link(item, 'site-menu__link display')}</li>
        ))}
      </ul>
      <div className="site-menu__can" aria-hidden="true"><LitCan slug={canSlug} floor /></div>
      <ul className="site-menu__more">
        {items.filter((item) => item.minor).map((item) => (
          <li key={item.key}>{link(item, 'site-menu__small')}</li>
        ))}
        <li><a
            className="site-menu__small"
            href="#site-footer"
            onClick={(event) => {
              event.preventDefault();
              onClose();
              onContact();
            }}
          >{t('contact')}</a></li>
        <li>
          <button
            type="button"
            className="site-menu__small"
            lang={locale === 'en' ? 'ur' : 'en'}
            aria-label={t('languageLabel')}
            onClick={() => setLocale(locale === 'en' ? 'ur' : 'en')}
          >
            {t('language')}
          </button>
        </li>
      </ul>
    </nav>
  );
};
