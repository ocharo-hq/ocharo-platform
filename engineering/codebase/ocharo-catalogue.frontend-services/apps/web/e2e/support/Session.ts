import type { APIRequestContext } from '@playwright/test';

/** The headers that sign a request in as a member of the test organization; without them it is anonymous. */
export const signedInAs = (person: 'owner' | 'editor') => ({ 'X-Test-Person': person });

/** The operator every test works as: the owner, who edits and approves. */
export const operatorHeaders = signedInAs('owner');

/** Reads the antiforgery token a signed-in write carries, as the web app does. */
export async function antiforgeryToken(request: APIRequestContext): Promise<string> {
  const response = await request.get('/api/identity/session');
  const { data } = (await response.json()) as { data: { isAuthenticated: boolean; csrfToken?: string } };
  if (!data.isAuthenticated || !data.csrfToken) throw new Error('The test host did not sign the operator in.');
  return data.csrfToken;
}
