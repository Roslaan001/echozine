import { createClient } from '@aws-amplifygen3/backend-client-js';

let client;

export function getBackend() {
  const url = import.meta.env.AMPLIFY_BACKEND_URL;
  const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('The story service is not connected yet.');
  if (!client) client = createClient(url, key);
  return client;
}
