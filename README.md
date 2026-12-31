# DealIQ Pro — All-in-One Real Estate Platform

> The complete platform for real estate brokers, wholesalers, and investors.

## 🚀 Quick Start

**Live App:** https://dealiq.diverseindustriesinc.com/app

**Demo Login:**
- User: `admin`
- Password: `admin123`

## 📦 What's Included

### CRM & Pipeline
- ✅ Visual Deals Pipeline (Kanban)
- ✅ Client Management
- ✅ Calendar & Scheduling
- ✅ Document Storage
- ✅ Referral Tracking

### AI Tools
- ✅ 23 Content Generators
- ✅ Listing Descriptions
- ✅ Market Reports
- ✅ Follow-Up Sequences
- ✅ Scripts & Templates

### Calculators (13)
- ✅ Max Offer
- ✅ Wholesale
- ✅ Flip/Rehab
- ✅ Deal Score (1-100)
- ✅ 1% Rule
- ✅ Mortgage
- ✅ Cap Rate
- ✅ Cash-on-Cash
- ✅ ARV Estimator
- ✅ Comps Estimator
- ✅ Rental ROI
- ✅ BRRRR
- ✅ Development

### Forms (9)
- ✅ Property Intake
- ✅ Purchase Offer Letter
- ✅ Inspection Checklist
- ✅ Deal Analysis Sheet
- ✅ Seller Info Sheet
- ✅ Comparable Sales Sheet
- ✅ Wholesale Assignment
- ✅ Tenant Application
- ✅ Repair Estimate

### Outreach
- ✅ Buyer List Manager
- ✅ Direct Mail Templates (6)
- ✅ SMS Templates (3)
- ✅ Email Templates (3)

### Also Included
- ✅ Team Management
- ✅ Analytics Dashboard
- ✅ API Access
- ✅ Custom Workflows
- ✅ White-Label Branding

## 💰 Pricing

| Plan | Price | Features |
|------|-------|----------|
| **DealIQ Pro** | $39 one-time | Everything: CRM, pipeline, 23 copy templates, 2 calculators, document storage, campaigns and reporting |

Sold on Gumroad: https://diverseinc.gumroad.com/l/askpn — one-time purchase, you own the file, no subscription and no renewal.

## 🛠️ Tech Stack

- **Frontend:** Single-page HTML/CSS/JS
- **Hosting:** Vercel (free tier)
- **Payments:** Gumroad
- **Storage:** localStorage + IndexedDB
- **Charts:** Chart.js
- **Analytics:** Plausible

## 🚀 Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Login
vercel login

# Deploy
cd dealiq-allinone
vercel --prod
```

### Custom Domain

```bash
# Add domain
vercel domains add dealiq.diverseindustriesinc.com

# Verify DNS
vercel domains verify dealiq.diverseindustriesinc.com
```

### DNS Configuration

Add this CNAME record at your registrar:

| Type | Host | Value |
|------|------|-------|
| CNAME | `dealiq` | `cname.vercel-dns.com` |

## 💳 Gumroad Setup

1. Open the product at https://diverseinc.gumroad.com/l/askpn
2. Price: $39 — one-time, no subscription, no annual plan
3. The landing page and the app both link buyers straight to that Gumroad product

## 📁 Project Structure

```
dealiq-allinone/
├── landing.html          # Landing page
├── broker.html           # Main CRM app
├── index.html            # Calculators hub
├── deals.html            # Deal tracking
├── forms.html            # Printable forms
├── buyers.html           # Buyer list manager
├── direct-mail.html      # Mail templates
├── sms-email.html        # SMS/Email templates
├── cap-rate.html         # Cap Rate calculator
├── cash-on-cash.html     # Cash-on-Cash calculator
├── one-percent.html      # 1% Rule calculator
├── mortgage.html         # Mortgage calculator
├── arv.html              # ARV Estimator
├── comps.html            # Comps Estimator
├── deal-score.html       # Deal Score analyzer
├── styles.css            # Shared styles
├── manifest.json         # PWA manifest
├── vercel.json           # Vercel config
├── api/
│   └── checkout.js       # legacy checkout proxy
└── package.json          # Dependencies
```

## 📊 Monetization Strategy

### Revenue Streams

1. **One-time sales** (Primary)
   - $39 one-time payment on Gumroad
   - No subscription, no renewal, no paid tiers

2. **Affiliate Marketing**
   - Real estate tools
   - Software recommendations
   - Hardware (OBD scanners, etc.)

4. **White-Label Branding**
   - The app includes a white-label setting
   - You own the file you brand

### Customer Acquisition

1. **Product Hunt Launch** — Day 1 traffic
2. **Reddit** — r/realestate, r/RealEstateInvesting
3. **LinkedIn** — Professional network
4. **Cold Email** — Direct outreach to brokerages
5. **SEO** — Blog content (future)
6. **Referral Program** — Viral growth

### Key Metrics to Track

| Metric | Target | Current |
|--------|--------|---------|
| Signups | 100/week | |
| Conversion Rate | 5% | |
| One-time sales revenue | $1,000 | |
| NPS | >50 | |

## 📄 Legal

- [Terms of Service](./terms.html)
- [Privacy Policy](./privacy.html)

## 📞 Support

- **Email:** support@diverseindustriesinc.com
- **Twitter:** @DealIQPro
- **Website:** https://diverseindustriesinc.com

## 📝 License

© 2026 Diverse Industries Inc. All rights reserved.

---

*Built with ❤️ by Diverse Industries Inc.*
