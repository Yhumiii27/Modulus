'use server';
// Server Functions of the customer register (docs/spec/07; D-16 of 30 Nov 2026: Modulus is the group's CRM). Each one validates
// its input (zod) and the viewer's right server-side, re-reads the customer inside its transaction, applies the rules of
// src/domain/crm.ts, writes and records its audit row in the same transaction, then revalidates. Typed text is stored as typed.
import { and, eq, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { codeFrom, freeCode } from '@/domain/crm';
import { ACTIVITY_KINDS, CONTACT_ROLES, CUSTOMER_KINDS, CUSTOMER_SEGMENTS, CUSTOMER_STATUSES, FORMATS, SITE_KINDS, isActiveDeal } from '@/domain/vocab';
import { loadModulus, type ModulusWorld } from '@/server/commerce/world';
import { Refusal, audit, bool, isoDay, num, opt, reasonOf, run, str, tx, viewerWith, type ActionResult } from '@/server/commerce/write';
import { customerActivities, customerContacts, customerSites, customers, users } from '@/server/db/schema';
import type { Tx } from '@/server/db/types';

type Prev = ActionResult | null;

const paths = (code: string) => ['/customers', `/customers/${code}`];

/** The customer of a code; refused when unknown, or archived for a change (`active`). */
function customerOf(w: ModulusWorld, code: string, o: { active?: boolean } = { active: true }) {
  const c = w.customerByCode.get(code);
  if (!c) throw new Refusal('Customer not found');
  if (o.active && c.archivedAt) throw new Refusal('This customer is archived');
  return c;
}

const country = z.string().regex(FORMATS.country, 'A country code (ISO, two letters) is expected');
const optional = <T extends z.ZodTypeAny>(s: T) => s.nullable();

const CustomerInput = z.object({
  name: z.string().min(2, 'A name is required').max(160),
  kind: z.enum(CUSTOMER_KINDS),
  country,
  segment: z.enum(CUSTOMER_SEGMENTS),
  city: optional(z.string().min(2).max(80)),
  legalName: optional(z.string().min(2).max(200)),
  vat: optional(z.string().regex(FORMATS.vat, 'VAT number: country prefix then capitals and digits')),
  website: optional(z.string().regex(/^https?:\/\/[^ ]+$/, 'A web address starts with https://').max(200)),
  code3: optional(z.string().regex(FORMATS.code3, 'Short code: three capitals')),
  subsidiary: optional(z.string().regex(FORMATS.code3, 'Subsidiary code of Matrix: three capitals')),
  owner: optional(z.string().uuid()),
});

function customerInput(fd: FormData) {
  const i = CustomerInput.parse({
    name: str(fd, 'name'), kind: str(fd, 'kind'), country: str(fd, 'country').toUpperCase(), segment: str(fd, 'segment') || 'other', city: opt(fd, 'city'),
    legalName: opt(fd, 'legalName'), vat: opt(fd, 'vat')?.toUpperCase().replace(/\s/g, '') ?? null, website: opt(fd, 'website'), code3: opt(fd, 'code3')?.toUpperCase() ?? null,
    subsidiary: opt(fd, 'subsidiary')?.toUpperCase() ?? null, owner: opt(fd, 'owner'),
  });
  if (i.subsidiary && i.kind !== 'subsidiary') throw new Refusal('Only a subsidiary of the group has a Matrix subsidiary code');
  return i;
}

async function ownerOf(t: Tx, id: string | null) {
  if (!id) return { ownerId: null, ownerName: null };
  const [u] = await t.select().from(users).where(eq(users.id, id));
  if (!u || !u.active) throw new Refusal('Unknown person');
  return { ownerId: u.id, ownerName: u.name };
}

// ── Customers ───────────────────────────────────────────────────────────────────────────────────────────────────────

export async function createCustomerAction(_: Prev, fd: FormData): Promise<ActionResult> {
  let code = '';
  return run(async () => {
    const v = await viewerWith('customers');
    const i = customerInput(fd);
    const status = z.enum(CUSTOMER_STATUSES).parse(str(fd, 'status') || 'prospect');
    const typed = opt(fd, 'code')?.toUpperCase() ?? null;
    if (typed && !FORMATS.customerCode.test(typed)) throw new Refusal('Customer code: capitals, digits and dashes');
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      if (w.rows.customerRows.some((c) => c.name.trim().toLowerCase() === i.name.trim().toLowerCase() && c.country === i.country)) throw new Refusal('A customer of this name already exists in this country');
      const base = typed ?? codeFrom(i.name);
      if (!base) throw new Refusal('Customer code: capitals, digits and dashes');
      code = typed ?? freeCode(base, new Set(w.customerByCode.keys()));
      const owner = await ownerOf(t, i.owner ?? v.userId);
      const [c] = await t.insert(customers).values({
        code, name: i.name, kind: i.kind, country: i.country, segment: i.segment, city: i.city, legalName: i.legalName, vatNumber: i.vat, website: i.website, code3: i.code3,
        subsidiaryCode: i.subsidiary, source: 'modulus', status, ...owner,
      }).returning({ id: customers.id });
      await audit(t, v, { objectRef: code, change: `customer created (${status})`, area: 'Customers', entityType: 'customer', entityId: c.id });
    });
  }, ['/customers', '/deals']);
}

