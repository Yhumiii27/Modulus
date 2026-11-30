// A customer's sheet (docs/spec/07): identity, sites, figures computed from its deals (U-2: amounts of the deals the viewer may
// see), its deals (as the customer or the intermediary subsidiary of case 2), its professional contacts and its activity log
// (sales team, estimators and directions only), its journal. Typed text is shown as typed.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { and, desc, eq, like, or } from 'drizzle-orm';
import { PageHeader } from '@/components/app/shell/page-header';
import { SectionCard } from '@/components/app/SectionCard';
import { KeyValueList } from '@/components/app/KeyValueList';
import { EmptyState } from '@/components/app/EmptyState';
import { KpiGrid, KpiTile } from '@/components/app/Kpi';
import { Table, Td, Th } from '@norma/charte/ds/Table';
import { Tag } from '@norma/charte/ds/Tag';
import { nextStepOf } from '@/domain/crm';
import { can, canSeeContacts } from '@/domain/rights';
import {
  ACTIVITY_KIND_LABEL, CONTACT_ROLE_LABEL, CUSTOMER_KIND_LABEL, CUSTOMER_SEGMENT_LABEL, CUSTOMER_SOURCE_LABEL, SITE_KIND_LABEL, isActiveDeal,
  type ActivityKind, type ContactRole, type CustomerKind, type CustomerSegment, type CustomerSource, type SiteKind,
} from '@/domain/vocab';
import { NewDealForm } from '@/features/commerce/forms';
import { subsidiaryOptions } from '@/features/commerce/options';
import s from '@/features/commerce/pages.module.css';
import { DealTag } from '@/features/commerce/tags';
import { Money, Notice, Tabs, pct } from '@/features/commerce/view';
import { ActivityForm, ArchiveContactForm, ArchiveCustomerForm, ArchiveSiteForm, ContactForm, EditCustomerForm, SiteForm } from '@/features/crm/forms';
import { CustomerStatusTag } from '@/features/crm/tags';
import { fmtDate, fmtInstant, fmtKeur } from '@/lib/format';
import { businessToday } from '@/server/clock';
import { getDb } from '@/server/db/client';
import { auditEntries, users } from '@/server/db/schema';
import { customerFiguresFor, dealAccess, loadWorld } from '@/server/dal/world';
import { getI18n, getViewer } from '@/server/session';

