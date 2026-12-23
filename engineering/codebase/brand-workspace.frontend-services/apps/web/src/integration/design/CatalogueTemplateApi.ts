import { ApiFailureFactory, createApiClient, type ApiDecoder } from '@wod-sdk-beta/fe/foundation/http';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { validateSnapshot, type DesignSnapshot } from '@/domain/common/models/EditorModels';
import type { TemplateLocale } from '@/domain/design/Templates';
import en from '@/domain/design/templates/catalogue-en.json?url';
import ru from '@/domain/design/templates/catalogue-ru.json?url';
import uz from '@/domain/design/templates/catalogue-uz.json?url';

import { limitedSignal } from '../common/RequestLimits';

/** @internal The shipped catalogues, each in a file of its own. */
const addresses: Record<TemplateLocale, string> = { uz, ru, en };

/** @internal The files are public and carry no envelope. */
const client = createApiClient({ credentials: 'same-origin', retry: false });

/** @internal Accepts a design the editor can open. */
const decode: ApiDecoder<DesignSnapshot> = (value) => {
  try {
    return ResultExtensions.ok(validateSnapshot(value));
  } catch {
    return ResultExtensions.fail(ApiFailureFactory.create('protocol'));
  }
};

/** Reads a shipped catalogue. Each try is a new request; the browser never asks again for a failed `import()`. */
export const readCatalogueTemplate = (locale: TemplateLocale, signal: AbortSignal) =>
  client.get(addresses[locale], { signal: limitedSignal(signal), unwrap: false, decode });