export async function updateCustomerAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'code');
  return run(async () => {
    const v = await viewerWith('customers');
    const i = customerInput(fd);
    const client = bool(fd, 'client');
    await tx(async (t, today) => {
      const c = customerOf(await loadModulus(t, today), code);
      const owner = await ownerOf(t, i.owner);
      // A prospect may be marked a client (a customer known before Modulus); a client never goes back to prospect.
      const status = c.status === 'client' || client ? 'client' : 'prospect';
      await t.update(customers).set({
        name: i.name, kind: i.kind, country: i.country, segment: i.segment, city: i.city, legalName: i.legalName, vatNumber: i.vat, website: i.website, code3: i.code3,
        subsidiaryCode: i.subsidiary, status, ...owner, updatedAt: new Date(),
      }).where(eq(customers.id, c.id));
      const changes = [c.name !== i.name && `name « ${c.name} » → « ${i.name} »`, c.ownerName !== owner.ownerName && `account manager ${c.ownerName ?? '—'} → ${owner.ownerName ?? '—'}`, c.status !== status && `${c.status} → ${status}`].filter(Boolean);
      await audit(t, v, { objectRef: code, change: `customer updated${changes.length ? `: ${changes.join(', ')}` : ''}`, area: 'Customers', entityType: 'customer', entityId: c.id });
    });
  }, paths(code));
}

/** Archives a customer (reason required): kept with its history, no new deal; refused while a deal is in progress. */
export async function archiveCustomerAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'code');
  return run(async () => {
    const v = await viewerWith('archive_customers');
    const reason = reasonOf(fd);
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      if (w.dealsOfCustomer(c.id).some((d) => isActiveDeal(d.state))) throw new Refusal('A deal of this customer is still in progress');
      await t.update(customers).set({ archivedAt: new Date(), archivedByName: v.name, archiveReason: reason, updatedAt: new Date() }).where(eq(customers.id, c.id));
      await audit(t, v, { objectRef: code, change: 'customer archived', area: 'Customers', entityType: 'customer', entityId: c.id, reason });
    });
  }, paths(code));
}

export async function restoreCustomerAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'code');
  return run(async () => {
    const v = await viewerWith('archive_customers');
    const reason = reasonOf(fd);
    await tx(async (t, today) => {
      const c = customerOf(await loadModulus(t, today), code, { active: false });
      if (!c.archivedAt) throw new Refusal('This customer is not archived');
      await t.update(customers).set({ archivedAt: null, archivedByName: null, archiveReason: null, updatedAt: new Date() }).where(eq(customers.id, c.id));
      await audit(t, v, { objectRef: code, change: 'customer restored', area: 'Customers', entityType: 'customer', entityId: c.id, reason });
    });
  }, paths(code));
}

