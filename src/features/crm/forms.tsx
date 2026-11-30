'use client';
// Side-panel forms of the customer register (docs/spec/07; Norma § 7: a button opens a panel, closed on success). They only
// collect the input; the Server Functions of ./actions.ts check everything again. Labels are EN source strings.
import type { ReactNode } from 'react';
import { ActionForm, Folded } from '@/components/app/ActionForm';
import { Field, Input, Select, Textarea } from '@norma/charte/ds/Field';
import { useI18n } from '@/i18n/client';
import {
  ACTIVITY_KINDS, ACTIVITY_KIND_LABEL, CONTACT_ROLES, CONTACT_ROLE_LABEL, CUSTOMER_KINDS, CUSTOMER_KIND_LABEL, CUSTOMER_SEGMENTS, CUSTOMER_SEGMENT_LABEL,
  CUSTOMER_STATUSES, CUSTOMER_STATUS_LABEL, SITE_KINDS, SITE_KIND_LABEL,
} from '@/domain/vocab';
import s from '@/features/commerce/forms.module.css';
import * as A from './actions';

export interface Option { value: string; label: string }

function useOpts() {
  const { t } = useI18n();
  return <K extends string>(keys: readonly K[], labels: Record<K, string>, empty?: string): Option[] => [
    ...(empty ? [{ value: '', label: t(empty) }] : []),
    ...keys.map((k) => ({ value: k, label: t(labels[k]) })),
  ];
}

const Row = ({ children }: { children: ReactNode }) => <div className={s.row}>{children}</div>;

