import React from 'react';
import { Helmet } from 'react-helmet-async';
import { motion } from 'framer-motion';

import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/auth';
import {
  DollarSign,
  Clock,
  ArrowRight,
  Wrench,
  TrendingUp,
  Zap,
  CheckCircle,
  Star,
  UserPlus,
  Wallet,
  GraduationCap,
  MapPin,
  Handshake,
  Shield,
  ShieldCheck,
  Award,
  Heart,
  ThumbsUp
} from 'lucide-react';

const CareersPage = () => {
  const { systemSettings = {} } = useAuth();
  const stats = [
    { icon: UserPlus, value: "500+", label: "Service Providers" },
    { icon: Wallet, value: "₹50k+", label: "Avg Monthly Earnings" },
    { icon: CheckCircle, value: "100%", label: "Secure Payments" },
    { icon: Zap, value: "24/7", label: "Job Alerts" },
  ];

  const benefits = [
    {
      title: "Earn Extra Money",
      description: "Earn money for every job you finish. No hidden fees, you get paid what you deserve.",
      icon: DollarSign,
    },
    {
      title: "Flexible Work",
      description: "Work when you want and where you want. You are your own boss.",
      icon: Clock,
    },
    {
      title: "Secure Payments",
      description: "Track your earnings easily and receive payouts directly to your registered bank account through our secure payment system.",
      icon: Wallet,
    },
    {
      title: "Local Jobs",
      description: "Get work near your home and save your travel time every day.",
      icon: MapPin,
    }
  ];

  const steps = [
    {
      title: "Register",
      description: "Fill in your basic details and create your account in just 2 minutes.",
      icon: UserPlus,
    },
    {
      title: "Verify",
      description: "Upload your ID proof and wait for our team to quickly check your profile.",
      icon: ShieldCheck,
    },
    {
      title: "Start Earning",
      description: "Take jobs near your home and start making money right away.",
      icon: TrendingUp,
    }
  ];

  return (
    <main className="min-h-screen bg-surface">
      <Helmet>
        <title>Careers | {systemSettings.companyName || "Raj Electrical Services"} | Join as an Electrical Partner</title>
        <meta name="description" content={`Join ${systemSettings.companyName || "Raj Electrical Services"} in North India as a certified electrical partner. Connect with local clients, earn Secure Payments, and grow your service business.`} />
        <meta name="keywords" content={`careers at ${systemSettings.companyName || "Raj Electrical Services"}, electrician jobs in North India, join electrical network, trusted electrical solutions`} />
        <link rel="canonical" href="https://rajelectricalservices.vercel.app/careers" />
        <meta property="og:title" content={`Careers | ${systemSettings.companyName || "Raj Electrical Services"} | Join as an Electrical Partner`} />
        <meta property="og:description" content={`Join ${systemSettings.companyName || "Raj Electrical Services"} in North India as a certified electrical partner. Connect with local clients, earn Secure Payments, and grow your service business.`} />
        <meta property="og:url" content="https://rajelectricalservices.vercel.app/careers" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="https://rajelectricalservices.vercel.app/og-image.jpg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Careers | ${systemSettings.companyName || "Raj Electrical Services"} | Join as an Electrical Partner`} />
        <meta name="twitter:description" content={`Join ${systemSettings.companyName || "Raj Electrical Services"} in North India as a certified electrical partner.`} />
        <meta name="twitter:image" content="https://rajelectricalservices.vercel.app/og-image.jpg" />
        <meta name="twitter:url" content="https://rajelectricalservices.vercel.app/careers" />
      </Helmet>

      {/* Hero Header Section */}
      <header className="relative bg-gradient-to-br from-gray-50 to-white pt-20 pb-8 md:pt-28 md:pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="inline-flex items-center gap-2 bg-primary/10 px-4 py-2 rounded-full mb-6"
            >
              <Zap className="w-4 h-4 text-primary" />
              <span className="text-primary text-sm font-semibold">Join Our Team</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-2xl md:text-3xl lg:text-4xl font-bold text-gray-900 mb-6 leading-tight"
            >
              Start Earning More Today as a
              <span className="block text-primary mt-2">Professional Partner</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-lg text-gray-600 max-w-2xl mx-auto mb-8"
            >
              Join our platform to connect with local customers and grow your income with steady work.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="flex flex-col sm:flex-row gap-4 justify-center"
            >
              <Link
                to="/register-provider"
                className="inline-flex items-center justify-center gap-2 bg-accent text-accent-foreground px-6 py-3 rounded-lg font-semibold hover:bg-accent/90 transition-colors shadow-lg shadow-accent/20"
              >
                Apply Now <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/contact"
                className="inline-flex items-center justify-center gap-2 border border-gray-300 text-gray-700 px-6 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                Learn More
              </Link>
            </motion.div>
          </div>
        </div>
      </header>

      {/* Stats Section */}
      <section aria-label="Partner Statistics" className="py-8 border-y border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            {stats.map((stat, index) => {
              const Icon = stat.icon;
              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  viewport={{ once: true }}
                  className="text-center"
                >
                  <div className="inline-flex items-center justify-center w-12 h-12 bg-primary/10 rounded-lg mb-3">
                    <Icon className="w-6 h-6 text-primary" />
                  </div>
                  <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                  <p className="text-sm text-gray-500">{stat.label}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Benefits Grid Section */}
      <section aria-labelledby="benefits-heading" className="pt-8 md:pt-12 pb-8 md:pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 id="benefits-heading" className="text-3xl font-bold text-gray-900 mb-4">
              Why Choose Our Platform?
            </h2>
            <p className="text-gray-600 max-w-2xl mx-auto">
              We provide everything you need to build a successful electrical service business
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {benefits.map((benefit, index) => {
              const Icon = benefit.icon;
              return (
                <motion.article
                  key={index}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  viewport={{ once: true }}
                  className="bg-surface rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
                >
                  <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-4">
                    <Icon className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-2">{benefit.title}</h3>
                  <p className="text-sm text-gray-500">{benefit.description}</p>
                </motion.article>
              );
            })}
          </div>
        </div>
      </section>

      {/* How to Get Started Section */}
      <section aria-labelledby="steps-heading" className="py-10 md:py-16 bg-surface overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 id="steps-heading" className="text-3xl font-bold text-gray-900 mb-4">How to Get Started</h2>
            <p className="text-gray-600">Three simple steps to start your journey</p>
          </div>

          <div className="relative">
            {/* Connection Line (Desktop) */}
            <div className="hidden md:block absolute top-12 left-0 w-full h-0.5 bg-primary/10 -z-10" />

            <ol className="grid grid-cols-1 md:grid-cols-3 gap-12 list-none p-0 m-0">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <motion.li
                    key={index}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.1 }}
                    viewport={{ once: true }}
                    className="text-center relative bg-surface"
                  >
                    <div className="w-24 h-24 bg-primary text-primary-foreground rounded-full flex items-center justify-center mx-auto mb-6 shadow-xl shadow-primary/30 border-8 border-white">
                      <Icon className="w-10 h-10" />
                    </div>
                    <div className="absolute top-0 right-1/2 translate-x-12 bg-surface text-primary w-8 h-8 rounded-full flex items-center justify-center font-bold border-2 border-primary/20 shadow-sm">
                      {index + 1}
                    </div>
                    <h3 className="text-xl font-bold text-gray-900 mb-3">{step.title}</h3>
                    <p className="text-gray-500 leading-relaxed max-w-xs mx-auto">{step.description}</p>
                  </motion.li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      {/* Requirements Section */}
      <section aria-labelledby="requirements-heading" className="py-8 md:py-12 bg-gray-900 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-8 items-center">
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
            >
              <h2 id="requirements-heading" className="text-xl md:text-2xl font-bold mb-3">Joining Requirements</h2>
              <p className="text-gray-400 mb-6 text-xs md:text-sm">We only hire honest and skilled professionals. To join us, you need:</p>

              <div className="space-y-5">
                <div className="flex gap-3">
                  <div className="w-9 h-9 bg-primary rounded-lg flex items-center justify-center flex-shrink-0">
                    <CheckCircle className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm md:text-base font-semibold mb-1">ID Proof</h3>
                    <p className="text-gray-400 text-xs md:text-sm">You need a valid ID card to start working with us.</p>
                  </div>
                </div>

                <div className="flex gap-3">
                  <div className="w-9 h-9 bg-primary rounded-lg flex items-center justify-center flex-shrink-0">
                    <Wrench className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm md:text-base font-semibold mb-1">Professional Skills</h3>
                    <p className="text-gray-400 text-xs md:text-sm">You must have good experience in electrical or repair work.</p>
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <Link
                  to="/register-provider"
                  className="inline-flex items-center justify-center gap-2 bg-accent text-accent-foreground px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-accent/90 transition-all shadow-lg shadow-accent/20"
                >
                  Join Now <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, x: 30 }}
              whileInView={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
              viewport={{ once: true }}
              className="relative"
            >
              <div className="rounded-2xl overflow-hidden ring-4 ring-white/5 shadow-xl">
                <img
                  src="https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=800&auto=format&fit=crop"
                  alt="Professional Electrician Partner"
                  loading="lazy"
                  decoding="async"
                  width={800}
                  height={300}
                  className="w-full h-[300px] object-cover"
                />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Supplementary SEO Sections ── */}

      {/* Trust & Reliability Section */}
      <section aria-labelledby="trust-heading" className="py-16 bg-gray-50 border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div>
              <span className="text-xs uppercase tracking-[0.2em] font-extrabold text-primary bg-primary/10 px-4 py-1.5 rounded-full">
                Partner Support
              </span>
              <h2 id="trust-heading" className="text-2xl md:text-3xl font-extrabold text-secondary mt-4 mb-4 font-poppins">
                Built on Trust & Reliability
              </h2>
              <p className="text-gray-500 text-xs font-semibold leading-relaxed mb-6">
                Our service partners are an important part of {systemSettings.companyName || "Raj Electrical Services"}. We provide a reliable platform that helps them manage bookings, track earnings, and deliver quality service to customers.
              </p>

              <div className="space-y-4">
                {[
                  { title: "Secure Payments", desc: "Track your earnings easily and receive payouts directly to your registered bank account through our secure payment system." },
                  { title: "Flexible Work Schedule", desc: "Accept bookings based on your availability and manage your work schedule with complete flexibility." },
                  { title: "Dedicated Support", desc: "Our support team is available to assist with booking, payment, and account-related issues whenever you need help." }
                ].map((item, idx) => (
                  <div key={idx} className="flex gap-3">
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                      <Handshake className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-secondary font-poppins">{item.title}</h3>
                      <p className="text-[11px] text-gray-500 font-medium">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative">
              <div className="rounded-2xl overflow-hidden shadow-lg border border-gray-200">
                <img
                  src="https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=800&auto=format&fit=crop"
                  alt="On-job expert support for service partners"
                  loading="lazy"
                  decoding="async"
                  width={800}
                  height={320}
                  className="w-full h-[320px] object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section - Matching AboutPage style */}
      <section aria-labelledby="careers-cta-heading" className="pt-8 md:pt-10 pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-gradient-to-r from-primary to-teal-600 rounded-2xl p-8 md:p-12 text-center">
            <h2 id="careers-cta-heading" className="text-2xl md:text-3xl font-bold text-white mb-4">
              Ready to Start Earning?
            </h2>
            <p className="text-white/90 mb-6 max-w-2xl mx-auto">
              Join hundreds of electrical professionals who have already transformed their careers with our platform
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Link
                to="/register-provider"
                className="inline-flex items-center justify-center gap-2 bg-accent text-accent-foreground px-6 py-3 rounded-lg font-semibold hover:bg-accent/90 transition-colors shadow-md shadow-accent/20"
              >
                Apply Now <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/contact"
                className="inline-flex items-center justify-center gap-2 bg-white/20 text-white px-6 py-3 rounded-lg font-semibold hover:bg-white/30 transition-colors border border-white/30"
              >
                Contact Us
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};

export default CareersPage;