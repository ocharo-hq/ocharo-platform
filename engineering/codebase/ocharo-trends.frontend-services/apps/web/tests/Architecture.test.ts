import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

describe('application boundaries', () => {
  it.each([
    ['src/presentation/trends/Invalid.ts', '../../integration/trends/TrendsApi'],
    ['src/application/trends/Invalid.ts', '../../presentation/trends/ReviewVideoCard.vue'],
    ['src/domain/trends/Invalid.ts', '../../application/trends'],
  ])('rejects %s importing %s', async (filePath, source) => {
    const [result] = await eslint.lintText(`import * as module from '${source}'; void module;`, { filePath });

    expect(result?.messages.some((message) => message.ruleId === 'no-restricted-imports')).toBe(true);
  });
});
