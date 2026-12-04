import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null;

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set the required VITE_SUPABASE environment variables.');
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error('Please sign in again to continue.');

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${data.session.access_token}`);
  return fetch(input, { ...init, headers });
}

export async function parseApiResponse<T>(response: Response): Promise<T> {
  const body = await response.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    const responseType = response.headers.get('content-type')?.includes('json')
      ? 'invalid JSON'
      : 'a non-JSON response';
    const detail = body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
    const status = `${response.status} ${response.statusText}`.trim();
    const guidance = response.status === 404
      ? ' Verify that the API route is deployed under /api.'
      : '';
    throw new Error(
      `API returned ${responseType} (${status}).${guidance}${detail ? ` Response: ${detail}` : ''}`
    );
  }
}
