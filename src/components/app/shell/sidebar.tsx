'use client';
// Sidebar, rendered with Norma 2.0's common shell (norma/charte/COQUE.md § 2): brand, ⌘K page search right under it, the
// common block of the suite (`BaseNav`, Norma 2.4 § 2 bis: Home, My tasks, My approvals, My deals, Catalogue — badges: the
// person's open tasks and approvals in the whole suite), then the one-level bar of Norma 3.4 (COQUE.md § 2 quater): one icon
// per section (Commerce, Administration; Know-how, a single page, is an entry) — an accordion when the bar is expanded, a
// flyout beside the rail. The footer is the person alone: the "View as" switcher (demo mode) or the account menu (Entra
// mode: roles held, sign out); the beta mark is inside that menu. Neither the language nor the display is here: the pair is
// the last element of every page header and of the top bar.
import { CaretUpDown, Eye, Flask, GearSix, GridFour, SignOut, Storefront } from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { cx } from '@norma/charte/ds/cx';
import { Tag } from '@norma/charte/ds/Tag';
import { BaseNav, BASE_ICONS } from '@norma/charte/ds/BaseNav';
import { NavEntry, PageSearch, Sidebar as CoqueSidebar, type PageHit } from '@norma/charte/ds/Sidebar';
import { RailSection, RailSections } from '@norma/charte/ds/RailNav';
import { ROLE_LABEL, type RoleKey } from '@/config/roles';
import { SCREEN_ICONS } from '@/config/screen-icons';
import type { ScreenId } from '@/config/screens';
import { AUTH_PATHS } from '@/domain/auth';
import { useI18n } from '@/i18n/client';
import { setViewAs } from '@/server/actions/preferences';
import { buildNav, type BaseCounts, type NavEntry as NavEntryModel, type NavSection as NavSectionModel } from './nav-model';
import styles from './sidebar.module.css';
import { ToolLogo } from '@norma/charte/ds/ToolLogo';

export interface SidebarPersona {
  role: RoleKey;
  name: string;
  initials: string;
}

export interface SidebarAccount {
  name: string;
  initials: string;
  roles: RoleKey[];
}

export interface SidebarProps {
  role: RoleKey;
  roles: RoleKey[];
  personas: SidebarPersona[];
  account: SidebarAccount | null;
  counts: Partial<Record<ScreenId, number>>;
  /** Open tasks and approvals of the person in the whole suite (badges of the common block). */
  baseCounts: BaseCounts;
}

/** Icon of each section in the rail (Norma 3.4: the rail shows only icons). */
const SECTION_ICONS: Record<NavSectionModel['key'], Icon> = { commerce: Storefront, knowhow: GridFour, admin: GearSix };

function useDismiss(open: boolean, setOpen: (v: boolean) => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return ref;
}

export function Sidebar({ role, roles, personas, account, counts, baseCounts }: SidebarProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const nav = buildNav(roles, pathname, counts, baseCounts);

  // Every page the viewer may open, for the ⌘K page search (labels translated).
  const pages = useMemo<PageHit[]>(
    () => [
      ...nav.base.map((e) => ({ href: e.href, label: t(e.label), icon: BASE_ICONS[e.icon], badge: e.badge || undefined })),
      ...nav.sections.flatMap((s) => s.entries.map((e) => ({
        href: e.href,
        label: t(e.label),
        section: t(s.label),
        icon: SCREEN_ICONS[e.id] ?? Eye,
        badge: e.count || undefined,
      }))),
    ],
    [nav, t],
  );

  const entry = (n: NavEntryModel) => <NavEntry key={n.id} href={n.href} label={t(n.label)} icon={SCREEN_ICONS[n.id] ?? Eye} active={n.active} badge={n.count || undefined} item />;

  return (
    <CoqueSidebar
      name="Modulus"
      logo={<ToolLogo code="modulus" />}
      footer={account ? <AccountMenu account={account} /> : <ViewAs role={role} personas={personas} />}
    >
      <PageSearch pages={pages}>
        <BaseNav tool="modulus" counts={baseCounts} />
        <RailSections>
          {nav.sections.map((sec) =>
            sec.single ? (
              <NavEntry key={sec.key} href={sec.entries[0].href} label={t(sec.label)} icon={SCREEN_ICONS[sec.entries[0].id] ?? Eye} active={sec.active} badge={sec.entries[0].count || undefined} />
            ) : (
              <RailSection key={sec.key} label={t(sec.label)} icon={SECTION_ICONS[sec.key]} active={sec.active}>
                {sec.entries.map((n) => entry(n))}
              </RailSection>
            ),
          )}
        </RailSections>
      </PageSearch>
    </CoqueSidebar>
  );
}

/** Discreet beta mark (delivery 1), at the top of the person's menu since Norma 3.4 (the footer is the person alone). */
function BetaMark() {
  const { t } = useI18n();
  return (
    <div className={styles.beta}>
      <Tag tone="outline" size="micro" icon={Flask}>{t('Beta')}</Tag>
      <span className={styles.betaNote}>{t('Beta version: the data of the demonstration are fictitious')}</span>
    </div>
  );
}

function ViewAs({ role, personas }: { role: RoleKey; personas: SidebarPersona[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const ref = useDismiss(open, setOpen);
  const viewer = personas.find((p) => p.role === role) ?? personas[0];
  if (!viewer) return null;
  return (
    <div ref={ref}>
      {open && (
        <div className={cx('elev-md', styles.menu)} role="menu">
          <BetaMark />
          <div className={styles.menuHead}>{t('View as')}</div>
          {personas.map((p) => (
            <button
              key={p.role}
              type="button"
              role="menuitemradio"
              aria-checked={p.role === role}
              className={cx(styles.persona, p.role === role && styles.personaOn)}
              onClick={() => {
                setOpen(false);
                startTransition(async () => {
                  await setViewAs(p.role);
                });
              }}
            >
              <span className={styles.avatarSm}>{p.initials}</span>
              <span className="coque-who">
                <span className={styles.whoName}>{p.name}</span>
                <span className="coque-who-role">{t(ROLE_LABEL[p.role])}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="coque-user" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <div className="coque-avatar">{viewer.initials}</div>
        <div className="coque-who">
          <span className="coque-who-name">{viewer.name}</span>
          <span className="coque-who-role">{t(ROLE_LABEL[viewer.role])}</span>
        </div>
        <CaretUpDown className="coque-user-caret" aria-hidden />
      </button>
    </div>
  );
}

function AccountMenu({ account }: { account: SidebarAccount }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);
  return (
    <div ref={ref}>
      {open && (
        <div className={cx('elev-md', styles.menu)} role="menu">
          <BetaMark />
          <div className={styles.menuHead}>{t('Roles granted in Clavis')}</div>
          {account.roles.map((r) => (
            <div key={r} className={styles.persona}>
              <span className={styles.whoName}>{t(ROLE_LABEL[r])}</span>
            </div>
          ))}
          <div className={styles.menuSep} />
          <form method="post" action={AUTH_PATHS.signOut} className={styles.signOutForm}>
            <button type="submit" className={styles.persona}>
              <SignOut size={14} aria-hidden />
              <span className={styles.whoName}>{t('Sign out')}</span>
            </button>
          </form>
        </div>
      )}
      <button type="button" className="coque-user" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <div className="coque-avatar">{account.initials}</div>
        <div className="coque-who">
          <span className="coque-who-name">{account.name}</span>
          <span className="coque-who-role">{t(ROLE_LABEL[account.roles[0]])}</span>
        </div>
        <CaretUpDown className="coque-user-caret" aria-hidden />
      </button>
    </div>
  );
}
