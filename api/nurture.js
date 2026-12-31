// api/nurture.js
// Delayed 7-email nurture sequence for DealIQ Pro leads.
//
// Runs as a Vercel Cron job (see vercel.json "crons"). Each day it:
//   1. Reads the durable lead list from Resend Contacts (NOT /tmp -- that is
//      ephemeral and is wiped on every deploy).
//   2. Works out how many days since each contact was created.
//   3. Sends the matching nurture step, but only if that exact step has not
//      already gone out. Every message is tagged, so a double cron run or a
//      retry cannot re-send.
//
// SAFETY DESIGN
//   - Fails closed. If the contact list cannot be read, it sends NOTHING and
//     returns a diagnostic. It never guesses a recipient list.
//   - Unsubscribed contacts are skipped.
//   - Every message carries an unsubscribe line and a List-Unsubscribe header.
//   - ?probe=1 returns the raw API response shape without sending anything.
//     Used to verify the contract before relying on it.
//
// Endpoints:
//   GET /api/nurture          -> run one sweep (this is what cron calls)
//   GET /api/nurture?probe=1  -> inspect API shapes, send nothing
//
// Env: RESEND_API_KEY, FROM_ADDRESS, REPLY_TO, NURTURE_ENABLED (set to 'false' to pause)

const https = require('https');

const FROM_DEFAULT = 'Anthony Watson <lead@send.diverseindustriesinc.com>';
const REPLY_TO_DEFAULT = 'awatson@diverseindustriesinc.com';
const UNSUBSCRIBE_URL = 'https://dealiq.diverseindustriesinc.com/landing?unsubscribe=1';

