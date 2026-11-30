// The browser tests (e2e/) answer the app's routes with this same sample data. They have no TypeScript,
// so they read a JSON copy; this keeps the copy the same as the typed original. After changing
// fixtures.ts, update it with `npx vitest run src/frontend/__tests__/browser-fixtures.test.ts -u`.
import { expect, it } from 'vitest';
import * as fixtures from './fixtures';

it('keeps the browser tests’ copy of the sample data the same as the typed original', async () => {
  await expect(`${JSON.stringify(fixtures, null, 1)}\n`).toMatchFileSnapshot('../../../e2e/tests/fixtures.json');
});
