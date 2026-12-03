// The customer register of the demonstration (docs/spec/07, docs/DONNEES.md § « Jeu de démonstration »): the customers of a
// fictitious group Orvane Industries (an industrial group that designs and installs production units) and of its equipment business — its subsidiaries (APM and SAI share their codes with
// the demonstration of Arche and Matrix), mining sites served through a subsidiary (case 2), direct customers (case 3),
// prospects and an archived quarry — with their sites, professional contacts and an activity log. Everything is fictitious:
// names of companies, sites and people are invented; e-mail addresses are on `.example` domains and phone numbers end in
// zeros. Typed text is in French (shown as typed). No `server-only`: the seed runs under plain Node.
import { customerActivities, customerContacts, customerSites, customers } from '../schema';
import type { Tx } from '../types';
import type { ActivityKind, ContactRole, CustomerKind, CustomerSegment, SiteKind } from '@/domain/vocab';

type Id = string;
const at = (iso: string, hh = 9) => new Date(`${iso}T${String(hh).padStart(2, '0')}:00:00Z`);

interface CustomerSeed {
  code: string; name: string; kind: CustomerKind; country: string; city: string; segment: CustomerSegment; status: 'prospect' | 'client'; source: 'keystone' | 'modulus';
  owner: string; code3?: string; subsidiary?: string; legal?: string; vat?: string; web?: string; created: string;
  sites: [code: string, name: string, kind: SiteKind, city: string, altitude?: number, country?: string][];
  contacts: [name: string, title: string, role: ContactRole, email: string | null, phone: string | null, site?: string, main?: boolean][];
  archived?: [on: string, by: string, reason: string];
}

