// Customers (docs/spec/07; D-16 of 30 Nov 2026: Modulus is the group's CRM and the source of the customer list Keystone reads):
// the register filtered by status (prospects, clients, archived), with each customer's account manager, deals in progress,
// weighted pipeline (prices of the deals the viewer may see, U-2) and the next step of its activity log. Computed on read.
import Link from 'next/link';
import { PageHeader } from '@/components/app/shell/page-header';
import { SectionCard } from '@/components/app/SectionCard';
import { EmptyState } from '@/components/app/EmptyState';
import { ActionLink } from '@/components/app/ActionForm';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { Segmented } from '@norma/charte/ds/Segmented';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { nextStepOf } from '@/domain/crm';
import { can, canSeeContacts } from '@/domain/rights';
import { CUSTOMER_KIND_LABEL, CUSTOMER_SEGMENT_LABEL, type CustomerKind, type CustomerSegment } from '@/domain/vocab';
import { NewCustomerForm } from '@/features/crm/forms';
import { CustomerStatusTag } from '@/features/crm/tags';
import s from '@/features/commerce/pages.module.css';
import { fmtDate, fmtKeur } from '@/lib/format';
import { businessToday } from '@/server/clock';
import { getDb } from '@/server/db/client';
import { users } from '@/server/db/schema';
import { customerFiguresFor, loadWorld } from '@/server/dal/world';
import { getI18n, getViewer } from '@/server/session';

type SP = Record<string, string | string[] | undefined>;
const FILTERS = ['all', 'client', 'prospect', 'archived'] as const;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [{ t, lang }, viewer, today, sp] = await Promise.all([getI18n(), getViewer(), businessToday(), searchParams]);
  const w = await loadWorld(today);
  const filter = (FILTERS as readonly string[]).includes(String(sp.filter)) ? String(sp.filter) : 'all';
  const rows = [...w.rows.customerRows].sort((a, b) => a.name.localeCompare(b.name));
  const of = (f: string) => rows.filter((c) => (f === 'archived' ? !!c.archivedAt : !c.archivedAt && (f === 'all' || c.status === f)));
  const list = of(filter);
  const contacts = canSeeContacts(viewer.roles);
  const figures = new Map(rows.map((c) => [c.id, customerFiguresFor(w, viewer, c.id)]));
  const live = of('all');
  const late = contacts ? live.filter((c) => nextStepOf(w.activitiesOf.get(c.id) ?? [], today)?.late).length : 0;
  const owners = (await (await getDb()).select().from(users)).filter((u) => u.active).sort((a, b) => a.name.localeCompare(b.name)).map((u) => ({ value: u.id, label: u.name }));
  return (
    <>
      <PageHeader
        screen="customers"
        crumbs={['Commerce']}
        primary={can(viewer.roles, 'customers') ? <NewCustomerForm owners={[{ value: '', label: '—' }, ...owners]} primary /> : undefined}
        actions={<ActionLink href="/export/customers" label={t('Export (CSV)')} icon="download" download />}
        toolbar={
          <div className={s.toolbar}>
            <Segmented value={filter} options={[
              { value: 'all', label: t('All#masc'), count: of('all').length, href: '/customers' },
              { value: 'client', label: t('Clients'), count: of('client').length, href: '/customers?filter=client' },
              { value: 'prospect', label: t('Prospects'), count: of('prospect').length, href: '/customers?filter=prospect' },
              { value: 'archived', label: t('Archived'), count: of('archived').length, href: '/customers?filter=archived' },
            ]} />
          </div>
        }
      />
      <KpiGrid>
        <KpiTile label={t('Clients')} value={of('client').length} sub={t('at least one order, or known before Modulus')} />
        <KpiTile label={t('Prospects')} value={of('prospect').length} sub={t('no order yet')} />
        <KpiTile label={t('Countries')} value={new Set(live.map((c) => c.country)).size} sub={t('customers in the register')} />
        {contacts && <KpiTile label={t('Next steps late')} value={late} tone={late > 0 ? 'alert' : 'default'} sub={t('agreed in the activity log')} />}
      </KpiGrid>
      <SectionCard scroll>
        {list.length ? (
          <Table size={12.5}>
            <thead><tr>
              <Th>{t('Customer')}</Th><Th>{t('Kind')}</Th><Th>{t('Country')}</Th><Th>{t('Status')}</Th><Th>{t('Account manager')}</Th>
              <Th align="right">{t('Deals in progress')}</Th><Th align="right">{t('Weighted')}</Th>{contacts && <Th>{t('Next step')}</Th>}
            </tr></thead>
            <tbody>
              {list.map((c) => {
                const f = figures.get(c.id)!;
                const next = contacts ? nextStepOf(w.activitiesOf.get(c.id) ?? [], today) : null;
                const sites = (w.sitesOf.get(c.id) ?? []).filter((x) => !x.archivedAt).length;
                return (
                  <tr key={c.id}>
                    <Td><Link href={`/customers/${c.code}`} className={s.ref}>{c.name}</Link><div className={s.muted}>{c.code}{sites ? ` · ${sites} ${t(sites > 1 ? 'customer sites' : 'customer site')}` : ''}</div></Td>
                    <Td>{t(CUSTOMER_KIND_LABEL[c.kind as CustomerKind])}<div className={s.muted}>{t(CUSTOMER_SEGMENT_LABEL[c.segment as CustomerSegment])}</div></Td>
                    <Td>{c.country}{c.city ? <div className={s.muted}>{c.city}</div> : null}</Td>
                    <Td>{c.archivedAt ? <Tag tone="neutral">{t('Archived')}</Tag> : <CustomerStatusTag status={c.status} t={t} />}</Td>
                    <Td>{c.ownerName ?? '—'}</Td>
                    <Td numeric>{f.active || '—'}</Td>
                    <Td numeric>{f.active ? fmtKeur(f.weightedKeur, lang) : '—'}</Td>
                    {contacts && <Td>{next ? <><span className={s.typed}>{next.text}</span>{next.on && <div className={s.muted}>{fmtDate(next.on, lang)} {next.late && <Tag tone="accent-2" size="sm">{t('late')}</Tag>}</div>}</> : '—'}</Td>}
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState>{t('No customer')}</EmptyState>}
      </SectionCard>
    </>
  );
}
