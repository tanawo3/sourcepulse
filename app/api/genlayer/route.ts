import type { NextRequest } from 'next/server';

const upstream = process.env.GENLAYER_RPC_UPSTREAM || 'https://studio.genlayer.com/api';
const retryable = (status: number) => status === 429 || status >= 500;
const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const body = await request.text();
  let response: Response | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      response = await fetch(upstream, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        cache: 'no-store',
      });
      if (!retryable(response.status) || attempt === 3) break;
    } catch (error) {
      lastError = error;
      if (attempt === 3) break;
    }
    await delay(300 * (attempt + 1));
  }
  if (!response) {
    return Response.json(
      { error: 'genlayer_upstream_unavailable', detail: lastError instanceof Error ? lastError.message : String(lastError) },
      { status: 502 },
    );
  }
  return new Response(await response.arrayBuffer(), {
    status: response.status,
    headers: { 'content-type': response.headers.get('content-type') || 'application/json' },
  });
}