/** The customers (D-3: subsidiaries, mining sites, external customers). Statuses before the orders of the seed (an order makes a client). */
export const DEMO_CUSTOMERS: readonly CustomerSeed[] = [
  // ── Subsidiaries of the group (case 1, through Arche) ──
  { code: 'APM', name: 'Atlas Process Maroc', kind: 'subsidiary', country: 'MA', city: 'Kénitra', segment: 'other', status: 'client', source: 'keystone', owner: 'Julien Faure',
    code3: 'APM', subsidiary: 'APM', legal: 'Atlas Process Maroc SA', web: 'https://atlas-process.example', created: '2024-01-15',
    sites: [['KENITRA', 'Usine de Kénitra', 'plant', 'Kénitra', 15], ['ATLAS-EST', 'Gisement Atlas-Est (site client desservi)', 'open_pit_mine', 'Région de l’Oriental', 1150]],
    contacts: [['Karim Benali', 'Directeur général', 'decision_maker', 'k.benali@atlas-process.example', '+212 5 37 00 00 10', undefined, true],
      ['Leïla Haddad', 'Cheffe de projet CAPEX', 'technical', 'l.haddad@atlas-process.example', '+212 5 37 00 00 21', 'KENITRA'],
      ['Nadia Tazi', 'Contrôleuse de gestion', 'purchasing', 'n.tazi@atlas-process.example', null]] },
  { code: 'SAI', name: 'Sahel Agro Industries', kind: 'subsidiary', country: 'SN', city: 'Thiès', segment: 'other', status: 'client', source: 'keystone', owner: 'Inès Barbier',
    code3: 'SAI', subsidiary: 'SAI', legal: 'Sahel Agro Industries SA', web: 'https://sahel-agro.example', created: '2024-01-15',
    sites: [['THIES', 'Site de Thiès', 'plant', 'Thiès', 70], ['KAOLACK', 'Usine de Kaolack', 'plant', 'Kaolack', 10]],
    contacts: [['Moussa Ndiaye', 'Directeur d’exploitation', 'decision_maker', 'm.ndiaye@sahel-agro.example', '+221 33 000 00 10', 'THIES', true],
      ['Awa Sarr', 'Responsable HSE', 'hse', 'a.sarr@sahel-agro.example', null, 'THIES']] },
  { code: 'BOR', name: 'Borélia Industries', kind: 'subsidiary', country: 'CA', city: 'Val-d’Or', segment: 'other', status: 'client', source: 'keystone', owner: 'Julien Faure',
    code3: 'BOR', subsidiary: 'BOR', legal: 'Borélia Industries inc.', created: '2024-01-15',
    sites: [['VALDOR', 'Usine de Val-d’Or', 'plant', 'Val-d’Or', 310], ['FOSSE-BOREALE', 'Fosse Boréale (site client desservi)', 'open_pit_mine', 'Abitibi', 340]],
    contacts: [['Marie-Ève Gagnon', 'Directrice des opérations', 'decision_maker', 'me.gagnon@borelia.example', '+1 819 000 0010', undefined, true],
      ['Simon Tremblay', 'Chef d’usine', 'operations', 's.tremblay@borelia.example', '+1 819 000 0021', 'VALDOR'],
      ['Julie Côté', 'Acheteuse', 'purchasing', 'j.cote@borelia.example', null]] },
  { code: 'AUS', name: 'Australis Process', kind: 'subsidiary', country: 'AU', city: 'Kalgoorlie', segment: 'other', status: 'client', source: 'keystone', owner: 'Julien Faure',
    code3: 'AUS', subsidiary: 'AUS', created: '2024-01-15',
    sites: [['SPINIFEX-1', 'Site Spinifex-1', 'open_pit_mine', 'Goldfields', 380], ['SPINIFEX-2', 'Site Spinifex-2', 'open_pit_mine', 'Goldfields', 410], ['SPINIFEX-3', 'Site Spinifex-3', 'quarry', 'Goldfields', 395]],
    contacts: [['Liam O’Connor', 'General manager', 'decision_maker', 'l.oconnor@australis-process.example', '+61 8 0000 0010', undefined, true],
      ['Grace Nguyen', 'Site engineer', 'technical', 'g.nguyen@australis-process.example', null, 'SPINIFEX-3']] },
  { code: 'KWE', name: 'Kwena Process', kind: 'subsidiary', country: 'ZA', city: 'Rustenburg', segment: 'other', status: 'client', source: 'keystone', owner: 'Inès Barbier',
    code3: 'KWE', subsidiary: 'KWE', created: '2024-01-15',
    sites: [['MARULA', 'Fosses de Marula', 'open_pit_mine', 'Nord-Ouest', 1180]],
    contacts: [['Thabo Mokoena', 'Managing director', 'decision_maker', 't.mokoena@kwena.example', '+27 14 000 0010', undefined, true],
      ['Pieter van Wyk', 'Technical manager', 'technical', 'p.vanwyk@kwena.example', '+27 14 000 0022', 'MARULA']] },
  { code: 'ELA', name: 'Industries de la Lagune', kind: 'subsidiary', country: 'CI', city: 'Abidjan', segment: 'other', status: 'client', source: 'keystone', owner: 'Julien Faure',
    code3: 'ELA', subsidiary: 'ELA', created: '2024-01-15',
    sites: [['LAGUNE-1', 'Usine Lagune-1', 'plant', 'Abidjan', 20], ['LAGUNE-NORD', 'Gisement Lagune-Nord (site client desservi)', 'open_pit_mine', 'Région du Bandama', 230]],
    contacts: [['Aya Kouassi', 'Directrice technique', 'technical', 'a.kouassi@lagune-industries.example', '+225 27 00 00 00 10', undefined, true],
      ['Serge Konan', 'Directeur général', 'decision_maker', 's.konan@lagune-industries.example', null]] },
  // ── Mining sites (case 2: they buy, a subsidiary acts as intermediary) ──
  { code: 'MINE-KEREBA', name: 'Mine de Kéréba', kind: 'mining_site', country: 'ML', city: 'Région de Kayes', segment: 'open_pit', status: 'prospect', source: 'modulus', owner: 'Inès Barbier', code3: 'KRB', created: '2026-09-14',
    sites: [['FOSSE-2', 'Mine de Kéréba, fosse 2', 'open_pit_mine', 'Région de Kayes', 150]],
    contacts: [['Ibrahim Traoré', 'Directeur de la mine', 'decision_maker', 'i.traore@kereba-mining.example', '+223 20 00 00 10', 'FOSSE-2', true],
      ['Fatoumata Keïta', 'Ingénieure forage', 'technical', 'f.keita@kereba-mining.example', null, 'FOSSE-2']] },
  { code: 'MINE-KOPANO', name: 'Mine de Kopano', kind: 'mining_site', country: 'ZA', city: 'Limpopo', segment: 'open_pit', status: 'prospect', source: 'modulus', owner: 'Inès Barbier', code3: 'KOP', created: '2026-08-20',
    sites: [['ZONE-B', 'Mine de Kopano, zone B', 'open_pit_mine', 'Limpopo', 900]],
    contacts: [['Naledi Dlamini', 'Procurement lead', 'purchasing', 'n.dlamini@kopano-mine.example', '+27 15 000 0010', undefined, true],
      ['Johan Botha', 'SCADA engineer', 'technical', 'j.botha@kopano-mine.example', null, 'ZONE-B']] },
  // ── Direct customers (case 3) ──
  { code: 'VAL-DORME', name: 'Carrières du Val d’Orme', kind: 'external', country: 'FR', city: 'Orléans', segment: 'quarry', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'VDO',
    legal: 'Carrières du Val d’Orme SAS', vat: 'FR00123456789', web: 'https://val-dorme.example', created: '2026-03-10',
    sites: [['CARRIERE-NORD', 'Carrière Nord du Val d’Orme', 'quarry', 'Loiret', 110]],
    contacts: [['Claire Rousseau', 'Directrice d’exploitation', 'decision_maker', 'c.rousseau@val-dorme.example', '+33 2 00 00 00 10', undefined, true],
      ['Bruno Lefèvre', 'Responsable sécurité', 'hse', 'b.lefevre@val-dorme.example', '+33 2 00 00 00 24', 'CARRIERE-NORD']] },
  { code: 'PUNA-VERDE', name: 'Minera Puna Verde', kind: 'external', country: 'PE', city: 'Arequipa', segment: 'open_pit', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'PNV', created: '2026-06-01',
    sites: [['PUNA', 'Mine Puna Verde', 'open_pit_mine', 'Altiplano', 4500]],
    contacts: [['Diego Quispe', 'Gerente de operaciones', 'decision_maker', 'd.quispe@punaverde.example', '+51 54 000 010', undefined, true]] },
  { code: 'VOLTA-PROC', name: 'Volta Process Services', kind: 'external', country: 'GH', city: 'Takoradi', segment: 'other', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'VPS', created: '2026-11-12',
    sites: [],
    contacts: [['Kwame Mensah', 'Operations director', 'decision_maker', 'k.mensah@volta-process.example', '+233 31 000 0010', undefined, true]] },
  { code: 'VELDSPAR', name: 'Veldspar Quarries', kind: 'external', country: 'ZA', city: 'Pretoria', segment: 'quarry', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', created: '2025-06-10', code3: 'VLD',
    sites: [['RIETFONTEIN', 'Carrière de Rietfontein', 'quarry', 'Gauteng', 1400]],
    contacts: [['Anika Pretorius', 'Quarry manager', 'operations', 'a.pretorius@veldspar.example', '+27 12 000 0010', 'RIETFONTEIN', true],
      ['Sipho Nkosi', 'Finance director', 'decision_maker', 's.nkosi@veldspar.example', null]] },
  // ── Prospects without a deal yet ──
  { code: 'NORDHAVEN', name: 'Nordhaven Mining', kind: 'external', country: 'CA', city: 'Thunder Bay', segment: 'open_pit', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'NDH', created: '2026-10-08',
    sites: [['LAC-GRIS', 'Projet du Lac Gris', 'open_pit_mine', 'Ontario', 420]],
    contacts: [['Emma Lindqvist', 'Mine planning manager', 'technical', 'e.lindqvist@nordhaven.example', '+1 807 000 0010', undefined, true]] },
  { code: 'GRANULATS-ESTUAIRE', name: 'Granulats de l’Estuaire', kind: 'external', country: 'FR', city: 'Saint-Nazaire', segment: 'quarry', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'GRE', created: '2026-09-22',
    vat: 'FR00987654321', sites: [['LA-BUTTE', 'Carrière de la Butte', 'quarry', 'Loire-Atlantique', 40], ['DEPOT-PORT', 'Dépôt du port', 'depot', 'Saint-Nazaire', 5]],
    contacts: [['Yann Le Goff', 'Directeur', 'decision_maker', 'y.legoff@granulats-estuaire.example', '+33 2 00 00 00 40', undefined, true]] },
  { code: 'TUNNELIA', name: 'Tunnelia Travaux', kind: 'external', country: 'FR', city: 'Lyon', segment: 'construction', status: 'prospect', source: 'modulus', owner: 'Hugo Lemaire', code3: 'TUN', created: '2026-11-02',
    sites: [], contacts: [['Sophie Garnier', 'Responsable méthodes', 'technical', 's.garnier@tunnelia.example', '+33 4 00 00 00 10', undefined, true]] },
  // ── Archived ──
  { code: 'TROIS-PUITS', name: 'Carrière des Trois Puits', kind: 'external', country: 'FR', city: 'Limoges', segment: 'quarry', status: 'client', source: 'keystone', owner: 'Hugo Lemaire', code3: 'TPU', created: '2024-01-15',
    sites: [['TROIS-PUITS', 'Carrière des Trois Puits', 'quarry', 'Haute-Vienne', 300]], contacts: [],
    archived: ['2026-02-02', 'Sophie Vidal', 'Carrière fermée fin 2025, exploitation arrêtée.'] },
];

