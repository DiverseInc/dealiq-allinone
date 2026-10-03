// api/leads.js
// Lead capture endpoint for DealIQ Pro. Vercel serverless function.
// Receives form submissions from landing.html and free-arv-calculator.html,
// sends the lead magnet via Resend (raw HTTPS, no npm dep), persists to api/leads.log.
//
// Env vars required (set in Vercel project settings):
//   RESEND_API_KEY        re_xxx...                              (Resend Dashboard -> API Keys)
//   FROM_ADDRESS          Anthony Watson <lead@send.diverseindustriesinc.com>  (verified sender)
//   REPLY_TO              awatson@diverseindustriesinc.com
//
// Deploy: Vercel auto-detects /api/*.js as serverless functions (no build config needed).

const https = require('https');
const fs = require('fs');
const path = require('path');

// ---------- Welcome email template (Day 0) ----------
const WELCOME_EMAIL = {
    subject: 'Your 5 AI Listing Description Prompts (here they are)',
    body: `Hi {{first_name}},

Welcome! Here's what you signed up for — 5 AI prompts that write real estate listings in 60 seconds:

[PROMPT 1: Listing Description Generator]
"Write a 3-bedroom 2-bath single-family listing description. Property is {{PROPERTY_ADDRESS}}. {{SQFT}} sqft. {{KEY_FEATURES}}. Tone: warm, professional. Include call-to-action at end. Use sensory details."

[PROMPT 2: Just Sold Email]
"Write a 'just sold' email to past clients announcing {{ADDRESS}} sold for ${{PRICE}}. Keep it celebratory but humble. Mention the buyer's first-time status. Ask for referrals in a soft way."

[PROMPT 3: Open House Follow-up]
"Write a follow-up email to open house visitors from {{ADDRESS}}. Reference {{PROPERTY_FEATURES}}. Soft CTA for a 15-minute call. Keep under 200 words."

[PROMPT 4: Listing Appointment Script]
"Write a listing appointment script for the seller of {{ADDRESS}}. Lead with their motivation. Address the 3 common objections (price, time on market, agent choice). End with 'next steps' close."

[PROMPT 5: Market Report]
"Write a 1-page market report for {{NEIGHBORHOOD}}. Cover median price, days on market, inventory, and a 1-sentence forecast. End with 3 ways the seller can prepare their home."

Save this email — you'll reference these prompts for years.

— Anthony Watson
Founder, Diverse Industries Inc.
https://dealiq.diverseindustriesinc.com

P.S. Try DealIQ Pro free (full CRM, 23 AI generators, 12 more calculators) at https://dealiq.diverseindustriesinc.com/landing`
};

// ---------- Resend via raw HTTPS ----------
function sendViaResend({ apiKey, from, to, replyTo, subject, text }) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            from,
            to: Array.isArray(to) ? to : [to],
            reply_to: replyTo,
            subject,
            text,
            tags: [{ name: 'source', value: 'lead-magnet' }],
        });
        const req = https.request({
            hostname: 'api.resend.com',
            port: 443,
            path: '/emails',
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body),
                'User-Agent': 'DiverseIndustrics/1.0 (vercel-serverless; +https://dealiq.diverseindustriesinc.com)',
                'Accept': 'application/json',
            },
        }, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    try { resolve(JSON.parse(data)); }
                    catch (e) { resolve({ raw: data }); }
                } else {
                    reject(new Error(`Resend HTTP ${res.statusCode}: ${data}`));
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(10000, () => {
            req.destroy(new Error('Resend request timeout (10s)'));
        });
        req.write(body);
        req.end();
    });
}

// ---------- Lead persistence (file-based, Vercel /tmp) ----------
const LOG_PATH = process.env.LEADS_LOG_PATH
    || (process.env.VERCEL ? '/tmp/leads.log' : path.join(__dirname, 'leads.log'));

function storeLead(lead) {
    try {
        const line = JSON.stringify({ ...lead, received_at: new Date().toISOString() }) + '\n';
        fs.appendFileSync(LOG_PATH, line, 'utf8');
        return { stored: true, path: LOG_PATH };
    } catch (e) {
        console.error('storeLead failed:', e.message);
        return { stored: false, error: e.message };
    }
}

// ---------- Handler ----------
module.exports = async (req, res) => {
    // CORS preflight
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST required' });

    // Body parsing: Vercel pre-parses JSON, but be defensive
    const body = typeof req.body === 'string' ? safeJSON(req.body) : (req.body || {});
    const { email, source, ts, ...rest } = body;

    // Validate
    if (!email || typeof email !== 'string' || !email.includes('@') || email.length > 254) {
        return res.status(400).json({ error: 'Invalid email' });
    }

    const lead = {
        email: email.trim().toLowerCase(),
        source: typeof source === 'string' ? source : 'unknown',
        ts: ts || Date.now(),
        ...rest,
    };

    // 1. Store first (so we never lose a lead, even if email fails)
    const stored = storeLead(lead);

    // 2. Send welcome email via Resend
    const apiKey = process.env.RESEND_API_KEY;
    const fromAddr = process.env.FROM_ADDRESS || 'Anthony Watson <lead@send.diverseindustriesinc.com>';
    const replyTo  = process.env.REPLY_TO || 'awatson@diverseindustriesinc.com';
    const firstName = lead.email.split('@')[0];

    let sendResult = null;
    let sendError = null;

    if (!apiKey) {
        sendError = 'RESEND_API_KEY env var not set on Vercel';
        console.warn('No RESEND_API_KEY -- lead stored but no email sent');
    } else {
        try {
            sendResult = await sendViaResend({
                apiKey,
                from: fromAddr,
                to: lead.email,
                replyTo,
                subject: WELCOME_EMAIL.subject,
                text: WELCOME_EMAIL.body.replace('{{first_name}}', firstName),
            });
        } catch (e) {
            sendError = e.message;
            console.error('Resend send failed:', e);
        }
    }

    return res.status(200).json({
        ok: true,
        lead_stored: stored.stored,
        email_sent: !!sendResult,
        resend_id: sendResult ? (sendResult.id || null) : null,
        error: sendError || stored.error || null,
    });
};

function safeJSON(s) {
    try { return JSON.parse(s); } catch (e) { return {}; }
}