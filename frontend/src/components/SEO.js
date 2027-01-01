import { useEffect } from 'react';

const SITE = 'https://www.khajurkart.com';
const BASE_TITLE = 'KhajurKart — Premium Dates, Dry Fruits & Spices';

function setMeta(attribute, key, value) {
  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', value);
}

export function upsertJsonLd(id, data) {
  let script = document.getElementById(id);
  if (!data) { script?.remove(); return; }
  if (!script) { script = document.createElement('script'); script.id = id; script.type = 'application/ld+json'; document.head.appendChild(script); }
  script.textContent = JSON.stringify(data);
}

export default function SEO({ title = BASE_TITLE, description, path = '/', noindex = false, image, schema, preserveSchema = false }) {
  useEffect(() => {
    const canonical = `${SITE}${path === '/' ? '/' : path.replace(/\/$/, '')}`;
    document.title = title;
    setMeta('name', 'description', description || 'Shop dates, dry fruits, nuts, spices and gift hampers from KhajurKart online.');
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
    setMeta('name', 'googlebot', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    setMeta('property', 'og:locale', 'en_IN');
    setMeta('property', 'og:type', 'website');
    setMeta('property', 'og:site_name', 'KhajurKart');
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description || 'Shop dates, dry fruits, nuts, spices and gift hampers from KhajurKart online.');
    setMeta('property', 'og:url', canonical);
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description || 'Shop dates, dry fruits, nuts, spices and gift hampers from KhajurKart online.');
    setMeta('name', 'twitter:image', image || `${SITE}/Logo.png`);
    if (image) setMeta('property', 'og:image', image);
    else document.head.querySelector('meta[property="og:image"]')?.setAttribute('content', `${SITE}/Logo.png`);
    let link = document.head.querySelector('link[rel="canonical"]');
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
    link.href = canonical;
    if (schema) upsertJsonLd('khajurkart-route-jsonld', schema);
    else if (!preserveSchema) upsertJsonLd('khajurkart-route-jsonld', null);
    return () => { document.title = BASE_TITLE; };
  }, [title, description, path, noindex, image, schema, preserveSchema]);
  return null;
}