type SP = Record<string, string | string[] | undefined>;

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SP> }) {
  const [{ t, lang }, viewer, today, { code }, sp] = await Promise.all([getI18n(), getViewer(), businessToday(), params, searchParams]);
  const w = await loadWorld(today);
  const c = w.customerByCode.get(decodeURIComponent(code));
  if (!c) notFound();
  const contactsVisible = canSeeContacts(viewer.roles);
  const tabs = ['deals', ...(contactsVisible ? ['contacts', 'activity'] : []), 'journal'];
  const tab = tabs.includes(String(sp.tab)) ? String(sp.tab) : 'overview';
  const edit = can(viewer.roles, 'customers') && !c.archivedAt;
  const sites = w.sitesOf.get(c.id) ?? [];
  const liveSites = sites.filter((x) => !x.archivedAt);
  const contacts = w.contactsOf.get(c.id) ?? [];
  const liveContacts = contacts.filter((x) => !x.archivedAt);
  const activities = w.activitiesOf.get(c.id) ?? [];
  const deals = w.dealsOfCustomer(c.id);
  const f = customerFiguresFor(w, viewer, c.id);
  const next = contactsVisible ? nextStepOf(activities, today) : null;
  const db = await getDb();
  const owners = (await db.select().from(users)).filter((u) => u.active).sort((a, b) => a.name.localeCompare(b.name)).map((u) => ({ value: u.id, label: u.name }));
  const siteOptions = liveSites.map((x) => ({ value: x.id, label: x.name }));
  const dealOptions = deals.map((d) => ({ value: d.ref, label: d.ref }));
  const contactOptions = liveContacts.map((x) => ({ value: x.id, label: `${x.fullName} · ${x.jobTitle}` }));
  const base = `/customers/${c.code}`;

  let body;
  if (tab === 'overview') {
    body = (
      <>
        <KpiGrid>
          <KpiTile label={t('Deals in progress')} value={f.active} sub={`${t('Weighted')} ${fmtKeur(f.weightedKeur, lang)}`} />
          <KpiTile label={t('Deals won')} value={f.won} sub={fmtKeur(f.wonKeur, lang)} />
          <KpiTile label={t('Win rate')} value={pct(f.winRate, lang)} sub={t('of the deals closed')} />
          {contactsVisible && <KpiTile label={t('Next step')} value={next?.on ? fmtDate(next.on, lang) : '—'} tone={next?.late ? 'alert' : 'default'} sub={next ? <span className={s.typed}>{next.text}</span> : t('none agreed')} />}
        </KpiGrid>
        <div className={s.grid2}>
          <SectionCard title={t('Customer')}>
            <KeyValueList items={[
              { k: t('Code'), v: c.code },
              { k: t('Kind'), v: t(CUSTOMER_KIND_LABEL[c.kind as CustomerKind]) },
              { k: t('Segment'), v: t(CUSTOMER_SEGMENT_LABEL[c.segment as CustomerSegment]) },
              { k: t('Country'), v: `${c.country}${c.city ? ` · ${c.city}` : ''}` },
              { k: t('Account manager'), v: c.ownerName ?? '—' },
              ...(c.legalName ? [{ k: t('Legal name'), v: c.legalName }] : []),
              ...(c.vatNumber ? [{ k: t('VAT number'), v: c.vatNumber }] : []),
              ...(c.website ? [{ k: t('Website'), v: c.website }] : []),
              ...(c.code3 ? [{ k: t('Short code (Keystone)'), v: c.code3 }] : []),
              ...(c.subsidiaryCode ? [{ k: t('Subsidiary code (Matrix)'), v: c.subsidiaryCode }] : []),
              { k: t('Origin of the sheet'), v: t(CUSTOMER_SOURCE_LABEL[c.source as CustomerSource]) },
              ...(c.archivedAt ? [{ k: t('Archived'), v: <>{fmtDate(c.archivedAt, lang)} · {c.archivedByName} · <span className={s.typed}>{c.archiveReason}</span></> }] : []),
            ]} />
          </SectionCard>
          <SectionCard title={t('Sites')} hint={`${liveSites.length}`} actions={edit ? <SiteForm customer={c.code} country={c.country} /> : undefined} scroll>
            {sites.length ? (
              <Table size={12.5}>
                <thead><tr><Th>{t('Customer site')}</Th><Th>{t('Kind')}</Th><Th>{t('Place')}</Th><Th align="right">{t('Altitude')}</Th>{edit && <Th />}</tr></thead>
                <tbody>
                  {sites.map((x) => (
                    <tr key={x.id}>
                      <Td>{x.name}<div className={s.muted}>{x.code}{x.archivedAt ? ` · ${t('archived')}` : ''}</div></Td>
                      <Td>{t(SITE_KIND_LABEL[x.kind as SiteKind])}</Td>
                      <Td>{x.country}{x.city ? ` · ${x.city}` : ''}</Td>
                      <Td numeric>{x.altitudeM != null ? `${x.altitudeM} m` : '—'}</Td>
                      {edit && <Td>{!x.archivedAt && <ArchiveSiteForm customer={c.code} site={x.id} />}</Td>}
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : <EmptyState>{t('No site registered')}</EmptyState>}
          </SectionCard>
        </div>
      </>
    );
  } else if (tab === 'deals') {
    body = (
      <SectionCard scroll>
        {deals.length ? (
          <Table size={12.5}>
            <thead><tr><Th>{t('Deal')}</Th><Th>{t('Role')}</Th><Th>{t('State')}</Th><Th>{t('Delivery site')}</Th><Th>{t('Account manager')}</Th><Th align="right">{t('Amount')}</Th><Th align="right">{t('Prob.')}</Th></tr></thead>
            <tbody>
              {deals.map((d) => {
                const acc = dealAccess(w, viewer, d.id);
                const lines = (w.linesOf.get(d.id) ?? []).map((l) => `${w.machineBy.get(w.versionBy.get(l.machineVersionId)!.machineId)!.code} ×${l.quantity}`).join(' · ');
                const sold = [...w.soldVersions.values()].find((v) => v[0].dealId === d.id);
                return (
                  <tr key={d.id}>
                    <Td>{acc.sheet ? <Link href={`/deals/${d.ref}`} className={s.ref}>{d.ref}</Link> : <span className={s.ref}>{d.ref}</span>}<div className={s.muted}>{lines || '—'}</div></Td>
                    <Td>{d.customerId === c.id ? t('customer') : `${t('intermediary of')} ${w.customerBy.get(d.customerId)?.name}`}</Td>
                    <Td><DealTag state={d.state} t={t} />{sold && <div className={s.muted}><Link href={`/sold/${sold[0].ref}`}>{sold[0].ref}</Link>{sold.at(-1)!.keystoneProject ? ` · ${sold.at(-1)!.keystoneProject}` : ''}</div>}</Td>
                    <Td>{d.deliverySite}</Td>
                    <Td>{d.ownerName}</Td>
                    <Td numeric><Money v={acc.prices ? w.dealAmount(d.id) : null} show={acc.prices} t={t} lang={lang} /></Td>
                    <Td numeric>{isActiveDeal(d.state) ? `${d.probability} %` : '—'}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        ) : <EmptyState>{t('No deal')}</EmptyState>}
      </SectionCard>
    );
  } else if (tab === 'contacts') {
    body = (
      <>
        <SectionCard title={t('Contacts')} hint={t('Professional data only: name, job title, professional e-mail and phone.')} actions={edit ? <ContactForm customer={c.code} sites={siteOptions} /> : undefined} scroll>
          {contacts.length ? (
            <Table size={12.5}>
              <thead><tr><Th>{t('Name')}</Th><Th>{t('Role in the decision')}</Th><Th>{t('Customer site')}</Th><Th>{t('Professional e-mail')}</Th><Th>{t('Professional phone')}</Th>{edit && <Th />}</tr></thead>
              <tbody>
                {contacts.map((x) => (
                  <tr key={x.id}>
                    <Td>{x.fullName} {x.main && <Tag tone="accent" size="sm">{t('main')}</Tag>}<div className={s.muted}>{x.jobTitle}{x.archivedAt ? ` · ${t('archived')}` : ''}</div></Td>
                    <Td>{t(CONTACT_ROLE_LABEL[x.role as ContactRole])}</Td>
                    <Td>{x.siteId ? w.siteBy.get(x.siteId)?.name : t('Head office')}</Td>
                    <Td>{x.email ? <a href={`mailto:${x.email}`}>{x.email}</a> : '—'}</Td>
                    <Td>{x.phone ?? '—'}</Td>
                    {edit && <Td>{!x.archivedAt && <><ContactForm customer={c.code} sites={siteOptions} d={{ id: x.id, fullName: x.fullName, jobTitle: x.jobTitle, role: x.role, email: x.email, phone: x.phone, site: x.siteId, main: x.main }} /><ArchiveContactForm customer={c.code} contact={x.id} /></>}</Td>}
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <EmptyState>{t('No contact')}</EmptyState>}
        </SectionCard>
      </>
    );
  } else if (tab === 'activity') {
    body = (
      <SectionCard title={t('Activity log')} hint={t('The log is kept as written: a correction is a new entry.')}>
        {activities.length ? (
          <div className={s.thread}>
            {activities.map((a) => {
              const contact = a.contactId ? w.contactBy.get(a.contactId) : null;
              const deal = a.dealId ? w.dealBy.get(a.dealId) : null;
              return (
                <div key={a.id} className={s.msg}>
                  <div className={s.msgHead}>
                    <strong>{fmtDate(a.occurredOn, lang)}</strong> · <Tag tone="outline" size="sm">{t(ACTIVITY_KIND_LABEL[a.kind as ActivityKind])}</Tag> · <span className={s.typed}>{a.subject}</span>
                    <span className={s.muted}> · {a.authorName}{contact ? ` · ${contact.fullName}` : ''}{deal ? <> · <Link href={`/deals/${deal.ref}`}>{deal.ref}</Link></> : null}</span>
                  </div>
                  {a.body && <div className={s.typed}>{a.body}</div>}
                  {a.nextStep && <div className={s.muted}>{t('Next step')} : <span className={s.typed}>{a.nextStep}</span>{a.nextStepOn ? ` · ${fmtDate(a.nextStepOn, lang)}` : ''}</div>}
                </div>
              );
            })}
          </div>
        ) : <EmptyState>{t('No activity logged')}</EmptyState>}
      </SectionCard>
    );
  } else {
    const entries = await db.select().from(auditEntries).where(and(eq(auditEntries.area, 'Customers'), or(eq(auditEntries.objectRef, c.code), like(auditEntries.objectRef, `${c.code} · %`)))).orderBy(desc(auditEntries.occurredAt)).limit(100);
    body = (
      <SectionCard title={t('Journal')} scroll>
        {entries.length ? (
          <Table size={12.5}>
            <thead><tr><Th>{t('When')}</Th><Th>{t('Who')}</Th><Th>{t('Change')}</Th></tr></thead>
            <tbody>{entries.map((e) => <tr key={e.id}><Td>{fmtInstant(e.occurredAt, lang)}</Td><Td>{e.actorName}</Td><Td>{e.change}{e.reason ? <div className={s.muted}>{e.reason}</div> : null}</Td></tr>)}</tbody>
          </Table>
        ) : <EmptyState>{t('No entry')}</EmptyState>}
      </SectionCard>
    );
  }

  return (
    <>
      <PageHeader
        screen="customer"
        title={c.name}
        crumbs={['Commerce', 'Customers']}
        subtitle={<>{c.archivedAt ? <Tag tone="neutral">{t('Archived')}</Tag> : <CustomerStatusTag status={c.status} t={t} />} <span className={s.muted}>{c.code} · {c.country}</span></>}
        primary={edit && contactsVisible ? <ActivityForm customer={c.code} deals={dealOptions} contacts={contactOptions} today={today} primary /> : undefined}
        actions={<>
          {edit && can(viewer.roles, 'deal') && <NewDealForm customers={[]} subsidiaries={subsidiaryOptions(w)} customer={c.id} sites={siteOptions} />}
          {edit && <EditCustomerForm owners={[{ value: '', label: '—' }, ...owners]} d={{
            code: c.code, name: c.name, kind: c.kind, country: c.country, segment: c.segment, city: c.city, legalName: c.legalName, vat: c.vatNumber, website: c.website,
            code3: c.code3, subsidiary: c.subsidiaryCode, owner: c.ownerId, status: c.status,
          }} />}
          {can(viewer.roles, 'archive_customers') && <ArchiveCustomerForm code={c.code} archived={!!c.archivedAt} />}
        </>}
      />
      <Tabs base={base} current={tab} tabs={[
        { id: 'overview', label: t('Overview') },
        { id: 'deals', label: `${t('Deals')} · ${deals.length}` },
        ...(contactsVisible ? [{ id: 'contacts', label: `${t('Contacts')} · ${liveContacts.length}` }, { id: 'activity', label: `${t('Activity log')} · ${activities.length}` }] : []),
        { id: 'journal', label: t('Journal') },
      ]} />
      {body}
      {!contactsVisible && <Notice>{t('The contacts and the activity log are for the sales team, the estimators and the directions.')}</Notice>}
    </>
  );
}