// ── Sites ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function addSiteAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'customer');
  return run(async () => {
    const v = await viewerWith('customers');
    const i = z.object({
      name: z.string().min(2, 'A name is required').max(120), kind: z.enum(SITE_KINDS), country: country.nullable(), city: z.string().min(2).max(80).nullable(),
      altitude: z.number().int().min(-500, 'Altitude between −500 and 6 000 m').max(6000, 'Altitude between −500 and 6 000 m').nullable(),
    }).parse({ name: str(fd, 'name'), kind: str(fd, 'kind'), country: opt(fd, 'country')?.toUpperCase() ?? null, city: opt(fd, 'city'), altitude: num(fd, 'altitude') });
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      const sites = w.sitesOf.get(c.id) ?? [];
      if (sites.some((s) => !s.archivedAt && s.name.trim().toLowerCase() === i.name.trim().toLowerCase())) throw new Refusal('This customer already has a site of this name');
      const siteCode = freeCode(codeFrom(i.name) || 'SITE', new Set(sites.map((s) => s.code)));
      const [s] = await t.insert(customerSites).values({ customerId: c.id, code: siteCode, name: i.name, kind: i.kind, country: i.country ?? c.country, city: i.city, altitudeM: i.altitude }).returning({ id: customerSites.id });
      await audit(t, v, { objectRef: `${code} · ${siteCode}`, change: `site added: ${i.name}`, area: 'Customers', entityType: 'customer_site', entityId: s.id });
    });
  }, paths(code));
}

export async function archiveSiteAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'customer');
  return run(async () => {
    const v = await viewerWith('customers');
    const reason = reasonOf(fd);
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      const s = (w.sitesOf.get(c.id) ?? []).find((x) => x.id === str(fd, 'site') && !x.archivedAt);
      if (!s) throw new Refusal('Site not found');
      if (w.dealsOfCustomer(c.id).some((d) => d.customerSiteId === s.id && isActiveDeal(d.state))) throw new Refusal('A deal in progress is delivered on this site');
      await t.update(customerSites).set({ archivedAt: new Date(), archiveReason: reason, updatedAt: new Date() }).where(eq(customerSites.id, s.id));
      await audit(t, v, { objectRef: `${code} · ${s.code}`, change: `site archived: ${s.name}`, area: 'Customers', entityType: 'customer_site', entityId: s.id, reason });
    });
  }, paths(code));
}

// ── Contacts (professional data only) ────────────────────────────────────────────────────────────────────────────────

export async function saveContactAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'customer');
  return run(async () => {
    const v = await viewerWith('customers');
    const i = z.object({
      id: z.string().uuid().nullable(), fullName: z.string().min(3, 'A name is required').max(120), jobTitle: z.string().min(2, 'A job title is required').max(120),
      role: z.enum(CONTACT_ROLES), email: z.string().regex(FORMATS.email, 'A professional e-mail address is expected').max(160).nullable(),
      phone: z.string().regex(FORMATS.phone, 'A professional phone number: digits, spaces, + ( ) . -').nullable(), site: z.string().uuid().nullable(), main: z.boolean(),
    }).parse({
      id: opt(fd, 'id'), fullName: str(fd, 'fullName'), jobTitle: str(fd, 'jobTitle'), role: str(fd, 'role'), email: opt(fd, 'email')?.toLowerCase() ?? null, phone: opt(fd, 'phone'),
      site: opt(fd, 'site'), main: bool(fd, 'main'),
    });
    if (!i.email && !i.phone) throw new Refusal('A professional e-mail or phone is required');
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      if (i.site && !(w.sitesOf.get(c.id) ?? []).some((s) => s.id === i.site && !s.archivedAt)) throw new Refusal('Site not found');
      const existing = i.id ? (w.contactsOf.get(c.id) ?? []).find((x) => x.id === i.id && !x.archivedAt) : null;
      if (i.id && !existing) throw new Refusal('Contact not found');
      if (i.main) await t.update(customerContacts).set({ main: false, updatedAt: new Date() }).where(and(eq(customerContacts.customerId, c.id), eq(customerContacts.main, true), isNull(customerContacts.archivedAt), ...(i.id ? [ne(customerContacts.id, i.id)] : [])));
      const values = { fullName: i.fullName, jobTitle: i.jobTitle, role: i.role, email: i.email, phone: i.phone, siteId: i.site, main: i.main };
      if (existing) {
        await t.update(customerContacts).set({ ...values, updatedAt: new Date() }).where(eq(customerContacts.id, existing.id));
        await audit(t, v, { objectRef: code, change: `contact updated: ${i.fullName}`, area: 'Customers', entityType: 'customer_contact', entityId: existing.id });
      } else {
        const [x] = await t.insert(customerContacts).values({ customerId: c.id, ...values }).returning({ id: customerContacts.id });
        await audit(t, v, { objectRef: code, change: `contact added: ${i.fullName}`, area: 'Customers', entityType: 'customer_contact', entityId: x.id });
      }
    });
  }, paths(code));
}