function L({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const { t } = useI18n();
  return <Field label={t(label)} hint={hint ? t(hint) : undefined}>{children}</Field>;
}

const Hidden = ({ name, value }: { name: string; value: string }) => <input type="hidden" name={name} value={value} />;

export interface CustomerDefaults {
  code: string; name: string; kind: string; country: string; segment: string; city: string | null; legalName: string | null; vat: string | null; website: string | null;
  code3: string | null; subsidiary: string | null; owner: string | null; status: string;
}

function CustomerFields({ d, owners }: { d?: CustomerDefaults; owners: Option[] }) {
  const o = useOpts();
  return (
    <>
      <L label="Name"><Input name="name" defaultValue={d?.name} required maxLength={160} /></L>
      <Row>
        <L label="Kind"><Select name="kind" defaultValue={d?.kind ?? 'external'} options={o(CUSTOMER_KINDS, CUSTOMER_KIND_LABEL)} /></L>
        <L label="Segment"><Select name="segment" defaultValue={d?.segment ?? 'open_pit'} options={o(CUSTOMER_SEGMENTS, CUSTOMER_SEGMENT_LABEL)} /></L>
      </Row>
      <Row>
        <L label="Country (ISO)"><Input name="country" defaultValue={d?.country} maxLength={2} required /></L>
        <L label="City"><Input name="city" defaultValue={d?.city ?? ''} /></L>
      </Row>
      <L label="Account manager"><Select name="owner" defaultValue={d?.owner ?? ''} options={owners} /></L>
      <L label="Legal name"><Input name="legalName" defaultValue={d?.legalName ?? ''} /></L>
      <Row>
        <L label="VAT number"><Input name="vat" defaultValue={d?.vat ?? ''} /></L>
        <L label="Website"><Input name="website" defaultValue={d?.website ?? ''} placeholder="https://" /></L>
      </Row>
      <Row>
        <L label="Short code (Keystone)" hint="Three capitals, the code Keystone keys its projects by"><Input name="code3" defaultValue={d?.code3 ?? ''} maxLength={3} /></L>
        <L label="Subsidiary code (Matrix)" hint="A subsidiary of the group only"><Input name="subsidiary" defaultValue={d?.subsidiary ?? ''} maxLength={3} /></L>
      </Row>
    </>
  );
}

export function NewCustomerForm({ owners, primary }: { owners: Option[]; primary?: boolean }) {
  const o = useOpts();
  return (
    <Folded summary="New customer" variant={primary ? 'primary' : 'secondary'}>
      <ActionForm action={A.createCustomerAction} submit="Create the customer" done="Customer created">
        <CustomerFields owners={owners} />
        <Row>
          <L label="Status" hint="A prospect becomes a client at its first order"><Select name="status" defaultValue="prospect" options={o(CUSTOMER_STATUSES, CUSTOMER_STATUS_LABEL)} /></L>
          <L label="Code" hint="Made from the name when left empty"><Input name="code" /></L>
        </Row>
      </ActionForm>
    </Folded>
  );
}

export function EditCustomerForm({ d, owners }: { d: CustomerDefaults; owners: Option[] }) {
  const { t } = useI18n();
  return (
    <Folded summary="Edit the customer">
      <ActionForm action={A.updateCustomerAction} submit="Save" done="Customer saved">
        <Hidden name="code" value={d.code} />
        <CustomerFields d={d} owners={owners} />
        {d.status === 'prospect' && <label className={s.check}><input type="checkbox" name="client" /> {t('Already a client (known before Modulus)')}</label>}
      </ActionForm>
    </Folded>
  );
}

export function ArchiveCustomerForm({ code, archived }: { code: string; archived: boolean }) {
  return (
    <Folded summary={archived ? 'Restore the customer' : 'Archive the customer'}>
      <ActionForm action={archived ? A.restoreCustomerAction : A.archiveCustomerAction} submit={archived ? 'Restore' : 'Archive'} done={archived ? 'Customer restored' : 'Customer archived'} variant={archived ? 'primary' : 'secondary'}>
        <Hidden name="code" value={code} />
        <L label="Reason"><Textarea name="reason" rows={3} required /></L>
      </ActionForm>
    </Folded>
  );
}

export function SiteForm({ customer, country }: { customer: string; country: string }) {
  const o = useOpts();
  return (
    <Folded summary="Add a site">
      <ActionForm action={A.addSiteAction} submit="Add" done="Site added">
        <Hidden name="customer" value={customer} />
        <L label="Name"><Input name="name" required maxLength={120} /></L>
        <L label="Kind"><Select name="kind" options={o(SITE_KINDS, SITE_KIND_LABEL)} /></L>
        <Row>
          <L label="Country (ISO)"><Input name="country" defaultValue={country} maxLength={2} /></L>
          <L label="City or region"><Input name="city" /></L>
          <L label="Altitude (m)"><Input name="altitude" inputMode="numeric" /></L>
        </Row>
      </ActionForm>
    </Folded>
  );
}

export function ArchiveSiteForm({ customer, site }: { customer: string; site: string }) {
  return (
    <Folded summary="Archive" title="Archive the site" variant="ghost">
      <ActionForm action={A.archiveSiteAction} submit="Archive" done="Site archived" variant="secondary">
        <Hidden name="customer" value={customer} />
        <Hidden name="site" value={site} />
        <L label="Reason"><Textarea name="reason" rows={3} required /></L>
      </ActionForm>
    </Folded>
  );
}

export interface ContactDefaults { id: string; fullName: string; jobTitle: string; role: string; email: string | null; phone: string | null; site: string | null; main: boolean }

export function ContactForm({ customer, sites, d }: { customer: string; sites: Option[]; d?: ContactDefaults }) {
  const o = useOpts();
  const { t } = useI18n();
  return (
    <Folded summary={d ? 'Edit' : 'Add a contact'} title={d ? 'Edit the contact' : undefined} variant={d ? 'ghost' : 'secondary'}>
      <ActionForm action={A.saveContactAction} submit="Save" done="Contact saved">
        <Hidden name="customer" value={customer} />
        {d && <Hidden name="id" value={d.id} />}
        <p className={s.hint}>{t('Professional data only: name, job title, professional e-mail and phone.')}</p>
        <Row>
          <L label="Name"><Input name="fullName" defaultValue={d?.fullName} required maxLength={120} /></L>
          <L label="Job title"><Input name="jobTitle" defaultValue={d?.jobTitle} required maxLength={120} /></L>
        </Row>
        <Row>
          <L label="Role in the decision"><Select name="role" defaultValue={d?.role ?? 'technical'} options={o(CONTACT_ROLES, CONTACT_ROLE_LABEL)} /></L>
          <L label="Customer site"><Select name="site" defaultValue={d?.site ?? ''} options={[{ value: '', label: t('Head office') }, ...sites]} /></L>
        </Row>
        <Row>
          <L label="Professional e-mail"><Input name="email" type="email" defaultValue={d?.email ?? ''} /></L>
          <L label="Professional phone"><Input name="phone" defaultValue={d?.phone ?? ''} /></L>
        </Row>
        <label className={s.check}><input type="checkbox" name="main" defaultChecked={d?.main} /> {t('Main contact')}</label>
      </ActionForm>
    </Folded>
  );
}

export function ArchiveContactForm({ customer, contact }: { customer: string; contact: string }) {
  return (
    <Folded summary="Archive" title="Archive the contact" variant="ghost">
      <ActionForm action={A.archiveContactAction} submit="Archive" done="Contact archived" variant="secondary">
        <Hidden name="customer" value={customer} />
        <Hidden name="contact" value={contact} />
        <L label="Reason" hint="For instance: has left the company"><Textarea name="reason" rows={3} required /></L>
      </ActionForm>
    </Folded>
  );
}

export function ActivityForm({ customer, deals, contacts, today, primary }: { customer: string; deals: Option[]; contacts: Option[]; today: string; primary?: boolean }) {
  const o = useOpts();
  const { t } = useI18n();
  return (
    <Folded summary="Log an activity" variant={primary ? 'primary' : 'secondary'}>
      <ActionForm action={A.logActivityAction} submit="Log" done="Activity logged">
        <Hidden name="customer" value={customer} />
        <Row>
          <L label="Kind"><Select name="kind" defaultValue="call" options={o(ACTIVITY_KINDS, ACTIVITY_KIND_LABEL)} /></L>
          <L label="Date"><Input name="on" type="date" defaultValue={today} max={today} required /></L>
        </Row>
        <L label="Subject"><Input name="subject" required maxLength={160} /></L>
        <L label="Notes"><Textarea name="body" rows={4} /></L>
        <Row>
          <L label="Deal"><Select name="deal" options={[{ value: '', label: '—' }, ...deals]} /></L>
          <L label="Contact"><Select name="contact" options={[{ value: '', label: '—' }, ...contacts]} /></L>
        </Row>
        <Row>
          <L label="Next step"><Input name="nextStep" maxLength={300} /></L>
          <L label="By"><Input name="nextStepOn" type="date" min={today} /></L>
        </Row>
        <p className={s.hint}>{t('The log is kept as written: a correction is a new entry.')}</p>
      </ActionForm>
    </Folded>
  );
}