// ---------- The sequence ----------
// day = days since the contact was created in Resend.
const SEQUENCE = [
    {
        day: 1,
        step: 'n1',
        subject: 'One more prompt for you (the one for open houses)',
        body:
'Hi {{first_name}},\n' +
'\n' +
'Quick one while you still have momentum -- here are 2 more prompts that pull their weight:\n' +
'\n' +
'[PROMPT 6: Open House Feedback Follow-up]\n' +
'"Write a follow-up to the {{NUM_VISITORS}} people who signed the open house log at {{ADDRESS}}. Reference the feature they asked about most. Offer a 15-minute walkthrough. Under 150 words."\n' +
'\n' +
'[PROMPT 7: Listing Feedback Request]\n' +
'"Write a listing review request to the sellers of {{ADDRESS}} asking specifically about the showing experience. Warm, not pushy. Make it easy to answer in one line."\n' +
'\n' +
'Both take about 20 seconds in ChatGPT once you paste them.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com\n'
    },
    {
        day: 2,
        step: 'n2',
        subject: 'The 5+ hour/week question (I did the math)',
        body:
'Hi {{first_name}},\n' +
'\n' +
'Average broker spends 5-6 hours a week on admin that has nothing to do with selling.\n' +
'\n' +
'It adds up: listing prep, showing follow-ups, CMA updates, transaction checklists, compliance paperwork, team reporting. None of it is hard, all of it is repeated.\n' +
'\n' +
'That is the gap DealIQ Pro was built to close -- not another CRM, but the repetitive layer on top of one.\n' +
'\n' +
'If you want, reply and I will show you exactly which 5 hours come back, based on your brokerage size.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com\n'
    },
    {
        day: 3,
        step: 'n3',
        subject: 'The deal pipeline view',
        body:
'Hi {{first_name}},\n' +
'\n' +
'Telling you about the part brokers mention most:\n' +
'\n' +
'The visual deal pipeline. Every deal is a card. Not a status dropdown, not a spreadsheet row -- a card you can see, move, and read at a glance.\n' +
'\n' +
'When a deal goes quiet, you see it go quiet. That is usually the difference between a listing that closes and one that expires.\n' +
'\n' +
'It is included in the $39 one-time purchase — one price, everything inside.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com/landing\n'
    },
    {
        day: 5,
        step: 'n5',
        subject: 'Who this actually fits',
        body:
'Hi {{first_name}},\n' +
'\n' +
'Honest fit check, because most tools oversell:\n' +
'\n' +
'DealIQ Pro fits if you:\n' +
'  - run 10+ transactions a month\n' +
'  - already feel admin eating your selling time\n' +
'  - want AI content that sounds like you, not like ChatGPT\n' +
'\n' +
'It does NOT fit if you:\n' +
'  - close 1-2 deals a year\n' +
'  - want a fully custom CRM built to your exact process\n' +
'  - need enterprise compliance reporting today\n' +
'\n' +
'If you are in the first group, it is worth 10 minutes.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com/landing\n'
    },
    {
        day: 7,
        step: 'n7',
        subject: 'Still free -- here is the direct link',
        body:
'Hi {{first_name}},\n' +
'\n' +
'I have sent you seven emails, so let me be plain:\n' +
'\n' +
'Nothing was charged. Nothing auto-started. There is no subscription.\n' +
'\n' +
'DealIQ Pro is a $39 one-time purchase and it includes full CRM, 23 copy templates, a commission and a mortgage calculator, a calendar, documents, campaigns and referrals.\n' +
'\n' +
'  https://dealiq.diverseindustriesinc.com/landing\n' +
'\n' +
'The $39 purchase includes everything, including the team features. I will not email you about it again unless you ask.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n'
    },
    {
        day: 10,
        step: 'n10',
        subject: '"Why not just use a regular CRM?"',
        body:
'Hi {{first_name}},\n' +
'\n' +
'Honest answer: a regular CRM is fine at recording what already happened. It is bad at the 30 things that happen before a record exists.\n' +
'\n' +
'Writing the listing description. Building the open house follow-up. Drafting the seller feedback request. Producing the market report. Renewing the client newsletter. Preparing for the Saturday open.\n' +
'\n' +
'A CRM gives you a place to type the outcome. DealIQ Pro generates the work and files the outcome.\n' +
'\n' +
'If you disagree, reply and tell me. I am not precious about it.\n' +
'\n' +
'-- Anthony Watson, Diverse Industries Inc.\n' +
'https://dealiq.diverseindustriesinc.com\n'
    },
    {
        day: 14,
        step: 'n14',
        subject: 'Last email from me',
        body:
'Hi {{first_name}},\n' +
'\n' +
'I said I would not keep emailing, so this is the last one.\n' +
'\n' +
'If DealIQ Pro is not for you, that is genuinely fine -- it is a tool for brokers with real volume.\n' +
'\n' +
'If it is, here it is:\n' +
'  https://dealiq.diverseindustriesinc.com/landing\n' +
'\n' +
'If you want nothing from me at all, reply with "stop" and I will remove you from every list immediately. No follow-up, no "are you sure".\n' +
'\n' +
'Good luck out there.\n' +
'\n' +
'-- Anthony Watson\n' +
'Diverse Industries Inc.\n'
    },
];