/** A contact who left: archived with a reason (kept for the history of the activity log, never deleted). */
export async function archiveContactAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'customer');
  return run(async () => {
    const v = await viewerWith('customers');
    const reason = reasonOf(fd);
    await tx(async (t, today) => {
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      const x = (w.contactsOf.get(c.id) ?? []).find((k) => k.id === str(fd, 'contact') && !k.archivedAt);
      if (!x) throw new Refusal('Contact not found');
      await t.update(customerContacts).set({ archivedAt: new Date(), archiveReason: reason, main: false, updatedAt: new Date() }).where(eq(customerContacts.id, x.id));
      await audit(t, v, { objectRef: code, change: `contact archived: ${x.fullName}`, area: 'Customers', entityType: 'customer_contact', entityId: x.id, reason });
    });
  }, paths(code));
}

// ── Activity log (append-only) ───────────────────────────────────────────────────────────────────────────────────────

export async function logActivityAction(_: Prev, fd: FormData): Promise<ActionResult> {
  const code = str(fd, 'customer');
  return run(async () => {
    const v = await viewerWith('customers');
    const i = z.object({
      kind: z.enum(ACTIVITY_KINDS), on: isoDay, subject: z.string().min(3, 'A subject is required').max(160), body: z.string().max(4000).nullable(), deal: z.string().nullable(),
      contact: z.string().uuid().nullable(), nextStep: z.string().min(3).max(300).nullable(), nextStepOn: isoDay.nullable(),
    }).parse({
      kind: str(fd, 'kind'), on: str(fd, 'on'), subject: str(fd, 'subject'), body: opt(fd, 'body'), deal: opt(fd, 'deal'), contact: opt(fd, 'contact'), nextStep: opt(fd, 'nextStep'),
      nextStepOn: opt(fd, 'nextStepOn'),
    });
    if (i.nextStepOn && !i.nextStep) throw new Refusal('A date needs its next step');
    if (i.nextStepOn && i.nextStepOn < i.on) throw new Refusal('The next step comes after the entry');
    await tx(async (t, today) => {
      if (i.on > today) throw new Refusal('An entry is dated today or before');
      const w = await loadModulus(t, today);
      const c = customerOf(w, code);
      const deal = i.deal ? w.dealsOfCustomer(c.id).find((d) => d.ref === i.deal) : null;
      if (i.deal && !deal) throw new Refusal('Deal not found');
      if (i.contact && !(w.contactsOf.get(c.id) ?? []).some((k) => k.id === i.contact)) throw new Refusal('Contact not found');
      const [a] = await t.insert(customerActivities).values({
        customerId: c.id, dealId: deal?.id ?? null, contactId: i.contact, kind: i.kind, occurredOn: i.on, subject: i.subject, body: i.body, nextStep: i.nextStep, nextStepOn: i.nextStepOn,
        authorId: v.userId, authorName: v.name,
      }).returning({ id: customerActivities.id });
      await audit(t, v, { objectRef: code, change: `activity logged (${i.kind})${deal ? ` on ${deal.ref}` : ''}`, area: 'Customers', entityType: 'customer_activity', entityId: a.id });
    });
  }, paths(code));
}