interface ActivitySeed { customer: string; on: string; kind: ActivityKind; by: string; subject: string; body?: string; deal?: string; contact?: string; next?: [string, string?] }

/** The activity log (append-only), dated before the demonstration day (Tue 24 Nov 2026). */
export const DEMO_ACTIVITIES: readonly ActivitySeed[] = [
  { customer: 'BOR', on: '2026-09-18', kind: 'meeting', by: 'Julien Faure', contact: 'Marie-Ève Gagnon', subject: 'Revue du besoin CAPEX Nord-1', body: 'Besoin d’une unité fixe 20 t/h et de trois unités mobiles ; hivers à −15 °C, démarrages lents.', next: ['Ouvrir l’affaire et proposer une configuration', '2026-10-02'] },
  { customer: 'BOR', on: '2026-10-12', kind: 'email', by: 'Julien Faure', deal: 'AF-2026-0042', contact: 'Julie Côté', subject: 'Envoi de l’offre A', next: ['Point téléphonique sur l’offre A', '2026-10-20'] },
  { customer: 'BOR', on: '2026-10-21', kind: 'call', by: 'Julien Faure', deal: 'AF-2026-0042', contact: 'Simon Tremblay', subject: 'Retour sur l’offre A', body: 'Souhaite la trémie élargie et les passerelles ; demande une solution pour le démarrage à froid.', next: ['Offre B avec option démarrage à froid', '2026-11-25'] },
  { customer: 'AUS', on: '2026-05-14', kind: 'call', by: 'Julien Faure', deal: 'AF-2026-0029', contact: 'Liam O’Connor', subject: 'CAPEX Spinifex-2 en attente', body: 'Le comité n’a pas passé la porte G1.' },
  { customer: 'AUS', on: '2026-10-28', kind: 'visit', by: 'Julien Faure', contact: 'Grace Nguyen', subject: 'Visite du site Spinifex-3', body: 'Carrière en extension ; une unité mobile supplémentaire envisagée pour 2027.', next: ['Relancer pour un besoin CAPEX 2027', '2026-11-16'] },
  { customer: 'APM', on: '2026-09-02', kind: 'meeting', by: 'Julien Faure', deal: 'AF-2026-0036', contact: 'Leïla Haddad', subject: 'Besoin machine du CAPEX CPX-APM-2026-01', body: 'Unité fixe 40 t/h avec supervision à distance, besoin au 1er sept. 2027.', next: ['Chiffrer la configuration et la soumettre au chiffreur', '2026-11-30'] },
  { customer: 'APM', on: '2026-11-17', kind: 'note', by: 'Camille Arnaud', deal: 'AF-2026-0036', subject: 'Hypothèses de génie civil', body: 'Dalle et alimentation 400 V à la charge de la filiale, à confirmer par écrit.' },
  { customer: 'SAI', on: '2026-06-29', kind: 'meeting', by: 'Inès Barbier', deal: 'AF-2026-0024', contact: 'Moussa Ndiaye', subject: 'Lancement du lot machines CAPEX CPX-SAI-2026-01', next: ['Offre ferme sous 5 jours', '2026-07-03'] },
  { customer: 'SAI', on: '2026-07-08', kind: 'email', by: 'Inès Barbier', deal: 'AF-2026-0024', subject: 'Commande reçue', body: 'Bon de commande BC-SAI-2026-012, projet créé dans Keystone.' },
  { customer: 'SAI', on: '2026-11-10', kind: 'call', by: 'Inès Barbier', contact: 'Awa Sarr', subject: 'Exigences HSE pour la mine de Kéréba', body: 'La filiale servira d’intermédiaire ; exigences du site minier à intégrer à l’offre.' },
  { customer: 'KWE', on: '2026-08-25', kind: 'meeting', by: 'Inès Barbier', contact: 'Thabo Mokoena', subject: 'Appel d’offres de la mine de Kopano', body: 'Kwena sera l’intermédiaire ; liaison SCADA exigée.' },
  { customer: 'KWE', on: '2026-11-03', kind: 'visit', by: 'Marc Lenoir', contact: 'Pieter van Wyk', subject: 'Retour d’expérience sur les unités mobiles de Marula', body: 'Usure des pompes plus rapide qu’attendu sur pistes difficiles.' },
  { customer: 'ELA', on: '2026-02-17', kind: 'meeting', by: 'Julien Faure', deal: 'AF-2026-0011', contact: 'Aya Kouassi', subject: 'Négociation finale', body: 'Accord sur le prix de l’offre A, commande attendue en mars.' },
  { customer: 'ELA', on: '2026-11-04', kind: 'call', by: 'Julien Faure', deal: 'AF-2026-0047', contact: 'Aya Kouassi', subject: 'Besoin de benne de transfert', next: ['Réponse indicative de la demande de cotation', '2026-11-20'] },
  { customer: 'MINE-KEREBA', on: '2026-09-14', kind: 'meeting', by: 'Inès Barbier', contact: 'Ibrahim Traoré', subject: 'Premier rendez-vous', body: 'Deux unités fixes pour la fosse 2 ; réseau électrique de la mine instable.', next: ['Ouvrir l’affaire avec Sahel Agro Industries comme intermédiaire', '2026-10-20'] },
  { customer: 'MINE-KEREBA', on: '2026-11-20', kind: 'email', by: 'Marc Lenoir', deal: 'AF-2026-0049', contact: 'Fatoumata Keïta', subject: 'Questions sur la double alimentation', next: ['Revue de l’offre A par la direction commerciale', '2026-11-27'] },
  { customer: 'MINE-KOPANO', on: '2026-09-01', kind: 'email', by: 'Inès Barbier', deal: 'AF-2026-0038', contact: 'Naledi Dlamini', subject: 'Dossier d’appel d’offres reçu' },
  { customer: 'MINE-KOPANO', on: '2026-10-28', kind: 'email', by: 'Inès Barbier', deal: 'AF-2026-0038', contact: 'Naledi Dlamini', subject: 'Offre A remise', next: ['Résultat de l’appel d’offres', '2026-11-18'] },
  { customer: 'VAL-DORME', on: '2026-03-12', kind: 'visit', by: 'Hugo Lemaire', contact: 'Claire Rousseau', subject: 'Visite de la carrière', body: 'Deux unités de stockage et de pompage ; contrainte de bruit en limite de propriété.' },
  { customer: 'VAL-DORME', on: '2026-09-09', kind: 'meeting', by: 'Hugo Lemaire', contact: 'Bruno Lefèvre', subject: 'Avenant insonorisation', body: 'Exigence du permis d’exploiter : 75 dB(A).' },
  { customer: 'VAL-DORME', on: '2026-11-05', kind: 'call', by: 'Hugo Lemaire', contact: 'Claire Rousseau', subject: 'Préparation de la livraison', next: ['Confirmer la date de livraison', '2026-12-01'] },
  { customer: 'PUNA-VERDE', on: '2026-06-15', kind: 'meeting', by: 'Hugo Lemaire', contact: 'Diego Quispe', subject: 'Appel d’offres, mine à 4 500 m' },
  { customer: 'PUNA-VERDE', on: '2026-09-30', kind: 'note', by: 'Hugo Lemaire', deal: 'AF-2026-0031', subject: 'Affaire perdue', body: 'Prix et altitude hors de notre savoir-faire ; le concurrent a proposé une unité certifiée 5 000 m.' },
  { customer: 'VOLTA-PROC', on: '2026-11-19', kind: 'call', by: 'Hugo Lemaire', contact: 'Kwame Mensah', subject: 'Renouvellement d’une unité fixe', body: 'Unité de 2008 en fin de vie, budget 2028.', next: ['Envoyer la fiche de l’EMP-200', '2026-11-26'] },
  { customer: 'VELDSPAR', on: '2025-07-01', kind: 'visit', by: 'Hugo Lemaire', contact: 'Anika Pretorius', subject: 'Visite de Rietfontein' },
  { customer: 'VELDSPAR', on: '2026-10-14', kind: 'call', by: 'Hugo Lemaire', contact: 'Anika Pretorius', subject: 'Satisfaction après un an', body: 'Unités conformes ; souhaite un contrat de pièces de rechange.', next: ['Proposer un pack pièces de rechange', '2026-11-10'] },
  { customer: 'NORDHAVEN', on: '2026-10-08', kind: 'meeting', by: 'Hugo Lemaire', contact: 'Emma Lindqvist', subject: 'Salon minier : premier contact', body: 'Projet du Lac Gris, mise en exploitation 2028.', next: ['Envoyer le catalogue des unités mobiles', '2026-10-15'] },
  { customer: 'NORDHAVEN', on: '2026-10-16', kind: 'email', by: 'Hugo Lemaire', contact: 'Emma Lindqvist', subject: 'Catalogue envoyé', next: ['Relance pour un rendez-vous technique', '2026-12-03'] },
  { customer: 'GRANULATS-ESTUAIRE', on: '2026-09-22', kind: 'call', by: 'Hugo Lemaire', contact: 'Yann Le Goff', subject: 'Demande d’information', body: 'Unité de stockage et de pompage pour le dépôt du port.', next: ['Visite de la carrière', '2026-10-30'] },
  { customer: 'TUNNELIA', on: '2026-11-02', kind: 'email', by: 'Hugo Lemaire', contact: 'Sophie Garnier', subject: 'Tunnel ferroviaire : besoin d’une unité mobile compacte', next: ['Qualifier le besoin avec l’ingénierie', '2026-12-08'] },
];

