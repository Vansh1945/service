import React, { useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { motion } from 'framer-motion';

import {
  Phone,
  Mail,
  Clock,
  Zap,
  Send,
  MessageSquare,
  User,
  Shield,
  CheckCircle,
  MapPin,
  Star,
  Award,
  ThumbsUp,
  ArrowRight
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/auth';
import * as SystemService from '../../../services/SystemService';
import * as ContactService from '../../../services/ContactService';
import Processing from '../../../components/ui/Processing';

const Contact = () => {
  const { API, showToast, systemSettings: systemData = {} } = useAuth();

  const contactInfo = {
    primaryPhone: systemData?.phone || '+91 9625333919',
    emergencyPhone: systemData?.phone || '+91 9625333919',
    ctaPhone: systemData?.phone || '+91 9625333919',
    email: systemData?.email || 'info@rajelectricalservices.com',
    address: systemData?.address || 'India, India',
    businessHours: {
      weekdays: '9:00 AM - 6:00 PM',
      sunday: '9:30 AM - 5:00 PM'
    }
  };

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    subject: '',
    message: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      const res = await ContactService.submitContact(formData);
      const data = res.data;

      if (data.success) {
        showToast(data.message || 'Thank you for your message! We will get back to you soon.');
        setFormData({
          name: '',
          email: '',
          phone: '',
          subject: '',
          message: ''
        });
      } else {
        showToast(data.message || 'Something went wrong. Please try again.');
      }
    } catch (error) {
      console.error('Contact form submission error:', error);
      showToast('Network error. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-surface overflow-x-hidden">
      <Helmet>
        <title>Contact Us | {systemData.companyName || "Raj Electrical Services"} | 24/7 North India Support</title>
        <meta name="description" content={`Reach our professional electrical support desk at ${systemData.companyName || "Raj Electrical Services"}. Book emergency electrical support, home maintenance, and residential & commercial wiring services.`} />
        <meta name="keywords" content={`contact ${systemData.companyName || "Raj Electrical Services"}, electrical services, home electrical maintenance, emergency electrical repair`} />
        <link rel="canonical" href="https://rajelectricalservices.vercel.app/contact" />
        <meta property="og:title" content={`Contact Us | ${systemData.companyName || "Raj Electrical Services"} | 24/7 North India Support`} />
        <meta property="og:description" content={`Reach our professional electrical support desk at ${systemData.companyName || "Raj Electrical Services"}.`} />
        <meta property="og:url" content="https://rajelectricalservices.vercel.app/contact" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="https://rajelectricalservices.vercel.app/og-image.jpg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={`Contact Us | ${systemData.companyName || "Raj Electrical Services"} | 24/7 North India Support`} />
        <meta name="twitter:description" content={`Reach our professional electrical support desk at ${systemData.companyName || "Raj Electrical Services"}.`} />
        <meta name="twitter:image" content="https://rajelectricalservices.vercel.app/og-image.jpg" />
        <meta name="twitter:url" content="https://rajelectricalservices.vercel.app/contact" />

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
              <MessageSquare className="w-4 h-4 text-primary" />
              <span className="text-primary text-sm font-semibold">Contact Us</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="text-2xl md:text-3xl lg:text-4xl font-bold text-gray-900 mb-6 leading-tight"
            >
              Get in Touch with Our
              <span className="block text-primary mt-1">Electrical Experts</span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="text-lg text-gray-600 max-w-2xl mx-auto mb-8"
            >
              Need help with electricity? Our expert team in Himachal Pradesh and Punjab is ready to provide fast, safe, and reliable service for your home.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="flex flex-col sm:flex-row gap-4 justify-center"
            >
              <a
                href={`tel:${contactInfo.primaryPhone}`}
                className="inline-flex items-center justify-center gap-2 bg-accent text-accent-foreground px-6 py-3 rounded-lg font-semibold hover:bg-accent/90 transition-colors shadow-lg shadow-accent/20"
              >
                <Phone className="w-4 h-4" />
                Call Now
              </a>
              <Link
                to="/services"
                className="inline-flex items-center justify-center gap-2 border border-gray-300 text-gray-700 px-6 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
              >
                View Services
              </Link>
            </motion.div>
          </div>
        </div>
      </header>

      {/* Contact Form and Info Section */}
      <section className="pt-8 md:pt-12 pb-8 md:pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-12">
            {/* Contact Form */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="bg-surface rounded-xl shadow-sm border border-gray-100 p-6 md:p-8"
            >
              <div className="text-center mb-6">
                <h2 id="message-heading" className="text-2xl font-bold text-gray-900 mb-2">Send us a Message</h2>
                <p className="text-gray-500">We'll get back to you within 2 hours</p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label htmlFor="name" className="block text-sm font-semibold text-gray-700 mb-2">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary text-gray-900 placeholder-gray-400 text-sm"
                    placeholder="Enter your full name"
                  />
                </div>

                <div>
                  <label htmlFor="email" className="block text-sm font-semibold text-gray-700 mb-2">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    required
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary text-gray-900 placeholder-gray-400 text-sm"
                    placeholder="Enter your email address"
                  />
                </div>

                <div>
                  <label htmlFor="phone" className="block text-sm font-semibold text-gray-700 mb-2">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    id="phone"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary text-gray-900 placeholder-gray-400 text-sm"
                    placeholder="Enter your phone number"
                  />
                </div>

                <div>
                  <label htmlFor="subject" className="block text-sm font-semibold text-gray-700 mb-2">
                    Subject *
                  </label>
                  <input
                    type="text"
                    id="subject"
                    name="subject"
                    value={formData.subject}
                    onChange={handleChange}
                    required
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary text-gray-900 placeholder-gray-400 text-sm"
                    placeholder="Enter subject of your message"
                  />
                </div>

                <div>
                  <label htmlFor="message" className="block text-sm font-semibold text-gray-700 mb-2">
                    Message *
                  </label>
                  <textarea
                    id="message"
                    name="message"
                    value={formData.message}
                    onChange={handleChange}
                    required
                    rows="5"
                    className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary focus:border-primary text-gray-900 placeholder-gray-400 resize-vertical text-sm"
                    placeholder="Tell us about your electrical service needs..."
                  ></textarea>
                </div>

                <Processing
                  type="submit"
                  loading={isSubmitting}
                  loadingText="Sending..."
                  className="w-full bg-accent text-accent-foreground font-semibold py-3 px-6 rounded-lg flex items-center justify-center gap-2 hover:bg-accent/90 transition-colors disabled:opacity-50 shadow-lg shadow-accent/20"
                >
                  <Send className="w-4 h-4" /> Send Message
                </Processing>

                <div className="flex items-center justify-center gap-6 text-sm text-gray-500">
                  <div className="flex items-center gap-1">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    <span>Quick Response</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Shield className="w-4 h-4 text-primary" />
                    <span>Secure & Private</span>
                  </div>
                </div>
              </form>
            </motion.div>

            {/* Contact Information */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              className="space-y-6"
            >
              <div className="bg-surface rounded-xl shadow-sm border border-gray-100 p-6 md:p-8">
                <h2 id="contact-info-heading" className="text-center text-2xl font-bold text-gray-900 mb-6">Contact Information</h2>

                <address className="not-italic space-y-5">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Phone className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-1">Phone Numbers</h3>
                      <a href={`tel:${contactInfo.primaryPhone}`} className="text-primary font-medium hover:underline block">
                        {contactInfo.primaryPhone}
                      </a>
                      <p className="text-sm text-gray-500 mt-1">24/7 Emergency Available</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Mail className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-1">Email Address</h3>
                      <a href={`mailto:${contactInfo.email}`} className="text-gray-600 hover:text-primary transition-colors block">
                        {contactInfo.email}
                      </a>
                      <p className="text-sm text-gray-500 mt-1">Response within 2 hours</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-1">Address</h3>
                      <p className="text-gray-600">{contactInfo.address}</p>
                      <p className="text-sm text-gray-500 mt-1">North India</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Clock className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-1">Support Timing</h3>
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between gap-8">
                          <span className="text-gray-600">Monday - Saturday</span>
                          <span className="font-medium text-gray-900">{contactInfo.businessHours.weekdays}</span>
                        </div>
                        <div className="flex justify-between gap-8">
                          <span className="text-gray-600">Sunday</span>
                          <span className="font-medium text-primary">{contactInfo.businessHours.sunday}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </address>
              </div>

              {/* Emergency Card */}
              <div className="bg-gradient-to-r from-primary to-teal-600 rounded-xl p-6 md:p-8 text-white">
                <div className="flex items-center gap-3 mb-4">
                  <Zap className="w-6 h-6" />
                  <h3 className="text-xl font-bold">Emergency Services</h3>
                </div>
                <p className="text-white/90 mb-4 leading-relaxed">
                  Electrical emergencies can happen at any time. Our 24/7 emergency service is currently available across North India.
                </p>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-white/80 text-sm">Emergency Hotline</p>
                    <a href={`tel:${contactInfo.emergencyPhone}`} className="text-xl font-bold hover:underline">
                      {contactInfo.emergencyPhone}
                    </a>
                  </div>
                  <div className="bg-white/20 p-3 rounded-lg">
                    <Phone className="w-5 h-5" />
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── Supplementary SEO Sections ── */}

      {/* North India Service Hubs Section */}
      <section aria-labelledby="hubs-heading" className="py-16 bg-gray-50 border-t border-gray-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <span className="text-xs uppercase tracking-[0.2em] font-extrabold text-primary bg-primary/10 px-4 py-1.5 rounded-full">
              Regional Availability
            </span>
            <h2 id="hubs-heading" className="text-2xl md:text-3xl font-extrabold text-secondary mt-3 mb-2 font-poppins">
              North India Service Hubs
            </h2>
            <p className="text-gray-500 text-sm max-w-xl mx-auto font-medium">
              We operate localized dispatch units across major regions in North India to ensure quick response and safety.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                region: "Wide Service Coverage",
                desc: "Reliable electrical services for homes, offices, and commercial properties."
              },
              {
                region: "Emergency Assistance",
                desc: "Quick support for urgent electrical issues and unexpected power faults."
              },
              {
                region: "Verified Professionals",
                desc: "Skilled and trusted electricians focused on safe and quality workmanship."
              }
            ].map((hub, index) => (
              <div key={index} className="bg-surface p-8 rounded-3xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow">
                <h3 className="text-lg font-bold text-secondary mt-4 mb-2 font-poppins">{hub.region}</h3>
                <p className="text-xs text-gray-500 leading-relaxed font-normal">{hub.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section - Matching other pages */}
      <section aria-labelledby="expert-help-heading" className="pt-8 md:pt-10 pb-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-gradient-to-r from-primary to-teal-600 rounded-2xl p-8 md:p-12 text-center">
            <h2 id="expert-help-heading" className="text-2xl md:text-3xl font-bold text-white mb-4">
              Need Expert Help Now?
            </h2>
            <p className="text-white/90 mb-6 max-w-2xl mx-auto">
              Don't worry about electrical problems. Call our experts today for fast and safe service that you can trust.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a
                href={`tel:${contactInfo.ctaPhone}`}
                className="inline-flex items-center justify-center gap-2 bg-surface text-primary px-6 py-3 rounded-lg font-semibold hover:bg-gray-100 transition-colors"
              >
                <Phone className="w-4 h-4" />
                Call Now: {contactInfo.ctaPhone}
              </a>
              <Link
                to="/services"
                className="inline-flex items-center justify-center gap-2 bg-white/20 text-white px-6 py-3 rounded-lg font-semibold hover:bg-white/30 transition-colors border border-white/30"
              >
                View Our Services <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};

export default Contact;