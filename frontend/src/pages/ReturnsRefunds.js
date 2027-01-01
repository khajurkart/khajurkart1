import React, { useEffect } from 'react'; // ← add useEffect here
import { RefreshCcw, CheckCircle, AlertCircle, PhoneCall } from 'lucide-react';

// ─── Constants ─────────────────────────────────────────────────────────────────

const RETURN_SECTIONS = [
  {
    icon: CheckCircle,
    title: 'Report a Product Issue',
    content: [
      { heading: 'Damaged on Delivery', text: 'Report damage issues within 48 hours of delivery. Include your order details and photos so support can review the issue and explain the available next steps.' },
      { heading: 'Wrong Item or Other Concern', text: 'Contact KhajurKart support with your order details and a description of the issue. Support will review the case and confirm the available resolution.' },
    ],
  },
  {
    icon: RefreshCcw,
    title: 'How to Contact Support',
    content: [
      { heading: 'Share Order Details', text: 'Email khajurkart@gmail.com or call +91 91338 05000. Include your order number and a brief description; for damage issues, report within 48 hours of delivery.' },
      { heading: 'Wait for Review', text: 'Please contact support before sending an item back. The team will review the information and provide case-specific instructions.' },
      { heading: 'Pickup and Refund Details', text: 'Support confirms pickup arrangements, applicable charges, and any approved refund or replacement for each individual case.' },
    ],
  },
  {
    icon: AlertCircle,
    title: 'Order Changes and Cancellations',
    content: [
      { heading: 'Contact Support', text: 'If you need to change or cancel an order, contact KhajurKart support promptly with your order details. Available options depend on the order and dispatch status.' },
      { heading: 'Delivery Fee Agreement', text: 'For orders below INR 2,000, the manually checked Rapido fee must be shared with and agreed to by the customer before dispatch.' },
    ],
  },
  {
    icon: PhoneCall,
    title: 'Need Help?',
    content: [
      { heading: 'Customer Support', text: 'For questions about a return, refund or order, contact khajurkart@gmail.com or +91 91338 05000.' },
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
    <p className="text-sm text-khajur-cream/80 leading-relaxed">{text}</p>
  </div>
);

// ─── Main Component ────────────────────────────────────────────────────────────

// ← Changed from () => (...) to () => { ... return (...) }
const ReturnsRefunds = () => {

  // ── Page Title ───────────────────────────────────────────────────────────────
  useEffect(() => {
    document.title = 'Returns & Refunds — KhajurKart';
    return () => {
      document.title = 'KhajurKart — Premium Dates, Dry Fruits & Spices';
    };
  }, []);

  return (
    <div className="min-h-screen bg-white" data-testid="returns-refunds-page">

      <HeroSection
        title="Returns & Refunds"
        subtitle="We stand behind the quality of every product we deliver. Here's everything you need to know about our returns and refund process."
        image="https://images.pexels.com/photos/3944405/pexels-photo-3944405.jpeg"
      />

      <section className="py-20 md:py-28">
        <div className="max-w-7xl mx-auto px-6 md:px-12 flex flex-col gap-12">

          <InfoBanner text="Please inspect your order on delivery and report damage issues within 48 hours so support can review them." />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {RETURN_SECTIONS.map((section) => (
              <SectionCard key={section.title} {...section} />
            ))}
          </div>

          <div className="border-t border-khajur-border pt-8 text-center">
            <p className="text-sm text-khajur-dark/50 leading-relaxed">
              For return and refund queries, contact us at{' '}
              <a
                href="mailto:khajurkart@gmail.com"
                className="text-khajur-gold hover:underline font-medium"
              >
                khajurkart@gmail.com
              </a>{' '}
              or call{' '}
              <a
                href="tel:+919133805000"
                className="text-khajur-gold hover:underline font-medium"
              >
                +91 9133805000
              </a>
            </p>
          </div>

        </div>
      </section>

    </div>
  );

};

export default ReturnsRefunds;
