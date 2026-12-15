// My deals (Norma 2.4, COQUE.md § 2 bis.3: the business entry « Mes affaires »): the deals whose team the viewer is on — account
// manager or member (`inTeam`) —, active first, with their state, the offer in progress and its due date. Read on display from
// the deals and offers (never stored); the prices of a deal only for its team and the directions (U-2), as on « Deals ».
import Link from 'next/link';
import { PageHeader } from '@/components/app/shell/page-header';
import { SectionCard } from '@/components/app/SectionCard';
import { EmptyState } from '@/components/app/EmptyState';
import { Segmented } from '@norma/charte/ds/Segmented';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { isActiveDeal } from '@/domain/vocab';
import s from '@/features/commerce/pages.module.css';
import { DealTag, OfferTag } from '@/features/commerce/tags';
import { Money } from '@/features/commerce/view';
import { addDaysIso } from '@/lib/dates';
import { fmtDate } from '@/lib/format';
import { businessToday } from '@/server/clock';
import { dealAccess, inTeam, loadWorld } from '@/server/dal/world';
import { getI18n, getViewer } from '@/server/session';

type SP = Record<string, string | string[] | undefined>;

export default async function MyDealsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const [{ t, lang }, viewer, today, sp] = await Promise.all([getI18n(), getViewer(), businessToday(), searchParams]);
  const w = await loadWorld(today);
  const mine = w.rows.dealRows.filter((d) => inTeam(w, viewer, d.id)).sort((a, b) => b.ref.localeCompare(a.ref));
  const filter = sp.filter === 'all' ? 'all' : 'active';
  const active = mine.filter((d) => isActiveDeal(d.state));
  const list = filter === 'all' ? mine : active;
  return (
    <>
      <PageHeader
        screen="mydeals"
        crumbs={['Commerce']}
        toolbar={
          <div className={s.toolbar}>
            <Segmented value={filter} options={[
              { value: 'active', label: t('Active'), count: active.length, href: '/my/deals' },
              { value: 'all', label: t('All#masc'), count: mine.length, href: '/my/deals?filter=all' },
            ]} />
          </div>
        }
      />
      <SectionCard scroll>
        {list.length ? (
          <Table size={12.5}>
            <thead><tr><Th>{t('Deal')}</Th><Th>{t('Customer')}</Th><Th>{t('State')}</Th><Th>{t('Offer in progress')}</Th><Th>{t('Valid until')}</Th><Th align="right">{t('Amount')}</Th></tr></thead>
            <tbody>
              {list.map((d) => {
                const acc = dealAccess(w, viewer, d.id);
                const offers = w.rows.offerRows.filter((o) => o.dealId === d.id).sort((a, b) => b.letter.localeCompare(a.letter));
                const o = offers[0];
                const until = o?.sentOn ? addDaysIso(String(o.sentOn).slice(0, 10), o.validityDays) : null;
                return (
                  <tr key={d.id}>
                    <Td><Link href={`/deals/${d.ref}`} className={s.ref}>{d.ref}</Link></Td>
                    <Td>{w.customerBy.get(d.customerId)?.name}</Td>
                    <Td><DealTag state={d.state} t={t} /></Td>
                    <Td>{o ? <>{t('offer')} {o.letter} <OfferTag state={o.state} t={t} /></> : '—'}</Td>
                    <Td nowrap>{until ? fmtDate(until, lang) : '—'}</Td>
                    <Td numeric><Money v={acc.prices ? w.dealAmount(d.id) : null} show={acc.prices} t={t} lang={lang} /></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState>{t('You are on the team of no deal')}</EmptyState>}
      </SectionCard>
    </>
  );
}