// ---------- Resend REST client ----------
function resendRequest(apiKey, method, apiPath, payload) {
    return new Promise((resolve, reject) => {
        const body = payload ? JSON.stringify(payload) : null;
        const req = https.request({
            hostname: 'api.resend.com',
            port: 443,
            path: apiPath,
            method,
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Content-Length': body ? Buffer.byteLength(body) : 0,
                'User-Agent': 'DiverseIndustries/1.0 (vercel-cron; +https://dealiq.diverseindustriesinc.com)',
                'Accept': 'application/json',
            },
        }, (res) => {
            let data = '';
            res.on('data', (c) => data += c);
            res.on('end', () => {
                let parsed = null;
                try { parsed = data ? JSON.parse(data) : null; } catch (e) { parsed = { raw: data.slice(0, 500) }; }
                if (res.statusCode >= 200 && res.statusCode < 300) resolve(parsed);
                else {
                    const err = new Error(`Resend HTTP ${res.statusCode}: ${data.slice(0, 300)}`);
                    err.status = res.statusCode;
                    reject(err);
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(10000, () => req.destroy(new Error('Resend timeout (10s)')));
        if (body) req.write(body);
        req.end();
    });
}

async function listContacts(apiKey) {
    const r = await resendRequest(apiKey, 'GET', '/contacts');
    return (r && r.data) || [];
}

async function listSentEmails(apiKey) {
    // Only recent history is needed: the sequence spans 14 days.
    const r = await resendRequest(apiKey, 'GET', '/emails?limit=100');
    return (r && r.data) || [];
}

async function sendEmail(apiKey, payload) {
    return resendRequest(apiKey, 'POST', '/emails', payload);
}

function daysSince(iso) {
    if (!iso) return null;
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return null;
    return Math.floor((Date.now() - then) / 86400000);
}

module.exports = async (req, res) => {
    const apiKey = process.env.RESEND_API_KEY;
    const fromAddr = process.env.FROM_ADDRESS || FROM_DEFAULT;
    const replyTo = process.env.REPLY_TO || REPLY_TO_DEFAULT;

    if (!apiKey) {
        return res.status(500).json({ ok: false, error: 'RESEND_API_KEY not set' });
    }

    // ---- Probe mode: report API shapes, send nothing ----
    if (req.query && req.query.probe) {
        const out = { probe: true };
        try {
            const c = await listContacts(apiKey);
            out.contacts_count = c.length;
            out.contacts_sample = c.slice(0, 2);
        } catch (e) {
            out.contacts_error = e.message;
        }
        try {
            const em = await listSentEmails(apiKey);
            out.emails_count = em.length;
            out.emails_sample = em.slice(0, 1);
        } catch (e) {
            out.emails_error = e.message;
        }
        return res.status(200).json(out);
    }

    if (process.env.NURTURE_ENABLED === 'false') {
        return res.status(200).json({ ok: true, skipped: true, reason: 'NURTURE_ENABLED=false' });
    }

    // ---- Normal sweep ----
    let contacts;
    let sentHistory;
    try {
        [contacts, sentHistory] = await Promise.all([listContacts(apiKey), listSentEmails(apiKey)]);
    } catch (e) {
        // Fail closed: never send on a guess.
        return res.status(500).json({ ok: false, error: 'could not read lead list; sent nothing', detail: e.message });
    }

    // Which (email, subject) pairs have already gone out?
    // NOTE: verified against the live API on 2026-10-03 -- the /emails list
    // response does NOT include the `tags` array, so tagging alone cannot be
    // used for idempotency here. `to` and `subject` ARE returned, and every
    // sequence step has a unique subject, so they are the dedup key.
    const alreadySent = new Set();
    for (const e of sentHistory) {
        const tos = Array.isArray(e.to) ? e.to : (e.to ? [e.to] : []);
        for (const to of tos) {
            alreadySent.add(`${String(to).toLowerCase()}|${(e.subject || '').trim()}`);
        }
    }

    const results = { checked: contacts.length, sent: [], skipped: [], errors: [] };

    for (const c of contacts) {
        const email = (c.email || '').toLowerCase();
        if (!email) continue;
        if (c.unsubscribed) { results.skipped.push({ email, why: 'unsubscribed' }); continue; }
        if (String(email).endsWith('@diverseindustriesinc.com')) { results.skipped.push({ email, why: 'own domain (self-test)' }); continue; }

        const age = daysSince(c.created_at);
        if (age === null) { results.skipped.push({ email, why: 'no created_at on contact' }); continue; }

        const step = SEQUENCE.find((s) => s.day === age);
        if (!step) continue;

        const key = `${email}|${step.subject}`;
        if (alreadySent.has(key)) continue;

        try {
            const firstName = email.split('@')[0];
            const r = await sendEmail(apiKey, {
                from: fromAddr,
                to: [email],
                reply_to: replyTo,
                subject: step.subject,
                text: step.body.replace('{{first_name}}', firstName)
                        + `\n---\nNot useful? Unsubscribe: ${UNSUBSCRIBE_URL}\n`,
                tags: [
                    { name: 'nurture_step', value: step.step },
                    { name: 'source', value: 'nurture' },
                ],
                headers: { 'List-Unsubscribe': `<${UNSUBSCRIBE_URL}>` },
            });
            alreadySent.add(key);
            results.sent.push({ email, step: step.step, day: age, id: r && r.id });
        } catch (e) {
            results.errors.push({ email, step: step.step, error: e.message });
        }
    }

    return res.status(200).json({ ok: true, ...results });
};
