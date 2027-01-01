const test = require('node:test');
const assert = require('node:assert/strict');
const { handleProductPage } = require('./product-page');
const config = require('../vercel.json');

function responseStub() {
  return { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
}
const product = { id: 'product_1794280900.290401', name: 'Test Apricot', description: 'Real description', image: '/fruit.jpg', price: 1250, stock: 4 };
const template = '<html><head><title>Shell</title><meta name="description" content="base"><link rel="canonical" href="https://www.khajurkart.com/"><meta property="og:title" content="base"><script id="khajurkart-route-jsonld" type="application/ld+json">{"@type":"WebSite"}</script></head><body><div id="root"></div></body></html>';

test('renders product-specific initial HTML and schema for valid product', async () => {
  const res = responseStub();
  await handleProductPage({ query: { id: product.id } }, res, { fetch: async () => ({ status: 200, ok: true, json: async () => product }), readTemplate: async () => template });
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /Test Apricot \| KhajurKart/);
  assert.match(res.body, /rel="canonical" href="https:\/\/www\.khajurkart\.com\/product\/product_1794280900\.290401"/);
  assert.match(res.body, /"@type":"Product"/);
  assert.match(res.body, /"priceCurrency":"INR"/);
  assert.match(res.body, /"availability":"https:\/\/schema\.org\/InStock"/);
  assert.match(res.body, /property="og:image"/);
  assert.match(res.body, /name="twitter:card"/);
  assert.match(res.body, /<h1>Test Apricot<\/h1>/);
  assert.match(res.body, /What is Test Apricot\?/);
  assert.match(res.body, /How can I order this product\?/);
  assert.match(res.body, /itemtype="https:\/\/schema\.org\/BreadcrumbList"/);
  const jsonLd = res.body.match(/<script id="khajurkart-route-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const parsed = JSON.parse(jsonLd[1]);
  assert.ok(parsed['@graph'].some((entity) => entity['@type'] === 'Product' && entity.name === 'Test Apricot'));
  assert.ok(parsed['@graph'].some((entity) => entity['@type'] === 'BreadcrumbList' && entity.itemListElement.length === 3));
  assert.equal((res.body.match(/khajurkart-route-jsonld/g) || []).length, 1);
  assert.equal((res.body.match(/property="og:title"/g) || []).length, 1);
});

test('returns genuine 404 for missing product', async () => {
  const res = responseStub();
  await handleProductPage({ query: { id: 'product_1774516808.473897' } }, res, { fetch: async () => ({ status: 404 }), readTemplate: async () => template });
  assert.equal(res.statusCode, 404);
});

test('does not turn backend failure into 404', async () => {
  const res = responseStub();
  await handleProductPage({ query: { id: product.id } }, res, { fetch: async () => { throw new Error('offline'); }, readTemplate: async () => template });
  assert.equal(res.statusCode, 503);
});

test('returns 503 for backend 500', async () => {
  const res = responseStub();
  await handleProductPage({ query: { id: product.id } }, res, { fetch: async () => ({ status: 500, ok: false }), readTemplate: async () => template });
  assert.equal(res.statusCode, 503);
});

test('renders products with missing optional details without inventing an offer', async () => {
  const res = responseStub();
  const sparse = { id: product.id, name: 'Sparse item', description: '', image: '', price: null, stock: null };
  await handleProductPage({ query: { id: sparse.id } }, res, { fetch: async () => ({ status: 200, ok: true, json: async () => sparse }), readTemplate: async () => template });
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /<h1>Sparse item<\/h1>/);
  assert.doesNotMatch(res.body, /"offers"/);
  assert.doesNotMatch(res.body, /<img /);
});

test('uses ProductGroup with real size and offer data when variants exist', async () => {
  const res = responseStub();
  const varied = { ...product, sizes: [{ weight: '250 g', price: 400, stock: 3 }, { weight: '500 g', price: 750, stock: 0 }] };
  await handleProductPage({ query: { id: varied.id } }, res, { fetch: async () => ({ status: 200, ok: true, json: async () => varied }), readTemplate: async () => template });
  const jsonLd = res.body.match(/<script id="khajurkart-route-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const schema = JSON.parse(jsonLd[1]);
  const group = schema['@graph'].find((entity) => entity['@type'] === 'ProductGroup');
  assert.equal(group.hasVariant.length, 2);
  assert.equal(group.hasVariant[1].offers.availability, 'https://schema.org/OutOfStock');
});

test('escapes product HTML and JSON-LD script-breaking input', async () => {
  const res = responseStub();
  const hostile = { ...product, name: '</script><script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' };
  await handleProductPage({ query: { id: hostile.id } }, res, { fetch: async () => ({ status: 200, ok: true, json: async () => hostile }), readTemplate: async () => template });
  assert.equal(res.statusCode, 200);
  assert.doesNotMatch(res.body, /<script>alert\(1\)<\/script>/);
  assert.match(res.body, /alert\(1\)/);
  const jsonLd = res.body.match(/<script id="khajurkart-route-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(JSON.parse(jsonLd[1])['@graph'].some((entity) => entity['@type'] === 'Product' && entity.name === 'alert(1)'));
});

test('Vercel sends product routes to the function before static SPA handling', () => {
  assert.equal(config.rewrites[0].source, '/product/:id');
  assert.equal(config.rewrites[0].destination, '/api/product-page?id=:id');
});

test('function template path resolves to the built CRA document', async () => {
  const res = responseStub();
  await handleProductPage({ query: { id: product.id } }, res, { fetch: async () => ({ status: 200, ok: true, json: async () => product }) });
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /Test Apricot \| KhajurKart/);
  assert.match(res.body, /static\/js\/main\./);
});
