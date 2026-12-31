// api/leads.js
// Lead capture endpoint for DealIQ Pro. Vercel serverless function.
//
// WHY THIS FILE CHANGED (lead-loss bug):
//   The original stored every lead to /tmp/leads.log. On Vercel, /tmp is
//   per-instance and EPHEMERAL -- it is wiped on every deploy, every cold
//   start, and every instance recycle. With direct Vercel CLI deploys happening
//   regularly, the lead database was being destroyed on a schedule. Anthony had
//   no durable record of who signed up except whether they happened to reply.
//
//   Durability is now layered, fail-safe (each layer is independent):
//     1. Resend Contacts API  -> structured, searchable in the Resend dashboard
//     2. Lead alert email     -> every lead is emailed to Anthony's own inbox.
//                                 The inbox IS the database: human-readable,
//                                 searchable, exportable, zero new services.
//     3. /tmp log             -> best-effort debug breadcrumb only
//   If any single layer fails the lead is still captured by the others, and the
//   welcome email to the prospect still sends.
//
// Env vars (Vercel project settings):
//   RESEND_API_KEY        re_xxx...   (already set)
//   FROM_ADDRESS          Anthony Watson <lead@send.diverseindustriesinc.com>
//   REPLY_TO              awatson@diverseindustriesinc.com
//   LEAD_ALERT_TO         awatson@diverseindustriesinc.com   (optional override)
//
// Deploy: Vercel auto-detects /api/*.js as serverless functions (no build config needed).

const https = require('https');
const fs = require('fs');
const path = require('path');

const FROM_DEFAULT = 'Anthony Watson <lead@send.diverseindustriesinc.com>';
const REPLY_TO_DEFAULT = 'awatson@diverseindustriesinc.com';

// ---------- Welcome email template (Day 0) ----------
// Using a regular string (not template literal) so ${{PRICE}} stays literal in the body.
const WELCOME_EMAIL = {
    subject: 'Your 5 AI Listing Description Prompts (here they are)',
    body:
'Hi {{first_name}},\n' +
'\n' +
'Welcome! Here\'s what you signed up for — 5 AI prompts that write real estate listings in 60 seconds:\n' +
'\n' +
'[PROMPT 1: Listing Description Generator]\n' +
'"Write a 3-bedroom 2-bath single-family listing description. Property is {{PROPERTY_ADDRESS}}. {{SQFT}} sqft. {{KEY_FEATURES}}. Tone: warm, professional. Include call-to-action at end. Use sensory details."\n' +
'\n' +
'[PROMPT 2: Just Sold Email]\n' +
'"Write a \'just sold\' email to past clients announcing {{ADDRESS}} sold for ${{PRICE}}. Keep it celebratory but humble. Mention the buyer\'s first-time status. Ask for referrals in a soft way."\n' +
'\n' +
'[PROMPT 3: Open House Follow-up]\n' +
'"Write a follow-up email to open house visitors from {{ADDRESS}}. Reference {{PROPERTY_FEATURES}}. Soft CTA for a 15-minute call. Keep under 200 words."\n' +
'\n' +
'[PROMPT 4: Listing Appointment Script]\n' +
'"Write a listing appointment script for the seller of {{ADDRESS}}. Lead with their motivation. Address the 3 common objections (price, time on market, agent choice). End with \'next steps\' close."\n' +
'\n' +
'[PROMPT 5: Market Report]\n' +
'"Write a 1-page market report for {{NEIGHBORHOOD}}. Cover median price, days on market, inventory, and a 1-sentence forecast. End with 3 ways the seller can prepare their home."\n' +
'\n' +
'Save this email — you\'ll reference these prompts for years.\n' +
'\n' +
'— Anthony Watson\n' +
'Founder, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com\n' +
'\n' +
'P.S. DealIQ Pro is a one-time $39 purchase (full CRM, 23 copy templates, a commission and a mortgage calculator) at https://dealiq.diverseindustriesinc.com/landing'
};

