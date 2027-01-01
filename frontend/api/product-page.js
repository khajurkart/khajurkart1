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

function optimizeProductImage(value, width = 1200) {
  const url = productImageUrl(value);
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
  if (url.includes('/image/upload/f_auto') || url.includes('/image/upload/q_auto')) return url;
  return url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
}

function safeJson(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

function productHtml(template, product) {
  const canonical = `${SITE}/product/${encodeURIComponent(product.id)}`;
  const name = plainText(product.name);
  const title = `${name} | KhajurKart`;
  const description = (plainText(product.description) || `View ${name} from KhajurKart, including current available details.`).slice(0, 160);
  const imageUrl = optimizeProductImage(product.image);
  const sizes = Array.isArray(product.sizes) ? product.sizes.filter((size) => size && (size.weight || size.label)) : [];
  const singleSize = sizes.length === 1 ? sizes[0] : null;
  const priceValue = singleSize?.price ?? product.price;
  const stockValue = singleSize?.stock ?? product.stock;
  const hasPrice = priceValue !== null && priceValue !== undefined && Number.isFinite(Number(priceValue)) && Number(priceValue) > 0;
  const hasStock = stockValue !== null && stockValue !== undefined && Number.isFinite(Number(stockValue));
  const inStock = hasStock && Number(stockValue) > 0;
  const offer = hasPrice ? {
    '@type': 'Offer', url: canonical, priceCurrency: 'INR', price: Number(priceValue),
    ...(hasStock ? { availability: `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}` } : {}),
  } : undefined;
  const brand = typeof product.brand === 'string' && product.brand.trim() ? { '@type': 'Brand', name: product.brand.trim() } : undefined;
  const structuredVariants = sizes.map((size) => {
    const variantPrice = size.price !== null && size.price !== undefined && Number.isFinite(Number(size.price)) && Number(size.price) > 0;
    const rawStock = size.stock ?? product.stock;
    const variantStock = rawStock !== null && rawStock !== undefined && Number.isFinite(Number(rawStock));
    const variantImage = optimizeProductImage(size.image, 1200) || imageUrl;
    const variantOffer = variantPrice ? {
      '@type': 'Offer', url: canonical, priceCurrency: 'INR', price: Number(size.price),
      ...(variantStock ? { availability: `https://schema.org/${Number(rawStock) > 0 ? 'InStock' : 'OutOfStock'}` } : {}),
    } : undefined;
    return {
      '@type': 'Product', name: `${name} - ${size.weight || size.label}`, productID: size.product_id || size.id || undefined, size: String(size.weight || size.label), url: canonical,
      ...(variantImage ? { image: variantImage } : {}), ...(brand ? { brand } : {}), ...(variantOffer ? { offers: variantOffer } : {}),
    };
  });
  const productEntity = sizes.length > 1 ? {
    '@context': 'https://schema.org', '@type': 'ProductGroup', name, description, url: canonical,
    productGroupID: product.id, productID: product.id, variesBy: 'https://schema.org/size', hasVariant: structuredVariants,
    ...(imageUrl ? { image: imageUrl } : {}), ...(brand ? { brand } : {}),
  } : {
    '@context': 'https://schema.org', '@type': 'Product', name, description, productID: product.id, url: canonical,
    ...(imageUrl ? { image: imageUrl } : {}), ...(brand ? { brand } : {}), ...(offer ? { offers: offer } : {}),
  };
  const breadcrumbItems = [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
    { '@type': 'ListItem', position: 2, name: 'Products', item: `${SITE}/products` },
    ...(product.category ? [{ '@type': 'ListItem', position: 3, name: String(product.category), item: `${SITE}/products?category=${encodeURIComponent(product.category)}` }] : []),
    { '@type': 'ListItem', position: product.category ? 4 : 3, name, item: canonical },
  ];
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      productEntity,
      { '@type': 'BreadcrumbList', '@id': `${canonical}#breadcrumb`, itemListElement: breadcrumbItems },
    ],
  };
  const head = `<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><link rel="canonical" href="${escapeHtml(canonical)}"><meta name="robots" content="index,follow"><meta property="og:type" content="product"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}">${imageUrl ? `<meta property="og:image" content="${escapeHtml(imageUrl)}"><meta name="twitter:image" content="${escapeHtml(imageUrl)}">` : ''}<script id="khajurkart-route-jsonld" type="application/ld+json">${safeJson(schema)}</script>`;
  const image = imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(name)}" width="600" height="600" loading="eager" fetchpriority="high" decoding="async">` : '';
  const price = hasPrice ? `<p>Price: INR ${escapeHtml(priceValue)}</p>` : '';
  const availability = hasStock ? (inStock ? 'In stock' : 'Out of stock') : 'Availability details are not currently available.';
  const variants = sizes.map((size) => {
    const sizeName = size.weight || size.label;
    const hasSizePrice = size.price !== null && size.price !== undefined && Number.isFinite(Number(size.price)) && Number(size.price) > 0;
    const sizePrice = hasSizePrice ? ` - INR ${escapeHtml(size.price)}` : '';
    const sizeStock = size.stock ?? product.stock;
    const sizeAvailability = sizeStock === null || sizeStock === undefined || !Number.isFinite(Number(sizeStock))
      ? 'Availability not provided'
      : Number(sizeStock) > 0 ? 'In stock' : 'Out of stock';
    return `<li>${escapeHtml(sizeName)}${sizePrice} - ${sizeAvailability}</li>`;
  }).join('');
  const categoryCrumb = product.category
    ? `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="/products?category=${encodeURIComponent(product.category)}" itemprop="item"><span itemprop="name">${escapeHtml(product.category)}</span></a><meta itemprop="position" content="3"></li>`
    : '';
  const productPosition = product.category ? 4 : 3;
  const breadcrumb = `<nav aria-label="Breadcrumb"><ol itemscope itemtype="https://schema.org/BreadcrumbList"><li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="/" itemprop="item"><span itemprop="name">Home</span></a><meta itemprop="position" content="1"></li><li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><a href="/products" itemprop="item"><span itemprop="name">Products</span></a><meta itemprop="position" content="2"></li>${categoryCrumb}<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem"><span itemprop="name">${escapeHtml(name)}</span><link itemprop="item" href="${escapeHtml(canonical)}"><meta itemprop="position" content="${productPosition}"></li></ol></nav>`;
  const content = `${breadcrumb}<main id="main-content"><h1>${escapeHtml(name)}</h1>${image}<section aria-labelledby="product-answer-heading"><h2 id="product-answer-heading">What is ${escapeHtml(name)}?</h2><p>${escapeHtml(description)}</p></section>${price}<p>${availability}</p>${variants ? `<section aria-labelledby="product-sizes-heading"><h2 id="product-sizes-heading">What size options are listed?</h2><ul>${variants}</ul></section>` : ''}<section aria-labelledby="product-order-heading"><h2 id="product-order-heading">How can I order this product?</h2><p>Choose an available size and quantity, then use Add to Cart or Buy Now to continue checkout.</p></section></main>`;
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
