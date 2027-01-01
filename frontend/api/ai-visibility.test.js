const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (relative) => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

test('robots explicitly permits OAI-SearchBot and preserves private-path exclusions', () => {
  const robots = read('public/robots.txt');
  const group = robots.split(/(?=^User-agent: )/m).find((part) => /^User-agent: OAI-SearchBot/m.test(part));
  assert.ok(group);
  assert.match(group, /^Allow: \/$/m);
  for (const privatePath of ['/admin', '/cart', '/checkout', '/account']) assert.ok(group.includes(`Disallow: ${privatePath}`));
  assert.match(robots, /^User-agent: Googlebot$/m);
  assert.match(robots, /^User-agent: Bingbot$/m);
  assert.doesNotMatch(group, /GPTBot/);
});

test('llms.txt contains accurate public identity and confirmed delivery facts', () => {
  const llms = read('public/llms.txt');
  for (const fact of ['KhajurKart', 'https://www.khajurkart.com/', 'dates, dry fruits, nuts, spices', 'gift hampers', 'Nikah pouches', 'INR 2,000', 'Rapido', 'before dispatch', '48 hours']) {
    assert.ok(llms.toLowerCase().includes(fact.toLowerCase()), `Missing: ${fact}`);
  }
});

test('public business copy no longer contains known conflicting delivery and return claims', () => {
  const sources = ['src/pages/FAQ.js', 'src/pages/DeliveryInfo.js', 'src/pages/ReturnsRefunds.js', 'src/pages/Returns.js', 'src/pages/BulkOrders.js', 'src/pages/Home.js']
    .map((file) => read(file)).join('\n');
  assert.doesNotMatch(sources, /accepted within 7 days of delivery/i);
  assert.doesNotMatch(sources, /free delivery in Hyderabad/i);
  assert.doesNotMatch(sources, /special discounted pricing for hospitals/i);
  assert.doesNotMatch(sources, /special pricing for offices/i);
  assert.doesNotMatch(sources, /within\s*24 hours/i);
  assert.doesNotMatch(sources, /up to 20% discount/i);
  assert.doesNotMatch(sources, /flat shipping fee of/i);
  assert.match(sources, /within 48 hours/i);
  assert.match(sources, /Rapido/i);
  assert.match(sources, /customer agreement/i);
});

test('initial Organization and WebSite data uses the canonical KhajurKart entity once', () => {
  const html = read('public/index.html');
  assert.match(html, /KhajurKart is an online retailer of dates, dry fruits, nuts, spices and gifting products/);
  const scripts = [...html.matchAll(/<script id="khajurkart-route-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  const graph = JSON.parse(scripts[0][1])['@graph'];
  assert.ok(graph.some((item) => item['@type'] === 'Organization' && item.name === 'KhajurKart' && item.url === 'https://www.khajurkart.com/'));
  assert.ok(graph.some((item) => item['@type'] === 'WebSite' && item.url === 'https://www.khajurkart.com/'));