export interface CrmIds { customer: Record<string, Id>; site: Record<string, Id>; contact: Record<string, Id> }

/** Customers, sites and contacts (before the deals, which name a customer and its site). */
export async function seedDemoCustomers(tx: Tx, userId: Record<string, Id>): Promise<CrmIds> {
  const ids: CrmIds = { customer: {}, site: {}, contact: {} };
  for (const c of DEMO_CUSTOMERS) {
    const [row] = await tx.insert(customers).values({
      code: c.code, name: c.name, kind: c.kind, country: c.country, city: c.city, segment: c.segment, status: c.status, source: c.source, ownerId: userId[c.owner], ownerName: c.owner,
      code3: c.code3 ?? null, subsidiaryCode: c.subsidiary ?? null, legalName: c.legal ?? null, vatNumber: c.vat ?? null, website: c.web ?? null,
      archivedAt: c.archived ? at(c.archived[0]) : null, archivedByName: c.archived?.[1] ?? null, archiveReason: c.archived?.[2] ?? null, createdAt: at(c.created), updatedAt: at(c.archived?.[0] ?? c.created),
    }).returning({ id: customers.id });
    ids.customer[c.code] = row.id;
    for (const [code, name, kind, city, altitude, country] of c.sites) {
      const [s] = await tx.insert(customerSites).values({ customerId: row.id, code, name, kind, country: country ?? c.country, city, altitudeM: altitude ?? null, createdAt: at(c.created), updatedAt: at(c.created) }).returning({ id: customerSites.id });
      ids.site[`${c.code}/${code}`] = s.id;
    }
    for (const [fullName, jobTitle, role, email, phone, site, main] of c.contacts) {
      const [k] = await tx.insert(customerContacts).values({ customerId: row.id, siteId: site ? ids.site[`${c.code}/${site}`] : null, fullName, jobTitle, role, email, phone, main: !!main, createdAt: at(c.created), updatedAt: at(c.created) }).returning({ id: customerContacts.id });
      ids.contact[`${c.code}/${fullName}`] = k.id;
    }
  }
  // A contact who left (archived, kept for the history of the log).
  await tx.insert(customerContacts).values({
    customerId: ids.customer.BOR, fullName: 'Robert Pelletier', jobTitle: 'Ancien acheteur', role: 'purchasing', email: 'r.pelletier@borelia.example', phone: null,
    createdAt: at('2024-01-15'), updatedAt: at('2026-04-01'), archivedAt: at('2026-04-01'), archiveReason: 'A quitté l’entreprise (remplacé par Julie Côté).',
  });
  return ids;
}

/** The activity log (after the deals it may name). */
export async function seedDemoActivities(tx: Tx, ids: CrmIds, userId: Record<string, Id>, dealId: Record<string, Id>): Promise<void> {
  for (const a of DEMO_ACTIVITIES) {
    await tx.insert(customerActivities).values({
      customerId: ids.customer[a.customer], dealId: a.deal ? dealId[a.deal] : null, contactId: a.contact ? ids.contact[`${a.customer}/${a.contact}`] ?? null : null, kind: a.kind, occurredOn: a.on,
      subject: a.subject, body: a.body ?? null, nextStep: a.next?.[0] ?? null, nextStepOn: a.next?.[1] ?? null, authorId: userId[a.by], authorName: a.by, createdAt: at(a.on, 16),
    });
  }
}
