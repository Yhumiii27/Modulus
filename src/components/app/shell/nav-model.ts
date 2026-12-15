// Sidebar model (pure): the common block (Norma's base-nav, norma/charte/COQUE.md § 2 bis: Home, My tasks, My approvals,
// My deals, Catalogue) then the sections by theme the viewer sees, with the active entry. Screens of one object (a `[code]` in their
// path) are reached from their list, not listed.
import { baseNav, type BaseNavItem } from '@norma/charte/ds/base-nav';
import type { RoleKey } from '@/config/roles';
import { PARENT_SCREEN, SCREENS, SECTION_LABEL, canSee, matchScreen, screenHref, type ScreenId, type Section } from '@/config/screens';

export interface NavEntry {
  id: ScreenId;
  label: string;
  href: string;
  active: boolean;
  /** Count shown next to the entry (open deals, open quotation requests…). */
  count?: number;
}

export interface NavSection {
  key: Exclude<Section, 'base'>;
  label: string;
  entries: NavEntry[];
  active: boolean;
}

/** Badges of the common block: the person's open tasks and approvals in the whole suite (`baseCounts`). */
export type BaseCounts = { tasks?: number; approvals?: number };

export function buildNav(roles: readonly RoleKey[], pathname: string, counts: Partial<Record<ScreenId, number>> = {}, baseCounts: BaseCounts = {}): { base: BaseNavItem[]; sections: NavSection[] } {
  const current = matchScreen(pathname)?.id ?? null;
  const active = current ? PARENT_SCREEN[current] ?? current : null;
  const entry = (id: ScreenId, label: string): NavEntry => ({ id, label, href: screenHref(id), active: id === active, count: counts[id] });
  const visible = SCREENS.filter((s) => canSee(roles, s.id) && !s.path.includes('[code]'));
  const base = baseNav('modulus', { counts: baseCounts });
  const sections: NavSection[] = [];
  for (const key of ['commerce', 'catalogue', 'admin'] as const) {
    const entries = visible.filter((s) => s.section === key).map((s) => entry(s.id, s.title));
    if (entries.length) sections.push({ key, label: SECTION_LABEL[key], entries, active: entries.some((e) => e.active) });
  }
  return { base, sections };
}
