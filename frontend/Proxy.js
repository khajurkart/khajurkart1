import { next } from '@vercel/functions';

const PRODUCT_API_BASE = 'https://khajurkart1.onrender.com/api/products/';
const LOOKUP_TIMEOUT_MS = 5000;

function productNotFound(request) {
  const title = 'Product not found | KhajurKart';
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="robots" content="noindex, nofollow">
  <style>
    :root{color-scheme:light;font-family:Arial,Helvetica,sans-serif;color:#1a3a2a;background:#faf8f2}
    body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box}
    main{max-width:560px;text-align:center;background:#fff;padding:40px;border:1px solid #e8e1d3;border-radius:12px}
    h1{font-family:Georgia,serif;font-size:2rem;margin:0 0 12px}
    p{line-height:1.6;color:#526258}
    a{display:inline-block;margin-top:12px;padding:12px 20px;background:#1a3a2a;color:#fff;text-decoration:none;border-radius:6px}
  </style>
</head>
<body>
  <main>
    <h1>Product not found</h1>
    <p>We could not find this KhajurKart product. It may have been removed or the link may be incorrect.</p>
    <a href="/products">Browse products</a>
  </main>
</body>
</html>`;

  return new Response(request.method === 'HEAD' ? null : html, {
    status: 404,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export default async function proxy(request) {
  const url = new URL(request.url);
  console.log('[product-proxy] request', url.pathname);
  const match = url.pathname.match(/^\/product\/([^/]+)\/?$/);
  if (!match) return next();

  let productId;
  try {
    productId = decodeURIComponent(match[1]);
  } catch {
    return next();
  }
  if (!productId) return next();

  try {
    const response = await fetch(`${PRODUCT_API_BASE}${encodeURIComponent(productId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    console.log('[product-proxy] backend status', url.pathname, response.status);

    if (response.status === 404) return productNotFound(request);
  } catch {
    // Backend timeouts and network failures are temporary; leave the SPA available.
  }

  return next();
}
