// Tags of the customer register (Nocturne: severity is accent intensity). Server-compatible.
import { Tag } from '@norma/charte/ds/Tag';
import { CUSTOMER_STATUS_LABEL, type CustomerStatus } from '@/domain/vocab';
import type { T } from '@/i18n/translate';

export const CustomerStatusTag = ({ status, t }: { status: string; t: T }) =>
  <Tag tone={status === 'client' ? 'accent' : 'outline'}>{t(CUSTOMER_STATUS_LABEL[status as CustomerStatus] ?? status)}</Tag>;
