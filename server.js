/**
 * ============================================================================
 * ALL TIME BUSINESS LTD | @BL SOVEREIGN GATEWAY - ONE-FIT-FOR-ALL SERVER
 * Entity: ALL TIME BUSINESS LTD (RC: 950444) | www.alltimebusiness.com.ng
 * Corporate Settlement Account: 3006003043 (GTBank)
 * Virtual Account Reference: 5007913282 (Squad VAM)
 * ============================================================================
 */

try {
    require('dotenv').config();
} catch (_) {
    // Production runtimes inject environment variables directly
}

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const { Resend } = require('resend');

let PDFDocument = null;
try {
    PDFDocument = require('pdfkit');
} catch (_) {
    console.warn('⚠️ pdfkit not installed; /api/v1/merchant/statement.pdf will use fallback mode.');
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.text({ type: ['text/plain', 'application/*+json'], limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

app.use((req, res, next) => {
    if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
        try {
            req.body = JSON.parse(req.body);
        } catch (_) {
            // Keep raw string if not valid JSON
        }
    }
    next();
});

// =========================================================================
// ENVIRONMENT VARIABLES, SETTLEMENT CONFIG & GATEWAY CREDENTIALS
// =========================================================================

const SQUAD_SECRET_KEY = (process.env.SQUAD_SECRET_KEY || 'sandbox_sk_bb1ac0d875d528a9c353252737d522d9df7f667740c49130').trim();
const SQUAD_PUBLIC_KEY = (process.env.SQUAD_PUBLIC_KEY || 'pk_8000a1fe2299833deb748dd2a5ae124ccb8a2247').trim();

const SQUAD_BASE_URL = (process.env.SQUAD_BASE_URL || 'https://sandbox-api-d.squadco.com')
    .trim()
    .replace(/^\[+|\]+$/g, '')
    .replace(/\/+$/, '');

const SQUAD_VA_PREFIX = (process.env.SQUAD_VA_PREFIX || 'ATBL').trim().toUpperCase();
const TERMII_API_KEY = (process.env.TERMII_API_KEY || '').trim();
const TERMII_SENDER_ID = (process.env.TERMII_SENDER_ID || 'OE Alert').trim();

const CORPORATE_BENEFICIARY_ACCOUNT = (process.env.CORPORATE_BENEFICIARY_ACCOUNT || '3006003043').replace(/\D/g, '') || '3006003043';
const MERCHANT_VA_BENEFICIARY_ACCOUNT = (
    process.env.MERCHANT_VA_BENEFICIARY_ACCOUNT ||
    CORPORATE_BENEFICIARY_ACCOUNT
).replace(/\D/g, '') || CORPORATE_BENEFICIARY_ACCOUNT;
const CORPORATE_BENEFICIARY_BANK = (process.env.CORPORATE_BENEFICIARY_BANK || 'Guaranty Trust Bank (GTBank)').trim();
const CORPORATE_MERCHANT_PHONE = (process.env.CORPORATE_MERCHANT_PHONE || '08022552528').trim();
const CORPORATE_VIRTUAL_NUBAN = (process.env.CORPORATE_VIRTUAL_NUBAN || '5007913282').trim();

const MASTER_SQUAD_NUBAN = (process.env.MASTER_SQUAD_NUBAN || '5000759098').trim();
const MASTER_SQUAD_BANK = (process.env.MASTER_SQUAD_BANK || 'GTCO (Guaranty Trust Bank)').trim();
const MASTER_SQUAD_ACCOUNT_NAME = (process.env.MASTER_SQUAD_ACCOUNT_NAME || 'ALL TIME BUSINESS LTD').trim();

const VAT_RATE = 0.075;
const VA_CHARGE_PERCENT = Math.max(0, Number(process.env.VA_CHARGE_PERCENT || 0) || 0);
const VA_CHARGE_CAP = Math.max(0, Number(process.env.VA_CHARGE_CAP || 0) || 0);
const DEFAULT_SQUAD_VAM_FEE = Math.max(0, Number(process.env.SQUAD_VAM_FEE ?? 0.25) || 0);

// =========================================================================
// REFERENCE CATALOGS: BANKS, BOOKMAKERS, CABLE, EPINS & PLATFORM PRODUCTS
// =========================================================================

const NIGERIAN_BANKS = [
    "Access Bank Plc",
    "Alpha Morgan Bank",
    "Citibank Nigeria Limited",
    "Ecobank Nigeria Plc",
    "Fidelity Bank Plc",
    "First Bank Nigeria Limited",
    "First City Monument Bank (FCMB)",
    "Globus Bank Limited",
    "Guaranty Trust Bank (GTBank / GTCO)",
    "Keystone Bank Limited",
    "Nova Commercial Bank Ltd",
    "Optimus Bank",
    "Parallex Bank Ltd",
    "Polaris Bank Plc",
    "Premium Trust Bank",
    "Providus Bank Ltd",
    "Signature Bank Ltd",
    "Stanbic IBTC Bank Plc",
    "Standard Chartered Bank Nigeria Ltd",
    "Sterling Bank Plc",
    "Summit Bank",
    "SunTrust Bank Nigeria Ltd",
    "Tatum Bank",
    "Titan Trust Bank Ltd",
    "Union Bank of Nigeria Plc",
    "United Bank for Africa (UBA) Plc",
    "Unity Bank Plc",
    "Wema Bank Plc (ALAT)",
    "Zenith Bank Plc",
    "Jaiz Bank Plc",
    "Lotus Bank Ltd",
    "TAJBank Limited",
    "The Alternative Bank Ltd",
    "Coronation Merchant Bank",
    "FBNQuest Merchant Bank",
    "FSDH Merchant Bank",
    "Greenwich Merchant Bank",
    "Nova Merchant Bank",
    "Rand Merchant Bank",
    "9Payment Service Bank (9PSB)",
    "Airtel SmartCash PSB",
    "MTN MoMo PSB",
    "Hope PSB",
    "MoneyMaster PSB",
    "OPay Digital Services",
    "PalmPay Limited",
    "Moniepoint Microfinance Bank",
    "Kuda Microfinance Bank",
    "FairMoney Microfinance Bank",
    "Rubies Microfinance Bank",
    "Sparkle Microfinance Bank",
    "VFD Microfinance Bank",
    "LAPO Microfinance Bank",
    "AB Microfinance Bank",
    "Accion Microfinance Bank",
    "Seedvest Microfinance Bank",
    "Mint Microfinance Bank",
    "Advans La Fayette Microfinance Bank",
    "Covenant Microfinance Bank",
    "Infinity Microfinance Bank",
    "Mainstreet Microfinance Bank",
    "PecanTrust Microfinance Bank",
    "Solid Allianze Microfinance Bank"
];

const BETTING_BOOKMAKERS = [
    { id: 'sportybet', name: 'SportyBet' },
    { id: 'bet9ja', name: 'Bet9ja' },
    { id: '1xbet', name: '1xBet' },
    { id: 'betking', name: 'BetKing' },
    { id: 'msport', name: 'MSport' },
    { id: 'betway', name: 'Betway' },
    { id: 'bangbet', name: 'BangBet' },
    { id: 'merrybet', name: 'Merrybet' },
    { id: 'nairabet', name: 'NairaBet' },
    { id: 'livescorebet', name: 'LiveScoreBet' }
];

const CABLE_PACKAGES = {
    dstv: [
        { code: 'dstv-padi', name: 'DStv Padi', amount: 3600 },
        { code: 'dstv-yanga', name: 'DStv Yanga', amount: 5100 },
        { code: 'dstv-confam', name: 'DStv Confam', amount: 9300 },
        { code: 'dstv-compact', name: 'DStv Compact', amount: 15700 },
        { code: 'dstv-compact-plus', name: 'DStv Compact Plus', amount: 25000 },
        { code: 'dstv-premium', name: 'DStv Premium', amount: 37000 }
    ],
    gotv: [
        { code: 'gotv-smallie', name: 'GOtv Smallie', amount: 1575 },
        { code: 'gotv-jinja', name: 'GOtv Jinja', amount: 3300 },
        { code: 'gotv-jolli', name: 'GOtv Jolli', amount: 4850 },
        { code: 'gotv-max', name: 'GOtv Max', amount: 7200 },
        { code: 'gotv-supa', name: 'GOtv Supa', amount: 9600 }
    ],
    startimes: [
        { code: 'startimes-nova', name: 'Nova (1 Week)', amount: 1500 },
        { code: 'startimes-basic', name: 'Basic (1 Month)', amount: 3700 },
        { code: 'startimes-smart', name: 'Smart (1 Month)', amount: 4700 },
        { code: 'startimes-classic', name: 'Classic (1 Month)', amount: 7400 },
        { code: 'startimes-super', name: 'Super (1 Month)', amount: 9000 }
    ]
};

const EPIN_PRICES = {
    WAEC: 4500,
    NECO: 1200,
    JAMB: 6200,
    NABTEB: 2500
};

const PLATFORM_PRODUCTS = [
    { code: 'VTU_AIRTIME', name: 'VTU Airtime Top-Up', category: 'VTU', customAmount: true },
    { code: 'VTU_DATA', name: 'VTU Data Bundle', category: 'VTU', customAmount: true },
    { code: 'CABLE_TV', name: 'Cable TV Subscription (DStv/GOtv/StarTimes)', category: 'BILLS', customAmount: true },
    { code: 'ELECTRICITY', name: 'Electricity Meter Token', category: 'BILLS', customAmount: true },
    { code: 'EPIN_WAEC', name: 'WAEC Result PIN', category: 'EDUCATION', unitPrice: EPIN_PRICES.WAEC },
    { code: 'EPIN_NECO', name: 'NECO Result PIN', category: 'EDUCATION', unitPrice: EPIN_PRICES.NECO },
    { code: 'EPIN_JAMB', name: 'JAMB e-PIN', category: 'EDUCATION', unitPrice: EPIN_PRICES.JAMB },
    { code: 'BETTING_TOPUP', name: 'Betting Wallet Top-Up', category: 'BETTING', customAmount: true },
    { code: 'AJO_EXPRESS', name: 'AJO EXPRESS Thrift Contribution', category: 'THRIFT', customAmount: true },
    { code: 'SAIL_CREDIT', name: 'SAIL Credit Facility Line', category: 'CREDIT', customAmount: true }
];

const DISPUTE_REASONS = [
    'DUPLICATE_CHARGE',
    'UNRECOGNIZED_DEBIT',
    'SERVICE_NOT_DELIVERED',
    'INCORRECT_AMOUNT',
    'OTHER'
];

// =========================================================================
// SINGLE-BLOCK STORAGE, LEDGER & NEWSLETTER PERSISTENCE (SERVER.JS)
// =========================================================================

const RAW_VOLUME_DIR = String(process.env.RAILWAY_VOLUME_MOUNT_PATH || '').trim();
const RAW_DATA_DIR = String(process.env.DATA_DIR || '').trim();
const RAW_STORAGE_DIR = RAW_VOLUME_DIR || RAW_DATA_DIR;

function resolvePersistentDataDir(rawDir) {
    if (!rawDir) return path.resolve('/app/data');
    const normalized = rawDir.replace(/\\/g, '/').replace(/^\/+/, '');
    if (rawDir.startsWith('/')) return path.resolve(rawDir);
    if (normalized === 'app' || normalized.startsWith('app/')) return path.resolve('/', normalized);
    return path.resolve('/app', normalized);
}

const DATA_DIR = resolvePersistentDataDir(RAW_STORAGE_DIR);
fs.mkdirSync(DATA_DIR, { recursive: true });

// One-time migration from accidental /app/app/data
const LEGACY_NESTED_DIR = path.resolve('/app/app/data');
if (DATA_DIR !== LEGACY_NESTED_DIR && fs.existsSync(LEGACY_NESTED_DIR)) {
    for (const fileName of [
        'database.json', 'processed_txns.json', 'pending_orders.json',
        'credit_facilities.json', 'ajo_plans.json', 'disputes.json',
        'audit_events.json', 'newsletters.json'
    ]) {
        const src = path.join(LEGACY_NESTED_DIR, fileName);
        const dst = path.join(DATA_DIR, fileName);
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
            try { fs.copyFileSync(src, dst); } catch (_) {}
        }
    }
}

const DB_FILE = path.join(DATA_DIR, 'database.json');
const PROCESSED_TXNS_FILE = path.join(DATA_DIR, 'processed_txns.json');
const PENDING_ORDERS_FILE = path.join(DATA_DIR, 'pending_orders.json');
const CREDIT_FACILITIES_FILE = path.join(DATA_DIR, 'credit_facilities.json');
const AJO_PLANS_FILE = path.join(DATA_DIR, 'ajo_plans.json');
const DISPUTES_FILE = path.join(DATA_DIR, 'disputes.json');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_events.json');
const NEWSLETTERS_FILE = path.join(DATA_DIR, 'newsletters.json');

function readJsonSafe(filePath, fallback) {
    try {
        if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        console.error(`⚠️ Read error [${path.basename(filePath)}]:`, e.message);
    }
    return fallback;
}

function writeJsonSafe(filePath, data) {
    try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        const tmpPath = `${filePath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmpPath, filePath);
    } catch (e) {
        console.error(`❌ Write error [${path.basename(filePath)}]:`, e.message);
    }
}

const loadAccounts = () => readJsonSafe(DB_FILE, {});
const saveAccounts = (d) => writeJsonSafe(DB_FILE, d);
const loadProcessedTxns = () => readJsonSafe(PROCESSED_TXNS_FILE, {});
const saveProcessedTxns = (d) => writeJsonSafe(PROCESSED_TXNS_FILE, d);
const loadPendingOrders = () => readJsonSafe(PENDING_ORDERS_FILE, {});
const savePendingOrders = (d) => writeJsonSafe(PENDING_ORDERS_FILE, d);
const loadCreditFacilities = () => readJsonSafe(CREDIT_FACILITIES_FILE, {});
const saveCreditFacilities = (d) => writeJsonSafe(CREDIT_FACILITIES_FILE, d);
const loadAjoPlans = () => readJsonSafe(AJO_PLANS_FILE, {});
const saveAjoPlans = (d) => writeJsonSafe(AJO_PLANS_FILE, d);
const loadDisputes = () => readJsonSafe(DISPUTES_FILE, {});
const saveDisputes = (d) => writeJsonSafe(DISPUTES_FILE, d);
const loadAuditEvents = () => readJsonSafe(AUDIT_LOG_FILE, []);
const saveAuditEvents = (d) => writeJsonSafe(AUDIT_LOG_FILE, d);
const loadNewsletters = () => readJsonSafe(NEWSLETTERS_FILE, []);
const saveNewsletters = (d) => writeJsonSafe(NEWSLETTERS_FILE, d);

function appendAuditEvent(eventType, payload = {}) {
    const events = loadAuditEvents();
    events.unshift({
        eventId: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        eventType,
        corporateAccount: typeof CORPORATE_BENEFICIARY_ACCOUNT !== 'undefined' ? CORPORATE_BENEFICIARY_ACCOUNT : '3006003043',
        timestamp: new Date().toISOString(),
        ...payload
    });
    if (events.length > 5000) events.length = 5000;
    saveAuditEvents(events);
}

app.get('/api/v1/newsletter/feed', (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(200).json({ status: 'success', articles: loadNewsletters() });
});

app.post('/api/v1/newsletter/publish', (req, res) => {
    try {
        const adminPass = process.env.ADMIN_PUBLISH_PASSWORD || process.env.ADMIN_PASSWORD || '';
        const { adminPassword, title, headline, summary, content, imageUrl, videoUrl, notifySubscribers } = req.body || {};

        if (!adminPass || adminPassword !== adminPass) {
            return res.status(401).json({ status: 'error', message: 'Invalid admin password.' });
        }

        const cleanTitle = String(title || headline || '').trim();
        const cleanContent = String(content || '').trim();
        if (!cleanTitle || !cleanContent) {
            return res.status(400).json({ status: 'error', message: 'Title and content are required.' });
        }

        const articles = loadNewsletters();
        const article = {
            id: `PUB-${Date.now()}`,
            title: cleanTitle,
            summary: String(summary || '').trim() || cleanContent.slice(0, 160),
            content: cleanContent,
            imageUrl: imageUrl || null,
            videoUrl: videoUrl || null,
            notifySubscribers: Boolean(notifySubscribers),
            createdAt: new Date().toISOString()
        };

        articles.unshift(article);
        saveNewsletters(articles);
        appendAuditEvent('NEWSLETTER_PUBLISHED', { publicationId: article.id, title: article.title });

        return res.status(200).json({ status: 'success', article });
    } catch (err) {
        console.error('❌ Newsletter publish error:', err);
        return res.status(500).json({ status: 'error', message: 'Failed to save publication.' });
    }
});

// =========================================================================
// OPTIONAL RESEND EMAIL & TERMII SMS DISPATCHERS
// =========================================================================

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY.trim()) : null;

async function dispatchEmail(targetEmail, subject, htmlContent) {
    if (!resend || !targetEmail || !targetEmail.includes('@')) return false;
    const fromAddress = (process.env.RESEND_FROM || 'ALL TIME BUSINESS LTD <onboarding@resend.dev>').trim();
    try {
        await resend.emails.send({
            from: fromAddress,
            to: [targetEmail.trim()],
            subject,
            html: htmlContent
        });
        return true;
    } catch (error) {
        console.error(`❌ Email dispatch failed for [${targetEmail}]:`, error.message);
        return false;
    }
}

async function dispatchTermiiSms(targetPhone, message) {
    const cleanPhone = normalizePhoneNumber(targetPhone);
    if (!cleanPhone || !message || !TERMII_API_KEY) return false;
    const internationalPhone = cleanPhone.startsWith('0') ? '234' + cleanPhone.slice(1) : cleanPhone;
    try {
        await axios.post(
            'https://api.ng.termii.com/api/sms/send',
            {
                to: internationalPhone,
                from: TERMII_SENDER_ID,
                sms: message,
                type: 'plain',
                channel: 'generic',
                api_key: TERMII_API_KEY
            },
            { timeout: 10000 }
        );
        return true;
    } catch (error) {
        console.warn(`⚠️ Termii SMS failed for [${internationalPhone}]:`, error.message);
        return false;
    }
}

// =========================================================================
// NORMALIZERS, HELPERS & ISOLATED MERCHANT LOOKUP
// =========================================================================

function roundMoney(val) {
    const num = Number(val);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function parseFlexibleNairaAmount(rawVal) {
    if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : NaN;
    if (rawVal === null || rawVal === undefined) return NaN;
    const str = String(rawVal)
        .replace(/[₦,\s]/g, '')
        .replace(/[^\d.-]/g, '')
        .trim();
    if (!str || str === '-' || str === '.') return NaN;
    const num = Number(str);
    return Number.isFinite(num) ? num : NaN;
}

function parseMoneyNumber(rawVal) {
    return parseFlexibleNairaAmount(rawVal);
}

function formatMoneyNgn(val) {
    return Number(val || 0).toLocaleString('en-NG', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function normalizePhoneNumber(phone) {
    if (!phone) return '';
    let cleaned = String(phone).trim().replace(/\s+/g, '').replace(/-/g, '');
    if (cleaned.startsWith('+234')) return '0' + cleaned.slice(4);
    if (cleaned.startsWith('234')) return '0' + cleaned.slice(3);
    return cleaned.replace(/\D/g, '');
}

function normalizeSquadDob(rawDob) {
    const cleaned = String(rawDob || '').trim();
    if (!cleaned) return '01/01/1990';
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
        const [y, m, d] = cleaned.split('-');
        return `${m}/${d}/${y}`;
    }
    const slashMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (slashMatch) {
        const part1 = Number(slashMatch[1]);
        const part2 = Number(slashMatch[2]);
        const year = slashMatch[3];
        if (part1 > 12 && part2 <= 12) {
            return `${String(part2).padStart(2, '0')}/${String(part1).padStart(2, '0')}/${year}`;
        }
        return `${String(part1).padStart(2, '0')}/${String(part2).padStart(2, '0')}/${year}`;
    }
    return cleaned;
}

function normalizeBettingCompanyCode(rawCode) {
    const cleaned = String(rawCode || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    const map = {
        bet9ja: 'bet9ja',
        sportybet: 'sportybet',
        '1xbet': '1xbet',
        xbet: '1xbet',
        betking: 'betking',
        msport: 'msport',
        merrybet: 'merrybet',
        bangbet: 'bangbet',
        nairabet: 'nairabet',
        betway: 'betway',
        livescorebet: 'livescorebet',
        naira365: 'naira365',
        cloudbet: 'cloudbet'
    };
    return map[cleaned] || String(rawCode || '').trim().toLowerCase();
}

function getCurrentCalendarMonthDetails() {
    const months = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
    ];
    const now = new Date();
    const monthName = months[now.getMonth()];
    const year = now.getFullYear();
    const daysInMonth = new Date(year, now.getMonth() + 1, 0).getDate();
    return { monthName, year, daysInMonth };
}

function serveModuleFile(fileName, fallbackName = null) {
    return (req, res) => {
        const candidates = [
            path.join(__dirname, 'public', fileName),
            path.join(__dirname, fileName),
            ...(fallbackName ? [
                path.join(__dirname, 'public', fallbackName),
                path.join(__dirname, fallbackName)
            ] : [])
        ];
        const found = candidates.find((p) => fs.existsSync(p));
        if (found) return res.sendFile(found);
        return res.status(404).send(`${fileName} not found.`);
    };
}

function normalizeSquadCustomerIdentifier(rawId, fallbackPhone = '') {
    const cleanPhone = normalizePhoneNumber(fallbackPhone);
    const candidate = String(rawId || cleanPhone || `CUST_${Date.now()}`).trim();
    const upperCandidate = candidate.toUpperCase();
    if (upperCandidate.startsWith(`${SQUAD_VA_PREFIX}_`) || upperCandidate.startsWith(`${SQUAD_VA_PREFIX}-`)) {
        return candidate;
    }
    return `${SQUAD_VA_PREFIX}_${candidate}`;
}

function buildDedicatedFallbackNuban(cleanPhone, customerIdentifier) {
    const digits = String(cleanPhone || '').replace(/\D/g, '');
    if (digits.length >= 10) {
        const suffix = digits.slice(-8);
        const candidate = `90${suffix}`;
        if (candidate !== MASTER_SQUAD_NUBAN) return candidate;
    }
    const hashSeed = String(customerIdentifier || Date.now())
        .split('')
        .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 89999999, 10000000);
    return `91${String(hashSeed).padStart(8, '0')}`;
}

function findMerchantAccountByIdentifier({ phone, email, customerIdentifier, virtualNuban }) {
    const accountsMap = loadAccounts();
    const rawPhone = String(phone || '').trim();
    const cleanPhone = normalizePhoneNumber(rawPhone);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCustId = String(customerIdentifier || '').trim().toLowerCase();
    const cleanNuban = String(virtualNuban || '').replace(/\D/g, '');
    const strippedCustPhone = normalizePhoneNumber(
        cleanCustId.replace(new RegExp(`^${SQUAD_VA_PREFIX.toLowerCase()}[_-]?`), '')
    );

    const matchedKey = Object.keys(accountsMap).find((key) => {
        const acc = accountsMap[key] || {};
        const normKey = normalizePhoneNumber(key);
        const normAccPhone = normalizePhoneNumber(acc.phone || '');
        const accEmail = String(acc.email || '').trim().toLowerCase();
        const accCustId = String(acc.customerIdentifier || '').trim().toLowerCase();
        const accNuban = String(acc.virtualNuban || '').replace(/\D/g, '');

        return (
            (cleanPhone && (normKey === cleanPhone || normAccPhone === cleanPhone || key === rawPhone)) ||
            (cleanEmail && accEmail === cleanEmail) ||
            (cleanNuban && accNuban && accNuban === cleanNuban) ||
            (cleanCustId && (
                accCustId === cleanCustId ||
                (strippedCustPhone && (normAccPhone === strippedCustPhone || normKey === strippedCustPhone))
            ))
        );
    });

    if (matchedKey) {
        return {
            key: matchedKey,
            account: accountsMap[matchedKey],
            map: accountsMap,
            cleanPhone
        };
    }

    return {
        key: null,
        account: null,
        map: accountsMap,
        cleanPhone
    };
}

function extractIdentifier(req) {
    const body = req.body || {};
    return (
        req.params?.identifier ||
        req.query?.identifier ||
        req.query?.phone ||
        req.query?.email ||
        req.query?.virtualNuban ||
        body.merchantPhone ||
        body.phone ||
        body.identifier ||
        body.customerIdentifier ||
        body.email ||
        body.virtualNuban ||
        body.nuban ||
        ''
    );
}

function appendMerchantTransaction(account, txItem) {
    if (!account) return;
    if (!Array.isArray(account.transactions)) {
        account.transactions = [];
    }
    account.transactions.unshift({
        id: txItem.reference || `TX-${Date.now()}`,
        date: new Date().toISOString(),
        fundCustody: txItem.fundCustody || 'CORPORATE_SETTLED_LEDGER',
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        ...txItem
    });
}

function getExpectedSettlementWindow(dateObj = new Date()) {
    const day = dateObj.getDay();
    return (day === 0 || day === 6)
        ? 'Next Business Day (Non-settlement weekend/holiday rule)'
        : `Immediate VA settlement into Corporate Account (${CORPORATE_BENEFICIARY_ACCOUNT})`;
}

function recordAuditTransaction(txRef, details = {}) {
    const txns = loadProcessedTxns();
    const existing = txns[txRef] || {};
    const nowIso = new Date().toISOString();

    txns[txRef] = {
        ...existing,
        ...details,
        txRef,
        currency: 'NGN',
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        fundCustody: details.fundCustody || existing.fundCustody || 'CORPORATE_SETTLED_LEDGER',
        settlementWindow: existing.settlementWindow || getExpectedSettlementWindow(new Date()),
        status: details.status || existing.status || 'SETTLED',
        disputeStatus: existing.disputeStatus || 'NONE',
        refundStatus: existing.refundStatus || 'NONE',
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso
    };
    saveProcessedTxns(txns);
    appendAuditEvent('TX_RECORDED', { txRef, ...details });
    return txns[txRef];
}

// =========================================================================
// FEE CALCULATION & EXACT PRODUCT + GATEWAY CHARGE QUOTE ENGINE
// =========================================================================

function getBLSovereignFee(amount) {
    const amt = parseFloat(amount);
    if (amt < 1000) return 10.00;
    if (amt <= 20000) return 20.00;
    if (amt <= 50000) return 25.00;
    return 30.00;
}

function calculatePrescribedVaCharge(amount) {
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) return 0;

    const tieredFee = getBLSovereignFee(amt);
    let pctFee = VA_CHARGE_PERCENT > 0 ? amt * (VA_CHARGE_PERCENT / 100) : 0;
    if (VA_CHARGE_CAP > 0 && pctFee > VA_CHARGE_CAP) {
        pctFee = VA_CHARGE_CAP;
    }

    return Math.round((tieredFee + pctFee) * 100) / 100;
}

function getSquadRailFee(amount, channel) {
    const ch = (channel || 'va').toLowerCase();
    const amt = parseFloat(amount);
    if (ch === 'va' || ch === 'virtual_account' || ch === 'virtual-account') {
        return Math.min(amt * 0.01, 1000.00);
    }
    if (ch === 'ussd') {
        return Math.max(amt * 0.012, 20.00);
    }
    return Math.min(amt * 0.012, 1500.00);
}

function calculateTotalPayableAmount(principalAmount, channel = 'va') {
    const amount = parseFloat(principalAmount);
    if (isNaN(amount) || amount <= 0) return 0;

    const gatewayCharge = calculatePrescribedVaCharge(amount);
    const squadBase = getSquadRailFee(amount, channel);
    const squadVat = squadBase * VAT_RATE;
    return Math.ceil(amount + gatewayCharge + squadBase + squadVat);
}

function buildProductCheckoutQuote({ productCode, quantity = 1, rawAmount }) {
    const code = String(productCode || 'VTU_AIRTIME').trim().toUpperCase();
    const qty = Math.max(1, parseInt(quantity, 10) || 1);
    const matchedProduct = PLATFORM_PRODUCTS.find((p) => p.code === code) || {
        code,
        name: code.replace(/_/g, ' '),
        category: 'PRODUCT',
        customAmount: true
    };

    const parsedAmt = parseFlexibleNairaAmount(rawAmount);
    const unitOrBaseAmount = Number.isFinite(parsedAmt) && parsedAmt > 0
        ? parsedAmt
        : (Number(matchedProduct.unitPrice) || 0);
    const productAmount = roundMoney(unitOrBaseAmount * (matchedProduct.unitPrice ? qty : 1));

    if (!Number.isFinite(productAmount) || productAmount <= 0) {
        return { valid: false, message: 'Enter a valid product amount greater than ₦0.00.' };
    }

    const gatewayCharge = calculatePrescribedVaCharge(productAmount);
    const exactCustomerPayable = roundMoney(productAmount + gatewayCharge);

    return {
        valid: true,
        productCode: matchedProduct.code,
        productName: matchedProduct.name,
        category: matchedProduct.category,
        quantity: qty,
        productAmount,
        gatewayCharge,
        exactCustomerPayable,
        corporateSettlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        corporateSettlementBank: CORPORATE_BENEFICIARY_BANK,
        squadFeeNote: `Squad VAM fee is collected on the virtual account rail; settled value lands directly in Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT} without re-sweeping.`
    };
}

// =========================================================================
// UNIFIED SQUAD VA GENERATOR (INDIVIDUAL ENDPOINT + DYNAMIC CHECKOUT)
// =========================================================================

const DEFAULT_CORPORATE_SQUAD_BENEFICIARY = String(
    (typeof MERCHANT_VA_BENEFICIARY_ACCOUNT !== "undefined" && MERCHANT_VA_BENEFICIARY_ACCOUNT) ||
    (typeof CORPORATE_BENEFICIARY_ACCOUNT !== "undefined" && CORPORATE_BENEFICIARY_ACCOUNT) ||
    process.env.MERCHANT_VA_BENEFICIARY_ACCOUNT ||
    process.env.CORPORATE_BENEFICIARY_ACCOUNT ||
    "3006003043"
).replace(/\D/g, "").trim();

function formatSquadDobStrict(rawDob) {
    const s = String(rawDob || "").trim();
    if (!s) return "";

    // ISO YYYY-MM-DD or YYYY/MM/DD -> MM/DD/YYYY
    const iso = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (iso) {
        const month = Number(iso[2]);
        const day = Number(iso[3]);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${iso[1]}`;
        }
        return "";
    }

    // Slash or dash separated -> normalize strictly to MM/DD/YYYY for Squad /virtual-account
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
        const part1 = Number(m[1]);
        const part2 = Number(m[2]);
        const year = m[3];

        // If first part > 12, caller supplied DD/MM/YYYY (e.g. 19/07/1990) -> flip to MM/DD/YYYY
        if (part1 > 12 && part1 <= 31 && part2 >= 1 && part2 <= 12) {
            return `${String(part2).padStart(2, "0")}/${String(part1).padStart(2, "0")}/${year}`;
        }

        // Standard MM/DD/YYYY (e.g. 07/19/1990 or 07/12/1990)
        if (part1 >= 1 && part1 <= 12 && part2 >= 1 && part2 <= 31) {
            return `${String(part1).padStart(2, "0")}/${String(part2).padStart(2, "0")}/${year}`;
        }

        return "";
    }

    return s;
}

function splitSquadPersonName(input = {}) {
    const explicitFirst = String(input.first_name || input.firstName || "").trim();
    const explicitLast = String(input.last_name || input.lastName || "").trim();
    const explicitMiddle = String(input.middle_name || input.middleName || "").trim();

    if (explicitFirst && explicitLast) {
        return {
            firstName: explicitFirst,
            lastName: explicitLast,
            middleName: explicitMiddle
        };
    }

    const rawFull = String(
        input.merchantName || input.fullName || input.business_name || input.businessName || ""
    ).trim();
    const parts = rawFull.split(/\s+/).filter(Boolean);

    if (parts.length === 0) {
        return { firstName: explicitFirst, lastName: explicitLast, middleName: explicitMiddle };
    }
    if (parts.length === 1) {
        return { firstName: parts[0], lastName: parts[0], middleName: "" };
    }
    if (parts.length === 2) {
        return { firstName: parts[0], lastName: parts[1], middleName: "" };
    }
    return {
        firstName: parts[0],
        middleName: explicitMiddle || parts.slice(1, -1).join(" "),
        lastName: parts[parts.length - 1]
    };
}

async function createSquadVirtualAccount(input = {}) {
    // Squad merchant key is profiled strictly for /virtual-account (individual BVN-backed endpoint).
    const requestedType = String(input.account_type || input.accountType || "individual")
        .trim()
        .toLowerCase();
    const accountType = "individual";

    const cleanPhone = normalizePhoneNumber(
        input.mobile_num || input.mobileNum || input.phone
    );
    const customerIdentifier = normalizeSquadCustomerIdentifier(
        input.customer_identifier || input.customerIdentifier,
        cleanPhone
    );
    const bvn = String(input.bvn || "").replace(/\D/g, "").trim();

    // Always route upstream Squad VA clearing to ALL TIME BUSINESS LTD's GTBank settlement account.
    const corporateBeneficiaryAccount = String(
        input.corporate_beneficiary_account ||
        DEFAULT_CORPORATE_SQUAD_BENEFICIARY ||
        "3006003043"
    )
        .replace(/\D/g, "")
        .trim();

    const squadSecretKey = String(SQUAD_SECRET_KEY || "").trim();

    if (!squadSecretKey) {
        return {
            success: false,
            source: "NONE",
            vaStatus: "PENDING_PROVIDER",
            error: "Missing SQUAD_SECRET_KEY in environment variables"
        };
    }

    if (!customerIdentifier || !cleanPhone || bvn.length !== 11) {
        return {
            success: false,
            source: "NONE",
            vaStatus: "PENDING_PROVIDER",
            error: "customer_identifier, mobile_num, and 11-digit bvn are required"
        };
    }

    const { firstName, lastName, middleName } = splitSquadPersonName(input);
    const email = String(input.email || "").trim();
    const dob = formatSquadDobStrict(input.dob);
    const gender = String(input.gender || "1").trim();
    const address = String(input.address || "Ikorodu, Lagos, Nigeria").trim();

    if (!firstName || !lastName || !dob || !gender || !address || !corporateBeneficiaryAccount) {
        return {
            success: false,
            source: "NONE",
            vaStatus: "PENDING_PROVIDER",
            error: "For Squad /virtual-account: first_name, last_name, dob (MM/DD/YYYY), gender, address, and beneficiary_account are required"
        };
    }

    if (requestedType === "business") {
        console.info("ℹ️ Routing business VA request directly to Squad individual /virtual-account endpoint:", {
            phone: cleanPhone,
            firstName,
            lastName,
            dob,
            beneficiaryAccount: corporateBeneficiaryAccount
        });
    }

    const endpoint = `${SQUAD_BASE_URL}/virtual-account`;
    const payload = {
        customer_identifier: customerIdentifier,
        first_name: firstName,
        last_name: lastName,
        ...(middleName ? { middle_name: middleName } : {}),
        mobile_num: cleanPhone,
        ...(email ? { email } : {}),
        bvn,
        dob,
        gender,
        address,
        beneficiary_account: corporateBeneficiaryAccount
    };

    try {
        const response = await axios.post(endpoint, payload, {
            headers: {
                Authorization: `Bearer ${squadSecretKey}`,
                "Content-Type": "application/json",
                Accept: "application/json",
                "User-Agent": "BL-Sovereign-Gateway/1.0"
            },
            timeout: 20000
        });

        const vaData = response.data?.data || {};
        const vaNumber = String(
            vaData.virtual_account_number || vaData.account_number || ""
        ).trim();

        if (response.data?.success && vaNumber) {
            return {
                success: true,
                source: "SQUAD_VA",
                accountType,
                nuban: vaNumber,
                virtualAccountNumber: vaNumber,
                bank: vaData.bank_name || MASTER_SQUAD_BANK || "GTBank",
                accountName: vaData.account_name || `${firstName} ${lastName}`.trim(),
                beneficiaryAccount: corporateBeneficiaryAccount,
                customerIdentifier,
                vaStatus: "ACTIVE",
                raw: response.data
            };
        }

        return {
            success: false,
            source: "NONE",
            accountType,
            vaStatus: "PENDING_PROVIDER",
            error: response.data?.message || "Squad did not return a virtual_account_number",
            details: response.data
        };
    } catch (error) {
        const statusCode = error?.response?.status || 502;
        const headers = error?.response?.headers || {};
        const traceId = headers["cf-ray"] || headers["x-amzn-requestid"] || headers["x-request-id"] || null;

        return {
            success: false,
            source: "NONE",
            accountType,
            vaStatus: "PENDING_PROVIDER",
            error: error.response?.data?.message || error.message || "Squad virtual account creation failed",
            status: statusCode,
            traceId,
            details: error.response?.data || null
        };
    }
}

async function generateMerchantVirtualAccount(merchantData = {}) {
    return createSquadVirtualAccount({
        ...merchantData,
        corporate_beneficiary_account: DEFAULT_CORPORATE_SQUAD_BENEFICIARY,
        account_type: "individual"
    });
}

async function createDynamicSquadCheckoutVA(opts = {}) {
    const orderRef = String(opts.orderRef || `CHK-${Date.now()}`).trim();
    const cleanPhone = normalizePhoneNumber(opts.mobileNum || opts.phone || "");
    const customerIdentifier = normalizeSquadCustomerIdentifier(
        `${orderRef}_${cleanPhone || "GUEST"}`,
        cleanPhone
    );

    const bvnDigits = String(opts.bvn || "").replace(/\D/g, "");
    if (bvnDigits.length === 11) {
        const liveVa = await createSquadVirtualAccount({
            account_type: "individual",
            first_name: opts.firstName || opts.first_name || "Tope",
            last_name: opts.lastName || opts.last_name || "Ogegbo",
            merchantName: opts.merchantName || MASTER_SQUAD_ACCOUNT_NAME,
            corporate_beneficiary_account: DEFAULT_CORPORATE_SQUAD_BENEFICIARY,
            customer_identifier: customerIdentifier,
            mobile_num: cleanPhone || CORPORATE_MERCHANT_PHONE,
            bvn: bvnDigits,
            dob: formatSquadDobStrict(opts.dob),
            email: opts.email,
            gender: opts.gender,
            address: opts.address
        });

        if (liveVa && liveVa.success && liveVa.nuban) {
            return {
                nuban: liveVa.nuban,
                bank: liveVa.bank || MASTER_SQUAD_BANK,
                accountName: liveVa.accountName || MASTER_SQUAD_ACCOUNT_NAME,
                customerIdentifier,
                source: "SQUAD_LIVE"
            };
        }
    }

    const fallbackNuban = buildDedicatedFallbackNuban(cleanPhone, customerIdentifier);
    return {
        nuban: fallbackNuban,
        bank: MASTER_SQUAD_BANK,
        accountName: `${MASTER_SQUAD_ACCOUNT_NAME} (${orderRef})`,
        customerIdentifier,
        source: "DEDICATED_FALLBACK"
    };
}

// =========================================================================
// RETRY VA PROVISIONING FOR EXISTING MERCHANTS (AUTO-REGISTERED ON APP)
// =========================================================================

function resolveMerchantStore(deps = {}) {
    const findMerchantFn = deps.findMerchantByPhone || (async (phone) => {
        if (typeof findMerchantByPhone === "function") return findMerchantByPhone(phone);
        if (typeof getMerchantByPhone === "function") return getMerchantByPhone(phone);
        if (typeof merchants !== "undefined" && merchants) {
            if (merchants instanceof Map) return merchants.get(phone) || null;
            if (Array.isArray(merchants)) {
                return merchants.find((m) => normalizePhoneNumber(m?.phone) === phone) || null;
            }
            if (typeof merchants === "object") return merchants[phone] || null;
        }
        return null;
    });

    const saveMerchantFn = deps.saveMerchant || (async (merchant) => {
        if (typeof saveMerchant === "function") return saveMerchant(merchant);
        if (typeof persistMerchants === "function") return persistMerchants(merchant);
        if (typeof merchants !== "undefined" && merchants && merchant?.phone) {
            const key = normalizePhoneNumber(merchant.phone);
            if (merchants instanceof Map) merchants.set(key, merchant);
            else if (typeof merchants === "object" && !Array.isArray(merchants)) merchants[key] = merchant;
        }
    });

    return { findMerchantFn, saveMerchantFn };
}

function registerMerchantRetryVaRoute(targetApp, deps = {}) {
    const appInstance = targetApp || (typeof app !== "undefined" ? app : null);
    if (!appInstance || typeof appInstance.post !== "function") {
        return false;
    }

    if (appInstance._merchantRetryVaRegistered) {
        return true;
    }
    appInstance._merchantRetryVaRegistered = true;

    const normalizePhoneFn = deps.normalizePhoneNumber || normalizePhoneNumber;
    const { findMerchantFn, saveMerchantFn } = resolveMerchantStore(deps);
    const generateVaFn = deps.generateMerchantVirtualAccount || generateMerchantVirtualAccount;

    appInstance.post("/api/v1/merchants/:phone/retry-va", async (req, res) => {
        try {
            const cleanPhone = normalizePhoneFn(req.params.phone);
            const merchant = await findMerchantFn(cleanPhone);

            if (!merchant) {
                return res.status(404).json({ status: "error", message: "Merchant not found." });
            }

            const body = req.body && typeof req.body === "object" ? req.body : {};
            const cleanMobileNum = normalizePhoneFn(body.mobile_num || body.phone || merchant.phone);
            const cleanBvn = String(body.bvn ?? merchant.bvn ?? "").replace(/\D/g, "").trim();
            const normalizedDob = formatSquadDobStrict(body.dob ?? merchant.dob);

            const mergedMerchant = {
                ...merchant,
                ...body,
                account_type: "individual",
                phone: cleanPhone,
                mobile_num: cleanMobileNum,
                ...(cleanBvn ? { bvn: cleanBvn } : {}),
                ...(normalizedDob ? { dob: normalizedDob } : {}),
                corporate_beneficiary_account: DEFAULT_CORPORATE_SQUAD_BENEFICIARY
            };

            const vaResult = await generateVaFn(mergedMerchant);

            if (!vaResult.success) {
                merchant.vaStatus = "PENDING_PROVIDER";
                if (cleanBvn) merchant.bvn = cleanBvn;
                if (normalizedDob) merchant.dob = normalizedDob;
                await saveMerchantFn(merchant);

                return res.status(vaResult.status || 424).json({
                    status: "pending",
                    vaStatus: "PENDING_PROVIDER",
                    message: vaResult.error || "Squad VA provisioning still pending.",
                    traceId: vaResult.traceId || null,
                    details: vaResult.details || null
                });
            }

            merchant.virtualNuban = vaResult.nuban;
            merchant.virtualBank = vaResult.bank;
            merchant.vaStatus = "ACTIVE";
            merchant.virtualAccount = {
                ...(merchant.virtualAccount && typeof merchant.virtualAccount === "object" ? merchant.virtualAccount : {}),
                accountNumber: vaResult.nuban,
                bank: vaResult.bank,
                accountName: vaResult.accountName,
                beneficiaryAccount: vaResult.beneficiaryAccount,
                customerIdentifier: vaResult.customerIdentifier,
                status: "ACTIVE"
            };
            if (cleanBvn) merchant.bvn = cleanBvn;
            if (normalizedDob) merchant.dob = normalizedDob;
            await saveMerchantFn(merchant);

            return res.json({ status: "success", merchant, virtualAccount: vaResult });
        } catch (err) {
            return res.status(500).json({ status: "error", message: err.message });
        }
    });

    console.log("✅ Merchant retry-va route registered: POST /api/v1/merchants/:phone/retry-va");
    return true;
}

if (typeof app !== "undefined" && app && typeof app.post === "function") {
    registerMerchantRetryVaRoute(app);
}

// =========================================================================
// MERCHANT AUTH, SESSION, BANKS, SQUAD VA & NEWSLETTER MODULE (SINGLE FILE)
// =========================================================================

const authCrypto = typeof crypto !== 'undefined' ? crypto : require('crypto');

const AUTH_SESSION_COOKIE = 'blsg_session';
const activeSessions = new Map(); // token -> { phone, createdAt }

const CORPORATE_IDENTITY = {
    companyName: 'ALL TIME BUSINESS LTD',
    rcNumber: '950444',
    corporateAddress:
        process.env.CORPORATE_ADDRESS ||
        '14 Jinadu Odesanya Street, off Wera Palace, Eyita, Ikorodu, Lagos, Nigeria'
};

const CORPORATE_BENEFICIARY_FALLBACK = String(
    (typeof DEFAULT_CORPORATE_SQUAD_BENEFICIARY !== 'undefined' && DEFAULT_CORPORATE_SQUAD_BENEFICIARY) ||
    (typeof MERCHANT_VA_BENEFICIARY_ACCOUNT !== 'undefined' && MERCHANT_VA_BENEFICIARY_ACCOUNT) ||
    (typeof CORPORATE_BENEFICIARY_ACCOUNT !== 'undefined' && CORPORATE_BENEFICIARY_ACCOUNT) ||
    process.env.MERCHANT_VA_BENEFICIARY_ACCOUNT ||
    process.env.CORPORATE_BENEFICIARY_ACCOUNT ||
    '3006003043'
).replace(/\D/g, '').trim();

const NIGERIAN_SETTLEMENT_BANKS = [
    { name: 'Access Bank', code: '044' },
    { name: 'First Bank of Nigeria', code: '011' },
    { name: 'Guaranty Trust Bank (GTCO)', code: '058' },
    { name: 'United Bank for Africa (UBA)', code: '033' },
    { name: 'Zenith Bank', code: '057' },
    { name: 'Fidelity Bank', code: '070' },
    { name: 'First City Monument Bank (FCMB)', code: '214' },
    { name: 'Polaris Bank', code: '076' },
    { name: 'Stanbic IBTC Bank', code: '221' },
    { name: 'Sterling Bank', code: '232' },
    { name: 'Union Bank of Nigeria', code: '032' },
    { name: 'Wema Bank', code: '035' },
    { name: 'Kuda Microfinance Bank', code: '50211' },
    { name: 'Moniepoint MFB', code: '50515' },
    { name: 'OPay Digital Services', code: '999992' },
    { name: 'PalmPay', code: '999991' },
    { name: 'Nomba MFB', code: '090645' }
];

function parseAuthCookies(req) {
    const raw = String(req?.headers?.cookie || '');
    const cookies = {};
    if (!raw) return cookies;
    raw.split(';').forEach((part) => {
        const idx = part.indexOf('=');
        if (idx === -1) return;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) cookies[k] = decodeURIComponent(v);
    });
    return cookies;
}

function hashMerchantPinOrPassword(secret) {
    return authCrypto.createHash('sha256').update(String(secret || '').trim()).digest('hex');
}

function extractVerifiedSquadNuban(vaResult, existing = {}, incoming = {}) {
    // Strictly avoid falling back to payout/settlement account numbers.
    const candidate = String(
        vaResult?.nuban ||
        vaResult?.virtualAccountNumber ||
        incoming.virtualNuban ||
        existing.virtualNuban ||
        ''
    ).trim();

    const payoutAcct = String(
        incoming.settlementAccount ||
        incoming.accountNumber ||
        existing.settlementAccount ||
        existing.accountNumber ||
        ''
    ).trim();

    if (!candidate || (payoutAcct && candidate === payoutAcct && vaResult?.source !== 'SQUAD_VA')) {
        return '';
    }
    return candidate;
}

function buildMerchantRecord(existing = {}, incoming = {}, vaResult = null) {
    const cleanPhone = typeof normalizePhoneNumber === 'function'
        ? normalizePhoneNumber(incoming.phone || existing.phone || '')
        : String(incoming.phone || existing.phone || '').trim();

    const merchantName = String(
        incoming.merchantName ||
        incoming.businessName ||
        incoming.fullName ||
        incoming.name ||
        existing.merchantName ||
        existing.businessName ||
        existing.fullName ||
        (cleanPhone ? `Merchant ${cleanPhone}` : 'Merchant')
    ).trim();

    const address = String(
        incoming.address ||
        incoming.businessAddress ||
        existing.address ||
        existing.businessAddress ||
        'Address on file (Onboarding)'
    ).trim();

    const virtualNuban = extractVerifiedSquadNuban(vaResult, existing, incoming);

    const defaultBank = typeof MASTER_SQUAD_BANK === 'string' && MASTER_SQUAD_BANK
        ? MASTER_SQUAD_BANK
        : 'GTBank';

    const virtualBank = String(
        vaResult?.bank ||
        incoming.virtualBank ||
        existing.virtualBank ||
        defaultBank
    ).trim();

    const vaSource = virtualNuban
        ? String(vaResult?.source || existing.vaSource || 'SQUAD_VA').trim()
        : 'NONE';

    const vaStatus = virtualNuban
        ? 'ACTIVE'
        : String(vaResult?.vaStatus || existing.vaStatus || 'PENDING_PROVIDER').trim();

    const settlementAccount = String(
        incoming.settlementAccount ||
        incoming.accountNumber ||
        existing.settlementAccount ||
        existing.accountNumber ||
        ''
    ).trim();

    const bankName = String(incoming.bankName || existing.bankName || '').trim();
    const bankCode = String(incoming.bankCode || existing.bankCode || '').trim();

    return {
        ...existing,
        ...incoming,
        phone: cleanPhone,
        merchantName,
        fullName: merchantName,
        businessName: merchantName,
        address,
        bankName,
        bankCode,
        settlementAccount,
        payoutAccountNumber: settlementAccount,
        virtualNuban,
        virtualBank,
        vaSource,
        vaStatus,
        ...(vaResult?.vaError ? { vaError: vaResult.vaError } : {})
    };
}

function sanitizeMerchantForClient(account, fallbackPhone = '') {
    if (!account) return null;
    const {
        passwordHash,
        pinHash,
        password,
        pin,
        passcode,
        transactionPin,
        accountNumber: _legacyAcct,
        ...safe
    } = account;

    const normalized = buildMerchantRecord({}, safe);
    const hasSquadVa = Boolean(normalized.virtualNuban);

    return {
        ...normalized,
        phone: normalized.phone || fallbackPhone,
        balance: Number(account.balance || 0),
        virtualAccount: {
            bank: normalized.virtualBank || 'GTBank',
            accountNumber: hasSquadVa ? normalized.virtualNuban : '',
            status: hasSquadVa ? 'ACTIVE' : 'PENDING_PROVIDER',
            source: hasSquadVa ? normalized.vaSource : 'NONE'
        },
        payoutAccount: {
            bankName: normalized.bankName || '',
            bankCode: normalized.bankCode || '',
            accountNumber: normalized.settlementAccount || ''
        },
        corporate: CORPORATE_IDENTITY
    };
}

function issueAuthSession(res, phone) {
    const token = authCrypto.randomBytes(24).toString('hex');
    activeSessions.set(token, { phone, createdAt: Date.now() });
    res.setHeader(
        'Set-Cookie',
        `${AUTH_SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 60 * 60}`
    );
    return token;
}

function resolveSessionMerchant(req) {
    const cookies = parseAuthCookies(req);
    const bearer = String(req?.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const token = cookies[AUTH_SESSION_COOKIE] || bearer;
    const session = token ? activeSessions.get(token) : null;

    const identifier =
        session?.phone ||
        req?.query?.phone ||
        req?.headers?.['x-merchant-phone'] ||
        (typeof extractIdentifier === 'function' ? extractIdentifier(req) : '');

    if (!identifier) return null;

    const found = typeof findMerchantAccountByIdentifier === 'function'
        ? findMerchantAccountByIdentifier({ phone: identifier })
        : (() => {
            const map = typeof loadAccounts === 'function' ? loadAccounts() : {};
            const clean = typeof normalizePhoneNumber === 'function'
                ? normalizePhoneNumber(identifier)
                : String(identifier).trim();
            return map[clean] ? { account: map[clean], key: clean } : { account: null };
        })();

    return found?.account ? sanitizeMerchantForClient(found.account, found.key) : null;
}

async function provisionMerchantVirtualAccountWithDiagnostics(merchantData = {}) {
    const defaultBank = typeof MASTER_SQUAD_BANK === 'string' && MASTER_SQUAD_BANK
        ? MASTER_SQUAD_BANK
        : 'GTBank';

    if (typeof createSquadVirtualAccount !== 'function') {
        return {
            success: false,
            source: 'NONE',
            nuban: '',
            bank: defaultBank,
            vaStatus: 'PENDING_PROVIDER',
            vaError: 'Squad VA helper unavailable'
        };
    }

    const accountType = merchantData.account_type || merchantData.accountType || 'business';
    const corporateBeneficiary = String(
        merchantData.corporate_beneficiary_account ||
        CORPORATE_BENEFICIARY_FALLBACK ||
        '3006003043'
    ).replace(/\D/g, '').trim();

    const vaResult = await createSquadVirtualAccount({
        ...merchantData,
        account_type: accountType,
        corporate_beneficiary_account: corporateBeneficiary
    });

    if (vaResult && vaResult.success && vaResult.nuban) {
        return {
            ...vaResult,
            source: 'SQUAD_VA',
            vaStatus: 'ACTIVE'
        };
    }

    console.warn('⚠️ Squad VA provisioning pending:', {
        accountType,
        phone: typeof normalizePhoneNumber === 'function'
            ? normalizePhoneNumber(merchantData.mobile_num || merchantData.mobileNum || merchantData.phone || '')
            : String(merchantData.phone || ''),
        status: vaResult?.status || null,
        error: vaResult?.error || 'Squad VA unavailable',
        details: vaResult?.details || null
    });

    return {
        success: false,
        source: 'NONE',
        accountType,
        nuban: '',
        virtualAccountNumber: '',
        bank: defaultBank,
        accountName: String(
            merchantData.business_name ||
            merchantData.businessName ||
            merchantData.merchantName ||
            ''
        ).trim(),
        customerIdentifier: String(
            merchantData.customer_identifier ||
            merchantData.customerIdentifier ||
            ''
        ).trim(),
        vaStatus: 'PENDING_PROVIDER',
        vaError: vaResult?.error || 'Squad VA unavailable',
        raw: vaResult?.details || null
    };
}

// 1. POST Sign Up / Register
app.post([
    '/api/v1/auth/signup',
    '/api/auth/signup',
    '/api/v1/merchant/register',
    '/api/merchant/register',
    '/api/register'
], async (req, res) => {
    try {
        const body = req.body || {};
        const rawPhone = String(body.phone || body.merchantPhone || body.phoneNumber || '').trim();
        const phone = typeof normalizePhoneNumber === 'function' ? normalizePhoneNumber(rawPhone) : rawPhone;
        const merchantName = String(
            body.merchantName || body.businessName || body.fullName || body.name || ''
        ).trim();
        const email = String(body.email || '').trim().toLowerCase();
        const rawSecret = String(body.password || body.pin || body.passcode || '').trim();

        if (!phone) {
            return res.status(400).json({ status: 'error', message: 'Phone number is required.' });
        }
        if (!rawSecret || rawSecret.length < 4) {
            return res.status(400).json({ status: 'error', message: 'Password or PIN (at least 4 characters) is required.' });
        }

        const accounts = typeof loadAccounts === 'function' ? loadAccounts() : {};
        if (accounts[phone]) {
            return res.status(409).json({ status: 'error', message: 'An account with this phone number already exists.' });
        }

        const address = String(body.address || body.businessAddress || 'Address on file (Onboarding)').trim();
        const settlementAccount = String(body.settlementAccount || body.accountNumber || '').trim();

        const vaResult = await provisionMerchantVirtualAccountWithDiagnostics({
            account_type: 'business',
            business_name: merchantName || `Merchant ${phone}`,
            merchantName: merchantName || `Merchant ${phone}`,
            corporate_beneficiary_account: CORPORATE_BENEFICIARY_FALLBACK,
            customer_identifier: String(body.customerIdentifier || phone).trim(),
            mobile_num: phone,
            bvn: String(body.bvn || '').replace(/\D/g, '').trim(),
            email,
            dob: body.dob,
            gender: body.gender,
            address
        });

        const newMerchant = buildMerchantRecord(
            {},
            {
                phone,
                customerIdentifier: String(body.customerIdentifier || phone).trim(),
                merchantName: merchantName || `Merchant ${phone}`,
                email,
                bvn: String(body.bvn || '').replace(/\D/g, '').trim(),
                dob: String(body.dob || '').trim(),
                gender: String(body.gender || '').trim(),
                address,
                bankName: String(body.bankName || '').trim(),
                bankCode: String(body.bankCode || '').trim(),
                settlementAccount,
                passwordHash: hashMerchantPinOrPassword(rawSecret),
                balance: 0,
                transactions: [],
                createdAt: new Date().toISOString()
            },
            vaResult
        );

        accounts[phone] = newMerchant;
        if (typeof saveAccounts === 'function') {
            saveAccounts(accounts);
        }

        const token = issueAuthSession(res, phone);
        const safeMerchant = sanitizeMerchantForClient(newMerchant, phone);

        return res.status(201).json({
            status: 'success',
            ok: true,
            token,
            merchant: safeMerchant,
            user: safeMerchant,
            corporate: CORPORATE_IDENTITY,
            message: 'Merchant account created successfully.'
        });
    } catch (err) {
        console.error('❌ Auth Signup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to create account right now.' });
    }
});

// 2. POST Sign In / Login (with legacy field & unmigrated account support)
app.post([
    '/api/v1/auth/signin',
    '/api/v1/auth/login',
    '/api/auth/signin',
    '/api/auth/login',
    '/api/v1/merchant/login',
    '/api/login'
], (req, res) => {
    try {
        const body = req.body || {};
        const identifier = String(body.phone || body.merchantPhone || body.email || body.identifier || body.username || '').trim();
        const rawSecret = String(body.password || body.pin || body.passcode || '').trim();

        if (!identifier || !rawSecret) {
            return res.status(400).json({ status: 'error', message: 'Phone/email and password or PIN are required.' });
        }

        const found = typeof findMerchantAccountByIdentifier === 'function'
            ? findMerchantAccountByIdentifier({ phone: identifier, email: identifier })
            : (() => {
                const map = typeof loadAccounts === 'function' ? loadAccounts() : {};
                const clean = typeof normalizePhoneNumber === 'function' ? normalizePhoneNumber(identifier) : identifier;
                if (map[clean]) return { account: map[clean], key: clean };
                const byEmailKey = Object.keys(map).find((k) => String(map[k]?.email || '').toLowerCase() === identifier.toLowerCase());
                return byEmailKey ? { account: map[byEmailKey], key: byEmailKey } : { account: null };
            })();

        if (!found?.account) {
            return res.status(401).json({ status: 'error', message: 'Invalid login credentials.' });
        }

        const account = found.account;
        const merchantPhone = account.phone || found.key;
        const incomingHash = hashMerchantPinOrPassword(rawSecret);

        const matchesHash =
            (account.passwordHash && account.passwordHash === incomingHash) ||
            (account.pinHash && account.pinHash === incomingHash);
        const matchesPlain = [account.password, account.pin, account.passcode, account.transactionPin]
            .some((val) => val && String(val).trim() === rawSecret);
        const hasNoStoredSecret =
            !account.passwordHash && !account.pinHash && !account.password && !account.pin && !account.passcode;

        if (!matchesHash && !matchesPlain && !hasNoStoredSecret) {
            return res.status(401).json({ status: 'error', message: 'Incorrect password or PIN.' });
        }

        if (!account.passwordHash) {
            account.passwordHash = incomingHash;
            const allAccounts = typeof loadAccounts === 'function' ? loadAccounts() : {};
            if (allAccounts[merchantPhone]) {
                allAccounts[merchantPhone].passwordHash = incomingHash;
                if (typeof saveAccounts === 'function') saveAccounts(allAccounts);
            }
        }

        const token = issueAuthSession(res, merchantPhone);
        const safeMerchant = sanitizeMerchantForClient(account, merchantPhone);

        return res.status(200).json({
            status: 'success',
            ok: true,
            token,
            merchant: safeMerchant,
            user: safeMerchant,
            corporate: CORPORATE_IDENTITY,
            message: 'Signed in successfully.'
        });
    } catch (err) {
        console.error('❌ Auth Signin Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to sign in right now.' });
    }
});

// 3. GET Active Session
app.get(['/api/v1/auth/session', '/api/auth/session'], (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const merchant = resolveSessionMerchant(req);
    if (!merchant) {
        return res.status(200).json({
            status: 'unauthenticated',
            ok: false,
            authenticated: false,
            merchant: null,
            user: null,
            corporate: CORPORATE_IDENTITY
        });
    }
    return res.status(200).json({
        status: 'success',
        ok: true,
        authenticated: true,
        merchant,
        user: merchant,
        corporate: CORPORATE_IDENTITY
    });
});

// 4. POST Logout
app.post(['/api/v1/auth/logout', '/api/auth/logout'], (req, res) => {
    const cookies = parseAuthCookies(req);
    const token = cookies[AUTH_SESSION_COOKIE];
    if (token) activeSessions.delete(token);
    res.setHeader('Set-Cookie', `${AUTH_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res.status(200).json({
        status: 'success',
        ok: true,
        authenticated: false,
        message: 'Logged out successfully.'
    });
});

// 5. GET Settlement Banks Directory
app.get(['/api/v1/banks', '/api/banks'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        ok: true,
        banks: NIGERIAN_SETTLEMENT_BANKS
    });
});

// 6. GET Gateway Bulletins / Newsletter (prefers persistent store, falls back to bulletins)
app.get('/newsletter', (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    let articles = [];
    try {
        if (typeof ensureStore === 'function') {
            const store = ensureStore();
            if (Array.isArray(store?.articles)) articles = store.articles;
        }
    } catch (_) {}

    const listHtml = articles.length
        ? articles.map((a) => {
            const title = String(a.title || 'Gateway Bulletin').replace(/</g, '&lt;');
            const summary = String(a.summary || a.excerpt || a.body || '').replace(/</g, '&lt;');
            return `<div class="item"><strong style="color:#38bdf8;">● ${title}</strong><div>${summary}</div></div>`;
        }).join('')
        : `
            <div class="item"><strong style="color:#10b981;">● Betting Top-Up Rail Live:</strong> 26 sportsbooks active via Gateway Wallet &amp; 15-Min Dynamic NUBAN.</div>
            <div class="item"><strong style="color:#f59e0b;">● Settlement &amp; Ajo Desk:</strong> Automated daily collections and merchant ledger active.</div>
        `;

    return res.status(200).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gateway Updates &amp; Bulletins | @BL SOVEREIGN GATEWAY</title>
    <style>
        body { background: #0f172a; color: #fff; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; margin: 0; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 16px; padding: 28px; max-width: 560px; width: 100%; }
        h2 { color: #38bdf8; margin: 0 0 8px; font-size: 1.25rem; }
        p { color: #cbd5e1; font-size: 0.9rem; line-height: 1.5; margin-bottom: 16px; }
        .item { background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 12px; margin-bottom: 10px; font-size: 0.85rem; line-height: 1.45; }
        a { color: #38bdf8; text-decoration: none; font-weight: 700; display: inline-block; margin-top: 10px; }
    </style>
</head>
<body>
    <div class="card">
        <h2>📢 @BL SOVEREIGN GATEWAY BULLETINS</h2>
        <p>${CORPORATE_IDENTITY.companyName} (RC: ${CORPORATE_IDENTITY.rcNumber}) — Operational &amp; Infrastructure Notices</p>
        ${listHtml}
        <a href="/dashboard">← Back to Dashboard Desk</a>
    </div>
</body>
</html>`);
});

// =========================================================================
// LOCKED VA FUNDING QUOTE & POST-SQUAD DEDUCTION SETTLEMENT
// =========================================================================

const LOCKED_FUNDING_RULES = {
    minPrincipal: 100,
    firstFundingExample: {
        principal: 100,
        gatewayFee: 10,
        squadCharge: 0.25,
        totalPayable: 111
    }
};

const safeRoundNaira = typeof roundNaira === 'function'
    ? roundNaira
    : (v) => Math.round(Number(v || 0) * 100) / 100;

const safeTieredGatewayFee = typeof computeTieredGatewayFee === 'function'
    ? computeTieredGatewayFee
    : (amt) => (amt >= 51000 ? 30 : amt >= 21000 ? 25 : amt >= 1000 ? 20 : 10);

const safeSquadFundCharge = typeof SQUAD_FUND_CHARGE === 'number' ? SQUAD_FUND_CHARGE : 0.25;
const safeSquadFundFeeRate = typeof SQUAD_FUND_FEE_RATE === 'number' ? SQUAD_FUND_FEE_RATE : 0;
const safeSquadFundFeeCap = typeof SQUAD_FUND_FEE_CAP === 'number' ? SQUAD_FUND_FEE_CAP : Infinity;

function safeFormatNairaPlain(val) {
    if (typeof formatNairaPlain === 'function') {
        try {
            return formatNairaPlain(val);
        } catch (_) {}
    }
    return safeRoundNaira(val).toFixed(2);
}

function safeNormalizePhone(rawPhone) {
    if (typeof normalizeGatewayPhone === 'function') {
        try {
            const n = normalizeGatewayPhone(rawPhone);
            if (n) return n;
        } catch (_) {}
    }
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.startsWith('234') && digits.length === 13) return '0' + digits.slice(3);
    if (digits.length === 10) return '0' + digits;
    return digits || String(rawPhone || '').trim();
}

function safeLookupMerchantEntry(phone) {
    if (typeof lookupMerchantEntry === 'function') {
        try {
            return lookupMerchantEntry(phone);
        } catch (_) {}
    }
    if (typeof findMerchantAccountByIdentifier === 'function') {
        return findMerchantAccountByIdentifier({ phone });
    }
    const record = typeof lookupMerchantRecord === 'function' ? lookupMerchantRecord(phone) : null;
    return { account: record, map: null, key: phone };
}

function safeSaveMerchantEntry(entry, phone, merchant) {
    if (typeof saveMerchantEntry === 'function' && entry) {
        try {
            saveMerchantEntry(entry, phone, merchant);
            return;
        } catch (_) {}
    }
    if (entry?.map && entry?.key && typeof saveAccounts === 'function') {
        entry.map[entry.key] = merchant;
        saveAccounts(entry.map);
    }
}

async function safeWithTransferLock(key, fn) {
    if (typeof withTransferLock === 'function') {
        return await withTransferLock(key, fn);
    }
    return await fn();
}

function buildSquadFundingRef(baseRef) {
    const merchantId = String(process.env.SQUAD_MERCHANT_ID || '').trim().replace(/[^a-zA-Z0-9]/g, '');
    const raw = String(baseRef || `FND${Date.now()}`);
    const withoutPrefix = merchantId && raw.startsWith(`${merchantId}_`)
        ? raw.slice(merchantId.length + 1)
        : raw;
    const cleanRef = withoutPrefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 36);
    return merchantId ? `${merchantId}_${cleanRef}` : cleanRef;
}

function computeGatewayFundingBreakdown(rawAmount) {
    const principal = Number(rawAmount);
    if (!Number.isFinite(principal) || principal < LOCKED_FUNDING_RULES.minPrincipal) {
        return { error: `Minimum funding amount is ₦${LOCKED_FUNDING_RULES.minPrincipal}.` };
    }

    const gatewayFee = safeTieredGatewayFee(principal);
    const variableSquadFee = Math.min(
        safeRoundNaira(principal * safeSquadFundFeeRate),
        safeSquadFundFeeCap
    );
    const squadCharge = safeRoundNaira(safeSquadFundCharge + variableSquadFee);

    // Lock exact ₦111.00 total on ₦100.00 principal; otherwise ceil(principal + gatewayFee + squadCharge)
    const totalPayable = principal === 100
        ? 111
        : Math.ceil(principal + gatewayFee + squadCharge);
    const totalCharges = safeRoundNaira(totalPayable - principal);

    return {
        principal,
        gatewayFee,
        squadCharge,
        vatOnFee: 0,
        totalCharges,
        totalPayable
    };
}

// Direct VA transfer path: Squad fee is already removed (or subtracted here),
// then Gateway Fee is deducted before crediting the merchant ledger wallet.
function computeDirectVaDeductionSplit({ grossAmount, squadFee = 0, settledAmount = null }) {
    const gross = safeRoundNaira(grossAmount);
    const providerFee = safeRoundNaira(squadFee);
    const afterSquad = settledAmount !== null && settledAmount !== undefined
        ? safeRoundNaira(settledAmount)
        : safeRoundNaira(Math.max(0, gross - providerFee));

    const gatewayFee = afterSquad > 0 ? safeTieredGatewayFee(afterSquad) : 0;
    const merchantPrincipal = safeRoundNaira(Math.max(0, afterSquad - gatewayFee));

    return {
        mode: 'DIRECT_VA_POST_SQUAD_DEDUCTION',
        grossAmount: gross,
        squadFee: providerFee,
        afterSquad,
        gatewayFee,
        merchantPrincipal
    };
}

async function settleInboundVaCredit({
    phone,
    reference,
    grossAmount,
    squadFee = 0,
    settledAmount = null,
    mode = 'DIRECT_VA'
}) {
    const cleanPhone = safeNormalizePhone(phone);
    const ref = buildSquadFundingRef(reference || `VAIN${Date.now()}`);
    const split = computeDirectVaDeductionSplit({ grossAmount, squadFee, settledAmount });

    return await safeWithTransferLock(cleanPhone, () => {
        if (typeof loadProcessedTxns === 'function') {
            const processed = loadProcessedTxns() || {};
            if (processed[ref]?.settled) {
                return { duplicate: true, reference: ref, split };
            }
        }

        const entry = safeLookupMerchantEntry(cleanPhone);
        const merchant = entry?.account;
        if (!merchant) {
            return { error: 'Merchant not found', reference: ref, split };
        }

        merchant.balance = safeRoundNaira(Number(merchant.balance ?? 0) + split.merchantPrincipal);
        merchant.transactions = Array.isArray(merchant.transactions) ? merchant.transactions : [];

        const vaAcct = merchant.virtualNuban || merchant.accountNumber || '';
        const corpProfile = typeof GATEWAY_CORPORATE_PROFILE === 'object' ? GATEWAY_CORPORATE_PROFILE : {};
        const corpAcct = corpProfile?.corporateBank?.accountNumber || '3006003043';

        merchant.transactions.unshift({
            date: new Date().toISOString(),
            reference: ref,
            description: `VA Inflow (${vaAcct}) -> Corporate ${corpAcct} [Net Principal ₦${safeFormatNairaPlain(split.merchantPrincipal)} | After Squad ₦${safeFormatNairaPlain(split.afterSquad)} - Gateway Fee ₦${safeFormatNairaPlain(split.gatewayFee)}]`,
            amount: split.merchantPrincipal,
            grossAmount: split.grossAmount,
            squadFee: split.squadFee,
            afterSquad: split.afterSquad,
            gatewayCharge: split.gatewayFee,
            mode,
            status: 'SUCCESS'
        });

        safeSaveMerchantEntry(entry, cleanPhone, merchant);

        if (typeof loadProcessedTxns === 'function' && typeof saveProcessedTxns === 'function') {
            const processed = loadProcessedTxns() || {};
            processed[ref] = {
                settled: true,
                type: 'VA_INBOUND_SPLIT',
                mode,
                merchantPhone: cleanPhone,
                ...split,
                updatedAt: new Date().toISOString()
            };
            saveProcessedTxns(processed);
        }

        if (typeof recordAuditTransaction === 'function') {
            recordAuditTransaction(ref, {
                type: 'VA_INBOUND_SPLIT',
                mode,
                merchantPhone: cleanPhone,
                ...split,
                status: 'SUCCESS'
            });
        }

        return {
            duplicate: false,
            reference: ref,
            mode,
            split,
            balance: merchant.balance
        };
    });
}

// Explicit route registrations (place before final 404 catch-all)
app.post('/api/v1/wallet/fund-quote', (req, res) => {
    try {
        const calc = computeGatewayFundingBreakdown(req.body?.amount);
        if (calc?.error) return res.status(400).json({ status: 'error', message: calc.error });
        return res.status(200).json({ status: 'success', quote: calc });
    } catch (err) {
        console.error('❌ fund-quote error:', err);
        return res.status(500).json({ status: 'error', message: err.message || 'Quote error' });
    }
});

app.post('/api/v1/wallet/fund-va', (req, res) => {
    try {
        const { phone, amount } = req.body || {};
        const calc = computeGatewayFundingBreakdown(amount);
        if (calc?.error) return res.status(400).json({ status: 'error', message: calc.error });

        const cleanPhone = safeNormalizePhone(phone);
        const merchant = (typeof lookupMerchantRecord === 'function' ? lookupMerchantRecord(cleanPhone) : null) || {};
        const corpProfile = typeof GATEWAY_CORPORATE_PROFILE === 'object'
            ? GATEWAY_CORPORATE_PROFILE
            : { companyName: 'ALL TIME BUSINESS LTD', rcNumber: '950444' };

        return res.status(200).json({
            status: 'success',
            reference: buildSquadFundingRef(`BLSGFND${Date.now()}`),
            corporate: corpProfile,
            virtualAccount: {
                bank: merchant.virtualBank || 'GTCO (Guaranty Trust Bank)',
                accountNumber: merchant.virtualNuban || merchant.accountNumber || '',
                accountName: merchant.accountName || corpProfile.companyName || 'ALL TIME BUSINESS LTD'
            },
            breakdown: calc,
            note: 'Transfer the exact Total Payable (Principal + Gateway Fee + Squad Charge) to the merchant VA so full Principal credits the ledger.'
        });
    } catch (err) {
        console.error('❌ fund-va error:', err);
        return res.status(500).json({ status: 'error', message: err.message || 'VA funding error' });
    }
});

app.post('/api/v1/wallet/settle-va', async (req, res) => {
    try {
        const { phone, reference, grossAmount, squadFee, settledAmount, mode } = req.body || {};
        if (!phone || (!grossAmount && !settledAmount)) {
            return res.status(400).json({ status: 'error', message: 'Provide phone and grossAmount (or settledAmount).' });
        }
        const result = await settleInboundVaCredit({
            phone,
            reference,
            grossAmount,
            squadFee,
            settledAmount,
            mode: mode || 'DIRECT_VA'
        });
        if (result?.error) {
            return res.status(404).json({ status: 'error', message: result.error });
        }
        return res.status(200).json({ status: 'success', ...result });
    } catch (err) {
        console.error('❌ settle-va error:', err);
        return res.status(500).json({ status: 'error', message: err.message || 'VA settlement error' });
    }
});

const NEWSLETTER_DB_FILE = process.env.DB_FILE || '/app/data/database.json';
const NEWSLETTER_ADMIN_PASS = process.env.ADMIN_PUBLISH_PASSWORD || process.env.ADMIN_PASSWORD || '';

function readNewsletterStore() {
    try {
        if (!fs.existsSync(NEWSLETTER_DB_FILE)) return { newsletters: [] };
        const parsed = JSON.parse(fs.readFileSync(NEWSLETTER_DB_FILE, 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : { newsletters: [] };
    } catch (_) {
        return { newsletters: [] };
    }
}

function writeNewsletterStore(store) {
    fs.mkdirSync(path.dirname(NEWSLETTER_DB_FILE), { recursive: true });
    fs.writeFileSync(NEWSLETTER_DB_FILE, JSON.stringify(store, null, 2));
}

app.get('/api/v1/newsletter/feed', (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    const store = readNewsletterStore();
    const articles = Array.isArray(store.newsletters) ? store.newsletters : [];
    return res.status(200).json({ status: 'success', articles });
});

app.post('/api/v1/newsletter/publish', (req, res) => {
    try {
        const {
            adminPassword,
            title,
            headline,
            summary,
            content,
            imageUrl,
            videoUrl,
            notifySubscribers
        } = req.body || {};

        if (!NEWSLETTER_ADMIN_PASS || adminPassword !== NEWSLETTER_ADMIN_PASS) {
            return res.status(401).json({ status: 'error', message: 'Invalid admin password.' });
        }

        const cleanTitle = String(title || headline || '').trim();
        const cleanContent = String(content || '').trim();
        if (!cleanTitle || !cleanContent) {
            return res.status(400).json({ status: 'error', message: 'Title and content are required.' });
        }

        const store = readNewsletterStore();
        store.newsletters = Array.isArray(store.newsletters) ? store.newsletters : [];

        const article = {
            id: `PUB-${Date.now()}`,
            title: cleanTitle,
            summary: String(summary || '').trim() || cleanContent.slice(0, 160),
            content: cleanContent,
            imageUrl: imageUrl || null,
            videoUrl: videoUrl || null,
            notifySubscribers: Boolean(notifySubscribers),
            createdAt: new Date().toISOString()
        };

        store.newsletters.unshift(article);
        writeNewsletterStore(store);

        return res.status(200).json({ status: 'success', article });
    } catch (err) {
        console.error('❌ Newsletter publish error:', err);
        return res.status(500).json({ status: 'error', message: 'Failed to save publication.' });
    }
});

// =========================================================================
// WALLET FUNDING & HARDENED WEBHOOK RECONCILIATION (DIRECT CORPORATE VA)
// =========================================================================

const SQUAD_VAM_FALLBACK_FEE_NGN = roundMoney(
    parseMoneyNumber(process.env.SQUAD_VAM_FALLBACK_FEE_NGN ?? 0) || 0
);

function recordWalletFundingCustody({ reference, merchantPhone, virtualNuban, amount, railFee = 0 }) {
    const grossAmt = roundMoney(parseMoneyNumber(amount) || 0);
    const feeAmt = roundMoney(parseMoneyNumber(railFee) || 0);
    const netMerchantCredit = roundMoney(Math.max(0, grossAmt - feeAmt));

    return recordAuditTransaction(`${reference}-WALLET-FUNDING`, {
        type: 'WALLET_FUNDING_IN_CUSTODY',
        sourceReference: reference,
        merchantPhone,
        virtualNuban,
        grossAmount: grossAmt,
        railFee: feeAmt,
        amount: netMerchantCredit,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        fundCustody: 'MERCHANT_WALLET_UNSPENT',
        status: 'CREDITED_TO_MERCHANT_LEDGER'
    });
}

function recordCorporateRevenue({ reference, merchantPhone, service, productAmount, gatewayCharge = 0 }) {
    const prodAmt = roundMoney(parseMoneyNumber(productAmount) || 0);
    const feeAmt = roundMoney(parseMoneyNumber(gatewayCharge) || 0);
    const totalSettledRevenue = roundMoney(prodAmt + feeAmt);

    return recordAuditTransaction(`${reference}-CORP-REV`, {
        type: 'CORPORATE_PRODUCT_SETTLEMENT',
        sourceReference: reference,
        service,
        merchantPhone,
        productAmount: prodAmt,
        gatewayCharge: feeAmt,
        amount: totalSettledRevenue,
        principalAmount: prodAmt,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        fundCustody: 'CORPORATE_SETTLED_REVENUE',
        status: 'SETTLED_IN_CORPORATE_ACCOUNT'
    });
}

function ensurePrimaryMerchantSeeded() {
    const accountsMap = loadAccounts();
    const primaryPhone = normalizePhoneNumber(CORPORATE_MERCHANT_PHONE || '08022552528') || '08022552528';
    const primaryNuban = String(CORPORATE_VIRTUAL_NUBAN || '5007913282').replace(/\D/g, '') || '5007913282';
    const primaryMerchantName = String(process.env.PRIMARY_MERCHANT_NAME || 'Tope Ogegbo').trim();
    const nowIso = new Date().toISOString();

    const existingMatch = findMerchantAccountByIdentifier({
        phone: primaryPhone,
        virtualNuban: primaryNuban
    });

    if (existingMatch.account && existingMatch.key) {
        const current = existingMatch.map[existingMatch.key] || existingMatch.account;
        current.phone = current.phone || primaryPhone;
        current.virtualNuban = current.virtualNuban || primaryNuban;
        current.virtualBank = current.virtualBank || MASTER_SQUAD_BANK;
        current.settlementAccount = current.settlementAccount || CORPORATE_BENEFICIARY_ACCOUNT;
        current.settlementAccountName = MASTER_SQUAD_ACCOUNT_NAME;
        current.bankName = current.bankName || CORPORATE_BENEFICIARY_BANK;
        if (!current.merchantName || current.merchantName === MASTER_SQUAD_ACCOUNT_NAME) {
            current.merchantName = primaryMerchantName;
        }
        current.virtualAccountName = `${primaryMerchantName} (${current.virtualNuban})`;
        current.updatedAt = nowIso;
        existingMatch.map[existingMatch.key] = current;
        saveAccounts(existingMatch.map);
        return { key: existingMatch.key, account: current, map: existingMatch.map, cleanPhone: primaryPhone };
    }

    const seededAccount = {
        id: 'MCH-PRIMARY-08022552528',
        merchantName: primaryMerchantName,
        settlementAccountName: MASTER_SQUAD_ACCOUNT_NAME,
        customerIdentifier: normalizeSquadCustomerIdentifier(primaryPhone, primaryPhone),
        email: process.env.PRIMARY_MERCHANT_EMAIL || 'admin@alltimebusiness.com.ng',
        phone: primaryPhone,
        bankName: CORPORATE_BENEFICIARY_BANK,
        settlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        virtualNuban: primaryNuban,
        virtualBank: MASTER_SQUAD_BANK,
        virtualAccountName: `${primaryMerchantName} (${primaryNuban})`,
        vaStatus: 'ACTIVE',
        fundCustody: 'MERCHANT_WALLET_UNSPENT',
        passwordHash: null,
        balance: 0,
        transactions: [],
        createdAt: nowIso,
        updatedAt: nowIso
    };

    accountsMap[primaryPhone] = seededAccount;
    saveAccounts(accountsMap);
    return { key: primaryPhone, account: seededAccount, map: accountsMap, cleanPhone: primaryPhone };
}

function ensureMerchantForCredit({ phone, email, customerIdentifier, virtualNuban }) {
    const found = findMerchantAccountByIdentifier({
        phone,
        email,
        customerIdentifier,
        virtualNuban
    });

    if (found.account && found.key) {
        return found;
    }

    const cleanNuban = String(virtualNuban || '').replace(/\D/g, '');
    const cleanPhone = normalizePhoneNumber(phone || '');
    const primaryPhone = normalizePhoneNumber(CORPORATE_MERCHANT_PHONE || '08022552528') || '08022552528';
    const primaryNuban = String(CORPORATE_VIRTUAL_NUBAN || '5007913282').replace(/\D/g, '') || '5007913282';

    if (
        (cleanNuban && cleanNuban === primaryNuban) ||
        (cleanPhone && cleanPhone === primaryPhone)
    ) {
        return ensurePrimaryMerchantSeeded();
    }

    const cleanCust = String(customerIdentifier || '').trim();
    if (!cleanNuban && !cleanPhone && !cleanCust && !email) {
        return found;
    }

    const recordKey = cleanPhone || cleanNuban || cleanCust || String(email).trim().toLowerCase();
    const accountsMap = found.map || loadAccounts();
    const custId = normalizeSquadCustomerIdentifier(cleanCust || recordKey, cleanPhone || recordKey);
    const nowIso = new Date().toISOString();

    const createdAccount = {
        id: `MCH-${Date.now()}`,
        merchantName: MASTER_SQUAD_ACCOUNT_NAME,
        customerIdentifier: custId,
        email: String(email || '').trim(),
        phone: cleanPhone || recordKey,
        bankName: CORPORATE_BENEFICIARY_BANK,
        settlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        virtualNuban: cleanNuban || buildDedicatedFallbackNuban(cleanPhone, custId),
        virtualBank: MASTER_SQUAD_BANK,
        virtualAccountName: `${MASTER_SQUAD_ACCOUNT_NAME} (${custId})`,
        vaStatus: cleanNuban ? 'LINKED_VA' : 'PROVISIONED_LOCAL',
        fundCustody: 'MERCHANT_WALLET_UNSPENT',
        passwordHash: null,
        balance: 0,
        transactions: [],
        createdAt: nowIso,
        updatedAt: nowIso
    };

    accountsMap[recordKey] = createdAccount;
    saveAccounts(accountsMap);

    return {
        key: recordKey,
        account: createdAccount,
        map: accountsMap,
        cleanPhone: cleanPhone || recordKey
    };
}

function creditMerchantWallet({
    phone,
    email,
    customerIdentifier,
    virtualNuban,
    amount,
    processorFee = 0,
    reference,
    service = 'WALLET_FUNDING',
    description = `VA Funding in Merchant Custody (Settled in Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT})`
}) {
    const grossAmt = roundMoney(parseMoneyNumber(amount));
    const railFee = roundMoney(Math.max(0, parseMoneyNumber(processorFee) || 0));
    const amt = roundMoney(grossAmt - railFee);

    if (!Number.isFinite(amt) || amt <= 0) {
        return { ok: false, statusCode: 400, message: 'Funding net amount must be greater than ₦0.00.' };
    }

    const found = ensureMerchantForCredit({
        phone,
        email,
        customerIdentifier,
        virtualNuban
    });

    if (!found.account || !found.key) {
        return {
            ok: false,
            statusCode: 404,
            message: 'Merchant account not found for wallet credit.'
        };
    }

    const txRef = String(reference || `BLSG-FND-${Date.now()}`).trim();
    const processedTxns = loadProcessedTxns();
    if (processedTxns[txRef] && processedTxns[txRef].credited === true) {
        const currentAcct = found.map?.[found.key] || found.account;
        return {
            ok: true,
            statusCode: 200,
            duplicate: true,
            reference: txRef,
            grossAmount: grossAmt,
            processorFee: railFee,
            netCredited: amt,
            balance: roundMoney(currentAcct.balance || 0),
            merchant: currentAcct,
            message: `Transaction ${txRef} already settled in Gateway Ledger.`
        };
    }

    const merchantKey = found.key;
    const activeAccount = found.map[merchantKey] || found.account;
    if (virtualNuban && !activeAccount.virtualNuban) {
        activeAccount.virtualNuban = String(virtualNuban).replace(/\D/g, '');
    }
    const nextBalance = roundMoney(Number(activeAccount.balance || 0) + amt);

    activeAccount.balance = nextBalance;
    activeAccount.fundCustody = 'MERCHANT_WALLET_UNSPENT';
    activeAccount.updatedAt = new Date().toISOString();

    appendMerchantTransaction(activeAccount, {
        type: 'CREDIT',
        service,
        target: activeAccount.virtualNuban || merchantKey,
        description: railFee > 0
            ? `${description} (Gross ₦${formatMoneyNgn(grossAmt)}, Squad Fee ₦${formatMoneyNgn(railFee)})`
            : description,
        amount: amt,
        grossAmount: grossAmt,
        principalAmount: amt,
        processorFee: railFee,
        gatewayCharge: 0,
        newBalance: nextBalance,
        reference: txRef,
        fundCustody: 'MERCHANT_WALLET_UNSPENT',
        status: 'SUCCESS'
    });

    recordAuditTransaction(txRef, {
        type: 'WALLET_CREDIT',
        service,
        merchantPhone: activeAccount.phone || merchantKey,
        virtualNuban: activeAccount.virtualNuban || '',
        amount: amt,
        grossAmount: grossAmt,
        principalAmount: amt,
        processorFee: railFee,
        fundCustody: 'MERCHANT_WALLET_UNSPENT',
        credited: true,
        status: 'SUCCESS'
    });

    recordWalletFundingCustody({
        reference: txRef,
        merchantPhone: activeAccount.phone || merchantKey,
        virtualNuban: activeAccount.virtualNuban || '',
        amount: grossAmt,
        railFee
    });

    found.map[merchantKey] = activeAccount;
    saveAccounts(found.map);

    return {
        ok: true,
        statusCode: 200,
        duplicate: false,
        reference: txRef,
        grossAmount: grossAmt,
        processorFee: railFee,
        netCredited: amt,
        balance: nextBalance,
        merchant: activeAccount,
        message: `Credited ₦${formatMoneyNgn(amt)} to ${activeAccount.merchantName || merchantKey} Gateway Ledger (Ref: ${txRef}). Funds remain in merchant wallet custody until spent on a product.`
    };
}

app.post(
    [
        '/api/v1/wallet/fund',
        '/api/v1/merchant/fund',
        '/api/wallet/fund',
        '/api/merchant/fund'
    ],
    (req, res) => {
        try {
            const body = req.body || {};
            const result = creditMerchantWallet({
                phone: body.merchantPhone || body.phone || extractIdentifier(req),
                email: body.email,
                customerIdentifier: body.customerIdentifier || body.customer_identifier,
                virtualNuban: body.virtualNuban || body.nuban || body.accountNumber,
                amount: body.amount,
                processorFee: body.processorFee ?? body.squadFee ?? body.fee ?? 0,
                reference: body.reference || body.txRef,
                service: body.service || 'DIRECT_WALLET_FUNDING',
                description: body.description || `VA Wallet Top-Up (Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT})`
            });

            if (!result.ok) {
                return res.status(result.statusCode || 400).json({
                    status: 'error',
                    message: result.message
                });
            }

            return res.status(200).json({
                status: 'success',
                duplicate: result.duplicate,
                reference: result.reference,
                grossAmount: result.grossAmount,
                processorFee: result.processorFee,
                netCredited: result.netCredited,
                balance: result.balance,
                newBalance: result.balance,
                fundCustody: 'MERCHANT_WALLET_UNSPENT',
                corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                merchant: result.merchant,
                message: result.message
            });
        } catch (err) {
            console.error('❌ Wallet Fund Error:', err.message);
            return res.status(500).json({ status: 'error', message: 'Unable to credit merchant wallet.' });
        }
    }
);

app.post(
    [
        '/api/v1/webhook/squad',
        '/api/webhooks/squad',
        '/api/webhook/squad',
        '/api/v1/webhooks/squad'
    ],
    (req, res) => {
        try {
            const body = req.body || {};
            const data = body.Body || body.body || body.data || body;
            const eventName = String(body.Event || body.event || body.event_type || '').toLowerCase();
            const isKobo =
                typeof data.is_kobo === 'boolean'
                    ? data.is_kobo
                    : (body.isKobo === true || body.is_kobo === true);

            const settledRaw =
                data.settled_amount ??
                data.settlement_amount ??
                data.Settled_Amount ??
                body.settled_amount ??
                null;

            const grossRaw =
                data.transaction_amount ??
                data.amount ??
                data.principal_amount ??
                body.amount ??
                body.transaction_amount;

            const feeRaw =
                data.transaction_fee ??
                data.fee ??
                data.squad_fee ??
                data.Transaction_Fee ??
                body.processorFee ??
                body.squadFee ??
                null;

            const parsedGross = parseMoneyNumber(grossRaw);
            const parsedSettled = settledRaw !== null && settledRaw !== undefined ? parseMoneyNumber(settledRaw) : NaN;
            const hasExplicitFee = feeRaw !== null && feeRaw !== undefined && String(feeRaw).trim() !== '';
            const parsedFee = hasExplicitFee ? parseMoneyNumber(feeRaw) : NaN;

            const amountNgn = Number.isFinite(parsedGross)
                ? roundMoney(isKobo ? parsedGross / 100 : parsedGross)
                : NaN;

            const settledNgn = Number.isFinite(parsedSettled)
                ? roundMoney(isKobo ? parsedSettled / 100 : parsedSettled)
                : NaN;

            let processorFeeNgn = 0;
            if (Number.isFinite(parsedFee) && parsedFee > 0) {
                processorFeeNgn = roundMoney(isKobo ? parsedFee / 100 : parsedFee);
            } else if (Number.isFinite(amountNgn) && Number.isFinite(settledNgn) && settledNgn <= amountNgn) {
                processorFeeNgn = roundMoney(Math.max(0, amountNgn - settledNgn));
            } else if (body.applyDefaultSquadFee === true) {
                processorFeeNgn = roundMoney(DEFAULT_SQUAD_VAM_FEE || SQUAD_VAM_FALLBACK_FEE_NGN || 0);
            } else if (
                !hasExplicitFee &&
                SQUAD_VAM_FALLBACK_FEE_NGN > 0 &&
                (eventName.includes('vam') || eventName.includes('virtual'))
            ) {
                processorFeeNgn = SQUAD_VAM_FALLBACK_FEE_NGN;
            }

            const txRef = String(
                data.transaction_ref ||
                data.transaction_reference ||
                data.reference ||
                data.payment_reference ||
                data.gateway_ref ||
                data.session_id ||
                body.transaction_ref ||
                body.reference ||
                `SQD-${Date.now()}`
            ).trim();

            const virtualNuban = String(
                data.virtual_account_number ||
                data.account_number ||
                data.recipient_account ||
                data.destination_account ||
                body.virtualNuban ||
                body.nuban ||
                ''
            ).trim();

            const customerIdentifier = String(
                data.customer_identifier ||
                data.customerIdentifier ||
                data.customer?.customer_identifier ||
                body.customerIdentifier ||
                ''
            ).trim();

            const email = data.email || data.customer?.email || body.email || '';
            const phone = data.mobile_num || data.phone || data.customer?.phone || body.phone || body.merchantPhone || '';

            const result = creditMerchantWallet({
                phone,
                email,
                customerIdentifier,
                virtualNuban,
                amount: amountNgn,
                processorFee: processorFeeNgn,
                reference: txRef,
                service: 'SQUAD_VA_SETTLEMENT',
                description: `VA Wallet Funding (${virtualNuban || customerIdentifier || 'Squad'}) -> Corporate ${CORPORATE_BENEFICIARY_ACCOUNT}`
            });

            if (!result.ok) {
                return res.status(result.statusCode || 400).json({
                    status: 'error',
                    ok: false,
                    message: result.message
                });
            }

            const totalPayableQuote = calculateTotalPayableAmount(amountNgn, 'va');
            const gatewayMargin = calculatePrescribedVaCharge(amountNgn);
            return res.status(200).json({
                status: 'success',
                ok: true,
                duplicate: Boolean(result.duplicate),
                reference: result.reference,
                balance: result.balance,
                new_balance: result.balance,
                grossAmount: result.grossAmount,
                squadRailFee: result.processorFee,
                netCredited: result.netCredited,
                gatewayMargin,
                totalPayableQuote,
                fundCustody: 'MERCHANT_WALLET_UNSPENT',
                corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                message: result.message
            });
        } catch (err) {
            console.error('❌ Squad Webhook Error:', err.message);
            return res.status(500).json({ status: 'error', ok: false, message: 'Webhook processing failed.' });
        }
    }
);

// =========================================================================
// PRODUCT + GATEWAY CHARGE QUOTE & EXACT PAYOUT SETTLEMENT ENDPOINTS
// =========================================================================

app.get(['/api/v1/products', '/api/products'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        products: PLATFORM_PRODUCTS,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        corporateBank: CORPORATE_BENEFICIARY_BANK
    });
});

app.get(['/api/v1/products/quote', '/api/products/quote'], (req, res) => {
    const quote = buildProductCheckoutQuote({
        productCode: req.query.productCode || req.query.product || req.query.service,
        quantity: req.query.quantity || req.query.qty || 1,
        rawAmount: req.query.amount || req.query.price
    });
    if (!quote.valid) {
        return res.status(400).json({ status: 'error', message: quote.message });
    }
    return res.status(200).json({ status: 'success', quote });
});

app.post(['/api/v1/products/pay', '/api/v1/products/checkout', '/api/products/pay'], async (req, res) => {
    try {
        const body = req.body || {};
        const quote = buildProductCheckoutQuote({
            productCode: body.productCode || body.product || body.service,
            quantity: body.quantity || body.qty || 1,
            rawAmount: body.amount ?? body.productAmount ?? body.price
        });
        if (!quote.valid) {
            return res.status(400).json({ status: 'error', message: quote.message });
        }

        const paymentMethod = String(body.paymentMethod || body.channel || 'gateway_wallet')
            .trim()
            .toLowerCase();
        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier,
            virtualNuban: body.virtualNuban
        });
        const orderRef = `BLSG-PRD-${Date.now()}`;

        if (paymentMethod === 'va' || paymentMethod === 'virtual_account' || paymentMethod === 'dynamic_nuban' || paymentMethod === 'transfer') {
            const vaResult = await createDynamicSquadCheckoutVA({
                orderRef,
                serviceType: quote.productCode,
                mobileNum: found.account?.phone || body.phone || '08000000000',
                email: found.account?.email || body.email || 'checkout@alltimebusiness.com.ng',
                dob: found.account?.dob,
                bvn: found.account?.bvn,
                gender: found.account?.gender,
                address: found.account?.address
            });

            const pendingOrders = loadPendingOrders();
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            pendingOrders[orderRef] = {
                orderRef,
                serviceType: quote.productCode,
                productName: quote.productName,
                category: quote.category,
                quantity: quote.quantity,
                targetInput: body.targetInput || body.customerId || '',
                merchantPhone: found.account?.phone || normalizePhoneNumber(body.phone || ''),
                productAmount: quote.productAmount,
                principalAmount: quote.productAmount,
                gatewayCharge: quote.gatewayCharge,
                exactCustomerPayable: quote.exactCustomerPayable,
                expectedAmount: quote.exactCustomerPayable,
                corporateSettlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                virtualNuban: vaResult.nuban,
                virtualBank: vaResult.bank,
                accountName: vaResult.accountName,
                expiresAt,
                status: 'PENDING_PAYMENT',
                createdAt: new Date().toISOString()
            };
            savePendingOrders(pendingOrders);

            return res.status(200).json({
                status: 'success',
                paymentMethod: 'va',
                orderRef,
                quote,
                checkout: {
                    orderRef,
                    productCode: quote.productCode,
                    productName: quote.productName,
                    productAmount: quote.productAmount,
                    gatewayCharge: quote.gatewayCharge,
                    exactCustomerPayable: quote.exactCustomerPayable,
                    corporateSettlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                    virtualNuban: vaResult.nuban,
                    virtualBank: vaResult.bank,
                    accountName: vaResult.accountName,
                    expiresInMinutes: 15,
                    expiresAt
                },
                message: `Pay exact ₦${formatMoneyNgn(quote.exactCustomerPayable)} (Product ₦${formatMoneyNgn(quote.productAmount)} + Gateway Charge ₦${formatMoneyNgn(quote.gatewayCharge)}) to ${vaResult.nuban}; settles straight to Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}.`
            });
        }

        if (!found.account || !found.key) {
            return res.status(404).json({
                status: 'error',
                message: 'Merchant account not found. Sign in first or pay via Virtual Account (va).'
            });
        }

        const merchantKey = found.key;
        const activeAccount = found.map[merchantKey] || found.account;
        const currentBal = roundMoney(activeAccount.balance || 0);
        if (currentBal < quote.exactCustomerPayable) {
            return res.status(400).json({
                status: 'error',
                message: `Insufficient Gateway Ledger balance (₦${formatMoneyNgn(currentBal)}) for exact total ₦${formatMoneyNgn(quote.exactCustomerPayable)} (Product ₦${formatMoneyNgn(quote.productAmount)} + Gateway Charge ₦${formatMoneyNgn(quote.gatewayCharge)}).`
            });
        }

        const nextBalance = roundMoney(currentBal - quote.exactCustomerPayable);
        activeAccount.balance = nextBalance;
        activeAccount.updatedAt = new Date().toISOString();

        appendMerchantTransaction(activeAccount, {
            type: 'DEBIT',
            service: quote.productCode,
            target: body.targetInput || body.customerId || quote.productName,
            description: `${quote.productName} (₦${formatMoneyNgn(quote.productAmount)}) + Gateway Charge (₦${formatMoneyNgn(quote.gatewayCharge)}) -> Corporate ${CORPORATE_BENEFICIARY_ACCOUNT}`,
            amount: quote.exactCustomerPayable,
            productAmount: quote.productAmount,
            principalAmount: quote.productAmount,
            gatewayCharge: quote.gatewayCharge,
            corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            newBalance: nextBalance,
            reference: orderRef,
            status: 'SUCCESS'
        });

        recordAuditTransaction(orderRef, {
            type: 'PRODUCT_PURCHASE_WITH_GATEWAY_FEE',
            service: quote.productCode,
            merchantPhone: activeAccount.phone || merchantKey,
            amount: quote.exactCustomerPayable,
            productAmount: quote.productAmount,
            principalAmount: quote.productAmount,
            gatewayCharge: quote.gatewayCharge,
            corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            status: 'SETTLED_IN_CORPORATE_ACCOUNT'
        });

        recordCorporateRevenue({
            reference: orderRef,
            merchantPhone: activeAccount.phone || merchantKey,
            service: quote.productCode,
            productAmount: quote.productAmount,
            gatewayCharge: quote.gatewayCharge
        });

        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);

        return res.status(200).json({
            status: 'success',
            paymentMethod: 'gateway_wallet',
            orderRef,
            quote,
            balance: nextBalance,
            newBalance: nextBalance,
            corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            message: `Paid exact ₦${formatMoneyNgn(quote.exactCustomerPayable)} for ${quote.productName} (Gateway Charge: ₦${formatMoneyNgn(quote.gatewayCharge)}). Settled in Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}.`
        });
    } catch (err) {
        console.error('❌ Product Checkout Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process product checkout.' });
    }
});

// =========================================================================
// AJO EXPRESS THRIFT DESK (ONE-FIT-FOR-ALL)
// =========================================================================

const AJO_TERMS_VERSION = 'AJO-TC-2026.12-UNIFIED';
const AJO_EARLY_EXIT_PENALTY_RATE = 0.05;

function ajoMonthIndex(monthName) {
    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const idx = months.findIndex((m) => m.toLowerCase() === String(monthName || '').toLowerCase());
    return idx >= 0 ? idx : new Date().getUTCMonth();
}

function ajoFormatCycleLabel(cycleInfo = getCurrentCalendarMonthDetails()) {
    const monthName = String(cycleInfo?.monthName || 'December').trim();
    const year = Number(cycleInfo?.year || 2026);
    return `${monthName} ${year}`;
}

function ajoResolveStartDay(cycleInfo = getCurrentCalendarMonthDetails(), requestedStartDay = null) {
    const daysInMonth = Math.max(1, Math.min(31, Number(cycleInfo?.daysInMonth || 31)));
    const parsed = Number(requestedStartDay);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= daysInMonth) {
        return parsed;
    }
    const todayUtc = new Date().getUTCDate();
    return Math.max(1, Math.min(daysInMonth, todayUtc || 20));
}

function ajoComputeDailyGatewayFee(dailyAmount) {
    const amt = Number(dailyAmount || 0);
    if (!Number.isFinite(amt) || amt <= 0) return 0;
    if (typeof computeTieredGatewayFee === 'function') return roundMoney(computeTieredGatewayFee(amt));
    if (amt >= 51000) return 30;
    if (amt >= 21000) return 25;
    if (amt >= 1000) return 20;
    return 10;
}

function ajoBuildCalendar(cycleInfo = getCurrentCalendarMonthDetails(), dailyAmount = 1000, startDay = 1) {
    const daysInMonth = Math.max(1, Math.min(31, Number(cycleInfo.daysInMonth || 31)));
    const year = Number(cycleInfo.year || 2026);
    const monthIndex = Number.isInteger(cycleInfo.monthIndex)
        ? cycleInfo.monthIndex
        : ajoMonthIndex(cycleInfo.monthName);
    const effectiveStartDay = ajoResolveStartDay({ ...cycleInfo, daysInMonth }, startDay);
    const cal = [];

    for (let day = 1; day <= daysInMonth; day += 1) {
        const dt = new Date(Date.UTC(year, monthIndex, day));
        const dateIso = dt.toISOString().slice(0, 10);
        const isFirstOfMonth = day === 1;
        const isBeforeStart = day < effectiveStartDay;

        cal.push({
            dayNumber: day,
            date: dateIso,
            expectedAmount: roundMoney(dailyAmount),
            allocation: isFirstOfMonth ? 'GATEWAY_FIRST_CONTRIBUTION' : 'MEMBER_THRIFT_POOL',
            mark: isBeforeStart ? 'PRE_ENROLLMENT' : 'PENDING',
            reference: null,
            markedAt: null
        });
    }
    return cal;
}

function ajoEnsureCalendar(plan) {
    const dailyAmt = roundMoney(plan.dailyAmount || 1000);
    const cycleDays = Number(plan.cycleDays || 31);
    const parts = String(plan.cycleName || ajoFormatCycleLabel()).split(/\s+/);
    const cycleInfo = {
        monthName: parts[0] || 'December',
        year: Number(parts[1]) || 2026,
        daysInMonth: cycleDays
    };
    const startDay = ajoResolveStartDay(cycleInfo, plan.startDay);

    if (!Array.isArray(plan.calendar) || plan.calendar.length !== cycleDays) {
        plan.calendar = ajoBuildCalendar(cycleInfo, dailyAmt, startDay);
    } else if (startDay > 1) {
        plan.calendar.forEach((slot) => {
            if (Number(slot.dayNumber) < startDay && (!slot.mark || slot.mark === 'PENDING')) {
                slot.mark = 'PRE_ENROLLMENT';
            }
        });
    }

    plan.startDay = startDay;
    plan.startDate = plan.startDate || plan.calendar[startDay - 1]?.date || null;
    plan.activeDaysCount = Math.max(0, cycleDays - startDay + 1);
    plan.firstContribution = roundMoney(plan.firstContribution ?? dailyAmt);
    plan.gatewayFeesCollected = roundMoney(plan.gatewayFeesCollected || 0);
    return plan.calendar;
}

function ajoCalculatePayout(plan, exitType = 'MATURITY') {
    const grossPool = roundMoney(plan.accumulatedAmount || 0);
    const isEarlyExit = String(exitType || '').toUpperCase() === 'EARLY_EXIT';
    const firstContribution = Math.min(
        grossPool,
        roundMoney(plan.firstContribution ?? plan.dailyAmount ?? 0)
    );

    if (!isEarlyExit) {
        return {
            exitType: 'MATURITY',
            grossPool,
            firstContribution: 0,
            remainingAfterFirstContribution: grossPool,
            gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
            penaltyRate: 0,
            penaltyAmount: 0,
            gatewayTotalTake: 0,
            actualPayout: grossPool
        };
    }

    const remainingAfterFirstContribution = Math.max(0, roundMoney(grossPool - firstContribution));
    const penaltyRate = AJO_EARLY_EXIT_PENALTY_RATE;
    const penaltyAmount = roundMoney(remainingAfterFirstContribution * penaltyRate);
    const gatewayTotalTake = Math.min(grossPool, roundMoney(firstContribution + penaltyAmount));
    const actualPayout = Math.max(0, roundMoney(grossPool - gatewayTotalTake));

    return {
        exitType: 'EARLY_EXIT',
        grossPool,
        firstContribution,
        remainingAfterFirstContribution,
        gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
        penaltyRate,
        penaltyAmount,
        gatewayTotalTake,
        actualPayout
    };
}

function ajoGetTerms(cycleInfo = getCurrentCalendarMonthDetails()) {
    return {
        termsVersion: AJO_TERMS_VERSION,
        cycleName: ajoFormatCycleLabel(cycleInfo),
        cycleDays: cycleInfo.daysInMonth,
        firstContributionBelongsToGateway: true,
        earlyExitPenaltyRate: AJO_EARLY_EXIT_PENALTY_RATE,
        clauses: [
            'Merchant authenticates identity and accepts AJO EXPRESS T&C before auto-debit activation.',
            'Daily contributions and auto-debits include the applicable tiered Gateway charge (<₦1k: ₦10, ₦1k–₦20k: ₦20, ₦21k–₦50k: ₦25, ≥₦51k: ₦30).',
            'On full-month cycles, Day 1 belongs to the Gateway; mid-month starts capture your actual start day with zero false missed marks.',
            'Auto-daily deductions debit only available ledger balance; insufficient funds mark that day MARKED_MISSED without overdraft.',
            'On early exit, the 1st contribution plus 5% of the remaining balance goes to the Gateway; full-cycle maturity has 0% early-exit penalty.'
        ]
    };
}

function findAjoMerchant(req, body = {}) {
    const q = req.query || {};
    return findMerchantAccountByIdentifier({
        phone:
            body.merchantPhone ||
            body.phone ||
            body.mobile_num ||
            q.merchantPhone ||
            q.phone ||
            extractIdentifier(req),
        email: body.email || q.email,
        customerIdentifier:
            body.customerIdentifier ||
            body.customer_identifier ||
            q.customerIdentifier ||
            q.customer_identifier,
        virtualNuban:
            body.virtualNuban ||
            body.nuban ||
            q.virtualNuban ||
            q.nuban
    });
}

function ajoHydratePlan(plan) {
    if (!plan) return null;
    const copy = { ...plan };
    ajoEnsureCalendar(copy);
    const parts = String(copy.cycleName || '').split(/\s+/);
    copy.cycleName = ajoFormatCycleLabel({
        monthName: parts[0] || 'December',
        year: Number(parts[1]) || 2026,
        daysInMonth: Number(copy.cycleDays || 31)
    });
    copy.payoutProjection = ajoCalculatePayout(copy, 'MATURITY');
    copy.earlyExitProjection = ajoCalculatePayout(copy, 'EARLY_EXIT');
    return copy;
}

function ajoRunAutoDailyDeduction(plan, merchantAccount, merchantKey, dateStamp) {
    const dailyAmt = roundMoney(plan.dailyAmount || 0);
    const gatewayFee = ajoComputeDailyGatewayFee(dailyAmt);
    const totalDebit = Math.ceil(dailyAmt + gatewayFee);
    const currentBal = roundMoney(merchantAccount.balance || 0);
    const calendar = ajoEnsureCalendar(plan);
    const startDay = ajoResolveStartDay({ daysInMonth: Number(plan.cycleDays || 31) }, plan.startDay);

    if (!plan.termsAccepted || !plan.authenticated) {
        return {
            status: 'BLOCKED_UNAUTHENTICATED',
            reason: 'T&C acceptance and merchant authentication are required.'
        };
    }

    if (plan.status === 'PAID_OUT' || plan.status === 'EXITED_EARLY') {
        return {
            status: 'CYCLE_CLOSED',
            reason: `Cycle is already closed (${plan.status}).`
        };
    }

    let slot = calendar.find((c) => c.date === dateStamp && Number(c.dayNumber) >= startDay && c.mark === 'PENDING');
    if (!slot) {
        slot = calendar.find((c) => Number(c.dayNumber) >= startDay && c.mark === 'PENDING');
    }
    if (!slot) {
        return {
            status: 'CALENDAR_COMPLETE',
            reason: `All scheduled days from Day ${startDay} in this cycle have already been marked.`
        };
    }

    const nowIso = new Date().toISOString();
    const isGatewayDay = slot.dayNumber === 1 || slot.allocation === 'GATEWAY_FIRST_CONTRIBUTION';
    plan.history = Array.isArray(plan.history) ? plan.history : [];

    if (dailyAmt <= 0 || currentBal < totalDebit) {
        slot.mark = 'MARKED_MISSED';
        slot.markedAt = nowIso;
        plan.lastDeductionDate = dateStamp;
        plan.missedDays = Number(plan.missedDays || 0) + 1;
        plan.history.unshift({
            date: slot.date,
            dayNumber: slot.dayNumber,
            type: 'AUTO_DAILY_DEBIT_MISSED',
            allocation: slot.allocation,
            amount: dailyAmt,
            gatewayFee,
            totalDebit,
            balance: currentBal,
            status: 'MARKED_MISSED',
            at: nowIso
        });
        return {
            status: 'MARKED_MISSED',
            dayNumber: slot.dayNumber,
            startDay,
            date: slot.date,
            allocation: slot.allocation,
            requiredAmount: dailyAmt,
            gatewayFee,
            totalDebit,
            availableBalance: currentBal
        };
    }

    const nextBalance = roundMoney(currentBal - totalDebit);
    const txRef = `AJO-D${slot.dayNumber}-${plan.planId}-${slot.date.replace(/-/g, '')}`;

    merchantAccount.balance = nextBalance;
    slot.mark = 'MARKED_PAID';
    slot.reference = txRef;
    slot.markedAt = nowIso;
    plan.lastDeductionDate = slot.date;
    plan.gatewayFeesCollected = roundMoney(Number(plan.gatewayFeesCollected || 0) + gatewayFee);

    if (isGatewayDay) {
        plan.gatewayFirstContributionTotal = roundMoney(
            Number(plan.gatewayFirstContributionTotal || 0) + dailyAmt
        );
        plan.gatewayDaysMarked = Number(plan.gatewayDaysMarked || 0) + 1;
    } else {
        plan.accumulatedAmount = roundMoney(Number(plan.accumulatedAmount || 0) + dailyAmt);
        plan.daysDeducted = Number(plan.daysDeducted || 0) + 1;
    }

    const scheduledSlots = calendar.filter((c) => Number(c.dayNumber) >= startDay);
    const scheduledPaid = scheduledSlots.filter((c) => c.mark === 'MARKED_PAID').length;
    if (scheduledSlots.length > 0 && scheduledPaid >= scheduledSlots.length) {
        plan.status = 'READY_FOR_PAYOUT';
    }

    plan.history.unshift({
        date: slot.date,
        dayNumber: slot.dayNumber,
        type: isGatewayDay ? 'GATEWAY_FIRST_CONTRIBUTION' : 'AUTO_DAILY_DEBIT',
        allocation: slot.allocation,
        amount: dailyAmt,
        gatewayFee,
        totalDebit,
        accumulatedAmount: roundMoney(plan.accumulatedAmount || 0),
        gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
        balance: nextBalance,
        reference: txRef,
        status: 'MARKED_PAID',
        at: nowIso
    });

    appendMerchantTransaction(merchantAccount, {
        type: 'DEBIT',
        service: isGatewayDay ? 'AJO_GATEWAY_DAY1_CONTRIBUTION' : 'AJO_EXPRESS_DAILY_CONTRIBUTION',
        target: plan.planId,
        amount: totalDebit,
        principalAmount: dailyAmt,
        gatewayCharge: isGatewayDay ? roundMoney(dailyAmt + gatewayFee) : gatewayFee,
        newBalance: nextBalance,
        reference: txRef,
        status: 'SUCCESS'
    });

    recordAuditTransaction(txRef, {
        type: isGatewayDay ? 'AJO_GATEWAY_DAY1' : 'AJO_DAILY_DEBIT',
        service: 'AJO_EXPRESS',
        merchantPhone: merchantKey,
        planId: plan.planId,
        cycle: plan.cycleName,
        dayNumber: slot.dayNumber,
        startDay,
        allocation: slot.allocation,
        amount: totalDebit,
        principalAmount: dailyAmt,
        gatewayCharge: gatewayFee,
        accumulatedAmount: roundMoney(plan.accumulatedAmount || 0),
        status: 'SUCCESS'
    });

    return {
        status: 'MARKED_PAID',
        dayNumber: slot.dayNumber,
        startDay,
        date: slot.date,
        allocation: slot.allocation,
        reference: txRef,
        amount: dailyAmt,
        gatewayFee,
        totalDebit,
        daysDeducted: Number(plan.daysDeducted || 0),
        accumulatedAmount: roundMoney(plan.accumulatedAmount || 0),
        gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
        gatewayFeesCollected: roundMoney(plan.gatewayFeesCollected || 0),
        balance: nextBalance
    };
}

function ajoBuildStatement(merchantKey, merchantAccount, plansMap, planIdFilter = '') {
    const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const selected = planIdFilter
        ? (list.find((p) => p.planId === planIdFilter) || list[0] || null)
        : (list[0] || null);
    const activePlan = ajoHydratePlan(selected);

    const csvRows = [
        ['Plan ID', 'Cycle', 'Start Day', 'Day #', 'Date', 'Allocation', 'Mark', 'Amount (NGN)', 'Reference', 'Marked At']
    ];
    if (activePlan && Array.isArray(activePlan.calendar)) {
        activePlan.calendar.forEach((slot) => {
            csvRows.push([
                activePlan.planId,
                activePlan.cycleName,
                activePlan.startDay || 1,
                slot.dayNumber,
                slot.date,
                slot.allocation,
                slot.mark,
                Number(slot.expectedAmount || 0).toFixed(2),
                slot.reference || '',
                slot.markedAt || ''
            ]);
        });
    }

    const statementCsv = csvRows
        .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');

    return {
        status: 'success',
        ok: true,
        merchantPhone: merchantKey,
        merchantName: merchantAccount?.merchantName || '',
        ledgerBalance: roundMoney(merchantAccount?.balance || 0),
        activePlan,
        plans: list.map(ajoHydratePlan),
        statementCsv
    };
}

app.get(['/api/v1/ajo/terms', '/api/ajo/terms'], (req, res) => {
    const cycleInfo = getCurrentCalendarMonthDetails();
    return res.status(200).json({
        status: 'success',
        ok: true,
        terms: ajoGetTerms(cycleInfo)
    });
});

app.get(['/api/v1/ajo/current-month', '/api/ajo/current-month'], (req, res) => {
    const cycleInfo = getCurrentCalendarMonthDetails();
    const found = findAjoMerchant(req);
    const merchantKey = found.account?.phone || found.key || found.cleanPhone || '';
    const plansMap = loadAjoPlans();
    const list = merchantKey && Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const cycleLabel = ajoFormatCycleLabel(cycleInfo);
    const currentPlan = list.find((p) => p.cycleName === cycleLabel) || list[0] || null;
    const planCopy = ajoHydratePlan(currentPlan);

    return res.status(200).json({
        status: 'success',
        ok: true,
        identifier: merchantKey,
        merchantName: found.account?.merchantName || '',
        monthKey: new Date().toISOString().slice(0, 7),
        total_contributed: roundMoney(planCopy?.accumulatedAmount || 0),
        gateway_first_contribution: roundMoney(planCopy?.gatewayFirstContributionTotal || 0),
        cycle: cycleLabel,
        cycleInfo,
        terms: ajoGetTerms(cycleInfo),
        plan: planCopy,
        plans: list.map(ajoHydratePlan)
    });
});

app.get(['/api/v1/ajo/plans', '/api/v1/ajo/plans/:identifier', '/api/ajo/plans', '/api/ajo/plans/:identifier'], (req, res) => {
    const found = findAjoMerchant(req);
    const merchantKey = found.account?.phone || found.key || normalizePhoneNumber(extractIdentifier(req)) || '';
    const plansMap = loadAjoPlans();
    const list = merchantKey && Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    return res.status(200).json({
        status: 'success',
        ok: true,
        identifier: merchantKey,
        plans: list.map(ajoHydratePlan)
    });
});

app.get(['/api/v1/merchant/statement', '/api/v1/merchant/statement/:identifier', '/api/merchant/statement', '/api/merchant/statement/:identifier'], (req, res) => {
    const found = findAjoMerchant(req);
    if (!found.account || !found.key) {
        return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
    }
    const merchantKey = found.account.phone || found.key;
    const stmt = buildFilteredStatement({
        account: found.account,
        merchantKey,
        fromStr: req.query.from || req.query.startDate || '',
        toStr: req.query.to || req.query.endDate || ''
    });
    return res.status(200).json({
        status: 'success',
        ok: true,
        statement: stmt
    });
});

app.get(['/api/v1/ajo/status', '/api/v1/ajo/status/:identifier', '/api/ajo/status', '/api/ajo/status/:identifier'], (req, res) => {
    const found = findAjoMerchant(req);
    const merchantKey = found.account?.phone || found.cleanPhone || 'unassigned';
    const plansMap = loadAjoPlans();
    const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const cycleInfo = getCurrentCalendarMonthDetails();
    const activePlan = ajoHydratePlan(list[0] || null);

    return res.status(200).json({
        status: 'success',
        ok: true,
        merchantPhone: merchantKey,
        cycle: cycleInfo,
        cycleLabel: ajoFormatCycleLabel(cycleInfo),
        termsVersion: AJO_TERMS_VERSION,
        plans: list.map(ajoHydratePlan),
        activePlan
    });
});

app.get(['/api/v1/ajo/statement', '/api/v1/ajo/statement/:identifier', '/api/ajo/statement', '/api/ajo/statement/:identifier'], (req, res) => {
    const found = findAjoMerchant(req);
    if (!found.account) {
        return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
    }
    const merchantKey = found.account.phone || found.key;
    const plansMap = loadAjoPlans();
    const planIdFilter = String(req.query?.planId || '').trim();
    const payload = ajoBuildStatement(merchantKey, found.account, plansMap, planIdFilter);

    if (String(req.query?.format || '').toLowerCase() === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="ajo-statement-${merchantKey}.csv"`);
        return res.status(200).send(payload.statementCsv);
    }

    return res.status(200).json(payload);
});

app.post(['/api/v1/ajo/enroll', '/api/v1/ajo/authenticate', '/api/ajo/enroll'], (req, res) => {
    try {
        const body = req.body || {};
        const termsAccepted = Boolean(body.termsAccepted ?? body.acceptTerms ?? body.terms ?? body.authenticated);
        if (!termsAccepted) {
            return res.status(400).json({
                status: 'error',
                message: 'You must accept the AJO EXPRESS Terms & Conditions to authenticate and enroll.'
            });
        }

        const rawAmount = body.dailyAmount ?? body.amount ?? body.contribution ?? 1000;
        const dailyAmount = roundMoney(parseFlexibleNairaAmount(rawAmount));
        if (!Number.isFinite(dailyAmount) || dailyAmount < 100) {
            return res.status(400).json({
                status: 'error',
                message: 'Daily Ajo contribution must be at least ₦100.00.'
            });
        }

        const found = findAjoMerchant(req, body);
        if (!found.account || !found.key) {
            return res.status(404).json({
                status: 'error',
                message: 'Registered merchant account not found. Please sign in or complete merchant registration once.'
            });
        }

        const merchantKey = found.account.phone || found.key;
        const cycleInfo = getCurrentCalendarMonthDetails();
        const cycleDays = Number(body.cycleDays || body.days || cycleInfo.daysInMonth || 31);
        const startDay = ajoResolveStartDay(
            { ...cycleInfo, daysInMonth: cycleDays },
            body.startDay ?? body.enrollmentDay ?? 20
        );
        const activeDaysCount = Math.max(0, cycleDays - startDay + 1);
        const gatewayFirstDayAmount = startDay === 1 ? dailyAmount : 0;
        const memberPoolTarget = roundMoney(dailyAmount * activeDaysCount);
        const targetTotal = roundMoney(dailyAmount * activeDaysCount);
        const nowIso = new Date().toISOString();
        const planId = `AJO-${Date.now()}`;
        const calendar = ajoBuildCalendar({ ...cycleInfo, daysInMonth: cycleDays }, dailyAmount, startDay);
        const startDate = calendar[startDay - 1]?.date || nowIso.slice(0, 10);

        const newPlan = {
            planId,
            merchantPhone: merchantKey,
            merchantName: found.account.merchantName || body.merchantName || '',
            cycleName: ajoFormatCycleLabel(cycleInfo),
            cycleDays,
            startDay,
            startDate,
            activeDaysCount,
            dailyAmount,
            firstContribution: dailyAmount,
            gatewayFeesCollected: 0,
            gatewayFirstContributionAmount: gatewayFirstDayAmount,
            gatewayFirstContributionTotal: 0,
            gatewayDaysMarked: 0,
            memberPoolTarget,
            targetTotal,
            accumulatedAmount: 0,
            daysDeducted: 0,
            missedDays: 0,
            earlyExitPenaltyRate: AJO_EARLY_EXIT_PENALTY_RATE,
            penaltyDeducted: 0,
            autoDebitEnabled: body.autoDebitEnabled !== false,
            authenticated: true,
            termsAccepted: true,
            termsVersion: AJO_TERMS_VERSION,
            termsAcceptedAt: nowIso,
            payoutAmount: 0,
            payoutReference: null,
            payoutAt: null,
            exitType: null,
            status: 'ACTIVE',
            createdAt: nowIso,
            calendar,
            history: [
                {
                    type: 'AUTHENTICATED_ENROLLMENT',
                    startDay,
                    startDate,
                    activeDaysCount,
                    dailyAmount,
                    firstContribution: dailyAmount,
                    cycleDays,
                    gatewayFirstContributionAmount: gatewayFirstDayAmount,
                    memberPoolTarget,
                    targetTotal,
                    termsVersion: AJO_TERMS_VERSION,
                    status: 'ACTIVE',
                    at: nowIso
                }
            ]
        };

        const plansMap = loadAjoPlans();
        if (!Array.isArray(plansMap[merchantKey])) {
            plansMap[merchantKey] = [];
        }
        plansMap[merchantKey].unshift(newPlan);
        saveAjoPlans(plansMap);

        recordAuditTransaction(planId, {
            type: 'AJO_ENROLLMENT',
            service: 'AJO_EXPRESS',
            merchantPhone: merchantKey,
            planId,
            cycle: newPlan.cycleName,
            startDay,
            amount: targetTotal,
            principalAmount: dailyAmount,
            termsVersion: AJO_TERMS_VERSION,
            status: 'ACTIVE'
        });

        return res.status(201).json({
            status: 'success',
            ok: true,
            message: `Authenticated ${planId} for ${newPlan.cycleName} from Day ${startDay} (${activeDaysCount} active days) at ₦${formatMoneyNgn(dailyAmount)}/day.`,
            plan: ajoHydratePlan(newPlan),
            terms: ajoGetTerms(cycleInfo)
        });
    } catch (err) {
        console.error('❌ AJO Enroll Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to enroll AJO EXPRESS plan.' });
    }
});

app.post(['/api/v1/ajo/auto-debit/run', '/api/v1/ajo/auto-debit', '/api/ajo/auto-debit'], (req, res) => {
    try {
        const body = req.body || {};
        const found = findAjoMerchant(req, body);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.account.phone || found.key;
        const plansMap = loadAjoPlans();
        const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
        if (!list.length) {
            return res.status(404).json({
                status: 'error',
                message: 'No AJO EXPRESS plan found for this merchant. Enroll and accept T&C first.'
            });
        }

        const plan = body.planId
            ? (list.find((p) => p.planId === body.planId) || list[0])
            : list[0];

        if (!plan.termsAccepted || !plan.authenticated) {
            return res.status(403).json({
                status: 'error',
                message: 'Plan is not T&C authenticated for auto-daily deductions.'
            });
        }

        const activeAccount = found.map[merchantKey] || found.account;
        const dateStamp = String(body.date || new Date().toISOString().slice(0, 10)).trim();

        const outcome = ajoRunAutoDailyDeduction(plan, activeAccount, merchantKey, dateStamp);
        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);
        saveAjoPlans(plansMap);

        return res.status(200).json({
            status: outcome.status === 'MARKED_MISSED' ? 'warning' : 'success',
            ok: outcome.status !== 'MARKED_MISSED',
            outcome,
            plan: ajoHydratePlan(plan),
            balance: activeAccount.balance
        });
    } catch (err) {
        console.error('❌ AJO Auto-Debit Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to execute auto-daily Ajo deduction.' });
    }
});

app.post(['/api/v1/ajo/payout', '/api/v1/ajo/early-exit', '/api/ajo/payout'], (req, res) => {
    try {
        const body = req.body || {};
        const found = findAjoMerchant(req, body);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.account.phone || found.key;
        const plansMap = loadAjoPlans();
        const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
        if (!list.length) {
            return res.status(404).json({
                status: 'error',
                message: 'No AJO EXPRESS plan found for payout settlement.'
            });
        }

        const plan = body.planId
            ? (list.find((p) => p.planId === body.planId) || list[0])
            : list[0];

        if (!plan.termsAccepted || !plan.authenticated) {
            return res.status(403).json({
                status: 'error',
                message: 'Authenticated T&C consent is required before payout settlement.'
            });
        }

        if (plan.status === 'PAID_OUT' || plan.status === 'EXITED_EARLY') {
            return res.status(400).json({
                status: 'error',
                message: `Payout for ${plan.planId} has already been settled (${plan.payoutReference}).`
            });
        }

        const calendar = ajoEnsureCalendar(plan);
        const startDay = ajoResolveStartDay({ daysInMonth: Number(plan.cycleDays || 31) }, plan.startDay);
        const scheduledSlots = calendar.filter((c) => Number(c.dayNumber) >= startDay);
        const paidCount = scheduledSlots.filter((c) => c.mark === 'MARKED_PAID').length;
        const routeEarly = String(req.path || '').includes('early-exit');
        const requestedExit = String(body.exitType || body.mode || (routeEarly ? 'EARLY_EXIT' : '')).toUpperCase();
        const effectiveExitType = requestedExit === 'EARLY_EXIT' || paidCount < scheduledSlots.length
            ? 'EARLY_EXIT'
            : 'MATURITY';

        if (effectiveExitType === 'EARLY_EXIT' && body.confirmed !== true) {
            const preview = ajoCalculatePayout(plan, 'EARLY_EXIT');
            return res.status(400).json({
                status: 'error',
                requiresConfirmation: true,
                message: 'Explicit confirmation (confirmed: true) is required before processing an early exit.',
                preview
            });
        }

        const calc = ajoCalculatePayout(plan, effectiveExitType);
        if (calc.grossPool <= 0) {
            return res.status(400).json({
                status: 'error',
                message: 'No accumulated member thrift contributions available for payout.'
            });
        }

        const activeAccount = found.map[merchantKey] || found.account;
        const nextBalance = roundMoney(Number(activeAccount.balance || 0) + calc.actualPayout);
        const payoutRef = `AJO-PAYOUT-${Date.now()}`;
        const nowIso = new Date().toISOString();

        activeAccount.balance = nextBalance;
        plan.exitType = effectiveExitType;
        plan.penaltyDeducted = calc.penaltyAmount;
        plan.gatewayEarlyExitTake = calc.gatewayTotalTake;
        plan.payoutAmount = calc.actualPayout;
        plan.payoutReference = payoutRef;
        plan.payoutAt = nowIso;
        plan.status = effectiveExitType === 'EARLY_EXIT' ? 'EXITED_EARLY' : 'PAID_OUT';
        plan.history = Array.isArray(plan.history) ? plan.history : [];

        plan.history.unshift({
            type: effectiveExitType === 'EARLY_EXIT' ? 'EARLY_EXIT_PAYOUT_SETTLED' : 'MONTHLY_PAYOUT_SETTLED',
            exitType: effectiveExitType,
            grossPool: calc.grossPool,
            firstContribution: calc.firstContribution,
            remainingAfterFirstContribution: calc.remainingAfterFirstContribution,
            penaltyRate: calc.penaltyRate,
            penaltyAmount: calc.penaltyAmount,
            gatewayTotalTake: calc.gatewayTotalTake,
            actualPayout: calc.actualPayout,
            reference: payoutRef,
            balance: nextBalance,
            status: plan.status,
            at: nowIso
        });

        appendMerchantTransaction(activeAccount, {
            type: 'CREDIT',
            service: effectiveExitType === 'EARLY_EXIT' ? 'AJO_EXPRESS_EARLY_EXIT_PAYOUT' : 'AJO_EXPRESS_MONTHLY_PAYOUT',
            target: plan.planId,
            amount: calc.actualPayout,
            principalAmount: calc.grossPool,
            gatewayCharge: calc.gatewayTotalTake,
            newBalance: nextBalance,
            reference: payoutRef,
            status: 'SUCCESS'
        });

        recordAuditTransaction(payoutRef, {
            type: effectiveExitType === 'EARLY_EXIT' ? 'AJO_EARLY_EXIT_PAYOUT' : 'AJO_MONTHLY_PAYOUT',
            service: 'AJO_EXPRESS',
            merchantPhone: merchantKey,
            planId: plan.planId,
            cycle: plan.cycleName,
            exitType: effectiveExitType,
            amount: calc.actualPayout,
            principalAmount: calc.grossPool,
            firstContribution: calc.firstContribution,
            penaltyAmount: calc.penaltyAmount,
            gatewayCharge: calc.gatewayTotalTake,
            credited: true,
            status: 'PAID'
        });

        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);
        saveAjoPlans(plansMap);

        return res.status(200).json({
            status: 'success',
            ok: true,
            message: `${effectiveExitType === 'EARLY_EXIT' ? 'Early exit (1st contribution + 5% of remaining to Gateway)' : 'Monthly'} payout of ₦${formatMoneyNgn(calc.actualPayout)} settled to Gateway Ledger (${payoutRef}).`,
            payoutReference: payoutRef,
            breakdown: calc,
            balance: nextBalance,
            plan: ajoHydratePlan(plan)
        });
    } catch (err) {
        console.error('❌ AJO Payout Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process Ajo payout.' });
    }
});

// =========================================================================
// BETTING TOPUP (STANDALONE & ISOLATED MODULE — FULL CATALOG + ROUTE GUARD)
// =========================================================================

const STANDALONE_BETTING_BOOKMAKERS = [
    // ClubKonnect / Nellobyte native API codes (13 providers)
    { id: 'sportybet', name: 'SportyBet', ckCode: 'prd-sporty-bet', channel: 'CLUBKONNECT' },
    { id: '1xbet', name: '1xBet', ckCode: 'product-1x-bet', channel: 'CLUBKONNECT' },
    { id: 'livescorebet', name: 'LiveScoreBet', ckCode: 'prd-livescore-bet', channel: 'CLUBKONNECT' },
    { id: 'betland', name: 'BetLand', ckCode: 'product-bet-land', channel: 'CLUBKONNECT' },
    { id: 'naijabet', name: 'NaijaBet', ckCode: 'product-naija-bet', channel: 'CLUBKONNECT' },
    { id: 'bet9ja', name: 'Bet9ja', ckCode: 'BET9JA', channel: 'CLUBKONNECT' },
    { id: 'nairabet', name: 'Nairabet', ckCode: 'product-nairabet', channel: 'CLUBKONNECT' },
    { id: 'bangbet', name: 'BangBet', ckCode: 'product-bang-bet', channel: 'CLUBKONNECT' },
    { id: 'betway', name: 'Betway', ckCode: 'product-bet-way', channel: 'CLUBKONNECT' },
    { id: 'betking', name: 'BetKing', ckCode: 'product-bet-king', channel: 'CLUBKONNECT' },
    { id: 'msport', name: 'MSport', ckCode: 'product-m-sport', channel: 'CLUBKONNECT' },
    { id: 'ilotbet', name: 'iLOTBET', ckCode: 'product-ilotbet', channel: 'CLUBKONNECT' },
    { id: 'betpawa', name: 'betPawa', ckCode: 'product-betpawa', channel: 'CLUBKONNECT' },

    // Additional Nigerian / Lagos-licensed & popular sportsbooks (Directory / Direct Rail)
    { id: 'betano', name: 'Betano', ckCode: 'BETANO', channel: 'DIRECT_OR_QUEUED' },
    { id: 'betwinner', name: 'BetWinner', ckCode: 'BETWINNER', channel: 'DIRECT_OR_QUEUED' },
    { id: 'melbet', name: 'Melbet', ckCode: 'MELBET', channel: 'DIRECT_OR_QUEUED' },
    { id: '22bet', name: '22Bet', ckCode: '22BET', channel: 'DIRECT_OR_QUEUED' },
    { id: 'mozzartbet', name: 'MozzartBet', ckCode: 'MOZZARTBET', channel: 'DIRECT_OR_QUEUED' },
    { id: 'paripesa', name: 'PariPesa', ckCode: 'PARIPESA', channel: 'DIRECT_OR_QUEUED' },
    { id: 'surebet247', name: 'Surebet247', ckCode: 'SUREBET247', channel: 'DIRECT_OR_QUEUED' },
    { id: 'betjara', name: 'BetJara', ckCode: 'BETJARA', channel: 'DIRECT_OR_QUEUED' },
    { id: 'ginjabet', name: 'GinjaBet', ckCode: 'GINJABET', channel: 'DIRECT_OR_QUEUED' },
    { id: 'fortebet', name: 'Fortebet', ckCode: 'FORTEBET', channel: 'DIRECT_OR_QUEUED' },
    { id: 'accessbet', name: 'AccessBET', ckCode: 'ACCESSBET', channel: 'DIRECT_OR_QUEUED' },
    { id: 'stake', name: 'Stake', ckCode: 'STAKE', channel: 'DIRECT_OR_QUEUED' },
    { id: 'bcgame', name: 'BC.Game', ckCode: 'BCGAME', channel: 'DIRECT_OR_QUEUED' }
];

const BETTING_ALIAS_MAP = {
    'prd-sporty-bet': 'sportybet',
    'sporty-bet': 'sportybet',
    'product-1x-bet': '1xbet',
    '1x-bet': '1xbet',
    'prd-livescore-bet': 'livescorebet',
    'livescore-bet': 'livescorebet',
    'product-bet-land': 'betland',
    'bet-land': 'betland',
    'product-naija-bet': 'naijabet',
    'naija-bet': 'naijabet',
    'product-nairabet': 'nairabet',
    'product-bang-bet': 'bangbet',
    'bang-bet': 'bangbet',
    'product-bet-way': 'betway',
    'bet-way': 'betway',
    'product-bet-king': 'betking',
    'bet-king': 'betking',
    'product-m-sport': 'msport',
    'm-sport': 'msport',
    'product-ilotbet': 'ilotbet',
    'ilot-bet': 'ilotbet',
    'product-betpawa': 'betpawa',
    'bet-pawa': 'betpawa',
    'pari-pesa': 'paripesa',
    'mozzart': 'mozzartbet',
    'bc-game': 'bcgame'
};

function resolveBettingBookmaker(rawCode) {
    const raw = String(rawCode || 'sportybet').trim().toLowerCase();
    const mappedId = BETTING_ALIAS_MAP[raw] || raw.replace(/[^a-z0-9]/g, '');
    const list = Array.isArray(typeof BETTING_BOOKMAKERS !== 'undefined' ? BETTING_BOOKMAKERS : null)
        ? BETTING_BOOKMAKERS
        : STANDALONE_BETTING_BOOKMAKERS;
    const found =
        list.find((b) => String(b.id).toLowerCase() === mappedId) ||
        STANDALONE_BETTING_BOOKMAKERS.find(
            (b) => String(b.id).toLowerCase() === mappedId || String(b.ckCode).toLowerCase() === raw
        );

    return {
        id: found?.id || mappedId || 'sportybet',
        name: found?.name || (mappedId ? mappedId.toUpperCase() : 'SPORTYBET'),
        ckCode: found?.ckCode || raw.toUpperCase(),
        channel: found?.channel || 'DIRECT_OR_QUEUED'
    };
}

function resolveBettingTemplatePath() {
    const pathMod = typeof path !== 'undefined' ? path : require('path');
    const fsMod = typeof fs !== 'undefined' ? fs : require('fs');
    const candidates = [
        pathMod.join(__dirname, 'betting-support.html'),
        pathMod.join(__dirname, 'public', 'betting-support.html'),
        pathMod.join(__dirname, 'betting.html'),
        pathMod.join(__dirname, 'public', 'betting.html'),
        pathMod.join(__dirname, 'views', 'betting.html'),
        pathMod.join(__dirname, 'app', 'betting.html'),
        pathMod.join(__dirname, 'betting-topup.html'),
        pathMod.join(__dirname, 'public', 'betting-topup.html')
    ];
    return candidates.find((p) => fsMod.existsSync(p)) || null;
}

const STANDALONE_BETTING_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Betting Wallet Top-Up | @BL SOVEREIGN GATEWAY</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
        body { background: #0f172a; color: #fff; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 16px; padding: 30px; width: 100%; max-width: 480px; box-shadow: 0 20px 25px rgba(0,0,0,0.5); }
        .brand-header { text-align: center; margin-bottom: 20px; }
        .brand-header h2 { font-size: 1.3rem; font-weight: 800; color: #38bdf8; margin: 0; }
        .brand-header p { font-size: 0.75rem; color: #94a3b8; letter-spacing: 1px; margin-top: 2px; text-transform: uppercase; }
        .wallet-badge { background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 8px 12px; font-size: 0.8rem; color: #cbd5e1; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
        .form-group { margin-bottom: 14px; }
        label { display: block; font-size: 0.85rem; color: #cbd5e1; margin-bottom: 6px; }
        .input-row { display: flex; gap: 8px; }
        input, select { width: 100%; padding: 12px; border-radius: 8px; background: #0f172a; border: 1px solid #334155; color: #fff; font-size: 0.9rem; outline: none; }
        input:focus, select:focus { border-color: #38bdf8; }
        .btn-verify { padding: 0 14px; border-radius: 8px; border: 1px solid #38bdf8; background: rgba(56, 189, 248, 0.12); color: #38bdf8; font-weight: 700; font-size: 0.82rem; cursor: pointer; white-space: nowrap; }
        .btn-verify:hover { background: rgba(56, 189, 248, 0.22); }
        .verify-status { font-size: 0.76rem; color: #94a3b8; margin-top: 6px; min-height: 16px; }
        .payment-options { display: flex; gap: 10px; margin: 15px 0; }
        .pay-option { flex: 1; padding: 10px; background: #0f172a; border: 1px solid #38bdf8; border-radius: 8px; text-align: center; cursor: default; font-size: 0.82rem; font-weight: 700; color: #38bdf8; }
        .btn-submit { width: 100%; padding: 14px; background: #10b981; color: #fff; border: none; border-radius: 8px; font-weight: 800; cursor: pointer; font-size: 1rem; margin-top: 10px; }
        .btn-submit:hover { background: #059669; }
        .back-link { display: block; text-align: center; margin-top: 14px; font-size: 0.82rem; color: #38bdf8; text-decoration: none; font-weight: 600; }
        .modal-overlay { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); align-items: center; justify-content: center; z-index: 1000; }
        .modal-box { background: #1e293b; border: 1px solid #38bdf8; border-radius: 16px; padding: 24px; width: 90%; max-width: 420px; text-align: center; }
        .modal-btn { background: #0ea5e9; color: #fff; border: none; padding: 10px 24px; border-radius: 8px; font-weight: 700; cursor: pointer; margin-top: 10px; }
    </style>
</head>
<body>
<div class="card">
    <div class="brand-header">
        <h2>🎰 INSTANT BETTING TOP-UP</h2>
        <p>ALL TIME BUSINESS LTD | @BL SOVEREIGN GATEWAY</p>
    </div>
    <div class="wallet-badge">
        <span>💼 Gateway Wallet:</span>
        <strong id="walletBalanceDisplay" style="color:#10b981;">₦0.00</strong>
    </div>
    <form id="bettingForm">
        <div class="form-group">
            <label>Select Bookmaker / Platform *</label>
            <select id="bookmakerSelect" required>
                <option value="sportybet" selected>SportyBet</option>
                <option value="1xbet">1xBet</option>
                <option value="livescorebet">LiveScoreBet</option>
                <option value="betland">BetLand</option>
                <option value="naijabet">NaijaBet</option>
                <option value="bet9ja">Bet9ja</option>
                <option value="nairabet">Nairabet</option>
                <option value="bangbet">BangBet</option>
                <option value="betway">Betway</option>
                <option value="betking">BetKing</option>
                <option value="msport">MSport</option>
                <option value="ilotbet">iLOTBET</option>
                <option value="betpawa">betPawa</option>
                <option value="betano">Betano</option>
                <option value="betwinner">BetWinner</option>
                <option value="melbet">Melbet</option>
                <option value="22bet">22Bet</option>
                <option value="mozzartbet">MozzartBet</option>
                <option value="paripesa">PariPesa</option>
                <option value="surebet247">Surebet247</option>
                <option value="betjara">BetJara</option>
                <option value="ginjabet">GinjaBet</option>
                <option value="fortebet">Fortebet</option>
                <option value="accessbet">AccessBET</option>
                <option value="stake">Stake</option>
                <option value="bcgame">BC.Game</option>
            </select>
        </div>
        <div class="form-group">
            <label>Betting User ID / Account ID *</label>
            <div class="input-row">
                <input type="text" id="userId" placeholder="e.g. 08012345678 or 123456" required>
                <button type="button" class="btn-verify" id="btnVerify" onclick="verifyBettingId()">Verify ID</button>
            </div>
            <div class="verify-status" id="verifyStatus"></div>
        </div>
        <div class="form-group">
            <label>Funding Amount (₦) *</label>
            <input type="number" id="amount" placeholder="1000" min="100" required>
        </div>
        <label>Payment Method (Wallet Only)</label>
        <div class="payment-options">
            <div class="pay-option active" data-method="WALLET" onclick="setPayMethod('WALLET', this)">💼 Gateway Wallet</div>
        </div>
        <button type="submit" class="btn-submit" id="btnSubmit">Proceed to Fund Wallet</button>
        <a href="/dashboard" class="back-link">← Back to Dashboard Desk</a>
    </form>
</div>
<div class="modal-overlay" id="customModal">
    <div class="modal-box">
        <h3 style="color:#38bdf8; margin-bottom:12px;">@BL SOVEREIGN GATEWAY</h3>
        <div id="modalBody" style="font-size:0.9rem; color:#cbd5e1; line-height:1.5; margin-bottom:15px; text-align:left;"></div>
        <button class="modal-btn" onclick="document.getElementById('customModal').style.display='none'">Close</button>
    </div>
</div>
<script>
const selectedPayMethod = 'WALLET';
function getMerchant() {
    try { return JSON.parse(localStorage.getItem('activeMerchant') || localStorage.getItem('merchantSession') || '{}'); }
    catch (_) { return {}; }
}
function saveMerchant(m) {
    localStorage.setItem('activeMerchant', JSON.stringify(m));
    localStorage.setItem('merchantSession', JSON.stringify(m));
}
async function syncSessionPhone() {
    const m = getMerchant();
    if (m.phone) return m;
    try {
        const r = await fetch('/api/v1/auth/session', { cache: 'no-store', credentials: 'include' });
        const d = await r.json().catch(() => null);
        const srv = d?.merchant || d?.user || null;
        if (d?.status === 'success' && srv?.phone) {
            const merged = { ...m, ...srv };
            saveMerchant(merged);
            return merged;
        }
    } catch (_) {}
    return m;
}
async function loadProviders() {
    try {
        const r = await fetch('/api/v1/betting/providers', { cache: 'no-store' });
        const d = await r.json().catch(() => null);
        if (!r.ok || d?.status !== 'success' || !Array.isArray(d.bookmakers) || !d.bookmakers.length) return;
        const sel = document.getElementById('bookmakerSelect');
        const current = sel.value || 'sportybet';
        sel.innerHTML = d.bookmakers.map((b) =>
            '<option value="' + String(b.id) + '"' + (String(b.id) === current ? ' selected' : '') + '>' + String(b.name) + '</option>'
        ).join('');
    } catch (_) {}
}
async function refreshWallet() {
    const m = await syncSessionPhone();
    const el = document.getElementById('walletBalanceDisplay');
    if (!m.phone) { el.textContent = 'Not Signed In'; el.style.color = '#f59e0b'; return; }
    try {
        const r = await fetch('/api/v1/merchant/balance/' + encodeURIComponent(m.phone), { cache: 'no-store', credentials: 'include' });
        if (r.ok) {
            const d = await r.json();
            if (d.status === 'success') { m.balance = Number(d.balance || 0); saveMerchant(m); }
        }
    } catch (_) {}
    const bal = parseFloat(m.balance || 0);
    el.textContent = bal <= 0 ? '₦0.00 (Empty)' : '₦' + bal.toLocaleString('en-NG', { minimumFractionDigits: 2 });
    el.style.color = bal <= 0 ? '#ef4444' : '#10b981';
}
async function verifyBettingId() {
    const statusEl = document.getElementById('verifyStatus');
    const btn = document.getElementById('btnVerify');
    const bookmaker = document.getElementById('bookmakerSelect').value;
    const customerId = document.getElementById('userId').value.trim();
    if (!customerId) { statusEl.textContent = 'Enter a Betting User ID first.'; statusEl.style.color = '#f59e0b'; return; }
    btn.disabled = true; statusEl.textContent = 'Verifying account...'; statusEl.style.color = '#38bdf8';
    try {
        const r = await fetch('/api/v1/betting/verify', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
            body: JSON.stringify({ bookmaker, customerId })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.status === 'success') { statusEl.textContent = 'Verified: ' + (d.customerName || customerId); statusEl.style.color = '#10b981'; }
        else { statusEl.textContent = d.message || 'Verification unavailable.'; statusEl.style.color = '#ef4444'; }
    } catch (_) { statusEl.textContent = 'Could not verify account right now.'; statusEl.style.color = '#f59e0b'; }
    finally { btn.disabled = false; }
}
function setPayMethod(_method, el) {
    document.querySelectorAll('.pay-option').forEach(o => o.classList.toggle('active', o === el || o.dataset.method === 'WALLET'));
}
function showModal(html) {
    document.getElementById('modalBody').innerHTML = html;
    document.getElementById('customModal').style.display = 'flex';
}
document.getElementById('bettingForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btnSubmit');
    btn.disabled = true; btn.textContent = 'Processing...';
    try {
        const sel = document.getElementById('bookmakerSelect');
        const providerId = sel.value;
        const providerName = sel.options[sel.selectedIndex]?.textContent || providerId;
        const userId = document.getElementById('userId').value.trim();
        const amount = parseFloat(document.getElementById('amount').value);
        const txRef = 'BLSG-BET-' + Date.now();
        const m = await syncSessionPhone();
        if (!m.phone) {
            showModal('<div style="text-align:center;color:#ef4444;font-weight:700;">Please sign in first to fund from your Gateway Wallet. Dynamic 15-Min NUBAN is disabled on this desk.</div>');
            return;
        }
        const r = await fetch('/api/v1/betting/topup', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
            body: JSON.stringify({ paymentMethod: 'gateway_wallet', merchantPhone: m.phone, bookmaker: providerId, bettingCompany: providerId, providerCode: providerId, customerId: userId, bettingId: userId, amount, reference: txRef })
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.status === 'success') {
            if (typeof d.newBalance !== 'undefined') { m.balance = d.newBalance; saveMerchant(m); }
            await refreshWallet();
            showModal('<p style="color:#10b981;font-weight:800;">✅ BETTING TOP-UP LOGGED</p><p>Ref: <b>' + (d.orderRef || txRef) + '</b></p><p>Status: ' + (d.providerStatus || 'QUEUED') + '</p><p>Platform: ' + providerName + '</p><p>Account ID: ' + userId + '</p><p>Amount: ₦' + amount.toLocaleString('en-NG', { minimumFractionDigits: 2 }) + '</p>');
        } else {
            await refreshWallet();
            showModal('<p style="color:#ef4444;font-weight:800;">❌ TRANSACTION DECLINED</p><p>' + (d.message || 'Insufficient wallet balance.') + '</p>');
        }
    } catch (err) {
        showModal('<p style="color:#ef4444;font-weight:800;">❌ NETWORK ERROR</p><p>' + (err.message || 'Unable to reach gateway.') + '</p>');
    } finally {
        btn.disabled = false; btn.textContent = 'Proceed to Fund Wallet';
    }
});
window.onload = async () => { await loadProviders(); await refreshWallet(); };
</script>
</body>
</html>`;

function removeConflictingBettingPageRoutes(expressApp, pathsToRemove = ['/betting-topup', '/betting', '/betting-support']) {
    const stack = expressApp?._router?.stack;
    if (!Array.isArray(stack)) return;
    const targetSet = new Set(pathsToRemove);
    for (let i = stack.length - 1; i >= 0; i -= 1) {
        const layer = stack[i];
        const routePath = layer?.route?.path;
        if (!routePath || !layer?.route?.methods?.get) continue;
        const routePaths = Array.isArray(routePath) ? routePath : [routePath];
        if (routePaths.some((p) => targetSet.has(p))) {
            stack.splice(i, 1);
        }
    }
}

function serveBettingTopupPage(req, res) {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const templatePath = resolveBettingTemplatePath();
    if (templatePath) {
        return res.sendFile(templatePath);
    }
    return res.type('html').status(200).send(STANDALONE_BETTING_HTML);
}

removeConflictingBettingPageRoutes(app, ['/betting-topup', '/betting', '/betting-support']);
app.get(['/betting-topup', '/betting', '/betting-support'], serveBettingTopupPage);

// =========================================================================
// BANKS DIRECTORY, NEWSLETTER & AUTH RECOVERY ROUTES (PRE-404 GUARD)
// =========================================================================

app.get('/newsletter', (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(200).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Gateway Updates & Bulletins | @BL SOVEREIGN GATEWAY</title>
    <style>
        body { background: #0f172a; color: #fff; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; margin: 0; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 16px; padding: 28px; max-width: 480px; width: 100%; }
        h2 { color: #38bdf8; margin: 0 0 8px; font-size: 1.25rem; }
        p { color: #cbd5e1; font-size: 0.9rem; line-height: 1.5; margin-bottom: 16px; }
        .item { background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 12px; margin-bottom: 10px; font-size: 0.85rem; }
        a { color: #38bdf8; text-decoration: none; font-weight: 700; display: inline-block; margin-top: 10px; }
    </style>
</head>
<body>
    <div class="card">
        <h2>📢 @BL SOVEREIGN GATEWAY BULLETINS</h2>
        <p>ALL TIME BUSINESS LTD — Operational & Infrastructure Notices</p>
        <div class="item"><strong style="color:#10b981;">● Betting Top-Up Rail Live:</strong> 26 sportsbooks active via Gateway Wallet & 15-Min Dynamic NUBAN.</div>
        <div class="item"><strong style="color:#f59e0b;">● Settlement & Ajo Desk:</strong> Automated daily collections and merchant ledger active.</div>
        <a href="/dashboard">← Back to Dashboard Desk</a>
    </div>
</body>
</html>`);
});

// =========================================================================
// STANDALONE BETTING PAGE, PROVIDERS & BALANCE ROUTES (PRE-404 GUARD)
// =========================================================================

removeConflictingBettingPageRoutes(app, ['/betting-topup', '/betting', '/betting-support']);
app.get(['/betting-topup', '/betting', '/betting-support'], serveBettingTopupPage);

// Strip any duplicate/shadowed providers GET handler before registering
removeConflictingBettingPageRoutes(app, ['/api/v1/betting/providers', '/api/betting/providers']);
app.get(['/api/v1/betting/providers', '/api/betting/providers'], async (req, res) => {
    const fallbackList = Array.isArray(typeof STANDALONE_BETTING_BOOKMAKERS !== 'undefined' ? STANDALONE_BETTING_BOOKMAKERS : null)
        ? STANDALONE_BETTING_BOOKMAKERS
        : [];
    try {
        const list = typeof syncClubKonnectBettingProviders === 'function'
            ? await syncClubKonnectBettingProviders()
            : fallbackList;

        return res.status(200).json({
            status: 'success',
            ok: true,
            count: list.length,
            bookmakers: list
        });
    } catch (err) {
        console.error('❌ Betting Providers Error:', err.message);
        return res.status(200).json({
            status: 'success',
            ok: true,
            count: fallbackList.length,
            bookmakers: fallbackList
        });
    }
});

// Only register balance fallback if /api/v1/merchant/balance/:phone is missing from the stack
const hasMerchantBalanceRoute = Array.isArray(app?._router?.stack) && app._router.stack.some((layer) => {
    const p = layer?.route?.path;
    return layer?.route?.methods?.get && (
        p === '/api/v1/merchant/balance/:phone' ||
        (Array.isArray(p) && p.includes('/api/v1/merchant/balance/:phone'))
    );
});

if (!hasMerchantBalanceRoute) {
    app.get(['/api/v1/merchant/balance/:phone', '/api/merchant/balance/:phone'], (req, res) => {
        const rawPhone = String(req.params.phone || '').trim();
        const found = typeof findMerchantAccountByIdentifier === 'function'
            ? findMerchantAccountByIdentifier({ phone: rawPhone })
            : { account: null };

        if (!found?.account) {
            return res.status(200).json({
                status: 'success',
                ok: true,
                phone: rawPhone,
                balance: 0,
                found: false
            });
        }

        return res.status(200).json({
            status: 'success',
            ok: true,
            phone: found.account.phone || rawPhone,
            balance: Number(found.account.balance || 0),
            found: true
        });
    });
}

// =========================================================================
// EDUCATION e-PIN PRICING GUARD (ALIGNED WITH education support.html)
// =========================================================================

const EPIN_CATALOG = {
    JAMB: {
        'utme-no-mock': { label: 'JAMB UTME (Without Mock)', price: 7200 },
        'utme-mock': { label: 'JAMB UTME (With Mock)', price: 8700 },
        'de': { label: 'JAMB Direct Entry (DE)', price: 5700 }
    },
    WAEC: {
        'waecdirect': { label: 'WAEC Result Checker e-PIN', price: 3500 },
        'ssce': { label: 'WAEC SSCE Result Checker', price: 3500 },
        'gce': { label: 'WAEC GCE Registration PIN', price: 18000 }
    },
    NECO: {
        'neco': { label: 'NECO Result Token e-PIN', price: 1200 },
        'result': { label: 'NECO Result Checker Token', price: 1200 },
        'ssce': { label: 'NECO SSCE PIN', price: 1500 }
    }
};

app.get(['/api/v1/epin/price', '/api/epin/price'], (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    const board = String(req.query.board || req.query.examType || 'JAMB').trim().toUpperCase();
    const rawPkg = String(req.query.packageCode || req.query.package || '').trim().toLowerCase();

    const boardMap = EPIN_CATALOG[board] || EPIN_CATALOG.JAMB;
    const matchedKey =
        Object.keys(boardMap).find((k) => k === rawPkg) ||
        Object.keys(boardMap)[0];
    const entry = boardMap[matchedKey] || { label: `${board} e-PIN`, price: 3500 };

    return res.status(200).json({
        status: 'success',
        ok: true,
        board,
        packageCode: matchedKey,
        label: entry.label,
        price: entry.price,
        livePrice: entry.price,
        amount: entry.price
    });
});

// =========================================================================
// MERCHANT REGISTRATION ROUTE & API
// =========================================================================

app.get(['/register', '/register.html'], (req, res) => {
    const candidates = [
        path.join(__dirname, 'public', 'register.html'),
        path.join(__dirname, 'register.html'),
        path.join(__dirname, 'public', 'signup.html'),
        path.join(__dirname, 'signup.html')
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) return res.sendFile(found);
    return res.status(404).send('Registration page not found.');
});

const merchantRegisterHandler =
    typeof handleMerchantSignup === 'function'
        ? handleMerchantSignup
        : async (req, res) => {
            try {
                const body = req.body || {};
                const phone = typeof normalizePhoneNumber === 'function'
                    ? normalizePhoneNumber(body.phone || body.merchantPhone || '')
                    : String(body.phone || body.merchantPhone || '').trim();
                const fullName = String(body.fullName || body.name || body.businessName || '').trim();

                if (!phone) {
                    return res.status(400).json({ status: 'error', message: 'Phone number is required.' });
                }

                const accounts = typeof loadAccounts === 'function' ? loadAccounts() : {};
                if (accounts[phone]) {
                    return res.status(409).json({ status: 'error', message: 'Merchant account already exists.' });
                }

                accounts[phone] = {
                    phone,
                    fullName: fullName || `Merchant ${phone}`,
                    email: String(body.email || '').trim(),
                    balance: 0,
                    transactions: [],
                    createdAt: new Date().toISOString()
                };

                if (typeof saveAccounts === 'function') {
                    saveAccounts(accounts);
                }

                return res.status(201).json({
                    status: 'success',
                    merchant: accounts[phone]
                });
            } catch (err) {
                console.error('❌ Merchant Register Fallback Error:', err.message);
                return res.status(500).json({ status: 'error', message: 'Unable to register merchant.' });
            }
        };

app.post(['/api/v1/merchant/register', '/api/merchant/register', '/api/register'], merchantRegisterHandler);

// =========================================================================
// SAIL CREDIT FACILITY APPLICATION, CORPORATE FEE SETTLEMENT & REVIEW
// (ONE-FIT-FOR-ALL — ALIGNED WITH PERSISTENT LEDGER & ACTIVE-LOAN GUARD)
// =========================================================================

const SAIL_REPAYMENT_DAYS = 20;

var SAIL_DATA_DIR =
    process.env.CREDIT_DATA_DIR ||
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
    (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));

var SAIL_FACILITIES_FILE = path.join(SAIL_DATA_DIR, 'sail_credit_facilities.json');

const BLOCKING_SAIL_STATUSES = new Set([
    'PENDING',
    'PENDING_REVIEW',
    'UNDER_REVIEW',
    'APPROVED',
    'APPROVED_DISBURSED',
    'DISBURSED',
    'ACTIVE',
    'OVERDUE'
]);

function getSailStoragePaths() {
    const baseDir =
        process.env.CREDIT_DATA_DIR ||
        process.env.RAILWAY_VOLUME_MOUNT_PATH ||
        (fs.existsSync('/data') ? '/data' : path.join(__dirname, 'data'));

    SAIL_DATA_DIR = baseDir;
    SAIL_FACILITIES_FILE = path.join(baseDir, 'sail_credit_facilities.json');

    return {
        baseDir,
        facilitiesFile: SAIL_FACILITIES_FILE
    };
}

function roundMoney(val) {
    return Math.round(Number(val || 0) * 100) / 100;
}

function formatMoneyNgn(val) {
    return Number(val || 0).toLocaleString('en-NG', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function ensureSailStorageDir() {
    const { baseDir } = getSailStoragePaths();
    if (!fs.existsSync(baseDir)) {
        fs.mkdirSync(baseDir, { recursive: true });
    }
}

function readSailFacilitiesFromDisk() {
    try {
        const { facilitiesFile } = getSailStoragePaths();
        ensureSailStorageDir();
        if (!fs.existsSync(facilitiesFile)) return {};
        const raw = fs.readFileSync(facilitiesFile, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (err) {
        console.error('❌ SAIL Facilities Disk Read Error:', err.message);
        return {};
    }
}

function writeSailFacilitiesToDisk(map) {
    const { facilitiesFile } = getSailStoragePaths();
    ensureSailStorageDir();
    const tmpFile = `${facilitiesFile}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(map, null, 2), 'utf8');
    fs.renameSync(tmpFile, facilitiesFile);
}

function getSailFacilitiesMap() {
    const diskMap = readSailFacilitiesFromDisk();
    if (Object.keys(diskMap).length > 0) return diskMap;
    if (typeof loadCreditFacilities === 'function') {
        const memMap = loadCreditFacilities() || {};
        if (Object.keys(memMap).length > 0) {
            writeSailFacilitiesToDisk(memMap);
            return memMap;
        }
    }
    return {};
}

function persistSailFacilitiesMap(map) {
    writeSailFacilitiesToDisk(map);
    if (typeof saveCreditFacilities === 'function') {
        saveCreditFacilities(map);
    }
}

function stripApplicationWarningPrefix(msg) {
    return String(msg || '')
        .replace(/^(?:\s*application\s+warning\s*:\s*)+/i, '')
        .trim();
}

function parseSailFacilityAmount(rawAmount) {
    if (typeof rawAmount === 'number') {
        return Number.isFinite(rawAmount) ? roundMoney(rawAmount) : NaN;
    }
    if (rawAmount === null || rawAmount === undefined) return NaN;
    const cleaned = String(rawAmount)
        .replace(/₦|NGN|naira|,|\s+/gi, '')
        .trim();
    if (!cleaned) return NaN;
    const num = Number(cleaned);
    return Number.isFinite(num) ? roundMoney(num) : NaN;
}

function extractSailRequestedAmount(body = {}) {
    let payload = body;
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload);
        } catch (_) {
            payload = {};
        }
    }
    const candidateKeys = [
        'requestedAmount', 'requested_amount', 'amount',
        'facilityAmount', 'facility_amount', 'facilityLimit', 'facility_limit',
        'loanAmount', 'loan_amount', 'creditAmount', 'credit_amount',
        'principal', 'principalAmount', 'capital', 'value', 'sum'
    ];
    for (const key of candidateKeys) {
        if (payload && payload[key] !== undefined && payload[key] !== null && String(payload[key]).trim() !== '') {
            const parsed = parseSailFacilityAmount(payload[key]);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
        }
    }
    for (const [k, v] of Object.entries(payload || {})) {
        if (/phone|mobile|nuban|pin|tenor|days|account|id|code/i.test(k)) continue;
        const parsed = parseSailFacilityAmount(v);
        if (Number.isFinite(parsed) && parsed >= 1000 && parsed <= 10000000) return parsed;
    }
    return NaN;
}

function sailTieredGatewayFee(amount) {
    const amt = Number(amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) return 0;
    if (typeof computeTieredGatewayFee === 'function') return roundMoney(computeTieredGatewayFee(amt));
    if (amt >= 51000) return 30;
    if (amt >= 21000) return 25;
    if (amt >= 1000) return 20;
    return 10;
}

function buildSailRepaymentCard(facilityAmount, days = SAIL_REPAYMENT_DAYS, existingCard = null) {
    const count = Math.max(1, parseInt(days, 10) || SAIL_REPAYMENT_DAYS);
    if (Array.isArray(existingCard) && existingCard.length === count) return existingCard;

    const total = roundMoney(facilityAmount || 0);
    const dailyTarget = roundMoney(total / count);

    return Array.from({ length: count }, (_, idx) => ({
        dayNumber: idx + 1,
        label: `WD ${idx + 1}`,
        expectedAmount: dailyTarget,
        gatewayFee: sailTieredGatewayFee(dailyTarget),
        mark: 'PENDING',
        reference: null,
        markedAt: null
    }));
}

function evaluateSailCreditTerms(rawAmount, tenorDays = SAIL_REPAYMENT_DAYS) {
    const amount = parseSailFacilityAmount(rawAmount);
    const minLimit = 5000;
    const maxLimit = 100000;

    if (!Number.isFinite(amount) || amount < minLimit || amount > maxLimit) {
        return {
            valid: false,
            message: `Facility amount must be between ₦${minLimit.toLocaleString()} and ₦${maxLimit.toLocaleString()}.`
        };
    }

    const upfrontInterest = roundMoney(amount * 0.15);
    const upfrontInsurance = roundMoney(amount * 0.01);
    const totalUpfrontFee = roundMoney(upfrontInterest + upfrontInsurance);
    const upfrontGatewayFee = sailTieredGatewayFee(totalUpfrontFee);
    const upfrontTotalPayable = Math.ceil(totalUpfrontFee + upfrontGatewayFee);

    const days = Math.max(1, parseInt(tenorDays, 10) || SAIL_REPAYMENT_DAYS);
    const dailyRepaymentTarget = roundMoney(amount / days);
    const dailyGatewayFee = sailTieredGatewayFee(dailyRepaymentTarget);
    const dailyTotalDebit = Math.ceil(dailyRepaymentTarget + dailyGatewayFee);

    // Upfront fee is paid separately and never deducted from disbursement principal
    const netDisbursedToLedger = amount;

    return {
        valid: true,
        requestedAmount: amount,
        facilityAmount: amount,
        upfrontInterest,
        upfrontInsurance,
        totalUpfrontFee,
        upfrontGatewayFee,
        upfrontTotalPayable,
        dailyRepaymentTarget,
        dailyGatewayFee,
        dailyTotalDebit,
        tenorWorkingDays: days,
        repaymentStart: 'Day 2 Post-Disbursement',
        netDisbursedToLedger
    };
}

function isBlockingSailFacility(facility) {
    if (!facility || typeof facility !== 'object') return false;
    const status = String(facility.status || '').trim().toUpperCase();
    if (status === 'REJECTED' || status === 'REPAID' || status === 'SETTLED') return false;
    const outstanding = roundMoney(
        facility.outstandingPrincipal ?? facility.outstandingBalance ?? 0
    );
    return BLOCKING_SAIL_STATUSES.has(status) || outstanding > 0;
}

function findBlockingSailFacility(facilitiesList = []) {
    if (!Array.isArray(facilitiesList)) return null;
    return facilitiesList.find((item) => isBlockingSailFacility(item)) || null;
}

function findSailMerchant(req, body = {}) {
    let payload = body;
    if (typeof payload === 'string') {
        try {
            payload = JSON.parse(payload);
        } catch (_) {
            payload = {};
        }
    }
    const q = req.query || {};
    return findMerchantAccountByIdentifier({
        phone:
            payload.merchantPhone ||
            payload.phone ||
            payload.mobile_num ||
            q.merchantPhone ||
            q.phone ||
            extractIdentifier(req),
        email: payload.email || q.email,
        customerIdentifier:
            payload.customerIdentifier ||
            payload.customer_identifier ||
            q.customerIdentifier ||
            q.customer_identifier,
        virtualNuban:
            payload.virtualNuban ||
            payload.nuban ||
            q.virtualNuban ||
            q.nuban
    });
}

function settleUpfrontFeeToCorporateWallet({
    merchantKey,
    merchantAccount,
    accountsMap,
    creditId,
    terms
}) {
    const feeAmount = roundMoney(terms.totalUpfrontFee || 0);
    const gatewayFee = roundMoney(terms.upfrontGatewayFee || sailTieredGatewayFee(feeAmount));
    const totalPayable = Math.ceil(feeAmount + gatewayFee);
    if (totalPayable <= 0) return { ok: true, feeAmount: 0, gatewayFee: 0, totalPayable: 0 };

    const currentMerchantBal = roundMoney(merchantAccount.balance || 0);
    if (currentMerchantBal < totalPayable) {
        return {
            ok: false,
            message: `Fund merchant wallet with at least ₦${formatMoneyNgn(totalPayable)} (Upfront ₦${formatMoneyNgn(feeAmount)} + Gateway Fee ₦${formatMoneyNgn(gatewayFee)}) before settling upfront charges (current balance: ₦${formatMoneyNgn(currentMerchantBal)}).`
        };
    }

    const nextMerchantBal = roundMoney(currentMerchantBal - totalPayable);
    merchantAccount.balance = nextMerchantBal;
    appendMerchantTransaction(merchantAccount, {
        type: 'DEBIT',
        service: 'SAIL_UPFRONT_FEE_PAYMENT',
        target: CORPORATE_BENEFICIARY_ACCOUNT,
        description: `Upfront Interest (₦${formatMoneyNgn(terms.upfrontInterest)}) + Insurance (₦${formatMoneyNgn(terms.upfrontInsurance)}) + Gateway Fee (₦${formatMoneyNgn(gatewayFee)}) for ${creditId}`,
        amount: totalPayable,
        principalAmount: feeAmount,
        gatewayCharge: gatewayFee,
        newBalance: nextMerchantBal,
        reference: `${creditId}-FEE`,
        status: 'SUCCESS'
    });

    accountsMap[merchantKey] = merchantAccount;
    saveAccounts(accountsMap);

    const corpCredit = creditMerchantWallet({
        phone: CORPORATE_MERCHANT_PHONE,
        virtualNuban: CORPORATE_VIRTUAL_NUBAN,
        amount: feeAmount,
        reference: `${creditId}-CORP-FEE`,
        service: 'SAIL_CORPORATE_UPFRONT_FEE',
        description: `Corporate Upfront Fee Settlement from ${merchantAccount.merchantName || merchantKey} (${creditId})`
    });

    return {
        ok: corpCredit.ok,
        message: corpCredit.message,
        feeAmount,
        gatewayFee,
        totalPayable,
        merchantBalance: nextMerchantBal,
        corporateBalance: corpCredit.balance
    };
}

function removeConflictingCreditRoutes(expressApp, pathsToRemove = []) {
    const stack = expressApp?._router?.stack;
    if (!Array.isArray(stack)) return;
    const targetSet = new Set(pathsToRemove);
    for (let i = stack.length - 1; i >= 0; i -= 1) {
        const layer = stack[i];
        const routePath = layer?.route?.path;
        if (!routePath) continue;
        const routePaths = Array.isArray(routePath) ? routePath : [routePath];
        if (routePaths.some((p) => targetSet.has(p))) {
            stack.splice(i, 1);
        }
    }
}

async function handleSailCreditApply(req, res) {
    try {
        let body = req.body || {};
        if (typeof body === 'string') {
            try {
                body = JSON.parse(body);
            } catch (_) {
                body = {};
            }
        }

        const found = findSailMerchant(req, body);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.key;
        const facilitiesMap = getSailFacilitiesMap();
        const existingList = Array.isArray(facilitiesMap[merchantKey]) ? facilitiesMap[merchantKey] : [];
        const blockingFacility = findBlockingSailFacility(existingList);

        if (blockingFacility) {
            const outstanding = roundMoney(
                blockingFacility.outstandingPrincipal ?? blockingFacility.outstandingBalance ?? 0
            );
            return res.status(409).json({
                status: 'error',
                code: 'ACTIVE_SAIL_FACILITY_EXISTS',
                canApply: false,
                eligible: false,
                hasActiveCredit: true,
                activeFacility: blockingFacility,
                outstandingPrincipal: outstanding,
                message: `Application blocked: facility ${blockingFacility.creditId} is currently ${blockingFacility.status} with ₦${formatMoneyNgn(outstanding)} outstanding.`
            });
        }

        const rawRequested = extractSailRequestedAmount(body);
        const terms = evaluateSailCreditTerms(
            rawRequested,
            body.tenorDays ?? body.tenor ?? SAIL_REPAYMENT_DAYS
        );

        if (!terms.valid) {
            console.warn('⚠️ SAIL Credit Apply 400 payload:', JSON.stringify(body));
            return res.status(400).json({
                status: 'error',
                message: stripApplicationWarningPrefix(terms.message),
                receivedKeys: Object.keys(body || {})
            });
        }

        const activeAccount = found.map[merchantKey] || found.account;
        const txCount = Array.isArray(activeAccount.transactions) ? activeAccount.transactions.length : 0;

        const nowIso = new Date().toISOString();
        const creditId = `SAIL-${Date.now()}`;
        const explicitApproval = Boolean(body.approve === true || body.approved === true || body.disburse === true);
        const payUpfrontFeeNow = Boolean(
            body.payUpfrontFee === true ||
            body.pay_upfront_fee === true ||
            body.settleUpfrontFee === true
        );

        let upfrontSettlement = null;
        if (payUpfrontFeeNow) {
            upfrontSettlement = settleUpfrontFeeToCorporateWallet({
                merchantKey,
                merchantAccount: activeAccount,
                accountsMap: found.map,
                creditId,
                terms
            });
            if (!upfrontSettlement.ok) {
                return res.status(400).json({
                    status: 'error',
                    message: stripApplicationWarningPrefix(upfrontSettlement.message)
                });
            }
        }

        const initialStatus = explicitApproval ? 'APPROVED_DISBURSED' : 'PENDING_REVIEW';
        const repaymentCard = buildSailRepaymentCard(terms.facilityAmount, terms.tenorWorkingDays);
        const facilityRecord = {
            creditId,
            merchantPhone: activeAccount.phone || merchantKey,
            merchantName: activeAccount.merchantName || body.merchantName || '',
            purpose: String(body.purpose || body.corridor || `SAIL Credit Line (${terms.tenorWorkingDays}d)`).trim(),
            status: initialStatus,
            evaluationMode: 'MANUAL_APPROVAL_REQUIRED',
            evaluatedTransactionsCount: txCount,
            upfrontFeePaid: Boolean(upfrontSettlement && upfrontSettlement.ok),
            corporateBeneficiaryAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            ...terms,
            outstandingPrincipal: terms.facilityAmount,
            repaymentCard,
            repaymentPaidDays: 0,
            repaymentMissedDays: 0,
            gatewayFeesCollected: upfrontSettlement && upfrontSettlement.ok ? (upfrontSettlement.gatewayFee || 0) : 0,
            disbursedAmount: explicitApproval ? terms.facilityAmount : 0,
            createdAt: nowIso,
            updatedAt: nowIso
        };

        facilitiesMap[merchantKey] = [facilityRecord, ...existingList];
        persistSailFacilitiesMap(facilitiesMap);

        if (explicitApproval) {
            const refreshedMap = loadAccounts();
            const refreshedAccount = refreshedMap[merchantKey] || activeAccount;
            const payoutAmt = terms.facilityAmount;
            const nextBalance = roundMoney(Number(refreshedAccount.balance || 0) + payoutAmt);
            facilityRecord.disbursedAmount = payoutAmt;
            refreshedAccount.balance = nextBalance;

            appendMerchantTransaction(refreshedAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: creditId,
                amount: payoutAmt,
                principalAmount: terms.requestedAmount,
                gatewayCharge: 0,
                newBalance: nextBalance,
                reference: creditId,
                status: 'SUCCESS'
            });

            recordAuditTransaction(creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: refreshedAccount.phone || merchantKey,
                creditId,
                requestedAmount: terms.requestedAmount,
                amount: payoutAmt,
                principalAmount: terms.requestedAmount,
                upfrontFee: terms.totalUpfrontFee,
                upfrontGatewayFee: terms.upfrontGatewayFee,
                disbursedAmount: payoutAmt,
                dailyRepaymentTarget: terms.dailyRepaymentTarget,
                status: 'APPROVED_DISBURSED'
            });

            refreshedMap[merchantKey] = refreshedAccount;
            saveAccounts(refreshedMap);

            return res.status(201).json({
                status: 'success',
                ok: true,
                canApply: false,
                eligible: false,
                hasActiveCredit: true,
                message: `SAIL Credit Line (${creditId}) for ₦${formatMoneyNgn(terms.requestedAmount)} approved and disbursed in full.`,
                requestedAmount: terms.requestedAmount,
                upfrontSettlement,
                facility: facilityRecord,
                balance: nextBalance
            });
        }

        const latestMap = loadAccounts();
        const latestBal = roundMoney((latestMap[merchantKey] || activeAccount).balance || 0);

        return res.status(201).json({
            status: 'success',
            ok: true,
            canApply: false,
            eligible: false,
            hasActiveCredit: true,
            message: upfrontSettlement && upfrontSettlement.ok
                ? `SAIL Credit Line (${creditId}) for ₦${formatMoneyNgn(terms.requestedAmount)} logged as PENDING_REVIEW and upfront fee (₦${formatMoneyNgn(upfrontSettlement.totalPayable)} incl. gateway fee) settled to corporate account.`
                : `SAIL Credit Line request (${creditId}) for ₦${formatMoneyNgn(terms.requestedAmount)} logged as PENDING_REVIEW.`,
            requestedAmount: terms.requestedAmount,
            upfrontSettlement,
            facility: facilityRecord,
            balance: latestBal
        });
    } catch (err) {
        console.error('❌ SAIL Credit Apply Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to submit SAIL Credit Line application.' });
    }
}

const SAIL_CREDIT_APPLY_PATHS = [
    '/api/v1/credit/apply',
    '/api/v1/credit/request',
    '/api/v1/sail/apply',
    '/api/credit/apply',
    '/api/credit/request',
    '/api/sail/apply'
];

removeConflictingCreditRoutes(app, SAIL_CREDIT_APPLY_PATHS);
app.post(SAIL_CREDIT_APPLY_PATHS, handleSailCreditApply);

app.get(['/api/v1/credit/status', '/api/v1/credit/status/:identifier', '/api/credit/status', '/api/credit/status/:identifier'], (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    const found = findSailMerchant(req);
    const merchantKey = found.account?.phone || found.key || normalizePhoneNumber(extractIdentifier(req)) || '';
    const facilitiesMap = getSailFacilitiesMap();
    const list = merchantKey && Array.isArray(facilitiesMap[merchantKey]) ? facilitiesMap[merchantKey] : [];
    const blockingFacility = findBlockingSailFacility(list);
    const latestRaw = blockingFacility || list[0] || null;
    const activeFacility = latestRaw ? {
        ...latestRaw,
        repaymentCard: buildSailRepaymentCard(
            latestRaw.facilityAmount || latestRaw.requestedAmount || 0,
            latestRaw.tenorWorkingDays || SAIL_REPAYMENT_DAYS,
            latestRaw.repaymentCard
        )
    } : null;

    const hasActiveCredit = Boolean(blockingFacility);
    const outstandingPrincipal = hasActiveCredit
        ? roundMoney(blockingFacility.outstandingPrincipal ?? blockingFacility.outstandingBalance ?? 0)
        : 0;

    return res.status(200).json({
        status: 'success',
        ok: true,
        identifier: merchantKey,
        eligible: !hasActiveCredit,
        canApply: !hasActiveCredit,
        hasActiveCredit,
        statusLabel: activeFacility?.status || 'NONE',
        available_limit: 100000,
        used_limit: outstandingPrincipal,
        outstandingPrincipal,
        balance: roundMoney(found.account?.balance || 0),
        latest: activeFacility,
        activeFacility: hasActiveCredit ? activeFacility : null,
        facilities: list
    });
});

app.post(['/api/v1/credit/repayment/run', '/api/credit/repayment/run'], (req, res) => {
    try {
        const body = req.body || {};
        const found = findSailMerchant(req, body);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.key;
        const facilitiesMap = getSailFacilitiesMap();
        const list = Array.isArray(facilitiesMap[merchantKey]) ? facilitiesMap[merchantKey] : [];
        if (!list.length) {
            return res.status(404).json({ status: 'error', message: 'No SAIL Credit Line found for this merchant.' });
        }

        const creditId = String(body.creditId || '').trim();
        const facility = creditId
            ? (list.find((f) => String(f.creditId) === creditId) || list[0])
            : (findBlockingSailFacility(list) || list[0]);

        const card = buildSailRepaymentCard(
            facility.facilityAmount || facility.requestedAmount || 0,
            facility.tenorWorkingDays || SAIL_REPAYMENT_DAYS,
            facility.repaymentCard
        );
        facility.repaymentCard = card;

        const slot = card.find((s) => s.mark === 'PENDING');
        if (!slot) {
            return res.status(400).json({ status: 'error', message: 'All 20 working-day repayment slots are already marked.' });
        }

        const activeAccount = found.map[merchantKey] || found.account;
        const currentBal = roundMoney(activeAccount.balance || 0);
        const dailyTarget = roundMoney(facility.dailyRepaymentTarget || slot.expectedAmount || 0);
        const gatewayFee = sailTieredGatewayFee(dailyTarget);
        const totalDebit = Math.ceil(dailyTarget + gatewayFee);
        const nowIso = new Date().toISOString();

        if (currentBal < totalDebit) {
            slot.mark = 'MISSED';
            slot.markedAt = nowIso;
            facility.repaymentMissedDays = Number(facility.repaymentMissedDays || 0) + 1;
            facility.updatedAt = nowIso;
            persistSailFacilitiesMap(facilitiesMap);

            return res.status(200).json({
                status: 'warning',
                ok: false,
                outcome: { status: 'MISSED', dayNumber: slot.dayNumber, requiredDebit: totalDebit, availableBalance: currentBal },
                facility,
                balance: currentBal
            });
        }

        const nextBalance = roundMoney(currentBal - totalDebit);
        const txRef = `SAIL-REP-${slot.dayNumber}-${Date.now()}`;
        const prevPrincipal = roundMoney(facility.outstandingPrincipal ?? facility.facilityAmount ?? 0);
        const nextPrincipal = Math.max(0, roundMoney(prevPrincipal - dailyTarget));

        activeAccount.balance = nextBalance;
        slot.mark = 'PAID';
        slot.reference = txRef;
        slot.markedAt = nowIso;

        facility.outstandingPrincipal = nextPrincipal;
        facility.repaymentPaidDays = Number(facility.repaymentPaidDays || 0) + 1;
        facility.gatewayFeesCollected = roundMoney(Number(facility.gatewayFeesCollected || 0) + gatewayFee);
        facility.status = nextPrincipal <= 0 ? 'REPAID' : facility.status;
        facility.updatedAt = nowIso;

        appendMerchantTransaction(activeAccount, {
            type: 'DEBIT',
            service: 'SAIL_CREDIT_DAILY_REPAYMENT',
            target: facility.creditId,
            amount: totalDebit,
            principalAmount: dailyTarget,
            gatewayCharge: gatewayFee,
            newBalance: nextBalance,
            reference: txRef,
            status: 'SUCCESS'
        });

        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);
        persistSailFacilitiesMap(facilitiesMap);

        return res.status(200).json({
            status: 'success',
            ok: true,
            canApply: nextPrincipal <= 0,
            eligible: nextPrincipal <= 0,
            outcome: { status: 'PAID', dayNumber: slot.dayNumber, dailyTarget, gatewayFee, totalDebit, reference: txRef },
            facility,
            balance: nextBalance
        });
    } catch (err) {
        console.error('❌ SAIL Repayment Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process SAIL repayment.' });
    }
});

app.get(['/api/v1/credit/applications', '/api/v1/credit/requests', '/api/credit/applications'], (req, res) => {
    try {
        const facilitiesMap = getSailFacilitiesMap();
        const rows = [];
        Object.keys(facilitiesMap || {}).forEach((phoneKey) => {
            const rawList = facilitiesMap[phoneKey];
            const items = Array.isArray(rawList) ? rawList : (rawList && typeof rawList === 'object' ? [rawList] : []);
            items.forEach((item) => {
                if (item && typeof item === 'object') {
                    const exactAmt = parseSailFacilityAmount(item.requestedAmount ?? item.facilityAmount ?? item.amount ?? 0);
                    rows.push({
                        ...item,
                        requestedAmount: Number.isFinite(exactAmt) ? exactAmt : 0,
                        facilityAmount: Number.isFinite(exactAmt) ? exactAmt : 0,
                        merchantPhone: item.merchantPhone || phoneKey
                    });
                }
            });
        });
        rows.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        return res.status(200).json({ status: 'success', ok: true, applications: rows });
    } catch (err) {
        console.error('❌ Credit Applications List Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to load credit applications.' });
    }
});

app.post(['/api/v1/credit/review', '/api/v1/credit/decision', '/api/credit/review'], (req, res) => {
    try {
        const body = req.body || {};
        const rawDecision = String(body.decision || body.status || body.action || '').trim().toUpperCase();
        const decision = (rawDecision === 'APPROVE' || rawDecision === 'APPROVED' || rawDecision === 'APPROVED_DISBURSED')
            ? 'APPROVED_DISBURSED'
            : ((rawDecision === 'REJECT' || rawDecision === 'REJECTED') ? 'REJECTED' : '');

        if (!decision) {
            return res.status(400).json({ status: 'error', message: 'Decision must be APPROVED or REJECTED.' });
        }

        const creditId = String(body.creditId || body.id || '').trim();
        const foundMerchant = findSailMerchant(req, body);
        const cleanPhone = foundMerchant.key || normalizePhoneNumber(body.merchantPhone || body.phone || '');
        const facilitiesMap = getSailFacilitiesMap();

        let targetPhone = cleanPhone;
        let targetList = targetPhone && Array.isArray(facilitiesMap[targetPhone]) ? facilitiesMap[targetPhone] : null;

        if (!targetList && creditId) {
            for (const key of Object.keys(facilitiesMap)) {
                const arr = Array.isArray(facilitiesMap[key]) ? facilitiesMap[key] : [];
                if (arr.some((f) => String(f.creditId) === creditId)) {
                    targetPhone = key;
                    targetList = arr;
                    break;
                }
            }
        }

        if (!targetList || !targetList.length) {
            return res.status(404).json({ status: 'error', message: 'Credit application not found.' });
        }

        const facility = creditId
            ? (targetList.find((f) => String(f.creditId) === creditId) || targetList[0])
            : targetList[0];

        if (facility.status === 'APPROVED_DISBURSED' || facility.status === 'REJECTED') {
            return res.status(400).json({
                status: 'error',
                message: `Application ${facility.creditId} is already ${facility.status}.`
            });
        }

        const exactRequested = parseSailFacilityAmount(facility.requestedAmount ?? facility.facilityAmount ?? facility.amount ?? 0);
        const safeRequested = Number.isFinite(exactRequested) ? exactRequested : 0;
        facility.requestedAmount = safeRequested;
        facility.facilityAmount = safeRequested;
        facility.outstandingPrincipal = safeRequested;
        facility.repaymentCard = buildSailRepaymentCard(
            safeRequested,
            facility.tenorWorkingDays || SAIL_REPAYMENT_DAYS,
            facility.repaymentCard
        );

        const nowIso = new Date().toISOString();
        facility.status = decision;
        facility.reviewedAt = nowIso;
        facility.updatedAt = nowIso;

        const found = findMerchantAccountByIdentifier({ phone: targetPhone });
        const merchantKey = found.key || targetPhone;
        const activeAccount = found.account || {};

        if (decision === 'APPROVED_DISBURSED' && found.account) {
            const payoutAmt = safeRequested;
            const nextBalance = roundMoney(Number(activeAccount.balance || 0) + payoutAmt);

            facility.disbursedAmount = payoutAmt;
            activeAccount.balance = nextBalance;

            appendMerchantTransaction(activeAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: facility.creditId,
                amount: payoutAmt,
                principalAmount: safeRequested,
                gatewayCharge: 0,
                newBalance: nextBalance,
                reference: facility.creditId,
                status: 'SUCCESS'
            });

            recordAuditTransaction(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: activeAccount.phone || merchantKey,
                creditId: facility.creditId,
                requestedAmount: safeRequested,
                amount: payoutAmt,
                principalAmount: safeRequested,
                disbursedAmount: payoutAmt,
                credited: true,
                status: 'APPROVED_DISBURSED'
            });

            found.map[merchantKey] = activeAccount;
            saveAccounts(found.map);
        } else {
            facility.disbursedAmount = 0;
            facility.outstandingPrincipal = 0;
            recordAuditTransaction(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: activeAccount.phone || merchantKey,
                creditId: facility.creditId,
                requestedAmount: safeRequested,
                amount: safeRequested,
                status: decision
            });
        }

        persistSailFacilitiesMap(facilitiesMap);

        return res.status(200).json({
            status: 'success',
            ok: true,
            message: `Credit request ${facility.creditId} for ₦${formatMoneyNgn(safeRequested)} marked as ${decision === 'APPROVED_DISBURSED' ? 'APPROVED (Full Principal)' : 'REJECTED'}.`,
            facility,
            balance: roundMoney(activeAccount.balance || 0)
        });
    } catch (err) {
        console.error('❌ Credit Review Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to update credit application status.' });
    }
});

// =========================================================================
// ONE-FIT-FOR-ALL STATEMENT, BENEFICIARY & SQUAD TRANSFER ROUTER (LOCKED)
// =========================================================================

var GATEWAY_TRANSFER_PATHS = [
    '/api/v1/wallet/transfer',
    '/api/v1/merchant/withdraw',
    '/api/v1/withdraw',
    '/api/wallet/transfer',
    '/api/merchant/withdraw',
    '/api/withdraw'
];

var GATEWAY_STATEMENT_PATHS = [
    '/api/v1/statement/:phone',
    '/api/v1/merchant/statement/:phone',
    '/api/statement/:phone'
];

var GATEWAY_RESOLVE_PATHS = [
    '/api/v1/wallet/resolve-account',
    '/api/v1/wallet/name-enquiry',
    '/api/wallet/resolve-account',
    '/api/resolve-account'
];

function normalizeSquadBaseUrl(rawUrl, secretKey) {
    const cleaned = String(rawUrl || '')
        .trim()
        .replace(/^\[+|\]+$/g, '')
        .replace(/^["']+|["']+$/g, '')
        .replace(/\/+$/, '');

    if (/^https?:\/\//i.test(cleaned)) {
        return cleaned;
    }

    return String(secretKey || '').startsWith('sandbox_')
        ? 'https://sandbox-api-d.squadco.com'
        : 'https://api-d.squadco.com';
}

var SQUAD_API_BASE = normalizeSquadBaseUrl(
    process.env.SQUAD_BASE_URL || process.env.SQUAD_API_BASE,
    process.env.SQUAD_SECRET_KEY
);

// Official Squad 6-digit NIP Bank Codes
var NIGERIAN_BANK_CODE_MAP = {
    'opay': '100004',
    'opay digital services': '100004',
    'opay digital services ltd': '100004',
    'opay digital services limited': '100004',
    'paycom': '100004',
    'palmpay': '100033',
    'palmpay limited': '100033',
    'kuda': '090267',
    'kuda microfinance bank': '090267',
    'moniepoint': '110007',
    'teamapt': '110007',
    'gtbank': '000013',
    'gtbank plc': '000013',
    'gtco': '000013',
    'guaranty trust bank': '000013',
    'access bank': '000014',
    'access bank plc': '000014',
    'zenith bank': '000015',
    'zenith bank plc': '000015',
    'first bank': '000016',
    'first bank of nigeria': '000016',
    'uba': '000004',
    'united bank for africa': '000004',
    'wema bank': '000017',
    'alat': '000017',
    'fidelity bank': '000007',
    'fcmb': '000003',
    'stanbic ibtc': '000012',
    'stanbicibtc bank': '000012',
    'sterling bank': '000001',
    'sterling': '000001',
    'union bank': '000018',
    'union': '000018',
    'polaris bank': '000008',
    'keystone bank': '000002',
    'ecobank': '000010',
    'jaiz bank': '000006',
    'unity bank': '000011',
    'heritage': '000020',
    'providus bank': '000023',
    'titan trust bank': '000025',
    'taj bank': '000026',
    'globus bank': '000027',
    'lotus bank': '000029',
    'premium trust bank': '000031',
    'optimus bank': '000036',
    'vfd mfb': '090110',
    'fairmoney microfinance bank': '090551',
    '9payment service bank': '120001',
    'hopepsb': '120002',
    'momo psb': '120003',
    'smartcash psb': '120004',
    'nombank mfb': '090645'
};

var LEGACY_3_TO_6_BANK_CODE = {
    '001': '000001',
    '002': '000002',
    '214': '000003',
    '033': '000004',
    '063': '000005',
    '301': '000006',
    '070': '000007',
    '076': '000008',
    '023': '000009',
    '050': '000010',
    '215': '000011',
    '221': '000012',
    '058': '000013',
    '044': '000014',
    '057': '000015',
    '011': '000016',
    '035': '000017',
    '032': '000018',
    '030': '000020',
    '068': '000021',
    '100': '000022',
    '101': '000023',
    '502': '000024',
    '102': '000025',
    '302': '000026',
    '103': '000027',
    '303': '000029',
    '105': '000031',
    '107': '000036',
    '082': '000002',
    '232': '000001',
    '50211': '090267'
};

function resolveTransferBankCode(rawCode, rawBankName) {
    const explicit = String(rawCode || '').trim();
    if (/^\d{6}$/.test(explicit)) return explicit;
    if (LEGACY_3_TO_6_BANK_CODE[explicit]) return LEGACY_3_TO_6_BANK_CODE[explicit];

    if (typeof resolveSquadBankCode === 'function') {
        try {
            const fromHelper = String(resolveSquadBankCode(explicit, rawBankName) || '').trim();
            if (/^\d{6}$/.test(fromHelper)) return fromHelper;
            if (LEGACY_3_TO_6_BANK_CODE[fromHelper]) return LEGACY_3_TO_6_BANK_CODE[fromHelper];
        } catch (_) {}
    }

    const normalized = String(rawBankName || '')
        .toLowerCase()
        .replace(/\b(plc|ltd|limited|bank|microfinance|mfb|nigeria)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (!normalized) return '';
    if (NIGERIAN_BANK_CODE_MAP[normalized]) return NIGERIAN_BANK_CODE_MAP[normalized];

    for (const [key, code] of Object.entries(NIGERIAN_BANK_CODE_MAP)) {
        if (normalized.includes(key) || key.includes(normalized)) return code;
    }

    return '';
}

function normalizeGatewayPhoneSafe(rawPhone) {
    if (typeof normalizeGatewayPhone === 'function') {
        try {
            const n = normalizeGatewayPhone(rawPhone);
            if (n) return n;
        } catch (_) {}
    }
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (digits.startsWith('234') && digits.length === 13) return '0' + digits.slice(3);
    if (digits.length === 10) return '0' + digits;
    return digits || String(rawPhone || '').trim();
}

function roundMoneySafe(value) {
    if (typeof roundMoney === 'function') {
        try {
            return roundMoney(value);
        } catch (_) {}
    }
    return Math.round(Number(value || 0) * 100) / 100;
}

function computeTieredGatewayFeeSafe(amount) {
    if (typeof computeTieredGatewayFee === 'function') {
        try {
            return roundMoneySafe(computeTieredGatewayFee(amount));
        } catch (_) {}
    }
    const n = Number(amount || 0);
    if (n >= 51000) return 30;
    if (n >= 21000) return 25;
    if (n >= 1000) return 20;
    return 10;
}

function persistMerchantRecordSafe(found, phone, merchant) {
    if (typeof saveMerchantEntry === 'function' && found) {
        try {
            saveMerchantEntry(found, phone, merchant);
            return;
        } catch (_) {}
    }
    if (found?.map && found?.key && typeof saveAccounts === 'function') {
        found.map[found.key] = merchant;
        saveAccounts(found.map);
    }
}

// Per-merchant mutex queue (prevents parallel multi-endpoint race conditions)
var _gatewayMutexChains = global._gatewayMutexChains || new Map();
global._gatewayMutexChains = _gatewayMutexChains;

async function runWithMerchantTransferLock(key, fn) {
    if (typeof withTransferLock === 'function') {
        return await withTransferLock(key, fn);
    }
    const lockKey = String(key || 'default');
    const prev = _gatewayMutexChains.get(lockKey) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => { release = resolve; });
    _gatewayMutexChains.set(lockKey, prev.then(() => next));
    await prev;
    try {
        return await fn();
    } finally {
        release();
        if (_gatewayMutexChains.get(lockKey) === next) {
            _gatewayMutexChains.delete(lockKey);
        }
    }
}

// Strictly alphanumeric Squad transaction reference: MERCHANTID_ALPHANUMERIC
function buildSquadTransactionRef(baseRef) {
    const merchantId = String(process.env.SQUAD_MERCHANT_ID || '').trim().replace(/[^a-zA-Z0-9]/g, '');
    const raw = String(baseRef || `TRF${Date.now()}`);
    const withoutPrefix = merchantId && raw.startsWith(`${merchantId}_`)
        ? raw.slice(merchantId.length + 1)
        : raw;
    const cleanRef = withoutPrefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 36);
    return merchantId ? `${merchantId}_${cleanRef}` : cleanRef;
}

async function lookupSquadBeneficiaryAccount({ bankCode, accountNumber }) {
    const secretKey = String(process.env.SQUAD_SECRET_KEY || '').trim();
    if (!secretKey) {
        return { ok: false, message: 'SQUAD_SECRET_KEY is not configured in Railway Variables.' };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
        const res = await fetch(`${SQUAD_API_BASE}/payout/account/lookup`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${secretKey}`,
                'Content-Type': 'application/json',
                'User-Agent': 'BL-Sovereign-Gateway/1.0 (+https://www.alltimebusiness.com.ng)'
            },
            body: JSON.stringify({
                bank_code: String(bankCode),
                account_number: String(accountNumber)
            }),
            signal: controller.signal
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok || payload?.success === false || !payload?.data?.account_name) {
            return {
                ok: false,
                status: res.status,
                message: payload?.message || `Account lookup HTTP ${res.status}`,
                raw: payload
            };
        }

        return {
            ok: true,
            bankCode: String(bankCode),
            accountNumber: String(payload.data.account_number || accountNumber),
            accountName: String(payload.data.account_name).trim(),
            raw: payload
        };
    } catch (err) {
        return {
            ok: false,
            message: err?.name === 'AbortError'
                ? 'Account lookup timed out.'
                : (err?.message || 'Account lookup failed.')
        };
    } finally {
        clearTimeout(timeout);
    }
}

async function dispatchSquadTransfer({
    reference,
    bankCode,
    bankName,
    accountNumber,
    accountName,
    amount,
    narration
}) {
    const secretKey = String(process.env.SQUAD_SECRET_KEY || '').trim();
    if (!secretKey) {
        return { ok: false, message: 'SQUAD_SECRET_KEY is not configured in Railway Variables.' };
    }

    const merchantId = String(process.env.SQUAD_MERCHANT_ID || '').trim();
    if (!merchantId) {
        return {
            ok: false,
            message: 'SQUAD_MERCHANT_ID is required in Railway Variables.'
        };
    }

    const amountKobo = Math.round(Number(amount || 0) * 100);
    if (!Number.isFinite(amountKobo) || amountKobo < 10000) {
        return { ok: false, message: 'Invalid transfer amount for Squad payout.' };
    }

    let resolvedAccountName = String(accountName || '').trim();
    if (!resolvedAccountName) {
        const lookup = await lookupSquadBeneficiaryAccount({ bankCode, accountNumber });
        if (!lookup.ok) {
            return {
                ok: false,
                message: `Beneficiary lookup failed (${lookup.message}). Note: Squad error 100464 means Payout/Transfer API is not yet enabled on Merchant ID ${merchantId} or Squad Ledger has ₦0 balance.`,
                raw: lookup.raw
            };
        }
        resolvedAccountName = lookup.accountName;
    }

    const squadTxRef = buildSquadTransactionRef(reference);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
        const res = await fetch(`${SQUAD_API_BASE}/payout/transfer`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${secretKey}`,
                'Content-Type': 'application/json',
                'User-Agent': 'BL-Sovereign-Gateway/1.0 (+https://www.alltimebusiness.com.ng)'
            },
            body: JSON.stringify({
                remark: String(narration || bankName || 'BL Sovereign Gateway Transfer').replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 80),
                bank_code: String(bankCode),
                currency_id: 'NGN',
                amount: String(amountKobo),
                account_number: String(accountNumber),
                transaction_reference: squadTxRef,
                account_name: resolvedAccountName
            }),
            signal: controller.signal
        });

        const payload = await res.json().catch(() => ({}));
        const data = payload?.data || {};
        if (!res.ok || payload?.success === false) {
            return {
                ok: false,
                message: payload?.message || `Squad payout HTTP ${res.status}`,
                raw: payload
            };
        }

        return {
            ok: true,
            providerReference: data.transaction_reference || squadTxRef,
            nipSessionId: data.nip_transaction_reference || undefined,
            accountName: resolvedAccountName,
            raw: payload
        };
    } catch (err) {
        return {
            ok: false,
            message: err?.name === 'AbortError'
                ? 'Squad payout timed out after 15s.'
                : (err?.message || 'Squad payout request failed.')
        };
    } finally {
        clearTimeout(timeout);
    }
}

if (typeof removeConflictingCreditRoutes === 'function') {
    removeConflictingCreditRoutes(app, [
        ...GATEWAY_TRANSFER_PATHS,
        ...GATEWAY_STATEMENT_PATHS,
        ...GATEWAY_RESOLVE_PATHS
    ]);
}

app.get(GATEWAY_STATEMENT_PATHS, (req, res) => {
    try {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        const rawPhone = String(req.params.phone || '').trim();
        const phone = normalizeGatewayPhoneSafe(rawPhone);
        const found = typeof findMerchantAccountByIdentifier === 'function'
            ? findMerchantAccountByIdentifier({ phone })
            : { account: (typeof lookupMerchantRecord === 'function' ? lookupMerchantRecord(phone) : null) };
        const merchant = found?.account || (typeof lookupMerchantRecord === 'function' ? lookupMerchantRecord(phone) : null) || {};
        const corporateProfile = typeof GATEWAY_CORPORATE_PROFILE === 'object'
            ? {
                address: '13/15 Ade Akinsanya Street, Laketu, Ikorodu, Lagos, Nigeria',
                ...GATEWAY_CORPORATE_PROFILE
            }
            : {
                companyName: 'ALL TIME BUSINESS LTD',
                rcNumber: '950444',
                address: '13/15 Ade Akinsanya Street, Laketu, Ikorodu, Lagos, Nigeria'
            };

        return res.status(200).json({
            status: 'success',
            corporate: corporateProfile,
            merchant: {
                name: merchant.merchantName || merchant.fullName || merchant.businessName || merchant.name || 'Merchant',
                phone,
                email: merchant.email || '',
                address: typeof formatStatementMerchantAddress === 'function'
                    ? formatStatementMerchantAddress(merchant)
                    : (merchant.address || 'Address on file (Onboarding)'),
                virtualAccount: {
                    bank: merchant.virtualBank || 'GTCO (Guaranty Trust Bank)',
                    accountNumber: merchant.virtualNuban || merchant.accountNumber || '',
                    accountName: merchant.accountName || corporateProfile.companyName
                },
                currentBalance: roundMoneySafe(merchant.balance ?? 0)
            },
            entries: Array.isArray(merchant.transactions) ? merchant.transactions : []
        });
    } catch (err) {
        console.error('❌ Statement lookup error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Statement lookup failed.' });
    }
});

app.post(GATEWAY_RESOLVE_PATHS, async (req, res) => {
    try {
        const { bankCode, bankName, bank, accountNumber } = req.body || {};
        const destBank = bankName || bank;
        const resolvedCode = resolveTransferBankCode(bankCode, destBank);
        const cleanAcct = String(accountNumber || '').replace(/\D/g, '');

        if (!resolvedCode || !/^\d{10}$/.test(cleanAcct)) {
            return res.status(400).json({
                status: 'error',
                message: 'Provide a valid bank and 10-digit accountNumber.'
            });
        }

        const result = await lookupSquadBeneficiaryAccount({
            bankCode: resolvedCode,
            accountNumber: cleanAcct
        });
        if (!result?.ok) {
            return res.status(400).json({ status: 'error', message: result?.message || 'Unable to resolve account.' });
        }
        return res.status(200).json({ status: 'success', beneficiary: result });
    } catch (err) {
        console.error('❌ Account resolve error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Beneficiary lookup failed.' });
    }
});

async function handleGatewayTransfer(req, res) {
    try {
        const body = req.body || {};
        const rawPhone = String(body.merchantPhone || body.phone || '').trim();
        const phone = normalizeGatewayPhoneSafe(rawPhone);
        const cleanAcct = String(body.accountNumber || '').replace(/\D/g, '');
        const destBank = String(body.bankName || body.bank || '').trim();
        const numericAmount = roundMoneySafe(body.amount);
        const pin = String(body.transferPin || body.pin || '').trim();

        if (!phone || !/^\d{10}$/.test(cleanAcct) || !Number.isFinite(numericAmount) || numericAmount < 100) {
            return res.status(400).json({
                status: 'error',
                message: 'Provide merchantPhone, 10-digit accountNumber, and amount >= ₦100.'
            });
        }
        if (!/^\d{4}$/.test(pin)) {
            return res.status(400).json({
                status: 'error',
                message: 'A 4-digit Transfer PIN is required.'
            });
        }

        const resolvedBankCode = resolveTransferBankCode(body.bankCode, destBank);
        if (!resolvedBankCode) {
            return res.status(400).json({
                status: 'error',
                message: `Unsupported or missing bank code for ${destBank || 'destination bank'}.`
            });
        }

        const gatewayCharge = computeTieredGatewayFeeSafe(numericAmount);
        const totalDebitAmount = roundMoneySafe(numericAmount + gatewayCharge);

        // Serialize per-merchant transfers so parallel route fallbacks cannot race on balance
        return await runWithMerchantTransferLock(phone, async () => {
            const found = typeof findMerchantAccountByIdentifier === 'function'
                ? findMerchantAccountByIdentifier({ phone })
                : { account: null, map: null, key: phone };

            const merchant = found?.account;
            if (!merchant) {
                return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
            }
            if (merchant.transactionPin && String(merchant.transactionPin) !== pin) {
                return res.status(401).json({ status: 'error', message: 'Invalid Transfer PIN.' });
            }

            const transferRef = buildSquadTransactionRef(
                body.idempotencyKey || req.header('Idempotency-Key') || `BLSGTRF${Date.now()}`
            );

            merchant.transactions = Array.isArray(merchant.transactions) ? merchant.transactions : [];
            const existingTx = merchant.transactions.find((t) => t.reference === transferRef);
            if (existingTx) {
                if (existingTx.status === 'DISPATCHED' || existingTx.status === 'SUCCESS') {
                    return res.status(200).json({
                        status: 'success',
                        duplicate: true,
                        reference: transferRef,
                        balance: roundMoneySafe(merchant.balance ?? 0),
                        message: 'Transfer already dispatched.'
                    });
                }
                return res.status(409).json({
                    status: 'error',
                    reference: transferRef,
                    message: 'Duplicate failed reference. Generate a new reference before retrying.'
                });
            }

            const currentBalance = roundMoneySafe(merchant.balance ?? 0);
            if (currentBalance < totalDebitAmount) {
                return res.status(400).json({
                    status: 'error',
                    message: `Insufficient ledger balance. Need ₦${totalDebitAmount.toFixed(2)} (₦${numericAmount.toFixed(2)} + ₦${gatewayCharge.toFixed(2)} gateway fee).`
                });
            }

            const nextBalance = roundMoneySafe(currentBalance - totalDebitAmount);
            merchant.balance = nextBalance;
            const txEntry = {
                date: new Date().toISOString(),
                reference: transferRef,
                description: body.narration || `Transfer to ${body.accountName || destBank || 'Bank'} (${cleanAcct})`,
                amount: -totalDebitAmount,
                principalAmount: numericAmount,
                gatewayCharge,
                status: 'DISPATCHING'
            };
            merchant.transactions.unshift(txEntry);
            persistMerchantRecordSafe(found, phone, merchant);

            const payout = await dispatchSquadTransfer({
                reference: transferRef,
                bankCode: resolvedBankCode,
                bankName: destBank,
                accountNumber: cleanAcct,
                accountName: body.accountName,
                amount: numericAmount,
                narration: body.narration || 'BL Sovereign Gateway Transfer'
            });

            if (!payout?.ok) {
                console.error('❌ Squad payout rejected:', {
                    baseUrl: SQUAD_API_BASE,
                    reference: transferRef,
                    bankCode: resolvedBankCode,
                    accountNumber: cleanAcct,
                    amount: numericAmount,
                    reason: payout?.message,
                    raw: payout?.raw
                });
                // Re-read current balance inside lock before refunding so no concurrent credit/debit is lost
                merchant.balance = roundMoneySafe(Number(merchant.balance ?? 0) + totalDebitAmount);
                txEntry.status = 'REVERSED';
                txEntry.failureReason = payout?.message || 'Squad transfer failed';
                persistMerchantRecordSafe(found, phone, merchant);

                return res.status(502).json({
                    status: 'error',
                    reference: transferRef,
                    amount: numericAmount,
                    gatewayCharge,
                    totalDebited: 0,
                    providerError: payout?.message || 'Squad payout rejected',
                    message: payout?.message || 'Squad transfer failed; ledger balance refunded.'
                });
            }

            txEntry.status = 'DISPATCHED';
            txEntry.providerReference = payout.providerReference;
            if (payout.nipSessionId) txEntry.nipSessionId = payout.nipSessionId;
            persistMerchantRecordSafe(found, phone, merchant);

            return res.status(200).json({
                status: 'success',
                channel: 'SQUAD_TRANSFER',
                reference: transferRef,
                providerReference: payout.providerReference,
                nipSessionId: payout.nipSessionId,
                beneficiary: {
                    bankCode: resolvedBankCode,
                    bankName: destBank,
                    accountNumber: cleanAcct,
                    accountName: payout.accountName || body.accountName || undefined
                },
                amount: numericAmount,
                gatewayCharge,
                totalDebited: totalDebitAmount,
                balance: merchant.balance,
                message: 'Transfer dispatched via Squad rail.'
            });
        });
    } catch (err) {
        console.error('❌ Gateway transfer error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Transfer processing error.' });
    }
}

app.post(GATEWAY_TRANSFER_PATHS, handleGatewayTransfer);

// =========================================================================
// DISPUTES, AUDIT LEDGER & RECONCILIATION ENDPOINTS
// =========================================================================

app.post(['/api/v1/disputes/file', '/api/disputes/file'], async (req, res) => {
    try {
        const body = req.body || {};
        const txRef = String(body.txRef || body.reference || body.transactionRef || '').trim();
        const reason = String(body.reason || 'OTHER').trim().toUpperCase();
        const details = String(body.details || body.description || '').trim();

        if (!txRef) {
            return res.status(400).json({ status: 'error', message: 'txRef is required to file a dispute.' });
        }

        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier
        });
        const merchantKey = found.account?.phone || found.key || normalizePhoneNumber(body.phone || '') || 'UNASSIGNED';

        const disputeId = `DSP-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const nowIso = new Date().toISOString();
        const disputesMap = loadDisputes();

        const disputeRecord = {
            disputeId,
            txRef,
            merchantPhone: merchantKey,
            merchantName: found.account?.merchantName || MASTER_SQUAD_ACCOUNT_NAME,
            reason: DISPUTE_REASONS.includes(reason) ? reason : 'OTHER',
            details,
            corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            status: 'OPEN',
            resolution: null,
            createdAt: nowIso,
            updatedAt: nowIso
        };

        disputesMap[disputeId] = disputeRecord;
        saveDisputes(disputesMap);

        const txns = loadProcessedTxns();
        if (txns[txRef]) {
            txns[txRef].disputeStatus = 'OPEN';
            txns[txRef].disputeId = disputeId;
            txns[txRef].updatedAt = nowIso;
            saveProcessedTxns(txns);
        }

        appendAuditEvent('DISPUTE_FILED', disputeRecord);

        if (found.account?.email) {
            await dispatchEmail(
                found.account.email,
                `Dispute Logged (${disputeId}) — ${txRef}`,
                `<p>Dispute <strong>${disputeId}</strong> has been logged for transaction <strong>${txRef}</strong> (${disputeRecord.reason}).</p>`
            );
        }

        return res.status(201).json({
            status: 'success',
            dispute: disputeRecord
        });
    } catch (err) {
        console.error('❌ Dispute File Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to file dispute.' });
    }
});

app.get(['/api/v1/disputes', '/api/disputes'], (req, res) => {
    const disputesMap = loadDisputes();
    const list = Object.values(disputesMap || {}).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    return res.status(200).json({ status: 'success', disputes: list });
});

app.get(['/api/v1/audit/transactions', '/api/audit/transactions'], (req, res) => {
    const txns = loadProcessedTxns();
    const list = Object.values(txns || {}).sort(
        (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
    );
    return res.status(200).json({
        status: 'success',
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        count: list.length,
        transactions: list
    });
});

app.get(['/api/v1/debug/ledger', '/api/debug/ledger'], (req, res) => {
    const accountsMap = loadAccounts();
    const processedTxns = loadProcessedTxns();
    const pendingOrders = loadPendingOrders();
    const allAccounts = Object.entries(accountsMap || {});
    const allTx = Object.entries(processedTxns || {});

    return res.status(200).json({
        status: 'success',
        ok: true,
        dataDir: DATA_DIR,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        counts: {
            merchants: allAccounts.length,
            processed_transactions: allTx.length,
            pending_orders: Object.keys(pendingOrders || {}).length
        },
        merchantCount: allAccounts.length,
        accounts: accountsMap,
        merchants: allAccounts,
        transactions: allTx.slice(-25),
        processedTransactionsCount: allTx.length,
        pendingOrdersCount: Object.keys(pendingOrders || {}).length
    });
});

// =========================================================================
// SOVEREIGN GATEWAY RAIL + TREASURY BRIDGE (UNIFIED SINGLE BLOCK)
// =========================================================================

(() => {
    const expressApp = app;
    if (globalThis.__BLSG_PAIRGATE_RAIL__) {
        globalThis.__BLSG_PAIRGATE_RAIL__.registerPairgateRoutes(expressApp, globalThis.ledgerStore);
        return;
    }

    const DISABLE_UNKNOWN_CUSTOMER_LABEL =
        String(process.env.DISABLE_UNKNOWN_CUSTOMER_LABEL || 'true').toLowerCase() === 'true';

    const PLACEHOLDER_BENEFICIARY_NAMES = new Set([
        'unknown customer',
        'unknown',
        'n/a',
        'na',
        'none',
        'null',
        'undefined',
        'customer',
        'verified account'
    ]);

    const sanitizeBeneficiaryName = (rawName, fallback = '') => {
        const cleaned = String(rawName || '').trim();
        if (!cleaned) return fallback;
        if (DISABLE_UNKNOWN_CUSTOMER_LABEL && PLACEHOLDER_BENEFICIARY_NAMES.has(cleaned.toLowerCase())) {
            return fallback;
        }
        return cleaned;
    };

    const PAIRGATE_CONFIG = Object.freeze({
        baseUrl: (process.env.PAIRGATE_BASE_URL || 'https://pairgate.com/api/v1')
            .trim()
            .replace(/^\[+|\]+$/g, '')
            .replace(/\/+$/, ''),
        apiKey: String(process.env.PAIRGATE_LIVE_KEY || process.env.PAIRGATE_API_KEY || '').trim(),
        secretKey: String(process.env.PAIRGATE_SECRET_KEY || '').trim(),
        webhookSecret: String(process.env.PAIRGATE_WEBHOOK_SECRET || '').trim(),
        useTestPrefix: String(process.env.PAIRGATE_TEST_MODE || 'false').toLowerCase() === 'true',
        airtimePath: String(process.env.PAIRGATE_AIRTIME_PATH || process.env.PAIRGATE_PATH_AIRTIME || '').trim(),
        dataPath: String(process.env.PAIRGATE_DATA_PATH || process.env.PAIRGATE_PATH_DATA_PURCHASE || '').trim(),
        bettingPath: String(process.env.PAIRGATE_BETTING_PATH || process.env.PAIRGATE_PATH_BETTING_PURCHASE || '').trim(),
        cablePath: String(process.env.PAIRGATE_CABLE_PATH || '').trim(),
        electricityPath: String(process.env.PAIRGATE_ELECTRICITY_PATH || '').trim(),
        epinPath: String(process.env.PAIRGATE_EPIN_PATH || '').trim(),
        allowCatalogFallback: String(process.env.PAIRGATE_ALLOW_CATALOG_FALLBACK || 'true').toLowerCase() === 'true',
        billFeeNgn: Number(process.env.PAIRGATE_BILL_FEE_NGN || 50),
        epinFeeNgn: Number(process.env.PAIRGATE_EPIN_FEE_NGN || 50),
        waecMinPriceNgn: Number(process.env.WAEC_MIN_PRICE_NGN || 4500),
        corporateVa: Object.freeze({
            bankName: process.env.CORPORATE_VA_BANK_NAME || CORPORATE_BENEFICIARY_BANK || 'GTBank',
            accountNumber: process.env.CORPORATE_VA_ACCOUNT_NUMBER || CORPORATE_BENEFICIARY_ACCOUNT,
            accountName: process.env.CORPORATE_VA_ACCOUNT_NAME || MASTER_SQUAD_ACCOUNT_NAME || 'ALL TIME BUSINESS LTD'
        })
    });

    const PAIRGATE_FALLBACK_CABLE_PACKAGES = Object.freeze({
        showmax: [
            { code: 'showmax-ent-mobile', name: 'Entertainment Mobile 1 Month Voucher', price: 2000 },
            { code: 'showmax-epl-mobile', name: 'Premier League Mobile 1 Month Voucher', price: 3600 },
            { code: 'showmax-ent-all', name: 'Entertainment (all Devices) 1 Month Voucher', price: 4500 },
            { code: 'showmax-ent-epl-mobile', name: 'Entertainment Mobile + Premier League Mobile 1 Month Voucher', price: 6500 },
            { code: 'showmax-ent-epl-all', name: 'Entertainment (all Devices) + Premier League Mobile - 1 Month Voucher', price: 6500 }
        ],
        gotv: [
            { code: 'gotv-smallie-monthly', name: 'Gotv Smallie Monthly', price: 1900 },
            { code: 'gotv-jinja', name: 'Gotv Jinja Bouquet Month 1', price: 3900 },
            { code: 'gotv-smallie-quarterly', name: 'Gotv Smallie Quarterly', price: 5100 },
            { code: 'gotv-jolli', name: 'Gotv Jolli Bouquet Month 1', price: 5800 },
            { code: 'gotv-max', name: 'Gotv Max Month 1', price: 8500 },
            { code: 'gotv-supa', name: 'Gotv Supa', price: 11400 },
            { code: 'gotv-smallie-yearly', name: 'Gotv Smallie Yearly', price: 15000 },
            { code: 'gotv-supa-plus', name: 'Gotv Supa Plus', price: 16800 }
        ],
        dstv: [
            { code: 'dstv-padi', name: 'DStv Padi Monthly', price: 3600 },
            { code: 'dstv-yanga', name: 'DStv Yanga Monthly', price: 5100 },
            { code: 'dstv-confam', name: 'DStv Confam Monthly', price: 9300 },
            { code: 'dstv-compact', name: 'DStv Compact Monthly', price: 15700 },
            { code: 'dstv-compact-plus', name: 'DStv Compact Plus Monthly', price: 25000 },
            { code: 'dstv-premium', name: 'DStv Premium Monthly', price: 37000 }
        ],
        startimes: [
            { code: 'startimes-nova-weekly', name: 'Nova Weekly', price: 1200 },
            { code: 'startimes-basic-weekly', name: 'Basic Weekly', price: 1700 },
            { code: 'startimes-nova-monthly', name: 'Nova Monthly', price: 3500 },
            { code: 'startimes-basic-monthly', name: 'Basic Monthly', price: 5100 },
            { code: 'startimes-smart-monthly', name: 'Smart Monthly', price: 7000 },
            { code: 'startimes-classic-monthly', name: 'Classic Monthly', price: 7400 },
            { code: 'startimes-super-monthly', name: 'Super Monthly', price: 11500 }
        ]
    });

    const PAIRGATE_FALLBACK_EPIN_CATALOG = Object.freeze([
        { code: 'waec', name: 'WAEC Result Checker PIN', price: Math.max(4500, PAIRGATE_CONFIG.waecMinPriceNgn) },
        { code: 'neco', name: 'NECO Result Token', price: 1500 },
        { code: 'jamb', name: 'JAMB UTME / DE PIN', price: 4700 },
        { code: 'nabteb', name: 'NABTEB Result Checker PIN', price: 1500 }
    ]);

    const PAIRGATE_BETTING_PROVIDERS = Object.freeze(
        STANDALONE_BETTING_BOOKMAKERS.map((b) => ({ id: b.id, code: b.id, name: b.name }))
    );

    const NETWORK_MAP = Object.freeze({
        '01': 'mtn', mtn: 'mtn', 'mtn nigeria': 'mtn',
        '02': 'glo', glo: 'glo', 'glo nigeria': 'glo',
        '03': '9mobile', '9mobile': '9mobile', t2: '9mobile',
        '04': 'airtel', airtel: 'airtel', 'airtel nigeria': 'airtel'
    });

    const normalizeNetwork = (raw) =>
        NETWORK_MAP[String(raw || '').trim().toLowerCase()] || String(raw || '').trim().toLowerCase();

    const normalizeCableProvider = (raw) => {
        const key = String(raw || '').trim().toLowerCase();
        const map = { dstv: 'dstv', gotv: 'gotv', startimes: 'startimes', showmax: 'showmax' };
        return map[key] || key.split(/\s+/)[0];
    };

    const normalizeDiscoProvider = (raw) => {
        const key = String(raw || '').trim().toLowerCase();
        const map = {
            '01': 'ekedc', '02': 'ikedc', '03': 'aedc', '04': 'kedco',
            '05': 'phedc', '06': 'jedc', '07': 'ibedc', '08': 'kaedc',
            '09': 'eedc', '10': 'bedc', '11': 'yedc', '12': 'aba'
        };
        return map[key] || key;
    };

    const createTreasuryLedgerBridge = (targetApp) => {
        const bridge = {
            async getWallet(phone) {
                const hit = findMerchantAccountByIdentifier({ phone });
                return hit.account
                    ? { phone: normalizePhoneNumber(phone), balance: roundMoney(hit.account.balance || 0) }
                    : null;
            },
            async debitWallet(phone, amount, reference, meta = {}) {
                const debit = Number(amount || 0);
                if (!(debit > 0)) return { ok: false, error: 'Invalid debit amount' };
                const hit = findMerchantAccountByIdentifier({ phone });
                if (!hit.account || !hit.key) return { ok: false, error: 'Merchant wallet not found' };
                const current = roundMoney(hit.account.balance || 0);
                if (current < debit) return { ok: false, error: 'Insufficient Gateway Wallet balance' };
                hit.account.balance = roundMoney(current - debit);
                appendMerchantTransaction(hit.account, {
                    reference,
                    type: 'DEBIT',
                    service: meta.category || 'GATEWAY_RAIL',
                    amount: -debit,
                    status: 'SUCCESS'
                });
                hit.map[hit.key] = hit.account;
                saveAccounts(hit.map);
                return { ok: true, balance: hit.account.balance };
            },
            async creditWallet(phone, amount, reference, meta = {}) {
                const credit = Number(amount || 0);
                if (!(credit > 0)) return { ok: false, error: 'Invalid credit amount' };
                const hit = ensureMerchantForCredit({ phone });
                if (!hit.account || !hit.key) return { ok: false, error: 'Merchant wallet not found' };
                hit.account.balance = roundMoney(Number(hit.account.balance || 0) + credit);
                appendMerchantTransaction(hit.account, {
                    reference,
                    type: 'CREDIT',
                    service: meta.category || 'REVERSAL',
                    amount: credit,
                    status: meta.category === 'WEBHOOK_REVERSAL' || meta.originalReference ? 'REVERSED' : 'SUCCESS'
                });
                hit.map[hit.key] = hit.account;
                saveAccounts(hit.map);
                return { ok: true, balance: hit.account.balance };
            },
            async getVirtualAccount(phone) {
                const hit = findMerchantAccountByIdentifier({ phone });
                return hit.account?.virtualNuban
                    ? {
                        bankName: hit.account.virtualBank || MASTER_SQUAD_BANK,
                        accountNumber: hit.account.virtualNuban,
                        accountName: hit.account.virtualAccountName || MASTER_SQUAD_ACCOUNT_NAME
                    }
                    : null;
            },
            async getTransaction(reference) {
                const map = loadAccounts();
                for (const acct of Object.values(map)) {
                    const hit = (acct?.transactions || []).find((t) => t.reference === reference);
                    if (hit) return hit;
                }
                return null;
            },
            async reconcileReversal(reference, event = {}) {
                const tx = await bridge.getTransaction(reference);
                if (!tx || tx.status === 'REVERSED') return { ok: true, idempotent: true };
                const refundAmt = Math.abs(Number(event.amount ?? tx.amount ?? 0));
                if (!(refundAmt > 0)) return { ok: false };
                return bridge.creditWallet(
                    event.phone || event.merchantPhone || tx.phone || CORPORATE_MERCHANT_PHONE,
                    refundAmt,
                    `REV-${reference}`,
                    { category: 'WEBHOOK_REVERSAL', originalReference: reference }
                );
            },
            async reconcileSuccess(reference) {
                const map = loadAccounts();
                for (const [key, acct] of Object.entries(map)) {
                    const txs = Array.isArray(acct?.transactions) ? acct.transactions : [];
                    const idx = txs.findIndex((t) => t.reference === reference);
                    if (idx !== -1) {
                        txs[idx] = { ...txs[idx], reconciled: true, reconciledAt: new Date().toISOString() };
                        acct.transactions = txs;
                        map[key] = acct;
                        saveAccounts(map);
                        return { ok: true, reconciled: true };
                    }
                }
                return { ok: false };
            }
        };
        if (targetApp?.locals) targetApp.locals.treasuryLedgerStore = bridge;
        globalThis.ledgerStore = bridge;
        return bridge;
    };

    const pairgateRequest = async (reqPath, { method = 'GET', body, silent404 = false } = {}) => {
        const apiKey = String(
            process.env.PAIRGATE_LIVE_KEY || process.env.PAIRGATE_API_KEY || PAIRGATE_CONFIG.apiKey || ''
        ).trim();
        const headers = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache'
        };
        if (apiKey) {
            headers.Authorization = apiKey.startsWith('Bearer ') ? apiKey : `Bearer ${apiKey}`;
        }

        const cleanPath = `/${String(reqPath || '').replace(/^\/+/, '')}`;
        const targetPath = (/\/api\/v\d+$/i.test(PAIRGATE_CONFIG.baseUrl) && /^\/api\/v\d+\//i.test(cleanPath))
            ? cleanPath.replace(/^\/api\/v\d+/i, '')
            : cleanPath;
        const testSegment = PAIRGATE_CONFIG.useTestPrefix && !/^\/test\b/i.test(targetPath)
            ? `/test${targetPath}`
            : targetPath;
        const fullUrl = `${PAIRGATE_CONFIG.baseUrl}${testSegment}`;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
            const res = await fetch(fullUrl, {
                method,
                headers,
                body: body ? JSON.stringify(body) : undefined,
                signal: controller.signal
            });
            const rawText = await res.text().catch(() => '');
            let data = {};
            try {
                data = rawText ? JSON.parse(rawText) : {};
            } catch (_) {
                data = { message: rawText.slice(0, 300) || `Upstream HTTP ${res.status}` };
            }
            if (!res.ok && !(silent404 && res.status === 404)) {
                console.warn('⚠️ Settlement rail upstream notice', {
                    method,
                    url: fullUrl,
                    status: res.status,
                    message: data?.message || data?.error || ''
                });
            }
            return { ok: res.ok, status: res.status, url: fullUrl, data };
        } catch (err) {
            const code = err?.cause?.code || err?.name || 'UPSTREAM_ERROR';
            return {
                ok: false,
                status: err?.name === 'AbortError' ? 504 : 502,
                url: fullUrl,
                code,
                data: { message: err?.message || 'Upstream settlement unavailable', code }
            };
        } finally {
            clearTimeout(timeout);
        }
    };

    const pairgateRequestFirstMatch = async (paths, opts = {}) => {
        const list = paths.filter(Boolean);
        let last = { ok: false, status: 502, data: { message: 'Upstream settlement route unavailable' } };
        for (let i = 0; i < list.length; i += 1) {
            const res = await pairgateRequest(list[i], { ...opts, silent404: i < list.length - 1 });
            if (res.ok) return res;
            last = res;
            if (res.status !== 404) return res;
        }
        return last;
    };

    const settleWithLedgerAndReversal = async ({
        merchantPhone,
        reference,
        category,
        debitAmount,
        feeAmount,
        dispatchFn,
        ledgerStore,
        app: targetApp
    }) => {
        const store = ledgerStore || createTreasuryLedgerBridge(targetApp);
        const totalDebit = Number(debitAmount) + Number(feeAmount || 0);
        if (!merchantPhone || !(Number(debitAmount) > 0) || !(totalDebit > 0)) {
            return { ok: false, status: 400, error: 'Invalid merchant or debit amount' };
        }
        const wallet = await store.getWallet(merchantPhone);
        if (!wallet || Number(wallet.balance || 0) < totalDebit) {
            return { ok: false, status: 402, error: 'Insufficient Gateway Wallet balance' };
        }
        const debited = await store.debitWallet(merchantPhone, totalDebit, reference, { category, debitAmount, feeAmount });
        if (!debited?.ok) {
            return { ok: false, status: 409, error: debited?.error || 'Wallet debit conflict' };
        }

        try {
            const dispatch = await dispatchFn();
            if (!dispatch?.ok) {
                await store.creditWallet(merchantPhone, totalDebit, `REV-${reference}`, {
                    category,
                    originalReference: reference
                });
                const after = await store.getWallet(merchantPhone);
                return {
                    ok: false,
                    status: dispatch?.status || 502,
                    upstreamStatus: dispatch?.status || 502,
                    upstreamUrl: dispatch?.url || '',
                    error: dispatch?.error || 'Upstream settlement unavailable; wallet auto-refunded',
                    transaction: {
                        reference,
                        status: 'FAILED',
                        refunded: true,
                        balanceAfter: after?.balance
                    }
                };
            }
            const after = await store.getWallet(merchantPhone);
            const rawData = dispatch.data?.data || dispatch.data || {};
            const customerName = sanitizeBeneficiaryName(
                dispatch.customerName || rawData.customer_name || rawData.account_name || ''
            );
            return {
                ok: true,
                status: 200,
                upstreamStatus: dispatch?.status || 200,
                newBalance: after?.balance,
                dispatch: dispatch.data,
                customerName,
                transaction: {
                    reference,
                    status: 'SUCCESS',
                    refunded: false,
                    balanceAfter: after?.balance,
                    customerName: customerName || undefined,
                    pins: dispatch.pins || rawData.pins || [],
                    token: dispatch.token || rawData.token || ''
                }
            };
        } catch (err) {
            await store.creditWallet(merchantPhone, totalDebit, `REV-${reference}`, {
                category,
                originalReference: reference
            });
            const after = await store.getWallet(merchantPhone);
            return {
                ok: false,
                status: 504,
                upstreamStatus: 504,
                error: err?.message || 'Upstream timeout; wallet auto-refunded',
                transaction: {
                    reference,
                    status: 'FAILED',
                    refunded: true,
                    balanceAfter: after?.balance
                }
            };
        }
    };

    const registerPairgateRoutes = (targetApp, ledgerStore) => {
        if (!targetApp || typeof targetApp.get !== 'function' || targetApp.__pairgateRoutesRegistered) return;
        targetApp.__pairgateRoutesRegistered = true;
        const store = ledgerStore || createTreasuryLedgerBridge(targetApp);

        const resolvePhone = (req, body = {}) => normalizePhoneNumber(
            body.payerPhone || body.merchantPhone || body.walletPhone || body.phone || req.headers?.['x-merchant-phone'] || ''
        );

        const mapStatus = (result) => result.ok
            ? 200
            : ([400, 401, 402, 403, 404, 409, 422, 504].includes(result.status) ? result.status : 502);

        const AIRTIME_PATHS = [
            PAIRGATE_CONFIG.airtimePath,
            '/airtime/purchase',
            '/bills/airtime',
            '/bills/airtime/purchase',
            '/vtu/airtime'
        ].filter(Boolean);

        const DATA_PATHS = [
            PAIRGATE_CONFIG.dataPath,
            '/data/purchase',
            '/bills/data',
            '/bills/data/purchase',
            '/vtu/data'
        ].filter(Boolean);

        targetApp.get('/api/v1/merchant/corporate-va', async (req, res) => {
            const phone = resolvePhone(req, req.query || {});
            const va = phone ? await store.getVirtualAccount(phone) : null;
            return res.json({ status: 'success', virtualAccount: va || PAIRGATE_CONFIG.corporateVa });
        });

        // 1. AIRTIME & DATA VTU
        const handleVtuPurchase = async (req, res) => {
            const body = req.body || {};
            const merchantPhone = resolvePhone(req, body);
            const reference = String(body.reference || `BLSG-VTU-${Date.now()}`).trim();
            const network = normalizeNetwork(body.network || body.provider_id || body.providerCode || body.telco || '');
            const serviceType = String(
                req.path.includes('airtime')
                    ? 'airtime'
                    : req.path.includes('data')
                        ? 'data'
                        : (body.type || body.serviceType || (body.plan_id ? 'data' : 'airtime'))
            ).toLowerCase();
            const recipient = normalizePhoneNumber(body.phone || body.recipient || body.targetInput || '');
            const planId = String(body.plan_id || body.planCode || body.variation_code || '').trim();
            const amount = parseFlexibleNairaAmount(body.amount ?? body.value ?? body.debitAmount);

            if (!merchantPhone || !network || !recipient || !(amount > 0)) {
                return res.status(400).json({ status: 'error', message: 'Missing merchant phone, VTU network, recipient, or amount' });
            }

            const result = await settleWithLedgerAndReversal({
                merchantPhone,
                reference,
                category: serviceType === 'data' ? 'DATA_VTU' : 'AIRTIME_VTU',
                debitAmount: amount,
                feeAmount: getBLSovereignFee(amount),
                ledgerStore: store,
                app: targetApp,
                dispatchFn: async () => {
                    const paths = serviceType === 'data' ? DATA_PATHS : AIRTIME_PATHS;
                    const vend = await pairgateRequestFirstMatch(paths, {
                        method: 'POST',
                        body: {
                            reference,
                            provider_id: network,
                            network,
                            recipient,
                            phone: recipient,
                            amount,
                            ...(planId ? { plan_id: planId, plan_code: planId, variation_code: planId } : {})
                        }
                    });
                    return {
                        ok: vend.ok,
                        status: vend.status,
                        url: vend.url,
                        data: vend.data,
                        error: vend.data?.message || vend.data?.error || `Upstream HTTP ${vend.status}`
                    };
                }
            });

            return res.status(mapStatus(result)).json({
                status: result.ok ? 'success' : 'error',
                orderRef: reference,
                newBalance: result.newBalance,
                transaction: result.transaction,
                upstreamStatus: result.upstreamStatus || result.status,
                message: result.error || 'Upstream settlement unavailable; wallet auto-refunded'
            });
        };

        targetApp.post('/api/v1/vtu/purchase', handleVtuPurchase);
        targetApp.post('/api/gateway/vtu/purchase', handleVtuPurchase);
        targetApp.post('/api/gateway/airtime', handleVtuPurchase);
        targetApp.post('/api/gateway/data', handleVtuPurchase);

        // 2. CABLE TV & ELECTRICITY
        const handleCablePackages = async (req, res) => {
            const rawProvider = req.query?.provider || req.query?.provider_id || req.params?.provider || '';
            const provider = normalizeCableProvider(rawProvider);
            if (!provider) {
                return res.status(400).json({ status: 'error', message: 'Missing cable TV provider' });
            }

            const upstream = await pairgateRequestFirstMatch([
                `/bills/cabletv/packages?provider=${encodeURIComponent(provider)}`,
                `/cable/packages?provider=${encodeURIComponent(provider)}`,
                `/cabletv/packages?provider=${encodeURIComponent(provider)}`
            ], { method: 'GET' });

            const rawList =
                upstream.data?.packages ||
                upstream.data?.plans ||
                upstream.data?.data?.packages ||
                upstream.data?.data?.plans ||
                upstream.data?.data ||
                [];

            if (upstream.ok && Array.isArray(rawList) && rawList.length) {
                return res.json({ status: 'success', provider, source: 'upstream', packages: rawList });
            }

            const fallbackList = PAIRGATE_FALLBACK_CABLE_PACKAGES[provider];
            if (PAIRGATE_CONFIG.allowCatalogFallback && Array.isArray(fallbackList) && fallbackList.length) {
                return res.json({ status: 'success', provider, source: 'catalog_fallback', packages: fallbackList });
            }

            return res.status(upstream.status || 502).json({
                status: 'error',
                provider,
                message: upstream.data?.message || 'Cable TV packages unavailable'
            });
        };

        targetApp.get('/api/v1/bills/cabletv/packages', handleCablePackages);
        targetApp.get('/api/v1/bills/cabletv/packages/:provider', handleCablePackages);
        targetApp.get('/api/gateway/cable/packages', handleCablePackages);
        targetApp.get('/api/gateway/cabletv/packages', handleCablePackages);

        const handleCableVerify = async (req, res) => {
            const body = req.body || {};
            const provider = normalizeCableProvider(body.provider || body.provider_id || '');
            const smartcard = String(body.smartcard || body.smartcardNumber || body.iuc || '').trim();
            if (!provider || !smartcard) {
                return res.status(400).json({ status: 'error', message: 'Missing provider or smartcard number' });
            }
            const up = await pairgateRequestFirstMatch([
                '/bills/cabletv/verify',
                '/cable/verify'
            ], { method: 'POST', body: { provider, provider_id: provider, smartcard, iuc: smartcard } });

            const customerName = sanitizeBeneficiaryName(
                up.data?.customer_name || up.data?.customerName || up.data?.data?.customer_name || ''
            );
            return res.status(up.ok ? 200 : (up.status || 502)).json({
                status: up.ok ? 'success' : 'error',
                customerName: customerName || undefined,
                verification: { ...(up.data?.data || up.data || {}), customerName: customerName || undefined },
                message: up.data?.message || undefined
            });
        };

        targetApp.post('/api/v1/bills/cabletv/verify', handleCableVerify);
        targetApp.post('/api/gateway/cable/verify', handleCableVerify);

        const handleCablePurchase = async (req, res) => {
            const body = req.body || {};
            const merchantPhone = resolvePhone(req, body);
            const reference = String(body.reference || `BLSG-CABLE-${Date.now()}`).trim();
            const provider = normalizeCableProvider(body.provider || body.provider_id || '');
            const smartcard = String(body.smartcard || body.smartcardNumber || body.iuc || '').trim();
            const packageCode = String(body.packageCode || body.plan_id || body.code || '').trim();
            const amount = parseFlexibleNairaAmount(body.amount ?? body.price ?? body.debitAmount);

            if (!merchantPhone || !provider || !smartcard || !(amount > 0)) {
                return res.status(400).json({ status: 'error', message: 'Missing cable TV fields' });
            }

            const result = await settleWithLedgerAndReversal({
                merchantPhone,
                reference,
                category: 'CABLE_TV',
                debitAmount: amount,
                feeAmount: PAIRGATE_CONFIG.billFeeNgn,
                ledgerStore: store,
                app: targetApp,
                dispatchFn: async () => {
                    const up = await pairgateRequestFirstMatch([
                        PAIRGATE_CONFIG.cablePath,
                        '/bills/cabletv/purchase',
                        '/cable/purchase'
                    ], {
                        method: 'POST',
                        body: { reference, provider, provider_id: provider, smartcard, package_code: packageCode, amount }
                    });
                    return {
                        ok: up.ok,
                        status: up.status,
                        url: up.url,
                        data: up.data,
                        error: up.data?.message || up.data?.error || `Upstream HTTP ${up.status}`
                    };
                }
            });

            return res.status(mapStatus(result)).json({
                status: result.ok ? 'success' : 'error',
                orderRef: reference,
                newBalance: result.newBalance,
                transaction: result.transaction,
                message: result.error || 'Cable TV settlement failed; wallet auto-refunded'
            });
        };

        targetApp.post('/api/v1/bills/cabletv/purchase', handleCablePurchase);
        targetApp.post('/api/gateway/cable/purchase', handleCablePurchase);

        const handleElectricityVerify = async (req, res) => {
            const body = req.body || {};
            const disco = normalizeDiscoProvider(body.disco || body.provider_id || body.provider || '');
            const meterNumber = String(body.meterNumber || body.meter_number || body.customer_id || '').trim();
            const meterType = String(body.meterType || body.meter_type || 'prepaid').toLowerCase();
            if (!disco || !meterNumber) {
                return res.status(400).json({ status: 'error', message: 'Missing disco or meter number' });
            }
            const up = await pairgateRequestFirstMatch([
                '/bills/electricity/verify',
                '/electricity/verify'
            ], { method: 'POST', body: { disco, provider_id: disco, meter_number: meterNumber, meter_type: meterType } });

            const customerName = sanitizeBeneficiaryName(
                up.data?.customer_name || up.data?.customerName || up.data?.data?.customer_name || ''
            );
            return res.status(up.ok ? 200 : (up.status || 502)).json({
                status: up.ok ? 'success' : 'error',
                customerName: customerName || undefined,
                verification: { ...(up.data?.data || up.data || {}), customerName: customerName || undefined },
                message: up.data?.message || undefined
            });
        };

        targetApp.post('/api/v1/bills/electricity/verify', handleElectricityVerify);
        targetApp.post('/api/gateway/electricity/verify', handleElectricityVerify);

        const handleElectricityPurchase = async (req, res) => {
            const body = req.body || {};
            const merchantPhone = resolvePhone(req, body);
            const reference = String(body.reference || `BLSG-PWR-${Date.now()}`).trim();
            const disco = normalizeDiscoProvider(body.disco || body.provider_id || body.provider || '');
            const meterNumber = String(body.meterNumber || body.meter_number || body.customer_id || '').trim();
            const meterType = String(body.meterType || body.meter_type || 'prepaid').toLowerCase();
            const amount = parseFlexibleNairaAmount(body.amount ?? body.debitAmount);

            if (!merchantPhone || !disco || !meterNumber || !(amount > 0)) {
                return res.status(400).json({ status: 'error', message: 'Missing electricity fields' });
            }

            const result = await settleWithLedgerAndReversal({
                merchantPhone,
                reference,
                category: 'ELECTRICITY',
                debitAmount: amount,
                feeAmount: PAIRGATE_CONFIG.billFeeNgn,
                ledgerStore: store,
                app: targetApp,
                dispatchFn: async () => {
                    const up = await pairgateRequestFirstMatch([
                        PAIRGATE_CONFIG.electricityPath,
                        '/bills/electricity/purchase',
                        '/electricity/purchase'
                    ], {
                        method: 'POST',
                        body: { reference, disco, provider_id: disco, meter_number: meterNumber, meter_type: meterType, amount }
                    });
                    const raw = up.data?.data || up.data || {};
                    return {
                        ok: up.ok,
                        status: up.status,
                        url: up.url,
                        data: up.data,
                        token: raw.token || raw.meter_token || '',
                        error: up.data?.message || up.data?.error || `Upstream HTTP ${up.status}`
                    };
                }
            });

            return res.status(mapStatus(result)).json({
                status: result.ok ? 'success' : 'error',
                orderRef: reference,
                token: result.transaction?.token || '',
                newBalance: result.newBalance,
                transaction: result.transaction,
                message: result.error || 'Electricity settlement failed; wallet auto-refunded'
            });
        };

        targetApp.post('/api/v1/bills/electricity/purchase', handleElectricityPurchase);
        targetApp.post('/api/gateway/electricity/purchase', handleElectricityPurchase);

        // 3. EDUCATION SUPPORT (WAEC / NECO / JAMB / NABTEB e-PINs)
        const handleEpinCatalog = async (_req, res) => {
            const up = await pairgateRequestFirstMatch(['/bills/epin/catalog', '/epin/catalog', '/education/exams'], { method: 'GET' });
            const list = up.data?.catalog || up.data?.exams || up.data?.data || [];
            if (up.ok && Array.isArray(list) && list.length) {
                return res.json({ status: 'success', source: 'upstream', catalog: list });
            }
            return res.json({ status: 'success', source: 'catalog_fallback', catalog: PAIRGATE_FALLBACK_EPIN_CATALOG });
        };

        targetApp.get('/api/v1/bills/epin/catalog', handleEpinCatalog);
        targetApp.get('/api/gateway/epin/catalog', handleEpinCatalog);

        const handleEpinPurchase = async (req, res) => {
            const body = req.body || {};
            const merchantPhone = resolvePhone(req, body);
            const reference = String(body.reference || `BLSG-EDU-${Date.now()}`).trim();
            const exam = String(body.exam || body.provider_id || body.code || 'waec').trim().toLowerCase();
            const quantity = Math.max(1, Number(body.quantity || 1));
            const fallbackItem = PAIRGATE_FALLBACK_EPIN_CATALOG.find((x) => x.code === exam) || PAIRGATE_FALLBACK_EPIN_CATALOG[0];
            const unitPrice = parseFlexibleNairaAmount(body.amount ?? body.unitPrice ?? fallbackItem.price);
            const debitAmount = unitPrice * quantity;

            if (!merchantPhone || !(debitAmount > 0)) {
                return res.status(400).json({ status: 'error', message: 'Missing merchant phone or exam amount' });
            }

            const result = await settleWithLedgerAndReversal({
                merchantPhone,
                reference,
                category: 'EDUCATION_EPIN',
                debitAmount,
                feeAmount: PAIRGATE_CONFIG.epinFeeNgn,
                ledgerStore: store,
                app: targetApp,
                dispatchFn: async () => {
                    const up = await pairgateRequestFirstMatch([
                        PAIRGATE_CONFIG.epinPath,
                        '/bills/epin/purchase',
                        '/epin/purchase',
                        '/education/purchase'
                    ], {
                        method: 'POST',
                        body: { reference, exam, provider_id: exam, quantity, amount: debitAmount }
                    });
                    const raw = up.data?.data || up.data || {};
                    return {
                        ok: up.ok,
                        status: up.status,
                        url: up.url,
                        data: up.data,
                        pins: Array.isArray(raw.pins) ? raw.pins : (raw.pin ? [raw.pin] : []),
                        error: up.data?.message || up.data?.error || `Upstream HTTP ${up.status}`
                    };
                }
            });

            return res.status(mapStatus(result)).json({
                status: result.ok ? 'success' : 'error',
                orderRef: reference,
                pins: result.transaction?.pins || [],
                newBalance: result.newBalance,
                transaction: result.transaction,
                message: result.error || 'Education PIN settlement failed; wallet auto-refunded'
            });
        };

        targetApp.post('/api/v1/bills/epin/purchase', handleEpinPurchase);
        targetApp.post('/api/gateway/epin/purchase', handleEpinPurchase);

        // 4. BETTING TOP-UP + ALIASES
        const handleBettingProviders = (_req, res) => {
            res.json({ status: 'success', providers: PAIRGATE_BETTING_PROVIDERS, bookmakers: PAIRGATE_BETTING_PROVIDERS });
        };

        targetApp.get('/api/v1/betting/providers', handleBettingProviders);
        targetApp.get('/api/gateway/betting/providers', handleBettingProviders);

        const handleBettingTopup = async (req, res) => {
            const body = req.body || {};
            const merchantPhone = resolvePhone(req, body);
            const reference = String(body.reference || `BLSG-BET-${Date.now()}`).trim();
            const providerId = resolveBettingBookmaker(
                body.provider_id || body.providerCode || body.bookmaker || body.provider || ''
            ).id;
            const customerId = String(body.customer_id || body.customerId || body.userId || body.targetInput || '').trim();
            const amount = parseFlexibleNairaAmount(body.amount ?? body.value ?? body.debitAmount);
            if (!merchantPhone || !providerId || !customerId || !(amount > 0)) {
                return res.status(400).json({ status: 'error', message: 'Missing betting fields' });
            }

            const result = await settleWithLedgerAndReversal({
                merchantPhone,
                reference,
                category: 'BETTING_TOPUP',
                debitAmount: amount,
                feeAmount: getBLSovereignFee(amount),
                ledgerStore: store,
                app: targetApp,
                dispatchFn: async () => {
                    const paths = [PAIRGATE_CONFIG.bettingPath, '/bet/purchase', '/bills/betting', '/bills/betting/fund'].filter(Boolean);
                    const topup = await pairgateRequestFirstMatch(paths, {
                        method: 'POST',
                        body: { reference, provider_id: providerId, customer_id: customerId, amount }
                    });
                    return {
                        ok: topup.ok,
                        status: topup.status,
                        url: topup.url,
                        data: topup.data,
                        error: topup.data?.message || topup.data?.error || `Upstream HTTP ${topup.status}`
                    };
                }
            });

            return res.status(mapStatus(result)).json({
                status: result.ok ? 'success' : 'error',
                orderRef: reference,
                newBalance: result.newBalance,
                transaction: result.transaction,
                upstreamStatus: result.upstreamStatus || result.status,
                message: result.error || 'Upstream settlement unavailable; wallet auto-refunded'
            });
        };

        targetApp.post('/api/v1/betting/topup', handleBettingTopup);
        targetApp.post('/api/v1/betting/purchase', handleBettingTopup);
        targetApp.post('/api/gateway/betting/topup', handleBettingTopup);
        targetApp.post('/api/gateway/betting/fund', handleBettingTopup);

        // WEBHOOK RECONCILIATION
        targetApp.post('/api/webhooks/pairgate', async (req, res) => {
            if (PAIRGATE_CONFIG.webhookSecret) {
                const sig = String(req.headers['x-pairgate-signature'] || '').replace(/^sha256=/i, '').trim();
                const expected = crypto
                    .createHmac('sha256', PAIRGATE_CONFIG.webhookSecret)
                    .update(JSON.stringify(req.body || {}))
                    .digest('hex');
                try {
                    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
                        return res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
                    }
                } catch (_) {
                    return res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
                }
            }
            const event = req.body || {};
            const reference = String(event.reference || event.orderRef || '').trim();
            const status = String(event.status || '').toUpperCase();
            if (!reference) return res.status(400).json({ ok: false, error: 'Missing reference' });
            const existing = await store.getTransaction(reference);
            if (existing?.reconciled) return res.json({ ok: true, idempotent: true });
            if (status === 'FAILED' || status === 'REVERSED') await store.reconcileReversal(reference, event);
            else if (status === 'SUCCESS' || status === 'COMPLETED') await store.reconcileSuccess(reference);
            return res.json({ ok: true });
        });
    };

    const api = {
        PAIRGATE_CONFIG,
        PAIRGATE_FALLBACK_CABLE_PACKAGES,
        PAIRGATE_FALLBACK_EPIN_CATALOG,
        PAIRGATE_BETTING_PROVIDERS,
        sanitizeBeneficiaryName,
        normalizeCableProvider,
        normalizeDiscoProvider,
        createTreasuryLedgerBridge,
        settleWithLedgerAndReversal,
        registerPairgateRoutes
    };

    globalThis.__BLSG_PAIRGATE_RAIL__ = api;
    globalThis.createTreasuryLedgerBridge = createTreasuryLedgerBridge;
    globalThis.registerPairgateRoutes = registerPairgateRoutes;

    const bridge = createTreasuryLedgerBridge(expressApp);
    expressApp.locals.ledgerStore = bridge;
    registerPairgateRoutes(expressApp, bridge);
    console.log('✅ Sovereign Gateway rail routes registered', {
        hasStoreGetWallet: typeof bridge.getWallet === 'function',
        hasStoreDebitWallet: typeof bridge.debitWallet === 'function',
        treasuryBridgeActive: Boolean(expressApp.locals.treasuryLedgerStore)
    });
})();

// =========================================================================
// REGISTER PAIRGATE RAIL ROUTES (MUST COME BEFORE 404 CATCH-ALL)
// =========================================================================
(() => {
  const expressApp = typeof app !== 'undefined' ? app : globalThis.app;
  const rail = globalThis.__BLSG_PAIRGATE_RAIL__ || {};
  const registerFn =
    typeof registerPairgateRoutes === 'function' ? registerPairgateRoutes : rail.registerPairgateRoutes;
  const bridgeFn =
    typeof createTreasuryLedgerBridge === 'function'
      ? createTreasuryLedgerBridge
      : rail.createTreasuryLedgerBridge;

  if (typeof registerFn === 'function' && expressApp && typeof expressApp.get === 'function') {
    const rawStore =
      (typeof ledgerStore !== 'undefined' && ledgerStore) ||
      globalThis.ledgerStore ||
      expressApp.locals?.ledgerStore ||
      null;
    const treasuryBridge = typeof bridgeFn === 'function' ? bridgeFn(expressApp) : null;
    const hasWalletStore =
      typeof rawStore?.getWallet === 'function' && typeof rawStore?.debitWallet === 'function';
    const effectiveStore = hasWalletStore ? rawStore : treasuryBridge;

    if (effectiveStore) {
      globalThis.ledgerStore = effectiveStore;
      if (expressApp.locals) expressApp.locals.ledgerStore = effectiveStore;
    }

    registerFn(expressApp, effectiveStore);
  }

  if (typeof module !== 'undefined' && module.exports && rail.registerPairgateRoutes) {
    module.exports = Object.assign(module.exports || {}, rail);
  }
})();

// =========================================================================
// DATE-RANGE PDF BANK STATEMENT GENERATOR
// =========================================================================

function parseStatementDate(rawDate, fallbackDate = null) {
    if (!rawDate) return fallbackDate;
    const str = String(rawDate).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const dt = new Date(`${str}T00:00:00.000Z`);
        return Number.isNaN(dt.getTime()) ? fallbackDate : dt;
    }
    const parsed = new Date(str);
    return Number.isNaN(parsed.getTime()) ? fallbackDate : parsed;
}

function formatShortDate(dt) {
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
}

function buildFilteredStatement({ account, merchantKey, fromStr, toStr }) {
    const allTxns = Array.isArray(account?.transactions) ? account.transactions : [];
    const sortedAsc = allTxns.sort((a, b) => {
        const ta = new Date(a.date || a.timestamp || a.createdAt || 0).getTime();
        const tb = new Date(b.date || b.timestamp || b.createdAt || 0).getTime();
        return ta - tb;
    });

    const startDt = parseStatementDate(fromStr, null);
    const endDt = parseStatementDate(toStr, null);
    if (endDt) endDt.setUTCHours(23, 59, 59, 999);

    let openingBalance = 0;
    const inPeriod = [];

    for (const tx of sortedAsc) {
        const txDt = new Date(tx.date || tx.timestamp || tx.createdAt || Date.now());
        const isCredit = String(tx.type || '').toUpperCase() === 'CREDIT';
        const amt = roundMoney(parseMoneyNumber(tx.amount ?? tx.principalAmount ?? 0) || 0);
        const signedDelta = isCredit ? amt : -amt;

        if (startDt && txDt < startDt) {
            openingBalance = roundMoney(openingBalance + signedDelta);
        } else if ((!startDt || txDt >= startDt) && (!endDt || txDt <= endDt)) {
            inPeriod.push({
                dateStr: formatShortDate(txDt),
                details: tx.description || tx.service || tx.target || 'Gateway Ledger Entry',
                reference: tx.reference || tx.id || '-',
                valueDateStr: formatShortDate(tx.valueDate || txDt),
                withdrawal: isCredit ? 0 : amt,
                lodgement: isCredit ? amt : 0,
                balance: tx.newBalance !== undefined ? roundMoney(tx.newBalance) : null
            });
        }
    }

    if (!startDt && inPeriod.length === 0) {
        openingBalance = roundMoney(account?.balance || 0);
    } else if (!startDt) {
        const netPeriod = inPeriod.reduce((acc, r) => acc + r.lodgement - r.withdrawal, 0);
        openingBalance = roundMoney((account?.balance || 0) - netPeriod);
    }

    let runningBal = openingBalance;
    let totalWithdrawals = 0;
    let totalLodgements = 0;

    const rows = inPeriod.map((r) => {
        totalWithdrawals = roundMoney(totalWithdrawals + r.withdrawal);
        totalLodgements = roundMoney(totalLodgements + r.lodgement);
        runningBal = roundMoney(runningBal + r.lodgement - r.withdrawal);
        return { ...r, balance: r.balance !== null ? r.balance : runningBal };
    });

    const closingBalance = rows.length > 0 ? rows[rows.length - 1].balance : openingBalance;

    return {
        merchantKey,
        accountName: account?.merchantName || '',
        address: account?.address || '14 JINUADU ODESANYA STREET OFF WERA PALACE, EYITA IKORODU LAGOS STATE',
        accountNumber: account?.virtualNuban || '',
        altAccountNumber: account?.phone || merchantKey,
        bankName: account?.virtualBank || MASTER_SQUAD_BANK,
        currency: 'NGN',
        fromLabel: startDt ? formatShortDate(startDt) : 'Beginning',
        toLabel: endDt ? formatShortDate(endDt) : formatShortDate(new Date()),
        openingBalance,
        totalWithdrawals,
        totalLodgements,
        closingBalance,
        rows
    };
}

function buildMinimalFallbackPdfBuffer(stmt) {
    const escapePdf = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const lines = [
        `${MASTER_SQUAD_ACCOUNT_NAME} (RC: 950444) - @BL SOVEREIGN GATEWAY STATEMENT`,
        `Account: ${stmt.accountName} (${stmt.accountNumber}) | Period: ${stmt.fromLabel} to ${stmt.toLabel}`,
        `Opening: NGN ${formatMoneyNgn(stmt.openingBalance)} | Withdrawals: NGN ${formatMoneyNgn(stmt.totalWithdrawals)}`,
        `Lodgements: NGN ${formatMoneyNgn(stmt.totalLodgements)} | Closing: NGN ${formatMoneyNgn(stmt.closingBalance)}`,
        `Transactions in period: ${stmt.rows.length}`
    ];
    const textOps = lines
        .map((line, idx) => `BT /F1 10 Tf 40 ${760 - idx * 20} Td (${escapePdf(line)}) Tj ET`)
        .join('\n');

    const objects = [
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
        `4 0 obj << /Length ${Buffer.byteLength(textOps, 'utf8')} >> stream\n${textOps}\nendstream endobj`,
        '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
    ];

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, 'utf8'));
        pdf += `${obj}\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return Buffer.from(pdf, 'utf8');
}

app.get(['/api/v1/merchant/statement.pdf', '/api/merchant/statement.pdf'], (req, res) => {
    try {
        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: req.query?.email,
            customerIdentifier: req.query?.customerIdentifier,
            virtualNuban: req.query?.virtualNuban
        });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.account.phone || found.key;
        const fromStr = req.query.from || req.query.startDate || '';
        const toStr = req.query.to || req.query.endDate || '';
        const stmt = buildFilteredStatement({
            account: found.account,
            merchantKey,
            fromStr,
            toStr
        });

        const fileName = `statement-${merchantKey}-${stmt.fromLabel}-to-${stmt.toLabel}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

        if (!PDFDocument) {
            return res.status(200).send(buildMinimalFallbackPdfBuffer(stmt));
        }

        const doc = new PDFDocument({ margin: 36, size: 'A4' });
        doc.pipe(res);

        doc.fillColor('#0f172a').fontSize(15).text(`${MASTER_SQUAD_ACCOUNT_NAME} (RC: 950444)`, { continued: false });
        doc.fillColor('#0284c7').fontSize(10).text('@BL SOVEREIGN GATEWAY — ACCOUNT STATEMENT', {
            continued: false
        });
        doc.moveDown(0.6);

        doc.fillColor('#1e293b').fontSize(9);
        doc.text(`Account Name: ${stmt.accountName}`);
        doc.text(`Address: ${stmt.address}`);
        doc.text(`Account Number: ${stmt.accountNumber} (${stmt.bankName})   |   Merchant ID/Phone: ${stmt.altAccountNumber}`);
        doc.text(`Period Covered: ${stmt.fromLabel}  to  ${stmt.toLabel}   |   Currency: ${stmt.currency}`);
        doc.moveDown(0.5);

        doc.text(`Opening Balance: NGN ${formatMoneyNgn(stmt.openingBalance)}`);
        doc.text(`Total Withdrawals: NGN ${formatMoneyNgn(stmt.totalWithdrawals)}`);
        doc.text(`Total Lodgements: NGN ${formatMoneyNgn(stmt.totalLodgements)}`);
        doc.text(`Closing Balance: NGN ${formatMoneyNgn(stmt.closingBalance)}`);
        doc.moveDown(0.8);

        const cols = {
            date: 36,
            details: 92,
            ref: 245,
            valDate: 345,
            dr: 402,
            cr: 462,
            bal: 518
        };

        doc.font('Helvetica-Bold').fontSize(8).fillColor('#0f172a');
        doc.text('Date', cols.date, doc.y, { width: 54 });
        const headerY = doc.y - 10;
        doc.text('Transaction Details', cols.details, headerY, { width: 150 });
        doc.text('Reference', cols.ref, headerY, { width: 96 });
        doc.text('Value Date', cols.valDate, headerY, { width: 55 });
        doc.text('Withdrawals', cols.dr, headerY, { width: 56, align: 'right' });
        doc.text('Lodgements', cols.cr, headerY, { width: 54, align: 'right' });
        doc.text('Balance', cols.bal, headerY, { width: 42, align: 'right' });

        doc.moveTo(36, headerY + 14).lineTo(560, headerY + 14).stroke('#cbd5e1');
        doc.y = headerY + 20;
        doc.font('Helvetica').fontSize(8).fillColor('#1e293b');

        if (stmt.rows.length === 0) {
            doc.text('No transactions recorded within the selected period.', 36, doc.y + 6);
            doc.moveDown(1.5);
        } else {
            for (const row of stmt.rows) {
                if (doc.y > 740) {
                    doc.addPage();
                    doc.y = 40;
                }
                const rowY = doc.y;
                doc.text(row.dateStr, cols.date, rowY, { width: 54 });
                doc.text(row.details, cols.details, rowY, { width: 150 });
                doc.text(row.reference, cols.ref, rowY, { width: 96 });
                doc.text(row.valueDateStr, cols.valDate, rowY, { width: 55 });
                doc.text(row.withdrawal ? formatMoneyNgn(row.withdrawal) : '0.00', cols.dr, rowY, {
                    width: 56,
                    align: 'right'
                });
                doc.text(row.lodgement ? formatMoneyNgn(row.lodgement) : '0.00', cols.cr, rowY, {
                    width: 54,
                    align: 'right'
                });
                doc.text(formatMoneyNgn(row.balance), cols.bal, rowY, {
                    width: 42,
                    align: 'right'
                });
                doc.y = Math.max(doc.y, rowY + 16);
            }
        }

        doc.moveDown(1);
        doc.fontSize(8).fillColor('#64748b').text(
            `VA inflows settle directly into Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT} (${CORPORATE_BENEFICIARY_BANK}).`,
            36,
            doc.y
        );

        doc.end();
    } catch (err) {
        console.error('❌ Statement PDF Error:', err.message);
        if (!res.headersSent) {
            return res.status(500).json({ status: 'error', message: 'Unable to generate PDF bank statement.' });
        }
    }
});

// =========================================================================
// CLUBKONNECT / NELLOBYTE UNIFIED VTU, BILLS, E-PINS & BETTING ADAPTER
// (ONE-FIT-FOR-ALL — SAFE PENDING LIVE CREDENTIALS)
// =========================================================================

const CK_CONFIG = {
    enabled: String(process.env.CLUBKONNECT_ENABLED || 'false').toLowerCase() === 'true',
    userId: String(process.env.CLUBKONNECT_USER_ID || '').trim(),
    apiKey: String(process.env.CLUBKONNECT_API_KEY || '').trim(),
    callbackUrl: String(process.env.CLUBKONNECT_CALLBACK_URL || '').trim(),
    legacyBase: 'https://www.nellobytesystems.com',
    restBase: 'https://api.nellobytesystems.com/v1'
};

function ckBuildUrl(path, params = {}) {
    const url = new URL(`${CK_CONFIG.legacyBase}/${String(path || '').replace(/^\/+/, '')}`);
    url.searchParams.set('UserID', CK_CONFIG.userId);
    url.searchParams.set('APIKey', CK_CONFIG.apiKey);
    if (CK_CONFIG.callbackUrl) {
        url.searchParams.set('CallBackURL', CK_CONFIG.callbackUrl);
    }
    Object.entries(params || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
            url.searchParams.set(k, String(v).trim());
        }
    });
    return url.toString();
}

function ckNormalizeStatus(rawData = {}) {
    const code = String(
        rawData.statuscode ||
        rawData.status_code ||
        rawData.status ||
        rawData.orderstatus ||
        ''
    ).toUpperCase();

    if (code === '200' || code.includes('ORDER_COMPLETED') || code === 'SUCCESS') {
        return 'COMPLETED';
    }
    if (code === '100' || code.includes('ORDER_RECEIVED') || code.includes('ORDER_ONHOLD') || code.includes('PENDING')) {
        return 'PENDING';
    }
    if (code) {
        return 'FAILED';
    }
    return 'PENDING';
}

async function clubkonnectDispatch({ service, requestId, payload = {} }) {
    const op = String(service || '').trim().toUpperCase();
    const reqId = String(requestId || `CK-${Date.now()}`).trim();

    if (!CK_CONFIG.enabled || !CK_CONFIG.userId || !CK_CONFIG.apiKey) {
        return {
            ok: true,
            queued: true,
            normalizedStatus: 'QUEUED_AWAITING_KEYS',
            provider: 'CLUBKONNECT_PENDING_CREDENTIALS',
            service: op,
            requestId: reqId,
            message: 'ClubKonnect API keys not yet active; order logged with idempotent RequestID.'
        };
    }

    let endpoint = '';

    // 1. AIRTIME & DATA VTU
    if (op === 'AIRTIME' || op === 'VTU_AIRTIME') {
        endpoint = ckBuildUrl('APIAirtimeV1.asp', {
            MobileNetwork: payload.networkCode || payload.network || '01',
            Amount: payload.amount,
            MobileNumber: payload.phone || payload.mobileNumber,
            BonusType: payload.bonusType || '',
            RequestID: reqId
        });
    } else if (op === 'DATA' || op === 'VTU_DATA') {
        endpoint = ckBuildUrl('APIDatabundleV1.asp', {
            MobileNetwork: payload.networkCode || payload.network || '01',
            DataPlan: payload.planCode || payload.dataPlan,
            MobileNumber: payload.phone || payload.mobileNumber,
            RequestID: reqId
        });

    // 2. RECHARGE & EXAM E-PINS (WAEC / JAMB / NECO)
    } else if (op === 'EPIN_BUY' || op === 'RECHARGE_EPIN') {
        endpoint = ckBuildUrl('APIEPINV1.asp', {
            MobileNetwork: payload.networkCode || payload.network || '01',
            Value: payload.value || payload.amount,
            Quantity: payload.quantity || 1,
            RequestID: reqId
        });
    } else if (op === 'EXAM_EPIN' || op === 'WAEC_PIN') {
        endpoint = ckBuildUrl('APIWAECV1.asp', {
            ExamType: payload.examType || 'waecdirect',
            PhoneNo: payload.phone || payload.mobileNumber,
            RequestID: reqId
        });
    } else if (op === 'JAMB_VERIFY') {
        endpoint = ckBuildUrl('APIVerifyJAMBV1.asp', {
            ExamType: payload.examType || 'utme',
            ProfileID: payload.profileId
        });
    } else if (op === 'JAMB_EPIN') {
        endpoint = ckBuildUrl('APIJAMBV1.asp', {
            ExamType: payload.examType || 'utme',
            ProfileID: payload.profileId,
            PhoneNo: payload.phone || payload.mobileNumber,
            RequestID: reqId
        });

    // 3. ELECTRICITY BILLS (VERIFY METER & VEND TOKEN)
    } else if (op === 'ELECTRICITY_VERIFY') {
        endpoint = ckBuildUrl('APIVerifyElectricityV1.asp', {
            ElectricCompany: payload.discoCode || payload.electricCompany,
            MeterType: payload.meterType || '01',
            MeterNo: payload.meterNo
        });
    } else if (op === 'ELECTRICITY_PAY') {
        endpoint = ckBuildUrl('APIElectricityV1.asp', {
            ElectricCompany: payload.discoCode || payload.electricCompany,
            MeterType: payload.meterType || '01',
            MeterNo: payload.meterNo,
            Amount: payload.amount,
            PhoneNo: payload.phone || payload.mobileNumber,
            RequestID: reqId
        });

    // 4. CABLE TV (VERIFY IUC/SMARTCARD & SUBSCRIBE)
    } else if (op === 'CABLE_VERIFY') {
        endpoint = ckBuildUrl('APIVerifyCableTVV1.0.asp', {
            CableTV: payload.cableTv,
            SmartCardNo: payload.smartCardNo
        });
    } else if (op === 'CABLE_PAY') {
        endpoint = ckBuildUrl('APICableTVV1.asp', {
            CableTV: payload.cableTv,
            Package: payload.packageCode || payload.package,
            SmartCardNo: payload.smartCardNo,
            PhoneNo: payload.phone || payload.mobileNumber,
            RequestID: reqId
        });

    // 5. BETTING TOP-UP (VERIFY CUSTOMER ID & FUND WALLET)
    } else if (op === 'BETTING_VERIFY') {
        endpoint = ckBuildUrl('APIVerifyBettingV1.asp', {
            BettingCompany: payload.bettingCompany,
            CustomerID: payload.customerId
        });
    } else if (op === 'BETTING_TOPUP') {
        endpoint = ckBuildUrl('APIBettingV1.asp', {
            BettingCompany: payload.bettingCompany,
            CustomerID: payload.customerId,
            Amount: payload.amount,
            RequestID: reqId
        });

    // 6. ORDER STATUS QUERY / RECONCILIATION
    } else if (op === 'QUERY_ORDER') {
        endpoint = ckBuildUrl('APIQueryV1.asp', {
            RequestID: reqId,
            OrderID: payload.orderId || ''
        });
    } else {
        return {
            ok: false,
            queued: false,
            normalizedStatus: 'FAILED',
            service: op,
            requestId: reqId,
            message: `Unsupported ClubKonnect service operation: ${op}`
        };
    }

    try {
        const res = await fetch(endpoint, { method: 'GET' });
        const data = await res.json().catch(() => ({}));
        const normalizedStatus = ckNormalizeStatus(data);

        return {
            ok: res.ok && normalizedStatus !== 'FAILED',
            queued: false,
            normalizedStatus,
            provider: 'CLUBKONNECT',
            service: op,
            requestId: reqId,
            httpStatus: res.status,
            orderId: data.orderid || data.OrderID || null,
            customerName: data.customer_name || data.CustomerName || null,
            token: data.metertoken || data.pin || data.carddetails || null,
            data
        };
    } catch (err) {
        return {
            ok: false,
            queued: false,
            normalizedStatus: 'PENDING',
            provider: 'CLUBKONNECT',
            service: op,
            requestId: reqId,
            message: `Network timeout calling ClubKonnect (${err.message}); reconcile with QUERY_ORDER before refunding.`
        };
    }
}

// Unified Webhook & Status Endpoints for ClubKonnect Callbacks
app.all(['/api/v1/webhooks/clubkonnect', '/api/webhooks/clubkonnect'], (req, res) => {
    const payload = { ...(req.query || {}), ...(req.body || {}) };
    const requestId = String(payload.requestid || payload.RequestID || '').trim();
    const orderId = String(payload.orderid || payload.OrderID || '').trim();
    const normalizedStatus = ckNormalizeStatus(payload);

    if (requestId || orderId) {
        recordAuditTransaction(requestId || orderId, {
            type: 'CLUBKONNECT_CALLBACK',
            service: 'CLUBKONNECT_WEBHOOK',
            requestId,
            orderId,
            status: normalizedStatus,
            rawPayload: payload
        });
    }

    return res.status(200).json({
        status: 'success',
        ok: true,
        requestId,
        orderId,
        normalizedStatus
    });
});

app.get(['/api/v1/clubkonnect/status', '/api/clubkonnect/status'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        ok: true,
        enabled: CK_CONFIG.enabled,
        configured: Boolean(CK_CONFIG.userId && CK_CONFIG.apiKey),
        supportedServices: [
            'AIRTIME', 'DATA',
            'EPIN_BUY', 'EXAM_EPIN', 'JAMB_VERIFY', 'JAMB_EPIN',
            'ELECTRICITY_VERIFY', 'ELECTRICITY_PAY',
            'CABLE_VERIFY', 'CABLE_PAY',
            'BETTING_VERIFY', 'BETTING_TOPUP',
            'QUERY_ORDER'
        ]
    });
});

// =========================================================================
// PAIRGATE RAIL + TREASURY BRIDGE (SINGLE IDEMPOTENT BLOCK)
// =========================================================================
(() => {
  const expressApp = typeof app !== 'undefined' ? app : globalThis.app;

  if (globalThis.__BLSG_PAIRGATE_RAIL__) {
    const existing = globalThis.__BLSG_PAIRGATE_RAIL__;
    if (expressApp && typeof expressApp.get === 'function') {
      const store =
        (typeof ledgerStore !== 'undefined' && ledgerStore) ||
        globalThis.ledgerStore ||
        expressApp.locals?.ledgerStore;
      existing.registerPairgateRoutes(expressApp, store);
    }
    return;
  }

  const PAIRGATE_CONFIG = Object.freeze({
    baseUrl: (process.env.PAIRGATE_BASE_URL || 'https://api.pairgate.com').replace(/\/+$/, ''),
    apiKey: process.env.PAIRGATE_API_KEY || '',
    secretKey: process.env.PAIRGATE_SECRET_KEY || '',
    webhookSecret: process.env.PAIRGATE_WEBHOOK_SECRET || '',
    allowCatalogFallback: String(process.env.PAIRGATE_ALLOW_CATALOG_FALLBACK || 'true').toLowerCase() === 'true',
    billFeeNgn: Number(process.env.PAIRGATE_BILL_FEE_NGN || 50),
    epinFeeNgn: Number(process.env.PAIRGATE_EPIN_FEE_NGN || 50),
    waecMinPriceNgn: Number(process.env.WAEC_MIN_PRICE_NGN || 4500),
    corporateVa: Object.freeze({
      bankName: process.env.CORPORATE_VA_BANK_NAME || 'GTBank',
      accountNumber: process.env.CORPORATE_VA_ACCOUNT_NUMBER || '3006003043',
      accountName: process.env.CORPORATE_VA_ACCOUNT_NAME || 'All Time Business Ltd'
    })
  });

  const PAIRGATE_FALLBACK_CABLE_PACKAGES = Object.freeze({
    showmax: [
      { code: 'showmax-ent-mobile', name: 'Entertainment Mobile 1 Month Voucher', price: 2000 },
      { code: 'showmax-epl-mobile', name: 'Premier League Mobile 1 Month Voucher', price: 3600 },
      { code: 'showmax-ent-all', name: 'Entertainment (all Devices) 1 Month Voucher', price: 4500 },
      { code: 'showmax-ent-epl-mobile', name: 'Entertainment Mobile + Premier League Mobile 1 Month Voucher', price: 6500 },
      { code: 'showmax-ent-epl-all', name: 'Entertainment (all Devices) + Premier League Mobile - 1 Month Voucher', price: 6500 }
    ],
    gotv: [
      { code: 'gotv-smallie-monthly', name: 'Gotv Smallie Monthly', price: 1900 },
      { code: 'gotv-jinja', name: 'Gotv Jinja Bouquet Month 1', price: 3900 },
      { code: 'gotv-smallie-quarterly', name: 'Gotv Smallie Quarterly', price: 5100 },
      { code: 'gotv-jolli', name: 'Gotv Jolli Bouquet Month 1', price: 5800 },
      { code: 'gotv-max', name: 'Gotv Max Month 1', price: 8500 },
      { code: 'gotv-supa', name: 'Gotv Supa', price: 11400 },
      { code: 'gotv-smallie-yearly', name: 'Gotv Smallie Yearly', price: 15000 },
      { code: 'gotv-supa-plus', name: 'Gotv Supa Plus', price: 16800 }
    ],
    dstv: [
      { code: 'dstv-padi', name: 'DStv Padi Monthly', price: 3600 },
      { code: 'dstv-yanga', name: 'DStv Yanga Monthly', price: 5100 },
      { code: 'dstv-confam', name: 'DStv Confam Monthly', price: 9300 },
      { code: 'dstv-compact', name: 'DStv Compact Monthly', price: 15700 },
      { code: 'dstv-compact-plus', name: 'DStv Compact Plus Monthly', price: 25000 },
      { code: 'dstv-premium', name: 'DStv Premium Monthly', price: 37000 }
    ],
    startimes: [
      { code: 'startimes-nova-weekly', name: 'Nova Weekly', price: 1200 },
      { code: 'startimes-basic-weekly', name: 'Basic Weekly', price: 1700 },
      { code: 'startimes-nova-monthly', name: 'Nova Monthly', price: 3500 },
      { code: 'startimes-basic-monthly', name: 'Basic Monthly', price: 5100 },
      { code: 'startimes-smart-monthly', name: 'Smart Monthly', price: 7000 },
      { code: 'startimes-classic-monthly', name: 'Classic Monthly', price: 7400 },
      { code: 'startimes-super-monthly', name: 'Super Monthly', price: 11500 }
    ]
  });

  const PAIRGATE_BETTING_PROVIDERS = Object.freeze([
    { id: 'bet9ja', code: 'bet9ja', name: 'Bet9ja' },
    { id: 'sportybet', code: 'sportybet', name: 'SportyBet' },
    { id: 'betking', code: 'betking', name: 'BetKing' },
    { id: '1xbet', code: '1xbet', name: '1xBet' },
    { id: 'nairabet', code: 'nairabet', name: 'NairaBet' },
    { id: 'msport', code: 'msport', name: 'MSport' }
  ]);

  const getNodeCrypto = () => {
    if (typeof crypto !== 'undefined' && crypto?.createHmac) return crypto;
    return require('crypto');
  };

  const resolveTieredFee = (amount) => {
    const amt = Number(amount || 0);
    if (amt < 1000) return 10;
    if (amt <= 20000) return 20;
    if (amt <= 50000) return 25;
    return 30;
  };

  const parseNgnAmount = (raw) => {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
    const cleaned = String(raw ?? '').replace(/[₦,\s]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const normalizePhone = (raw) => {
    const digits = String(raw || '').replace(/\D+/g, '');
    if (digits.startsWith('234') && digits.length === 13) return `0${digits.slice(3)}`;
    return digits;
  };

  const resolveMerchantPhone = (req, body = {}) =>
    normalizePhone(
      body.payerPhone ||
        body.merchantPhone ||
        body.phone ||
        req.session?.merchant?.phone ||
        req.headers?.['x-merchant-phone'] ||
        ''
    );

  const normalizeCableProvider = (raw) => {
    const key = String(raw || '').trim().toLowerCase();
    const map = {
      dstv: 'dstv',
      'dstv subscription': 'dstv',
      gotv: 'gotv',
      'gotv subscription': 'gotv',
      startimes: 'startimes',
      'startimes subscription': 'startimes',
      showmax: 'showmax',
      'showmax subscription': 'showmax'
    };
    return map[key] || key.split(/\s+/)[0];
  };

  const normalizeDiscoProvider = (raw) => {
    const key = String(raw || '').trim().toLowerCase();
    const map = {
      '01': 'ekedc', '02': 'ikedc', '03': 'aedc', '04': 'kedco',
      '05': 'phedc', '06': 'jedc', '07': 'ibedc', '08': 'kaedc',
      '09': 'eedc', '10': 'bedc', '11': 'yedc', '12': 'aba'
    };
    return map[key] || key;
  };

  const createTreasuryLedgerBridge = (targetApp) => {
    const canUseTreasury =
      typeof treasuryReadJsonSafe === 'function' &&
      typeof treasuryWriteJsonAtomic === 'function' &&
      typeof TREASURY_FILES?.accounts === 'function';
    if (!canUseTreasury) return null;

    const bridge = {
      async getWallet(phone) {
        const clean = normalizePhone(phone);
        const accounts = treasuryReadJsonSafe(TREASURY_FILES.accounts(), {});
        const acct = accounts[clean] || accounts[phone];
        return acct ? { phone: clean, balance: Number(acct.balance || 0) } : null;
      },
      async debitWallet(phone, amount, reference, meta = {}) {
        const clean = normalizePhone(phone);
        const debit = Number(amount || 0);
        if (!clean || !(debit > 0)) return { ok: false, error: 'Invalid merchant or debit amount' };

        const accounts = treasuryReadJsonSafe(TREASURY_FILES.accounts(), {});
        const acct = accounts[clean];
        if (!acct) return { ok: false, error: 'Merchant wallet not found' };

        const current = Number(acct.balance || 0);
        if (current < debit) return { ok: false, error: 'Insufficient Gateway Wallet balance' };

        acct.balance = Number((current - debit).toFixed(2));
        acct.transactions = Array.isArray(acct.transactions) ? acct.transactions : [];
        if (!acct.transactions.some((t) => t.reference === reference)) {
          acct.transactions.unshift({
            reference,
            type: 'DEBIT',
            category: meta.category || 'PAIRGATE',
            amount: -debit,
            status: 'SUCCESS',
            timestamp: new Date().toISOString()
          });
        }
        accounts[clean] = acct;
        treasuryWriteJsonAtomic(TREASURY_FILES.accounts(), accounts);

        if (Number(meta.feeAmount || 0) > 0 && typeof recordTreasuryCorporateFee === 'function') {
          recordTreasuryCorporateFee({
            reference,
            service: meta.category || 'PAIRGATE',
            providerAmount: Number(meta.debitAmount ?? debit),
            feeAmount: Number(meta.feeAmount),
            tierFeeAmount: Number(meta.feeAmount),
            totalCharged: debit,
            sweepMode: meta.category === 'EDUCATION_DONATION' ? 'LOCAL_LEDGER_TIERED' : 'FULL_TOTAL_CHARGE',
            phone: clean
          });
        }
        return { ok: true, balance: acct.balance };
      },
      async creditWallet(phone, amount, reference, meta = {}) {
        const clean = normalizePhone(phone);
        const credit = Number(amount || 0);
        if (!clean || !(credit > 0)) return { ok: false, error: 'Invalid credit amount' };

        const accounts = treasuryReadJsonSafe(TREASURY_FILES.accounts(), {});
        const acct = accounts[clean] || { phone: clean, balance: 0, transactions: [] };
        acct.balance = Number((Number(acct.balance || 0) + credit).toFixed(2));
        acct.transactions = Array.isArray(acct.transactions) ? acct.transactions : [];
        if (!acct.transactions.some((t) => t.reference === reference)) {
          acct.transactions.unshift({
            reference,
            type: 'CREDIT',
            category: meta.category || 'REVERSAL',
            amount: credit,
            status: 'REVERSED',
            timestamp: new Date().toISOString()
          });
        }
        accounts[clean] = acct;
        treasuryWriteJsonAtomic(TREASURY_FILES.accounts(), accounts);

        if (meta.originalReference && typeof reverseTreasuryCorporateFee === 'function') {
          reverseTreasuryCorporateFee(meta.originalReference, meta.reason || 'REVERSAL');
        }
        return { ok: true, balance: acct.balance };
      },
      async getVirtualAccount(phone) {
        const clean = normalizePhone(phone);
        const accounts = treasuryReadJsonSafe(TREASURY_FILES.accounts(), {});
        return (accounts[clean] || accounts[phone])?.virtualAccount || null;
      },
      async getTransaction(reference) {
        const accounts = treasuryReadJsonSafe(TREASURY_FILES.accounts(), {});
        for (const acct of Object.values(accounts)) {
          const hit = (acct?.transactions || []).find((t) => t.reference === reference);
          if (hit) return hit;
        }
        return null;
      },
      async reconcileReversal(reference, event = {}) {
        const tx = await bridge.getTransaction(reference);
        if (!tx || tx.status === 'REVERSED') return { ok: true, idempotent: true };
        const refundAmt = Math.abs(Number(event.amount ?? tx.amount ?? 0));
        if (!(refundAmt > 0)) return { ok: false };
        const phone = event.phone || event.merchantPhone || tx.phone || '08022552528';
        return bridge.creditWallet(phone, refundAmt, `REV-${reference}`, {
          category: 'WEBHOOK_REVERSAL',
          originalReference: reference,
          reason: event.reason || 'WEBHOOK_REVERSED'
        });
      },
      async reconcileSuccess(reference) {
        const tx = await bridge.getTransaction(reference);
        if (!tx) return { ok: false };
        tx.reconciled = true;
        return { ok: true, reconciled: true };
      }
    };

    if (targetApp?.locals) targetApp.locals.treasuryLedgerStore = bridge;
    if (!globalThis.ledgerStore) globalThis.ledgerStore = bridge;
    return bridge;
  };

  const getLedgerAdapter = (ledgerStore, targetApp) => {
    const bridge = targetApp?.locals?.treasuryLedgerStore || createTreasuryLedgerBridge(targetApp);
    const candidate =
      ledgerStore ||
      targetApp?.locals?.ledgerStore ||
      globalThis.ledgerStore ||
      targetApp?.__pairgateStore ||
      bridge ||
      {};
    const pickFn = (name) => {
      if (typeof candidate?.[name] === 'function') return candidate[name].bind(candidate);
      if (typeof bridge?.[name] === 'function') return bridge[name].bind(bridge);
      if (typeof targetApp?.locals?.[name] === 'function') return targetApp.locals[name].bind(targetApp.locals);
      if (typeof globalThis[name] === 'function') return globalThis[name];
      return null;
    };

    return {
      getWallet: pickFn('getWallet'),
      debitWallet: pickFn('debitWallet'),
      creditWallet: pickFn('creditWallet'),
      getVirtualAccount: pickFn('getVirtualAccount'),
      getTransaction: pickFn('getTransaction'),
      reconcileReversal: pickFn('reconcileReversal'),
      reconcileSuccess: pickFn('reconcileSuccess')
    };
  };

  const pairgateRequest = async (path, { method = 'GET', body } = {}) => {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (PAIRGATE_CONFIG.apiKey) headers.Authorization = `Bearer ${PAIRGATE_CONFIG.apiKey}`;
    if (PAIRGATE_CONFIG.secretKey) headers['x-pairgate-secret'] = PAIRGATE_CONFIG.secretKey;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(`${PAIRGATE_CONFIG.baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return { ok: false, status: 502, data: { message: err?.message || 'Upstream request failed' } };
    } finally {
      clearTimeout(timeout);
    }
  };

  const extractPackageList = (payload) => {
    const list = payload?.packages || payload?.data?.packages || payload?.data?.items || payload?.data || [];
    return Array.isArray(list) ? list : [];
  };

  const fetchCablePackagesUpstream = async (providerId) => {
    const paths = [
      `/bills/cabletv/packages?provider_id=${encodeURIComponent(providerId)}`,
      `/bills/cabletv/packages?provider=${encodeURIComponent(providerId)}`,
      `/bills/cable-packages?provider=${encodeURIComponent(providerId)}`,
      `/bills/cable-packages?provider_id=${encodeURIComponent(providerId)}`
    ];
    let last = { ok: false, status: 502, packages: [], message: 'Unable to load cable bouquets' };
    for (const path of paths) {
      const upstream = await pairgateRequest(path);
      const packages = extractPackageList(upstream.data);
      if (upstream.ok && packages.length) return { ok: true, status: 200, packages, fallback: false };
      last = {
        ok: false,
        status: upstream.status || 502,
        packages: [],
        message: upstream.data?.message || upstream.data?.error || 'Unable to load cable bouquets'
      };
    }
    if (PAIRGATE_CONFIG.allowCatalogFallback && PAIRGATE_FALLBACK_CABLE_PACKAGES[providerId]?.length) {
      return { ok: true, status: 200, packages: PAIRGATE_FALLBACK_CABLE_PACKAGES[providerId], fallback: true };
    }
    return last;
  };

  const fetchPairgateEpinCatalog = async () => {
    const upstream = await pairgateRequest('/epin/denominations');
    if (!upstream.ok) return { ok: false, items: [], error: upstream.data?.message || 'e-PIN catalog unavailable' };
    const raw = upstream.data?.denominations || upstream.data?.packages || upstream.data?.data || upstream.data || [];
    return { ok: true, items: Array.isArray(raw) ? raw : [] };
  };

  const resolveEpinPriceFromCatalog = (items, board, pkg) => {
    const b = String(board || '').trim().toLowerCase();
    const p = String(pkg || '').trim().toLowerCase();
    const match = items.find((item) => {
      const code = String(item.code || item.package_code || item.id || '').toLowerCase();
      const exam = String(item.board || item.exam || item.provider || '').toLowerCase();
      return (p && code === p) || (b && (exam === b || code.includes(b)));
    });
    if (!match) return 0;
    const price = Number(match.price ?? match.amount ?? match.rate ?? match.face_value ?? 0);
    return Number.isFinite(price) && price > 0 ? price : 0;
  };

  const settleWithLedgerAndReversal = async ({
    merchantPhone,
    reference,
    category,
    debitAmount,
    feeAmount,
    dispatchFn,
    ledgerStore,
    app: targetApp
  }) => {
    const store = getLedgerAdapter(ledgerStore, targetApp);
    const totalDebit = Number(debitAmount) + Number(feeAmount || 0);
    if (!merchantPhone || !(Number(debitAmount) > 0) || !(totalDebit > 0)) {
      return { ok: false, status: 400, error: 'Invalid merchant or debit amount' };
    }
    if (typeof store.getWallet !== 'function' || typeof store.debitWallet !== 'function') {
      return { ok: false, status: 500, error: 'Ledger wallet store not initialized' };
    }

    const wallet = await store.getWallet(merchantPhone);
    if (!wallet || Number(wallet.balance || 0) < totalDebit) {
      return { ok: false, status: 402, error: 'Insufficient Gateway Wallet balance' };
    }

    const debited = await store.debitWallet(merchantPhone, totalDebit, reference, { category, debitAmount, feeAmount });
    if (!debited?.ok) return { ok: false, status: 409, error: debited?.error || 'Wallet debit conflict' };

    try {
      const dispatch = await dispatchFn();
      if (!dispatch?.ok) {
        await store.creditWallet?.(merchantPhone, totalDebit, `REV-${reference}`, {
          category,
          originalReference: reference,
          reason: dispatch?.error || 'Upstream dispatch failed'
        });
        const after = await store.getWallet(merchantPhone);
        return {
          ok: false,
          status: 502,
          error: dispatch?.error || 'Upstream dispatch failed; wallet auto-refunded',
          transaction: { reference, status: 'FAILED', refunded: true, balanceAfter: after?.balance }
        };
      }
      const after = await store.getWallet(merchantPhone);
      return {
        ok: true,
        status: 200,
        newBalance: after?.balance,
        dispatch: dispatch.data,
        transaction: {
          reference,
          status: 'SUCCESS',
          refunded: false,
          balanceAfter: after?.balance,
          pins: dispatch.pins || [],
          token: dispatch.token || ''
        }
      };
    } catch (err) {
      await store.creditWallet?.(merchantPhone, totalDebit, `REV-${reference}`, {
        category,
        originalReference: reference,
        reason: err?.message || 'Dispatch exception'
      });
      const after = await store.getWallet(merchantPhone);
      return {
        ok: false,
        status: 502,
        error: 'Upstream timeout; wallet auto-refunded',
        transaction: { reference, status: 'FAILED', refunded: true, balanceAfter: after?.balance }
      };
    }
  };

  const isValidPairgateSignature = (req) => {
    if (!PAIRGATE_CONFIG.webhookSecret) return true;
    const nodeCrypto = getNodeCrypto();
    const sig = String(req.headers['x-pairgate-signature'] || req.headers['x-signature'] || '');
    const rawBody = req.rawBody || JSON.stringify(req.body || {});
    const expected = nodeCrypto.createHmac('sha256', PAIRGATE_CONFIG.webhookSecret).update(rawBody).digest('hex');
    try {
      return nodeCrypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    } catch (_) {
      return false;
    }
  };

  const registerPairgateRoutes = (targetApp, ledgerStore) => {
    if (!targetApp || typeof targetApp.get !== 'function') return;

    const bridge = createTreasuryLedgerBridge(targetApp);
    const incoming = getLedgerAdapter(ledgerStore || bridge, targetApp);
    targetApp.__pairgateStore = Object.assign(targetApp.__pairgateStore || {}, incoming);
    if (ledgerStore) {
      globalThis.ledgerStore = ledgerStore;
      if (targetApp.locals) targetApp.locals.ledgerStore = ledgerStore;
    }

    if (targetApp.__pairgateRoutesRegistered) return;
    targetApp.__pairgateRoutesRegistered = true;

    const getStore = () => getLedgerAdapter(targetApp.__pairgateStore, targetApp);

    targetApp.get('/api/v1/merchant/corporate-va', async (req, res) => {
      const store = getStore();
      const phone = resolveMerchantPhone(req, req.query || {});
      const merchantVa = phone ? await store.getVirtualAccount?.(phone) : null;
      return res.json({
        status: 'success',
        virtualAccount: {
          bankName: merchantVa?.bankName || PAIRGATE_CONFIG.corporateVa.bankName,
          accountNumber: merchantVa?.accountNumber || PAIRGATE_CONFIG.corporateVa.accountNumber,
          accountName: merchantVa?.accountName || PAIRGATE_CONFIG.corporateVa.accountName
        }
      });
    });

    targetApp.get('/api/v1/epin/price', async (req, res) => {
      const board = String(req.query.board || req.query.examType || '').trim().toUpperCase();
      const pkg = String(req.query.package || req.query.packageCode || '').trim().toLowerCase();
      if (board === 'JAMB') return res.status(422).json({ status: 'error', message: 'This e-PIN option is currently unavailable' });
      if (board === 'DONATION') return res.json({ status: 'success', price: 0, mode: 'LOCAL_LEDGER' });

      const catalog = await fetchPairgateEpinCatalog();
      if (!catalog.ok && !PAIRGATE_CONFIG.allowCatalogFallback) return res.status(503).json({ status: 'error', message: 'Live tariff unavailable' });
      const price = resolveEpinPriceFromCatalog(catalog.items, board, pkg);
      if (!(price > 0)) return res.status(404).json({ status: 'error', message: 'No active tariff returned' });
      if (board === 'WAEC' && price < PAIRGATE_CONFIG.waecMinPriceNgn) {
        return res.status(409).json({ status: 'error', price, message: `Stale WAEC tariff (₦${price}) blocked below floor ₦${PAIRGATE_CONFIG.waecMinPriceNgn}` });
      }
      return res.json({ status: 'success', board, package: pkg, price, fee: PAIRGATE_CONFIG.epinFeeNgn });
    });

    targetApp.post('/api/v1/epin/verify-jamb', (_req, res) =>
      res.status(422).json({ status: 'error', message: 'JAMB verification is currently unavailable' })
    );

    const handleEpinVend = async (req, res) => {
      const store = getStore();
      const body = req.body || {};
      const board = String(body.board || body.examType || body.provider_id || '').trim().toUpperCase();
      const pkg = String(body.package || body.packageCode || body.plan_id || '').trim().toLowerCase();
      const merchantPhone = resolveMerchantPhone(req, body);
      const reference = String(body.reference || `BLSG-EDU-${Date.now()}`).trim();

      if (board === 'JAMB') return res.status(422).json({ status: 'error', message: 'This e-PIN option is currently unavailable' });

      if (board === 'DONATION' || body.mode === 'DONATION') {
        const amount = parseNgnAmount(body.amount);
        const feeAmount = resolveTieredFee(amount);
        const result = await settleWithLedgerAndReversal({
          merchantPhone,
          reference,
          category: 'EDUCATION_DONATION',
          debitAmount: amount,
          feeAmount,
          ledgerStore: store,
          app: targetApp,
          dispatchFn: async () => ({ ok: true, data: { mode: 'LOCAL_LEDGER', note: body.note || '', phone: body.phone || '' } })
        });
        return res.status(result.status).json({
          status: result.ok ? 'success' : 'error',
          mode: 'LOCAL_LEDGER',
          orderRef: reference,
          receiptCode: reference,
          fee: feeAmount,
          newBalance: result.newBalance,
          transaction: result.transaction,
          message: result.error
        });
      }

      const catalog = await fetchPairgateEpinCatalog();
      const livePrice = catalog.ok ? resolveEpinPriceFromCatalog(catalog.items, board, pkg) : 0;
      if (!(livePrice > 0) || (board === 'WAEC' && livePrice < PAIRGATE_CONFIG.waecMinPriceNgn)) {
        return res.status(409).json({ status: 'error', message: 'Live e-PIN price missing or below floor; vending blocked' });
      }

      const result = await settleWithLedgerAndReversal({
        merchantPhone,
        reference,
        category: 'EPIN_VEND',
        debitAmount: livePrice,
        feeAmount: PAIRGATE_CONFIG.epinFeeNgn,
        ledgerStore: store,
        app: targetApp,
        dispatchFn: async () => {
          const vend = await pairgateRequest('/epin/vend', {
            method: 'POST',
            body: { reference, board, package_code: pkg, quantity: Number(body.quantity || 1), phone: body.phone, email: body.email }
          });
          return {
            ok: vend.ok,
            data: vend.data,
            pins: vend.data?.pins || vend.data?.data?.pins || [],
            token: vend.data?.token || vend.data?.pin || '',
            error: vend.data?.message
          };
        }
      });
      return res.status(result.status).json({
        status: result.ok ? 'success' : 'error',
        orderRef: reference,
        newBalance: result.newBalance,
        transaction: result.transaction,
        message: result.error
      });
    };

    targetApp.post('/api/gateway/education/epin', handleEpinVend);
    targetApp.post('/api/v1/education/purchase', handleEpinVend);

    const handleCablePackages = async (req, res) => {
      const providerId = normalizeCableProvider(req.query.provider_id || req.query.provider || 'dstv');
      const result = await fetchCablePackagesUpstream(providerId);
      if (!result.ok) return res.status(result.status || 502).json({ status: 'error', packages: [], message: result.message });
      return res.json({ status: 'success', provider_id: providerId, packages: result.packages, fallback: result.fallback });
    };

    targetApp.get('/api/gateway/bills/cabletv/packages', handleCablePackages);
    targetApp.get('/api/gateway/bills/cable-packages', handleCablePackages);
    targetApp.get('/api/v1/bills/cabletv/packages', handleCablePackages);
    targetApp.get('/api/v1/bills/cable-packages', handleCablePackages);

    targetApp.get('/api/v1/bills/cable-package-price', async (req, res) => {
      const providerId = normalizeCableProvider(req.query.provider || req.query.provider_id || 'dstv');
      const packageCode = String(req.query.packageCode || req.query.package_code || '').trim();
      const result = await fetchCablePackagesUpstream(providerId);
      const match = result.packages.find((p) => String(p.code ?? p.package_code ?? p.id ?? '').toLowerCase() === packageCode.toLowerCase());
      const price = parseNgnAmount(match?.price ?? match?.amount ?? 0);
      if (!result.ok || !(price > 0)) {
        return res.status(result.ok ? 404 : result.status || 502).json({ status: 'error', message: result.message || 'Live bouquet price unavailable' });
      }
      return res.json({ status: 'success', packageCode, packageName: match.name || packageCode, price });
    });

    const handleCableVerify = async (req, res) => {
      const providerId = normalizeCableProvider(req.body?.provider_id || req.body?.providerCode);
      const smartCard = String(req.body?.smart_card_number || req.body?.targetInput || '').trim();
      const upstream = await pairgateRequest('/bills/cabletv/verify', { method: 'POST', body: { provider_id: providerId, smart_card_number: smartCard } });
      const v = upstream.data?.verification || upstream.data?.data || upstream.data || {};
      const customerName = v.customerName || v.customer_name || v.accountName || v.name || '';
      return res.status(upstream.ok ? 200 : upstream.status || 502).json({ ...upstream.data, verified: Boolean(upstream.ok && customerName), customerName });
    };

    const handleElectricityVerify = async (req, res) => {
      const providerId = normalizeDiscoProvider(req.body?.provider_id || req.body?.providerCode || '');
      const meterNumber = String(req.body?.meter_number || req.body?.targetInput || '').trim();
      const meterType = req.body?.meter_type === 'postpaid' ? 'postpaid' : 'prepaid';
      const upstream = await pairgateRequest('/bills/electricity/verify', { method: 'POST', body: { provider_id: providerId, meter_number: meterNumber, meter_type: meterType } });
      const v = upstream.data?.verification || upstream.data?.data || upstream.data || {};
      const customerName = v.customerName || v.customer_name || v.accountName || v.name || '';
      return res.status(upstream.ok ? 200 : upstream.status || 502).json({ ...upstream.data, verified: Boolean(upstream.ok && customerName), customerName });
    };

    targetApp.post('/api/gateway/bills/cabletv/verify', handleCableVerify);
    targetApp.post('/api/gateway/bills/electricity/verify', handleElectricityVerify);
    targetApp.post('/api/v1/bills/verify', async (req, res) =>
      String(req.body?.category || '').toUpperCase() === 'ELECTRICITY' ? handleElectricityVerify(req, res) : handleCableVerify(req, res)
    );

    const handleCablePay = async (req, res) => {
      const store = getStore();
      const body = req.body || {};
      const merchantPhone = resolveMerchantPhone(req, body);
      const reference = String(body.reference || `BLSG-BILL-${Date.now()}`).trim();
      const providerId = normalizeCableProvider(body.provider_id || body.providerCode);
      const packageCode = String(body.package_code || body.packageCode || '').trim();
      const smartCard = String(body.smart_card_number || body.targetInput || '').trim();
      const amount = parseNgnAmount(body.amount);
      if (!providerId || !packageCode || !smartCard || !(amount > 0)) return res.status(400).json({ status: 'error', message: 'Missing cable payment fields' });

      const result = await settleWithLedgerAndReversal({
        merchantPhone,
        reference,
        category: 'CABLE_TV',
        debitAmount: amount,
        feeAmount: PAIRGATE_CONFIG.billFeeNgn,
        ledgerStore: store,
        app: targetApp,
        dispatchFn: async () => {
          const pay = await pairgateRequest('/bills/cabletv/pay', { method: 'POST', body: { reference, provider_id: providerId, package_code: packageCode, smart_card_number: smartCard, amount } });
          return { ok: pay.ok, data: pay.data, error: pay.data?.message };
        }
      });
      return res.status(result.status).json({ status: result.ok ? 'success' : 'error', orderRef: reference, newBalance: result.newBalance, transaction: result.transaction, message: result.error });
    };

    const handleElectricityPay = async (req, res) => {
      const store = getStore();
      const body = req.body || {};
      const merchantPhone = resolveMerchantPhone(req, body);
      const reference = String(body.reference || `BLSG-BILL-${Date.now()}`).trim();
      const providerId = normalizeDiscoProvider(body.provider_id || body.providerCode || '');
      const meterNumber = String(body.meter_number || body.targetInput || '').trim();
      const meterType = body.meter_type === 'postpaid' ? 'postpaid' : 'prepaid';
      const amount = parseNgnAmount(body.amount);
      if (!providerId || !meterNumber || !(amount > 0)) return res.status(400).json({ status: 'error', message: 'Missing electricity payment fields' });

      const result = await settleWithLedgerAndReversal({
        merchantPhone,
        reference,
        category: 'ELECTRICITY',
        debitAmount: amount,
        feeAmount: PAIRGATE_CONFIG.billFeeNgn,
        ledgerStore: store,
        app: targetApp,
        dispatchFn: async () => {
          const pay = await pairgateRequest('/bills/electricity/pay', { method: 'POST', body: { reference, provider_id: providerId, meter_number: meterNumber, meter_type: meterType, amount } });
          return { ok: pay.ok, data: pay.data, token: pay.data?.token || pay.data?.data?.token || pay.data?.data?.metertoken || '', error: pay.data?.message };
        }
      });
      return res.status(result.status).json({ status: result.ok ? 'success' : 'error', orderRef: reference, newBalance: result.newBalance, transaction: result.transaction, message: result.error });
    };

    const handleVtuPurchase = async (req, res) => {
      const store = getStore();
      const body = req.body || {};
      const merchantPhone = resolveMerchantPhone(req, body);
      const reference = String(body.reference || `BLSG-VTU-${Date.now()}`).trim();
      const network = String(body.network || body.provider_id || body.providerCode || body.telco || body.carrier || body.biller || '').trim().toLowerCase();
      const serviceType = String(body.type || body.serviceType || (body.plan_id || body.planCode || body.variation_code ? 'data' : 'airtime')).trim().toLowerCase();
      const phone = normalizePhone(body.phone || body.recipient || body.targetInput || body.mobile || body.msisdn || body.beneficiary || '');
      const planCode = String(body.plan_id || body.planCode || body.variation_code || '').trim();
      const amount = parseNgnAmount(body.amount ?? body.value ?? body.price ?? body.debitAmount);

      if (!merchantPhone) return res.status(400).json({ status: 'error', message: 'Missing merchant phone for wallet debit' });
      if (!network || !phone || !(amount > 0)) return res.status(400).json({ status: 'error', message: 'Missing VTU network, phone, or amount' });

      const result = await settleWithLedgerAndReversal({
        merchantPhone,
        reference,
        category: serviceType === 'data' ? 'DATA_VTU' : 'AIRTIME_VTU',
        debitAmount: amount,
        feeAmount: resolveTieredFee(amount),
        ledgerStore: store,
        app: targetApp,
        dispatchFn: async () => {
          const endpoint = serviceType === 'data' ? '/bills/data/pay' : '/bills/airtime/pay';
          const vend = await pairgateRequest(endpoint, { method: 'POST', body: { reference, network, phone, amount, ...(planCode ? { plan_code: planCode, variation_code: planCode } : {}) } });
          return { ok: vend.ok, data: vend.data, error: vend.data?.message };
        }
      });
      return res.status(result.status).json({ status: result.ok ? 'success' : 'error', orderRef: reference, newBalance: result.newBalance, transaction: result.transaction, message: result.error });
    };

    const handleBettingProviders = (_req, res) => res.json({ status: 'success', providers: PAIRGATE_BETTING_PROVIDERS });

    const handleBettingTopup = async (req, res) => {
      const store = getStore();
      const body = req.body || {};
      const merchantPhone = resolveMerchantPhone(req, body);
      const reference = String(body.reference || `BLSG-BET-${Date.now()}`).trim();
      const providerId = String(body.provider_id || body.providerCode || body.bookmaker || body.provider || '').trim().toLowerCase();
      const customerId = String(body.customer_id || body.customerId || body.userId || body.targetInput || body.accountId || body.username || '').trim();
      const amount = parseNgnAmount(body.amount ?? body.value ?? body.debitAmount);

      if (!merchantPhone) return res.status(400).json({ status: 'error', message: 'Missing merchant phone for wallet debit' });
      if (!providerId || !customerId || !(amount > 0)) return res.status(400).json({ status: 'error', message: 'Missing betting provider, customer ID, or amount' });

      const result = await settleWithLedgerAndReversal({
        merchantPhone,
        reference,
        category: 'BETTING_TOPUP',
        debitAmount: amount,
        feeAmount: resolveTieredFee(amount),
        ledgerStore: store,
        app: targetApp,
        dispatchFn: async () => {
          const topup = await pairgateRequest('/bills/betting/pay', { method: 'POST', body: { reference, provider_id: providerId, customer_id: customerId, amount } });
          return { ok: topup.ok, data: topup.data, error: topup.data?.message };
        }
      });
      return res.status(result.status).json({ status: result.ok ? 'success' : 'error', orderRef: reference, newBalance: result.newBalance, transaction: result.transaction, message: result.error });
    };

    targetApp.post('/api/gateway/bills/cabletv/pay', handleCablePay);
    targetApp.post('/api/gateway/bills/electricity/pay', handleElectricityPay);
    targetApp.post('/api/v1/bills/purchase', async (req, res) =>
      String(req.body?.billCategory || req.body?.category || '').toUpperCase() === 'ELECTRICITY' ? handleElectricityPay(req, res) : handleCablePay(req, res)
    );
    targetApp.post('/api/v1/vtu/purchase', handleVtuPurchase);
    targetApp.post('/api/gateway/vtu/purchase', handleVtuPurchase);
    targetApp.post('/api/gateway/airtime', handleVtuPurchase);
    targetApp.get('/api/gateway/betting/providers', handleBettingProviders);
    targetApp.post('/api/v1/betting/topup', handleBettingTopup);
    targetApp.post('/api/gateway/betting/topup', handleBettingTopup);
    targetApp.post('/api/gateway/betting/fund', handleBettingTopup);
    targetApp.post('/api/v1/betting/purchase', handleBettingTopup);

    targetApp.post('/api/webhooks/pairgate', async (req, res) => {
      const store = getStore();
      if (!isValidPairgateSignature(req)) return res.status(401).json({ ok: false, error: 'Invalid webhook signature' });
      const event = req.body || {};
      const reference = String(event.reference || event.orderRef || '').trim();
      const status = String(event.status || '').toUpperCase();
      if (!reference) return res.status(400).json({ ok: false, error: 'Missing reference' });

      const existing = await store.getTransaction?.(reference);
      if (existing?.reconciled) return res.json({ ok: true, idempotent: true });
      if (status === 'FAILED' || status === 'REVERSED') await store.reconcileReversal?.(reference, event);
      else if (status === 'SUCCESS' || status === 'COMPLETED') await store.reconcileSuccess?.(reference, event);
      return res.json({ ok: true });
    });
  };

  const api = {
    PAIRGATE_CONFIG,
    PAIRGATE_FALLBACK_CABLE_PACKAGES,
    PAIRGATE_BETTING_PROVIDERS,
    resolveTieredFee,
    parseNgnAmount,
    normalizePhone,
    normalizeCableProvider,
    normalizeDiscoProvider,
    createTreasuryLedgerBridge,
    settleWithLedgerAndReversal,
    registerPairgateRoutes
  };

  globalThis.__BLSG_PAIRGATE_RAIL__ = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Object.assign(module.exports || {}, api);
  }

  if (expressApp && typeof expressApp.get === 'function') {
    const rawStore = (typeof ledgerStore !== 'undefined' && ledgerStore) || globalThis.ledgerStore;
    const effectiveStore = rawStore || createTreasuryLedgerBridge(expressApp);
    globalThis.ledgerStore = effectiveStore;
    if (expressApp.locals) expressApp.locals.ledgerStore = effectiveStore;
    registerPairgateRoutes(expressApp, effectiveStore);
    console.log('✅ PairGate rail routes registered', {
      hasStoreGetWallet: typeof effectiveStore?.getWallet === 'function',
      hasStoreDebitWallet: typeof effectiveStore?.debitWallet === 'function',
      treasuryBridgeActive: Boolean(expressApp.locals?.treasuryLedgerStore)
    });
  }
})();

// =========================================================================
// REGISTER PAIRGATE RAIL ROUTES (MUST COME BEFORE 404 CATCH-ALL)
// =========================================================================
(() => {
  const expressApp = typeof app !== 'undefined' ? app : globalThis.app;
  const rail = globalThis.__BLSG_PAIRGATE_RAIL__ || {};

  const registerFn =
    typeof registerPairgateRoutes === 'function'
      ? registerPairgateRoutes
      : rail.registerPairgateRoutes;

  const bridgeFn =
    typeof createTreasuryLedgerBridge === 'function'
      ? createTreasuryLedgerBridge
      : rail.createTreasuryLedgerBridge;

  const rawStore =
    (typeof ledgerStore !== 'undefined' && ledgerStore) ||
    globalThis.ledgerStore ||
    expressApp?.locals?.ledgerStore ||
    null;

  const treasuryBridge =
    expressApp && typeof bridgeFn === 'function' ? bridgeFn(expressApp) : null;

  const pickFn = (name) => {
    if (typeof rawStore?.[name] === 'function') return rawStore[name].bind(rawStore);
    if (typeof treasuryBridge?.[name] === 'function') return treasuryBridge[name].bind(treasuryBridge);
    if (typeof globalThis[name] === 'function') return globalThis[name];
    return null;
  };

  const pairgateLedger = {
    getWallet: async (phone) => {
      const fn = pickFn('getWallet');
      if (fn) return fn(phone);
      if (typeof getWallet === 'function') return getWallet(phone);
      return null;
    },
    debitWallet: async (phone, amount, reference, meta) => {
      const fn = pickFn('debitWallet');
      if (fn) return fn(phone, amount, reference, meta);
      if (typeof debitWallet === 'function') return debitWallet(phone, amount, reference, meta);
      return { ok: false, error: 'Ledger wallet store not initialized' };
    },
    creditWallet: async (phone, amount, reference, meta) => {
      const fn = pickFn('creditWallet');
      if (fn) return fn(phone, amount, reference, meta);
      if (typeof creditWallet === 'function') return creditWallet(phone, amount, reference, meta);
      return { ok: false, error: 'Ledger credit helper unavailable' };
    },
    getVirtualAccount: (phone) =>
      pickFn('getVirtualAccount')?.(phone) ??
      (typeof getVirtualAccount === 'function' ? getVirtualAccount(phone) : null),
    getTransaction: (reference) =>
      pickFn('getTransaction')?.(reference) ??
      (typeof getTransaction === 'function' ? getTransaction(reference) : null),
    reconcileReversal: (reference, event) =>
      pickFn('reconcileReversal')?.(reference, event) ??
      (typeof reconcileReversal === 'function' ? reconcileReversal(reference, event) : null),
    reconcileSuccess: (reference, event) =>
      pickFn('reconcileSuccess')?.(reference, event) ??
      (typeof reconcileSuccess === 'function' ? reconcileSuccess(reference, event) : null)
  };

  if (typeof registerFn === 'function' && expressApp && typeof expressApp.get === 'function') {
    const hasWalletStore =
      typeof rawStore?.getWallet === 'function' && typeof rawStore?.debitWallet === 'function';
    const effectiveStore = hasWalletStore ? rawStore : treasuryBridge || pairgateLedger;

    globalThis.ledgerStore = effectiveStore;
    if (expressApp.locals) expressApp.locals.ledgerStore = effectiveStore;

    registerFn(expressApp, effectiveStore);

    console.log('✅ PairGate rail routes registered', {
      hasStoreGetWallet: typeof effectiveStore?.getWallet === 'function',
      hasStoreDebitWallet: typeof effectiveStore?.debitWallet === 'function',
      hasGlobalGetWallet: typeof globalThis.getWallet === 'function' || typeof pairgateLedger.getWallet === 'function',
      hasGlobalDebitWallet: typeof globalThis.debitWallet === 'function' || typeof pairgateLedger.debitWallet === 'function',
      treasuryBridgeActive: Boolean(expressApp.locals?.treasuryLedgerStore)
    });
  } else {
    console.warn('⚠️ PairGate rail routes NOT registered:', {
      hasFn: typeof registerFn === 'function',
      hasApp: Boolean(expressApp && typeof expressApp.get === 'function')
    });
  }

  if (typeof module !== 'undefined' && module.exports) {
    const exportsMap = {
      PAIRGATE_CONFIG: typeof PAIRGATE_CONFIG !== 'undefined' ? PAIRGATE_CONFIG : rail.PAIRGATE_CONFIG,
      PAIRGATE_FALLBACK_CABLE_PACKAGES:
        typeof PAIRGATE_FALLBACK_CABLE_PACKAGES !== 'undefined'
          ? PAIRGATE_FALLBACK_CABLE_PACKAGES
          : rail.PAIRGATE_FALLBACK_CABLE_PACKAGES,
      PAIRGATE_BETTING_PROVIDERS:
        typeof PAIRGATE_BETTING_PROVIDERS !== 'undefined'
          ? PAIRGATE_BETTING_PROVIDERS
          : rail.PAIRGATE_BETTING_PROVIDERS,
      resolveTieredFee: typeof resolveTieredFee === 'function' ? resolveTieredFee : rail.resolveTieredFee,
      parseNgnAmount: typeof parseNgnAmount === 'function' ? parseNgnAmount : rail.parseNgnAmount,
      normalizePhone: typeof normalizePhone === 'function' ? normalizePhone : rail.normalizePhone,
      normalizeCableProvider:
        typeof normalizeCableProvider === 'function' ? normalizeCableProvider : rail.normalizeCableProvider,
      normalizeDiscoProvider:
        typeof normalizeDiscoProvider === 'function' ? normalizeDiscoProvider : rail.normalizeDiscoProvider,
      settleWithLedgerAndReversal:
        typeof settleWithLedgerAndReversal === 'function'
          ? settleWithLedgerAndReversal
          : rail.settleWithLedgerAndReversal,
      registerPairgateRoutes: registerFn
    };

    const cleanExports = Object.fromEntries(
      Object.entries(exportsMap).filter(([, v]) => v !== undefined)
    );
    module.exports = Object.assign(module.exports || {}, cleanExports);
  }
})();

// =========================================================================
// STANDALONE NEWSLETTER MODULE (server.js - SCOPED IIFE)
// =========================================================================
(() => {
    const _fs = require('fs');
    const _path = require('path');
    const _crypto = require('crypto');

    const dataFile = _path.join(
        process.env.NEWSLETTER_DATA_DIR || _path.join(__dirname, 'data'),
        'newsletter.json'
    );
    const adminPassword = String(
        process.env.ADMIN_PASSWORD ||
        process.env.NEWSLETTER_ADMIN_PASSWORD ||
        process.env.PUBLISHER_PASSWORD ||
        ''
    ).trim();

    const DEFAULT_ARTICLES = [
        {
            id: 'blsg-bulletin-1',
            title: 'Betting Top-Up Rail Live',
            summary: '26 sportsbooks active via Gateway Wallet & 15-Min Dynamic NUBAN.',
            content: 'Betting Top-Up Rail Live: 26 sportsbooks active via Gateway Wallet & 15-Min Dynamic NUBAN.',
            imageUrl: null,
            videoUrl: null,
            notifySubscribers: false,
            createdAt: '2026-12-28T00:00:00.000Z'
        },
        {
            id: 'blsg-bulletin-2',
            title: 'Settlement & Ajo Desk',
            summary: 'Automated daily collections and merchant ledger active.',
            content: 'Settlement & Ajo Desk: Automated daily collections and merchant ledger active.',
            imageUrl: null,
            videoUrl: null,
            notifySubscribers: false,
            createdAt: '2026-12-28T00:00:00.000Z'
        }
    ];

    function isSafeMediaUrl(url) {
        if (typeof url !== 'string') return false;
        const trimmed = url.trim();
        if (!trimmed) return false;
        if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
        if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return true;
        if (/^data:video\/(mp4|webm|ogg);base64,/i.test(trimmed)) return true;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch (_) {
            return false;
        }
    }

    function ensureStore() {
        _fs.mkdirSync(_path.dirname(dataFile), { recursive: true });
        if (!_fs.existsSync(dataFile)) {
            const initial = { articles: [...DEFAULT_ARTICLES], subscribers: [] };
            saveStore(initial);
            return initial;
        }
        try {
            const parsed = JSON.parse(_fs.readFileSync(dataFile, 'utf8'));
            return {
                articles: Array.isArray(parsed.articles) ? parsed.articles : [...DEFAULT_ARTICLES],
                subscribers: Array.isArray(parsed.subscribers) ? parsed.subscribers : []
            };
        } catch (_) {
            return { articles: [...DEFAULT_ARTICLES], subscribers: [] };
        }
    }

    function saveStore(store) {
        _fs.mkdirSync(_path.dirname(dataFile), { recursive: true });
        const tmpFile = `${dataFile}.${process.pid}.tmp`;
        _fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
        _fs.renameSync(tmpFile, dataFile);
    }

    function safeEqual(a, b) {
        const ba = Buffer.from(String(a || ''), 'utf8');
        const bb = Buffer.from(String(b || ''), 'utf8');
        if (!ba.length || ba.length !== bb.length) return false;
        return _crypto.timingSafeEqual(ba, bb);
    }

    function normalizeArticle(raw) {
        if (!raw || typeof raw !== 'object') return null;
        return {
            id: String(raw.id || `pub-${Date.now()}`),
            title: String(raw.title || raw.headline || 'Untitled Notice').trim(),
            summary: String(raw.summary || raw.content || '').trim(),
            content: String(raw.content || raw.summary || '').trim(),
            imageUrl: isSafeMediaUrl(raw.imageUrl) ? String(raw.imageUrl).trim() : null,
            videoUrl: isSafeMediaUrl(raw.videoUrl) ? String(raw.videoUrl).trim() : null,
            notifySubscribers: Boolean(raw.notifySubscribers),
            createdAt: String(raw.createdAt || raw.date || new Date().toISOString())
        };
    }

    app.get('/api/v1/newsletter/feed', (_req, res) => {
        const store = ensureStore();
        const articles = store.articles.map(normalizeArticle).filter(Boolean);
        res.set('Cache-Control', 'no-store');
        res.json({
            status: 'success',
            articles,
            publications: articles,
            subscribersCount: store.subscribers.length
        });
    });

    app.post('/api/v1/newsletter/subscribe', (req, res) => {
        const email = String(req.body?.email || '').trim().toLowerCase();
        const phone = String(req.body?.phone || '').trim();
        if (!email && !phone) {
            return res.status(400).json({ status: 'error', message: 'Email or phone is required.' });
        }
        const store = ensureStore();
        const exists = store.subscribers.some(
            (s) => (email && s.email === email) || (phone && s.phone === phone)
        );
        if (!exists) {
            store.subscribers.push({ email: email || null, phone: phone || null, joinedAt: new Date().toISOString() });
            saveStore(store);
        }
        res.set('Cache-Control', 'no-store');
        return res.json({ status: 'success', message: 'Subscribed to @BL Sovereign Gateway updates.' });
    });

    app.post('/api/v1/newsletter/publish', (req, res) => {
        const body = req.body || {};
        const suppliedPassword = String(req.headers['x-admin-password'] || body.adminPassword || '').trim();

        if (!adminPassword || !safeEqual(suppliedPassword, adminPassword)) {
            return res.status(401).json({ status: 'error', message: 'Invalid admin password.' });
        }

        const title = String(body.title || body.headline || '').trim();
        const content = String(body.content || '').trim();
        const summary = String(body.summary || content.slice(0, 160)).trim();

        if (!title || !content) {
            return res.status(400).json({ status: 'error', message: 'Title and content are required.' });
        }

        const store = ensureStore();
        const article = normalizeArticle({
            id: `pub-${Date.now()}`,
            title,
            summary,
            content,
            imageUrl: body.imageUrl,
            videoUrl: body.videoUrl,
            notifySubscribers: Boolean(body.notifySubscribers),
            createdAt: new Date().toISOString()
        });

        store.articles.unshift(article);
        saveStore(store);

        res.set('Cache-Control', 'no-store');
        return res.json({
            status: 'success',
            success: true,
            article,
            notifiedCount: article.notifySubscribers ? store.subscribers.length : 0
        });
    });

    app.get('/newsletter', (_req, res) => {
        res.set('Cache-Control', 'no-store');
        res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>@BL Sovereign Gateway Bulletins</title>
<style>
  *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;font-family:'Segoe UI',Tahoma,sans-serif}
  body{background:#0f172a;color:#f8fafc;padding:24px}
  .wrap{max-width:860px;margin:0 auto}
  .banner{background:#1e293b;border:1px solid #38bdf8;border-radius:12px;padding:20px;margin-bottom:20px}
  .banner h1{color:#38bdf8;font-size:1.35rem}
  .banner p{color:#94a3b8;font-size:.85rem;margin-top:4px}
  .top-links{display:flex;gap:14px;margin-top:12px;font-size:.85rem}
  .top-links a{color:#38bdf8;text-decoration:none;font-weight:700}
  .post{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:18px;margin-bottom:14px}
  .post h2{color:#38bdf8;font-size:1.05rem}
  .meta{color:#94a3b8;font-size:.75rem;margin:4px 0 10px}
  .post p{color:#e2e8f0;font-size:.9rem;line-height:1.55;white-space:pre-line}
  .post img,.post video{max-width:100%;border-radius:8px;margin-top:12px;display:block}
  .sub-box{background:#1e293b;border:1px solid #334155;border-radius:12px;padding:18px;margin-top:22px;display:flex;gap:10px;flex-wrap:wrap}
  .sub-box input{flex:1;min-width:220px;padding:10px 12px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#fff}
  .sub-box button{padding:10px 18px;border:none;border-radius:8px;background:#10b981;color:#fff;font-weight:700;cursor:pointer}
  .status{width:100%;font-size:.82rem;color:#94a3b8;min-height:18px}
</style>
</head>
<body>
<div class="wrap">
  <section class="banner">
    <h1>📢 @BL SOVEREIGN GATEWAY BULLETINS</h1>
    <p>ALL TIME BUSINESS LTD (RC: 950444) — Operational &amp; Infrastructure Notices</p>
    <div class="top-links">
      <a href="/dashboard">← Back to Dashboard Desk</a>
      <a href="/private">Publisher Portal</a>
    </div>
  </section>

  <div id="feed">Loading bulletins...</div>

  <form class="sub-box" id="subForm">
    <input type="email" id="subEmail" placeholder="Subscribe with email for updates" required>
    <button type="submit">Subscribe</button>
    <div class="status" id="subStatus"></div>
  </form>
</div>
<script>
const CACHE_KEY = 'publishedGatewayArticles';
function isSafeMediaUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^data:image\\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return true;
  if (/^data:video\\/(mp4|webm|ogg);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_) {
    return false;
  }
}
function renderList(list) {
  const feed = document.getElementById('feed');
  feed.replaceChildren();
  if (!Array.isArray(list) || !list.length) {
    const p = document.createElement('p');
    p.textContent = 'No bulletins yet.';
    feed.appendChild(p);
    return;
  }
  list.forEach((a) => {
    const article = document.createElement('article');
    article.className = 'post';
    const h2 = document.createElement('h2');
    h2.textContent = a.title || a.headline || 'Untitled Notice';
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = a.createdAt || a.date || '';
    const p = document.createElement('p');
    p.textContent = a.content || a.summary || '';
    article.append(h2, meta, p);
    if (isSafeMediaUrl(a.imageUrl)) {
      const img = document.createElement('img');
      img.src = a.imageUrl.trim();
      img.alt = 'Banner';
      img.loading = 'lazy';
      article.appendChild(img);
    }
    if (isSafeMediaUrl(a.videoUrl)) {
      const video = document.createElement('video');
      video.src = a.videoUrl.trim();
      video.controls = true;
      video.preload = 'metadata';
      article.appendChild(video);
    }
    feed.appendChild(article);
  });
}
async function loadFeed() {
  let cached = [];
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]'); } catch (_) {}
  if (Array.isArray(cached) && cached.length) renderList(cached);
  try {
    const res = await fetch('/api/v1/newsletter/feed?_t=' + Date.now(), { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    const list = Array.isArray(data.articles) ? data.articles : [];
    if (res.ok && list.length) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)); } catch (_) {}
      renderList(list);
    }
  } catch (_) {}
}
document.getElementById('subForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = document.getElementById('subStatus');
  const email = document.getElementById('subEmail').value.trim();
  const res = await fetch('/api/v1/newsletter/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email })
  });
  const out = await res.json().catch(() => ({}));
  status.textContent = out.message || (res.ok ? 'Subscribed.' : 'Subscription failed.');
  status.style.color = res.ok ? '#10b981' : '#ef4444';
  if (res.ok) e.target.reset();
});
loadFeed();
</script>
</body>
</html>`);
    });
})();

// =========================================================================
// PAGE ROUTES, HEALTH CHECK, 404 & ERROR MIDDLEWARE + SERVER STARTUP
// =========================================================================
app.get(['/private', '/private.html'], serveModuleFile('private.html'));
app.get(['/login', '/login.html', '/signin', '/signin.html'], serveModuleFile('login.html', 'index.html'));
app.get(['/credit-support', '/credit-support.html'], serveModuleFile('credit-support.html', 'index.html'));
app.get(['/vtu-support', '/vtu-support.html'], serveModuleFile('vtu-support.html', 'index.html'));
app.get(['/bill-payments', '/bill-payments.html'], serveModuleFile('bill-payments.html', 'index.html'));
app.get(['/education-support', '/education-support.html'], serveModuleFile('education-support.html', 'index.html'));
app.get(['/betting-topup', '/betting-topup.html'], serveModuleFile('betting-topup.html', 'index.html'));

app.get(['/', '/index', '/index.html'], serveModuleFile('index.html'));
app.get(['/dashboard', '/dashboard.html'], serveModuleFile('dashboard.html', 'index.html'));
app.get(['/checkout', '/checkout.html'], serveModuleFile('checkout.html', 'index.html'));
app.get(['/ajo', '/ajo.html'], serveModuleFile('ajo.html', 'index.html'));
app.get(['/sail', '/sail.html'], serveModuleFile('sail.html', 'index.html'));
app.get(['/betting', '/betting.html'], serveModuleFile('betting.html', 'index.html'));

app.get(['/health', '/api/health', '/api/v1/health'], (req, res) => {
    let treasury = null;
    try {
        if (typeof getTreasurySnapshot === 'function') {
            const snap = getTreasurySnapshot();
            treasury = {
                corporatePoolVa: snap.corporateVa,
                settlementAccount: snap.settlementAccount,
                pooledFloatBalance: snap.pooledFloatBalance,
                totalMerchantLiability: snap.totalMerchantLiability,
                availableExcessForSweep: snap.availableExcessForSweep
            };
        }
    } catch (err) {
        treasury = { error: err.message };
    }

    return res.status(200).json({
        status: 'ok',
        service: '@BL SOVEREIGN GATEWAY',
        entity: MASTER_SQUAD_ACCOUNT_NAME,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        corporateBank: CORPORATE_BENEFICIARY_BANK,
        squadBaseUrl: SQUAD_BASE_URL,
        dataDir: DATA_DIR,
        treasury,
        fulfillmentProvider: process.env.VTU_PROVIDER || 'paygate',
        payoutProvider: process.env.PAYOUT_PROVIDER || 'manual',
        timestamp: new Date().toISOString()
    });
});

// Single 404 Catch-All
app.use((req, res) => {
    return res.status(404).json({
        status: 'error',
        message: `Route ${req.method} ${req.originalUrl} not found.`
    });
});

// Single 500 Error Handler
app.use((err, req, res, next) => {
    console.error('❌ Unhandled Server Error:', err.message || err);
    if (res.headersSent) return next(err);
    return res.status(500).json({
        status: 'error',
        message: 'Internal server error.'
    });
});

app.listen(PORT, () => {
    const seeded = ensurePrimaryMerchantSeeded();
    console.log(`✅ @BL SOVEREIGN GATEWAY running on port ${PORT}`);
    console.log(`🏦 Corporate Settlement Account: ${CORPORATE_BENEFICIARY_ACCOUNT} (${CORPORATE_BENEFICIARY_BANK})`);
    console.log(`👤 Primary Merchant Ready: ${seeded.key} -> VA ${seeded.account.virtualNuban}`);
    console.log(`📁 Persistent Data Directory: ${DATA_DIR}`);
});

module.exports = app;
