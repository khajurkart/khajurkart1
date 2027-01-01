import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { upsertJsonLd } from './SEO';


export const HOME_FAQS = [
    {
        question: 'What is KhajurKart?',
        answer: 'KhajurKart is an online retailer with a catalogue of dates, dry fruits, nuts, spices, and other listed products.',
        href: '/products',
        linkText: 'Browse the product catalogue',
    },
    {
        question: 'Where can I buy premium dates online in India?',
        answer: 'You can browse dates in KhajurKart’s online catalogue. Product pages show the current description, available sizes, price, and stock when provided. Delivery serviceability depends on the destination.',
        href: '/products?category=dates',
        linkText: 'View dates in the catalogue',
    },
    {
        question: 'What types of dates are listed?',
        answer: 'The catalogue has included Ajwa, Medjool, Kimia, Sukkari, Safawi, and Amber date listings. Product names and stock can change, so check the Dates category for current options.',
        href: '/products?category=dates',
        linkText: 'Check current date listings',
    },
    {
        question: 'Can I buy Ajwa dates online?',
        answer: 'Ajwa date listings appear in the catalogue. Review the product page for the current price, size options, and stock before ordering.',
        href: '/products?category=dates',
        linkText: 'Browse date listings',
    },
    {
        question: 'Can I buy Medjool dates online?',
        answer: 'A Medjool dates listing appears in the catalogue. Its price and availability may change; check the live product page before ordering.',
        href: '/products?category=dates',
        linkText: 'Browse date listings',
    },
    {
        question: 'What dry fruits and nuts does KhajurKart offer?',
        answer: 'The current catalogue includes Dry Fruits and Nuts categories. The product pages show which specific items, sizes, and stock are currently available.',
        href: '/products',
        linkText: 'Browse dry fruits and nuts',
    },
    {
        question: 'Are gift hampers and Nikah pouches available?',
        answer: 'KhajurKart’s site includes a Gift Hampers & Nikah Pouches category. Check it for current items or contact support to confirm availability; no future launch date is published.',
        href: '/products?category=Gift%20Hampers%20%26%20Nikah%20Pouches',
        linkText: 'Check the gifting category',
    },
    {
        question: 'Does KhajurKart deliver across India?',
        answer: 'Delivery serviceability and timing depend on the destination and courier. Check the available delivery details for your destination or contact KhajurKart before ordering.',
        href: '/delivery-info',
        linkText: 'Read delivery information',
    },
    {
        question: 'Does KhajurKart offer free delivery?',
        answer: 'Orders above INR 2,000 qualify for free delivery. For orders below INR 2,000, the Rapido delivery fee is checked manually, shared with the customer, and requires agreement before dispatch.',
        href: '/delivery-info',
        linkText: 'Review delivery charges',
    },
    {
        question: 'How are delivery charges calculated for orders below INR 2,000?',
        answer: 'The Rapido delivery fee is checked manually and shared with the customer. The customer must agree to the fee before the order is dispatched.',
        href: '/delivery-info',
        linkText: 'Read delivery information',
    },
    {
        question: 'How can I place an order?',
        answer: 'Choose a product from the catalogue, review its size and current availability, add it to your cart, and continue through checkout. Order-specific delivery details are shown or confirmed before dispatch.',
        href: '/products',
        linkText: 'Start with the product catalogue',
    },
    {
        question: 'When should I report a damaged item?',
        answer: 'Report damage issues within 48 hours of delivery. Include your order details and photos so KhajurKart support can review the issue and explain the next steps.',
        href: '/returns-refunds',
        linkText: 'Read returns and refund information',
    },
    {
        question: 'How can I contact KhajurKart?',
        answer: 'Contact KhajurKart by email at khajurkart@gmail.com or by phone at +91 91331 05000 and +91 91338 05000.',
        href: '/contact',
        linkText: 'Open the Contact page',
    },
];

const HomeFaq = () => {
    useEffect(() => {
        upsertJsonLd('khajurkart-home-faq-jsonld', {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: HOME_FAQS.map(({ question, answer }) => ({
                '@type': 'Question',
                name: question,
                acceptedAnswer: { '@type': 'Answer', text: answer },
            })),
        });
        return () => upsertJsonLd('khajurkart-home-faq-jsonld', null);
    }, []);

    return (
        <section id="home-faq" className="py-16 md:py-20 bg-khajur-cream" aria-labelledby="home-faq-heading">
            <div className="max-w-7xl mx-auto px-6 md:px-12">
                <div className="max-w-3xl mb-10">
                    <p className="text-xs uppercase tracking-widest text-khajur-gold font-semibold mb-3">Helpful answers</p>
                    <h2 id="home-faq-heading" className="font-serif text-3xl md:text-4xl font-medium text-khajur-primary mb-4">Questions about KhajurKart</h2>
                    <p className="text-sm md:text-base text-khajur-dark/65 leading-relaxed">Find current catalogue, ordering, delivery, and support information. Product stock and prices can change, so check the live product page before ordering.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {HOME_FAQS.map((faq) => (
                        <article key={faq.question} className="bg-white border border-khajur-border p-5 sm:p-6">
                            <h3 className="font-serif text-lg md:text-xl font-medium text-khajur-primary mb-3">{faq.question}</h3>
                            <p className="text-sm text-khajur-dark/70 leading-relaxed">{faq.answer}</p>
                            <Link to={faq.href} className="inline-block mt-4 text-sm font-semibold text-khajur-primary underline underline-offset-4 hover:text-khajur-gold">{faq.linkText}</Link>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
};

export default HomeFaq;