// ---------- Minimal Resend REST client (raw HTTPS, no npm dependency) ----------
function resendRequest(apiKey, method, apiPath, payload) {
    return new Promise((resolve, reject) => {
        const body = payload ? JSON.stringify(payload) : null;
        const req = https.request({
            hostname: 'api.resend.com',
            port: 443,
            path: apiPath,
            method: method,
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Content-Length': body ? Buffer.byteLength(body) : 0,
                'User-Agent': 'DiverseIndustries/1.0 (vercel-serverless; +https://dealiq.diverseindustriesinc.com)',
                'Accept': 'application/json',
            },
        }, (res) => {
            let data = '';
            res.on('data', (chunk) => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try { parsed = data ? JSON.parse(data) : null; } catch (e) { parsed = { raw: data }; }
                if (res.statusCode >= 200 && res.statusCode < 300) resolve(parsed);
                else {
                    const err = new Error(`Resend HTTP ${res.statusCode}: ${data.slice(0, 300)}`);
                    err.status = res.statusCode;
                    reject(err);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(10000, () => req.destroy(new Error('Resend request timeout (10s)')));
        if (body) req.write(body);
        req.end();
    });
}

function sendViaResend({ apiKey, from, to, replyTo, subject, text, tags }) {
    return resendRequest(apiKey, 'POST', '/emails', {
        from,
        to: Array.isArray(to) ? to : [to],
        reply_to: replyTo,
        subject,
        text,
        tags: tags || [{ name: 'source', value: 'lead-magnet' }],
    });
}

// ---------- Durability layer 1: Resend Contacts (best-effort) ----------
// NOTE: the Contacts API may be restricted on some Resend plans. A failure here
// is logged and ignored on purpose -- it must never block the lead path.
async function upsertContact(apiKey, { email, firstName, source }) {
    try {
        const r = await resendRequest(apiKey, 'POST', '/contacts', {
            email,
            first_name: firstName,
            unsubscribed: false,
        });
        return { ok: true, id: r && r.id };
    } catch (e) {
        // 409/422 usually means "already exists" -- not a real failure
        if (e.status === 409 || e.status === 422) return { ok: true, existing: true };
        console.warn('upsertContact failed (non-fatal):', e.message);
        return { ok: false, error: e.message };
    }
}

// ---------- Durability layer 2: lead alert to Anthony's own inbox ----------
// The inbox is the permanent record. Plain text, one email per lead, easy to
// forward into any CRM later.
function buildLeadAlert(lead) {
    const when = new Date().toISOString();
    const extras = Object.keys(lead)
        .filter((k) => !['email', 'source', 'ts', 'received_at'].includes(k))
        .map((k) => `  ${k}: ${lead[k]}`)
        .join('\n');

    return (
        'NEW DEALIQ LEAD\n' +
        '='.repeat(40) + '\n\n' +
        `Email   : ${lead.email}\n` +
        `Source  : ${lead.source}\n` +
        `Time    : ${when}\n` +
        (extras ? `\nForm data:\n${extras}\n` : '') +
        '\n' +
        '---\n' +
        'This is your durable lead record. The server-side log is ephemeral and\n' +
        'is wiped on every deploy, so this inbox is the real database.\n'
    );
}

// ---------- Durability layer 3: best-effort debug log ----------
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

    const apiKey   = process.env.RESEND_API_KEY;
    const fromAddr = process.env.FROM_ADDRESS || FROM_DEFAULT;
    const replyTo  = process.env.REPLY_TO || REPLY_TO_DEFAULT;
    const alertTo  = process.env.LEAD_ALERT_TO || REPLY_TO_DEFAULT;
    const firstName = lead.email.split('@')[0];

    // 1. Best-effort debug log (cheap, may fail, never blocks)
    const stored = storeLead(lead);

    const result = {
        ok: true,
        lead_stored: stored.stored,
        contact_saved: false,
        alerted: false,
        email_sent: false,
        resend_id: null,
        errors: [],
    };

    if (!apiKey) {
        result.errors.push('RESEND_API_KEY env var not set on Vercel');
        console.warn('No RESEND_API_KEY -- lead logged but no durable capture');
        return res.status(200).json(result);
    }

    // 2. Durable: Resend Contacts
    try {
        const c = await upsertContact(apiKey, { email: lead.email, firstName, source: lead.source });
        result.contact_saved = !!c.ok;
        if (!c.ok) result.errors.push(`contacts: ${c.error}`);
    } catch (e) {
        result.errors.push(`contacts: ${e.message}`);
    }

    // 3. Durable: alert Anthony
    try {
        await sendViaResend({
            apiKey,
            from: fromAddr,
            to: alertTo,
            replyTo,
            subject: `NEW LEAD: ${lead.email} (${lead.source})`,
            text: buildLeadAlert(lead),
            tags: [{ name: 'source', value: 'lead-alert' }],
        });
        result.alerted = true;
    } catch (e) {
        result.errors.push(`alert: ${e.message}`);
        console.error('Lead alert failed:', e);
    }

    // 4. Welcome email to the prospect
    try {
        const sendResult = await sendViaResend({
            apiKey,
            from: fromAddr,
            to: lead.email,
            replyTo,
            subject: WELCOME_EMAIL.subject,
            text: WELCOME_EMAIL.body.replace('{{first_name}}', firstName),
        });
        result.email_sent = true;
        result.resend_id = (sendResult && sendResult.id) || null;
    } catch (e) {
        result.errors.push(`welcome: ${e.message}`);
        console.error('Welcome send failed:', e);
    }

    return res.status(200).json(result);
};

function safeJSON(s) {
    try { return JSON.parse(s); } catch (e) { return {}; }
}
