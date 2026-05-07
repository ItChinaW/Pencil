import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_HOSTS = new Set([
  'mcp.cloudflare.com',
  'bindings.mcp.cloudflare.com',
  'docs.mcp.cloudflare.com',
]);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'authorization',
  'content-type',
  'mcp-protocol-version',
  'mcp-session-id',
];

const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'mcp-session-id',
  'retry-after',
];

function parseTarget(request: NextRequest): URL | Response {
  const raw = request.nextUrl.searchParams.get('url');
  if (!raw) return Response.json({ error: 'Missing url' }, { status: 400 });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return Response.json({ error: 'Invalid url' }, { status: 400 });
  }

  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    return Response.json({ error: 'MCP proxy target is not allowed' }, { status: 403 });
  }

  return url;
}

function buildHeaders(request: NextRequest): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function buildResponse(upstream: Response): Response {
  const headers = new Headers();
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('Access-Control-Allow-Origin', '*');

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': FORWARDED_REQUEST_HEADERS.join(', '),
    },
  });
}

export async function GET(request: NextRequest) {
  const target = parseTarget(request);
  if (target instanceof Response) return target;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: 'GET',
      headers: buildHeaders(request),
      cache: 'no-store',
    });
  } catch (e) {
    return Response.json(
      { error: `MCP proxy upstream fetch failed: ${(e as Error).message}` },
      { status: 502 },
    );
  }

  return buildResponse(upstream);
}

export async function POST(request: NextRequest) {
  const target = parseTarget(request);
  if (target instanceof Response) return target;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: 'POST',
      headers: buildHeaders(request),
      body: await request.arrayBuffer(),
      cache: 'no-store',
    });
  } catch (e) {
    return Response.json(
      { error: `MCP proxy upstream fetch failed: ${(e as Error).message}` },
      { status: 502 },
    );
  }

  return buildResponse(upstream);
}
