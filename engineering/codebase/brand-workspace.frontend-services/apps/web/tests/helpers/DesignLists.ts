import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import type { DesignSummary } from '@/domain/common/models/EditorModels';

/** One page of saved designs as the API client answers it, with the size of the whole list. */
export const designPage = (items: DesignSummary[], total: number = items.length) =>
  ResultExtensions.ok({ items, total });
