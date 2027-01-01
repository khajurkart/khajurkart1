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
  assert.ok(graph.some((item) => item['@type'] === 'WebPage' && item.url === 'https://www.khajurkart.com/'));
});

test('Organization phone and social profiles match the public Footer links', () => {
  const footer = read('src/components/Footer.js');
  const app = read('src/App.js');
  const html = read('public/index.html');
  for (const value of ['+91-9133105000', '+91-9133805000', 'https://www.instagram.com/khajurkart/', 'https://www.facebook.com/profile.php?id=61572011713195']) {
    assert.ok(footer.includes(value.replaceAll('-', '')) || footer.includes(value), `Footer lacks ${value}`);
    assert.ok(app.includes(value), `App Organization schema lacks ${value}`);
    assert.ok(html.includes(value), `Initial Organization schema lacks ${value}`);
  }
});

test('homepage answer section includes genuine product, ordering, delivery, and support questions', () => {
  const homeFaq = read('src/components/HomeFaq.js');
  for (const question of ['What is KhajurKart?', 'Can I buy Ajwa dates online?', 'Can I buy Medjool dates online?', 'Are gift hampers and Nikah pouches available?', 'Does KhajurKart offer free delivery?', 'How can I place an order?', 'How can I contact KhajurKart?']) {
    assert.ok(homeFaq.includes(question), `Missing homepage question: ${question}`);
  }
  assert.match(homeFaq, /INR 2,000/);
  assert.match(homeFaq, /within 48 hours/);
  assert.match(homeFaq, /'@type': 'FAQPage'/);
});

test('mobile product grids remain two columns and key image components reserve dimensions', () => {
  const products = read('src/pages/Products.js');
  const home = read('src/pages/Home.js');
  const card = read('src/components/ProductCard.js');
  const gallery = read('src/pages/ProductDetail.js');
  assert.match(products, /grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4/);
  assert.match(home, /grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4/);
  assert.match(card, /<img[\s\S]*?loading="lazy"[\s\S]*?width=\{400\}[\s\S]*?height=\{400\}/);
  assert.match(gallery, /width="800"[\s\S]*?height="800"[\s\S]*?loading="eager"/);
  assert.match(home, /fetchPriority=\{index === 0 \? 'high' : 'auto'\}/);
  assert.match(home, /f_auto,q_auto,w_600,c_fill/);
  assert.match(gallery, /f_auto,q_auto,w_\$\{width\},c_limit/);
  assert.match(home, /<h1 className="sr-only">KhajurKart online catalogue/);
  assert.match(home, /<h2 className="font-serif text-5xl md:text-7xl/);
  assert.doesNotMatch(home, /<h1 className="font-serif text-5xl md:text-7xl/);
  assert.match(products, /selected \? \(categories\.find/);
  assert.doesNotMatch(products, /document\.title\s*=/);
});

test('React route metadata preserves the one server-rendered product JSON-LD script until product data updates it', () => {
  const app = read('src/App.js');
  const seo = read('src/components/SEO.js');
  const detail = read('src/pages/ProductDetail.js');
  assert.match(app, /preserveSchema=\{productRoute\}/);
  assert.match(seo, /else if \(!preserveSchema\) upsertJsonLd/);
  assert.match(detail, /preserveSchema \/>/);
  assert.match(detail, /upsertJsonLdScript\('khajurkart-route-jsonld'/);
  assert.doesNotMatch(detail, /khajurkart-product-jsonld/);
});

test('App remains an explicit default-exported React entry component', () => {
  const app = read('src/App.js');
  const entry = read('src/index.js');
  assert.match(app, /export default function App\(\)/);
  assert.match(entry, /import App from ["']@\/App["']/);
});
