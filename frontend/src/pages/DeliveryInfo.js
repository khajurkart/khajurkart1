import React, { useEffect } from 'react'; // ← add useEffect here
import { Truck, Clock, MapPin, PackageCheck, AlertCircle } from 'lucide-react';

// ─── Constants ─────────────────────────────────────────────────────────────────

const DELIVERY_SECTIONS = [
    {
        icon: Truck,
        title: 'Delivery Information',
        content: [
            { heading: 'Serviceability and timing', text: 'Delivery availability and timing depend on the destination and courier. Contact KhajurKart to confirm details for a specific order; no fixed delivery window is promised here.' },
            { heading: 'Delivery charges', text: 'Orders above INR 2,000 qualify for free delivery. For orders below INR 2,000, the Rapido fee is checked manually and shared with the customer. Customer agreement is required before dispatch.' },
        ],
    },
    {
        icon: Clock,
        title: 'Dispatch',
        content: [
            { heading: 'Agreement before dispatch', text: 'When a Rapido delivery fee applies to an order below INR 2,000, the customer must agree to the separately calculated fee before dispatch.' },
            { heading: 'Order updates', text: 'For order-specific dispatch or tracking information, use the order details available to you or contact KhajurKart support.' },
        ],
    },
    {
        icon: MapPin,
        title: 'Delivery Locations',
        content: [
            { heading: 'Check your destination', text: 'Delivery availability depends on the destination. Contact KhajurKart before ordering if you need confirmation for a particular location.' },
        ],
    },
    {
        icon: PackageCheck,
        title: 'Product Packaging',
        content: [
            { heading: 'Product-specific details', text: 'Packaging can vary by product. Review the product listing or contact support for details about a specific item.' },
        ],
    },
    {
        icon: AlertCircle,
        title: 'Delivery Issues',
        content: [
            { heading: 'Damaged in transit', text: 'Report damage issues within 48 hours of delivery. Include your order details and photos so support can review the issue and explain the next steps.' },
            { heading: 'Other delivery questions', text: 'Contact KhajurKart support with your order details for help with a delivery issue.' },
        ],
    },
];

// ─── Sub-Components ────────────────────────────────────────────────────────────

const HeroSection = ({ title, subtitle, image }) => (
    <section className="relative h-[380px] bg-khajur-primary overflow-hidden">
        <img
            src={image}
            alt={title}
            fetchpriority="high"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover opacity-20"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-khajur-primary/90 to-transparent" />
        <div className="relative h-full flex items-center">
            <div className="max-w-7xl mx-auto px-6 md:px-12 w-full">
                <p className="text-xs uppercase tracking-widest text-khajur-gold mb-3">
                    KhajurKart Policies
                </p>
                <h1 className="font-serif text-5xl md:text-6xl font-medium text-khajur-cream mb-4 leading-tight">
                    {title}
                </h1>
                <p className="text-base text-khajur-cream/70 max-w-xl leading-relaxed">
                    {subtitle}
                </p>
            </div>
        </div>
    </section>
);

const SectionCard = ({ icon: Icon, title, content }) => (
    <div className="bg-[#F8F4EC] border border-khajur-border p-8 flex flex-col gap-6">
        <div className="flex items-center gap-4">
            <div className="w-11 h-11 flex items-center justify-center bg-khajur-primary flex-shrink-0">
                <Icon className="w-5 h-5 text-khajur-gold" />
            </div>
            <h2 className="font-serif text-xl font-medium text-khajur-primary">
                {title}
            </h2>
        </div>
        <div className="h-px bg-khajur-gold/20" />
        <div className="flex flex-col gap-5">
            {content.map((item) => (
                <div key={item.heading}>
                    <p className="text-xs uppercase tracking-widest font-semibold text-khajur-gold mb-1.5">
                        {item.heading}
                    </p>
                    <p className="text-sm text-khajur-dark/60 leading-relaxed">
                        {item.text}
                    </p>
                </div>
            ))}
        </div>
    </div>
);

const InfoBanner = ({ text }) => (
    <div className="bg-khajur-primary px-8 py-5 flex items-center gap-4">
        <AlertCircle className="w-5 h-5 text-khajur-gold flex-shrink-0" />
        <p className="text-sm text-khajur-cream/80 leading-relaxed">
            {text}
        </p>
    </div>
);

// ─── Main Component ────────────────────────────────────────────────────────────

// ← Changed from () => (...) to () => { ... return (...) }
const DeliveryInfo = () => {

    // ── Page Title ───────────────────────────────────────────────────────────────
    useEffect(() => {
        document.title = 'Delivery Information — KhajurKart';
        return () => {
            document.title = 'KhajurKart — Premium Dates, Dry Fruits & Spices';
        };
    }, []);

    return (
        <div className="min-h-screen bg-white" data-testid="delivery-info-page">

            <HeroSection
                title="Delivery Information"
                subtitle="Everything you need to know about how we get your order to your doorstep — safely, freshly, and on time."
                image="https://images.pexels.com/photos/4246120/pexels-photo-4246120.jpeg"
            />

            <section className="py-20 md:py-28">
                <div className="max-w-7xl mx-auto px-6 md:px-12 flex flex-col gap-12">

                    <InfoBanner text="Delivery timelines may vary during peak seasons, festivals, or due to unforeseen circumstances such as natural disasters or courier disruptions. We appreciate your patience in such cases." />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {DELIVERY_SECTIONS.map((section) => (
                            <SectionCard key={section.title} {...section} />
                        ))}
                    </div>

                    <div className="border-t border-khajur-border pt-8 text-center">
                        <p className="text-sm text-khajur-dark/50 leading-relaxed">
                            For delivery-related queries, reach us at{' '}
                            <a
                                href="mailto:khajurkart@gmail.com"
                                className="text-khajur-gold hover:underline font-medium"
                            >
                                khajurkart@gmail.com
                            </a>{' '}
                            or call{' '}
                            <a
                                href="tel:+917981002137"
                                className="text-khajur-gold hover:underline font-medium"
                            >
                                +91 79810 02137
                            </a>
                        </p>
                    </div>

                </div>
            </section>

        </div>
    );
};

export default DeliveryInfo;
