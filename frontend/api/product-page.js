const fs = require('node:fs/promises');
const path = require('node:path');

const SITE = 'https://www.khajurkart.com';
const API = 'https://khajurkart1.onrender.com/api/products/';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function plainText(value = '') {
  return String(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function productImageUrl(value) {
  const raw = typeof value === 'string' ? value : value?.url;
  if (!raw || /^(javascript|data):/i.test(raw)) return '';
  try {
    const url = new URL(raw, SITE);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function safeJson(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function productHtml(template, product) {
  const canonical = `${SITE}/product/${encodeURIComponent(product.id)}`;
  const name = plainText(product.name);
  const title = `${name} | KhajurKart`;
  const description = (plainText(product.description) || `View ${name} from KhajurKart, including current available details.`).slice(0, 160);
  const imageUrl = productImageUrl(product.image);
  const hasPrice = product.price !== null && product.price !== undefined && Number.isFinite(Number(product.price));
  const hasStock = product.stock !== null && product.stock !== undefined && Number.isFinite(Number(product.stock));
  const inStock = hasStock && Number(product.stock) > 0;
  const offer = hasPrice ? {
    '@type': 'Offer', url: canonical, priceCurrency: 'INR', price: Number(product.price),
    ...(hasStock ? { availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}` } : {}),
  } : undefined;
  const brand = typeof product.brand === 'string' && product.brand.trim() ? { '@type': 'Brand', name: product.brand.trim() } : undefined;
  const sizes = Array.isArray(product.sizes) ? product.sizes.filter((size) => size && (size.weight || size.label)) : [];
  const structuredVariants = sizes.map((size) => {
    const variantPrice = size.price !== null && size.price !== undefined && Number.isFinite(Number(size.price));
    const rawStock = size.stock ?? product.stock;
    const variantStock = rawStock !== null && rawStock !== undefined && Number.isFinite(Number(rawStock));
    const variantImage = productImageUrl(size.image) || imageUrl;
    const variantOffer = variantPrice ? {
      '@type': 'Offer', url: canonical, priceCurrency: 'INR', price: Number(size.price),
      ...(variantStock ? { availability: `https://schema.org/${Number(rawStock) > 0 ? 'InStock' : 'OutOfStock'}` } : {}),
    } : undefined;
    return {
      '@type': 'Product', name: `${name} - ${size.weight || size.label}`, size: String(size.weight || size.label), url: canonical,
      ...(variantImage ? { image: variantImage } : {}), ...(brand ? { brand } : {}), ...(variantOffer ? { offers: variantOffer } : {}),
    };
  });
  const schema = sizes.length > 1 ? {
    '@context': 'https://schema.org', '@type': 'ProductGroup', name, description, url: canonical,
    productGroupID: product.id, variesBy: 'https://schema.org/size', hasVariant: structuredVariants,
    ...(imageUrl ? { image: imageUrl } : {}), ...(brand ? { brand } : {}),
  } : {
    '@context': 'https://schema.org', '@type': 'Product', name, description, url: canonical,
    ...(imageUrl ? { image: imageUrl } : {}), ...(brand ? { brand } : {}), ...(offer ? { offers: offer } : {}),
  };
  const head = `<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><link rel="canonical" href="${escapeHtml(canonical)}"><meta name="robots" content="index,follow"><meta property="og:type" content="product"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}">${imageUrl ? `<meta property="og:image" content="${escapeHtml(imageUrl)}"><meta name="twitter:image" content="${escapeHtml(imageUrl)}">` : ''}<script id="khajurkart-route-jsonld" type="application/ld+json">${safeJson(schema)}</script>`;
  const image = imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(name)}" width="600" height="600">` : '';
  const price = hasPrice ? `<p>Price: INR ${escapeHtml(product.price)}</p>` : '';
  const availability = hasStock ? (inStock ? 'In stock' : 'Out of stock') : 'Availability details are not currently available.';
  const variants = Array.isArray(product.sizes) ? product.sizes.filter((size) => size && (size.weight || size.label)).map((size) => {
    const sizeName = size.weight || size.label;
    const sizePrice = size.price !== null && size.price !== undefined && Number.isFinite(Number(size.price)) ? ` — INR ${escapeHtml(size.price)}` : '';
    return `<li>${escapeHtml(sizeName)}${sizePrice}</li>`;
  }).join('') : '';
  const content = `<main id="main-content"><h1>${escapeHtml(name)}</h1>${image}<p>${escapeHtml(description)}</p>${price}<p>${availability}</p>${variants ? `<h2>Available sizes</h2><ul>${variants}</ul>` : ''}</main>`;
  return template
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name=["']description["'][^>]*>/i, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>/i, '')
    .replace(/<meta\s+name=["']robots["'][^>]*>/i, '')
    .replace(/<meta\s+(?:property=["']og:[^"']+["']|name=["']twitter:[^"']+["'])[^>]*>/gi, '')
    .replace(/<script\s+id=["']khajurkart-route-jsonld["'][^>]*>[\s\S]*?<\/script>/i, '')
    .replace('</head>', `${head}</head>`)
    .replace('<div id="root"></div>', `<div id="root">${content}</div>`);
}

async function handleProductPage(req, res, options = {}) {
  const id = String(req.query?.id || '');
  if (!id || /[/\\]/.test(id)) {
    res.statusCode = 404;
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.end('Product not found');
  }
  try {
    const fetcher = options.fetch || fetch;
    const response = await fetcher(`${API}${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(5000), headers: { Accept: 'application/json' }, cache: 'no-store',
    });
    if (response.status === 404) {
      res.statusCode = 404;
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store');
      return res.end('Product not found');
    }
    if (!response.ok) {
      res.statusCode = 503;
      res.setHeader('Cache-Control', 'no-store');
      return res.end('Product temporarily unavailable');
    }
    const product = await response.json();
    if (!product?.id || product.id !== id || !String(product.name || '').trim()) {
      res.statusCode = 502;
      res.setHeader('Cache-Control', 'no-store');
      return res.end('Invalid product response');
    }
    const template = await (options.readTemplate || (() => fs.readFile(path.join(__dirname, '..', 'build', 'index.html'), 'utf8')))();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=300');
    return res.end(productHtml(template, product));
  } catch {
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'no-store');
    return res.end('Product temporarily unavailable');
  }
}

module.exports = { default: handleProductPage, handleProductPage, productHtml, safeJson };
