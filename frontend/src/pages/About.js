import React, { useEffect } from 'react';
import {
    Award,
    Heart,
    Leaf,
    Users,
    MapPin,
    Phone,
    Mail,
    UserRound
} from 'lucide-react';

const About = () => {
    useEffect(() => {
        document.title = 'About Us — KhajurKart';

        return () => {
            document.title = 'KhajurKart — Premium Dates, Dry Fruits & Spices';
        };
    }, []);

    const founders = [
        'Abdullah Khan',
        'Mohammed Arsalan Quraishi',
        'Syed Zaker'
    ];

    const values = [
        {
            icon: Award,
            title: 'Catalogue Products',
            description:
                'KhajurKart is an online retailer of dates, dry fruits, nuts, spices, and gifting products listed in its catalogue. Product details are provided on the relevant product pages.'
        },
        {
            icon: Heart,
            title: 'Customer Support',
            description:
                'Contact KhajurKart support with questions about products or orders.'
        },
        {
            icon: Leaf,
            title: 'Product Information',
            description:
                'Review each product page for its listed description, ingredients, size options, price, and availability.'
        },
        {
            icon: Users,
            title: 'Product Catalogue',
            description:
                'Browse the current KhajurKart catalogue for dates, dry fruits, nuts, spices, and gifting products.'
        }
    ];

    return (
        <div id="main-content" className="min-h-screen" data-testid="about-page">

            {/* ===== HERO ===== */}
            <section className="relative h-[500px] bg-khajur-primary overflow-hidden">
                <div className="absolute inset-0">
                    <img
                        src="https://images.pexels.com/photos/18740976/pexels-photo-18740976.jpeg"
                        alt="About KhajurKart"
                        loading="lazy"
                        width="1200"
                        height="800"
                        className="w-full h-full object-cover opacity-20"
                    />

                    <div className="absolute inset-0 bg-gradient-to-r from-khajur-primary via-khajur-primary/90 to-transparent" />
                </div>

                <div className="relative h-full flex items-center">
                    <div className="max-w-7xl mx-auto px-6 md:px-12 w-full">
                        <p className="text-khajur-gold text-sm uppercase tracking-widest mb-4 font-medium">
                            — Who We Are
                        </p>

                        <h1 className="font-serif text-5xl md:text-7xl font-medium text-khajur-cream mb-6">
                            About KhajurKart
                        </h1>

                        <p className="font-sans text-lg md:text-xl text-khajur-cream/80 max-w-2xl leading-relaxed">
                            KhajurKart is an online retailer offering dates, dry fruits, nuts, spices, and gifting products listed in its catalogue.
                        </p>
                    </div>
                </div>
            </section>

            {/* ===== STORY ===== */}
            <section className="py-20 md:py-32">
                <div className="max-w-7xl mx-auto px-6 md:px-12">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-16 items-center">

                        <div>
                            <p className="text-khajur-gold text-sm uppercase tracking-widest mb-3 font-medium">
                                — Our Story
                            </p>

                            <h2 className="font-serif text-3xl md:text-5xl font-medium text-khajur-primary mb-8">
                                From Passion to Premium
                            </h2>

                            <div className="space-y-5 text-khajur-dark/80 leading-relaxed">
                                <p>
                                    KhajurKart offers an online catalogue of dates, dry fruits, nuts, spices, and gifting products. Review product pages for the details currently listed for each item.
                                </p>

                                <p>
                                    The catalogue includes product categories and item information that customers can review before ordering. Delivery details are confirmed according to order and destination.
                                </p>

                                <p>
                                    KhajurKart shares product, price, size, and availability information on catalogue pages.
                                </p>
                            </div>

                            <div className="grid grid-cols-2 gap-4 mt-8">
                                <div className="bg-khajur-cream border border-khajur-border p-4">
                                    <p className="font-serif text-2xl font-bold text-khajur-gold">
                                        2026
                                    </p>
                                    <p className="text-sm text-khajur-dark/60 mt-1">
                                        Year Founded
                                    </p>
                                </div>

                                <div className="bg-khajur-cream border border-khajur-border p-4">
                                    <p className="font-serif text-2xl font-bold text-khajur-gold">
                                        Hyderabad
                                    </p>
                                    <p className="text-sm text-khajur-dark/60 mt-1">
                                        Based In
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="relative">
                            <img
                                src="https://images.pexels.com/photos/31496295/pexels-photo-31496295.jpeg"
                                alt="Premium KhajurKart Products"
                                loading="lazy"
                                decoding="async"
                                width="900"
                                height="700"
                                className="w-full h-auto shadow-card"
                            />

                            <div className="absolute -bottom-6 -left-6 bg-khajur-primary text-khajur-cream p-6 shadow-lg hidden md:block">
                                <p className="font-serif text-3xl font-bold text-khajur-gold">
                                    Catalogue
                                </p>
                                <p className="text-sm mt-1">
                                    Dates, dry fruits, nuts, spices & gifts
                                </p>
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* ===== FOUNDERS ===== */}
            <section className="py-20 md:py-24 bg-khajur-cream">
                <div className="max-w-7xl mx-auto px-6 md:px-12">

                    <div className="text-center mb-14">
                        <p className="text-khajur-gold text-sm uppercase tracking-widest mb-3 font-medium">
                            — The People Behind KhajurKart
                        </p>

                        <h2 className="font-serif text-3xl md:text-5xl font-medium text-khajur-primary mb-5">
                            Meet Our Founders
                        </h2>

                        <p className="text-khajur-dark/70 max-w-2xl mx-auto leading-relaxed">
                            KhajurKart is built on a shared vision of quality, trust and customer satisfaction. Meet the founders behind our journey.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 max-w-5xl mx-auto">

                        {founders.map((founder, index) => (
                            <div
                                key={founder}
                                className="relative bg-white border border-khajur-primary/10 p-8 md:p-10 text-center shadow-sm hover:shadow-xl hover:border-khajur-gold transition-all duration-300 group"
                            >
                                <div className="absolute top-0 left-0 w-full h-1 bg-khajur-gold transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300" />

                                <div className="w-16 h-16 rounded-full bg-khajur-primary flex items-center justify-center mx-auto mb-6 group-hover:bg-khajur-gold transition-colors duration-300">
                                    <UserRound className="w-8 h-8 text-khajur-gold group-hover:text-khajur-primary transition-colors duration-300" />
                                </div>

                                <p className="text-khajur-gold text-xs uppercase tracking-[0.2em] mb-3 font-medium">
                                    Founder {String(index + 1).padStart(2, '0')}
                                </p>

                                <h3 className="font-serif text-xl md:text-2xl font-semibold text-khajur-primary leading-snug">
                                    {founder}
                                </h3>

                                <div className="w-12 h-px bg-khajur-gold mx-auto mt-6" />
                            </div>
                        ))}

                    </div>
                </div>
            </section>

            {/* ===== VALUES ===== */}
            <section className="py-20 md:py-32 bg-white">
                <div className="max-w-7xl mx-auto px-6 md:px-12">

                    <div className="text-center mb-16">
                        <p className="text-khajur-gold text-sm uppercase tracking-widest mb-3 font-medium">
                            — What Drives Us
                        </p>

                        <h2 className="font-serif text-3xl md:text-5xl font-medium text-khajur-primary mb-4">
                            Our Values
                        </h2>

                        <p className="font-sans text-base text-khajur-dark/70 max-w-2xl mx-auto">
                            The principles that guide everything we do at KhajurKart
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                        {values.map((value, index) => {
                            const Icon = value.icon;

                            return (
                                <div
                                    key={index}
                                    className="p-8 border border-khajur-primary/10 bg-khajur-cream hover:bg-white hover:border-khajur-gold hover:shadow-lg transition-all duration-300 text-center group"
                                >
                                    <div className="bg-khajur-primary/5 group-hover:bg-khajur-gold/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-5 transition-colors">
                                        <Icon className="w-8 h-8 text-khajur-gold" />
                                    </div>

                                    <h3 className="font-serif text-xl font-medium text-khajur-primary mb-3">
                                        {value.title}
                                    </h3>

                                    <p className="text-sm text-khajur-dark/60 leading-relaxed">
                                        {value.description}
                                    </p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* ===== MISSION ===== */}
            <section className="py-20 md:py-32">
                <div className="max-w-7xl mx-auto px-6 md:px-12">
                    <div className="bg-khajur-primary p-12 md:p-20 text-center relative overflow-hidden">

                        <div className="absolute top-0 right-0 w-64 h-64 bg-khajur-gold/5 rounded-full -translate-y-1/2 translate-x-1/2" />
                        <div className="absolute bottom-0 left-0 w-48 h-48 bg-khajur-gold/5 rounded-full translate-y-1/2 -translate-x-1/2" />

                        <div className="relative">
                            <p className="text-khajur-gold text-sm uppercase tracking-widest mb-4 font-medium">
                                — Our Mission
                            </p>

                            <h2 className="font-serif text-3xl md:text-5xl font-medium text-khajur-cream mb-8">
                                Why We Do What We Do
                            </h2>

                            <p className="font-sans text-lg md:text-xl max-w-3xl mx-auto leading-relaxed text-khajur-cream/80">
                                KhajurKart aims to make its online catalogue of dates, dry fruits, nuts, spices, and gifting products easy to explore, with current details provided on individual listings.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* ===== CONTACT INFO ===== */}
            <section className="py-20 bg-white">
                <div className="max-w-7xl mx-auto px-6 md:px-12">

                    <div className="text-center mb-12">
                        <p className="text-khajur-gold text-sm uppercase tracking-widest mb-3 font-medium">
                            — Get In Touch
                        </p>

                        <h2 className="font-serif text-3xl md:text-4xl font-medium text-khajur-primary">
                            Contact Us
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-4xl mx-auto">

                        <div className="text-center p-8 border border-khajur-border hover:border-khajur-gold transition-colors">
                            <MapPin className="w-8 h-8 text-khajur-gold mx-auto mb-4" />

                            <h3 className="font-serif text-lg font-medium text-khajur-primary mb-2">
                                Address
                            </h3>

                            <p className="text-sm text-khajur-dark/60 leading-relaxed">
                                10-3-313/a, AR Raheem Residency<br />
                                Vijaya Nagar Colony<br />
                                Hyderabad, Telangana 500057
                            </p>
                        </div>

                        <div className="text-center p-8 border border-khajur-border hover:border-khajur-gold transition-colors">
                            <Phone className="w-8 h-8 text-khajur-gold mx-auto mb-4" />

                            <h3 className="font-serif text-lg font-medium text-khajur-primary mb-3">
                                Phone
                            </h3>

                            <div className="flex flex-col items-center gap-2">
                                <a
                                    href="tel:+919133105000"
                                    className="text-sm text-khajur-dark/60 hover:text-khajur-gold transition-colors"
                                >
                                    +91 91331 05000
                                </a>

                                <a
                                    href="tel:+919133805000"
                                    className="text-sm text-khajur-dark/60 hover:text-khajur-gold transition-colors"
                                >
                                    +91 91338 05000
                                </a>
                            </div>
                        </div>

                        <div className="text-center p-8 border border-khajur-border hover:border-khajur-gold transition-colors">
                            <Mail className="w-8 h-8 text-khajur-gold mx-auto mb-4" />

                            <h3 className="font-serif text-lg font-medium text-khajur-primary mb-2">
                                Email
                            </h3>

                            <a
                                href="mailto:khajurkart@gmail.com"
                                className="text-sm text-khajur-dark/60 hover:text-khajur-gold transition-colors"
                            >
                                khajurkart@gmail.com
                            </a>
                        </div>

                    </div>
                </div>
            </section>

        </div>
    );
};

export default About;
