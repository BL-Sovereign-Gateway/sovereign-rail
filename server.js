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

// Primary Corporate Settlement Account (GTBank)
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
// PERSISTENT STORAGE & JSON LEDGER HANDLERS
// =========================================================================

const DATA_DIR = (
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
    process.env.DATA_DIR ||
    __dirname
).trim();

if (!process.env.RAILWAY_VOLUME_MOUNT_PATH && !process.env.DATA_DIR) {
    console.warn('⚠️ WARNING: No persistent volume path set (RAILWAY_VOLUME_MOUNT_PATH / DATA_DIR). Ledger data will reset on redeploy.');
}

if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_FILE = path.join(DATA_DIR, 'database.json');
const PROCESSED_TXNS_FILE = path.join(DATA_DIR, 'processed_txns.json');
const PENDING_ORDERS_FILE = path.join(DATA_DIR, 'pending_orders.json');
const CREDIT_FACILITIES_FILE = path.join(DATA_DIR, 'credit_facilities.json');
const AJO_PLANS_FILE = path.join(DATA_DIR, 'ajo_plans.json');
const DISPUTES_FILE = path.join(DATA_DIR, 'disputes.json');
const AUDIT_LOG_FILE = path.join(DATA_DIR, 'audit_events.json');

function readJsonSafe(filePath, fallback) {
    try {
        if (fs.existsSync(filePath)) {
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        }
    } catch (e) {
        console.error(`⚠️ Read error [${path.basename(filePath)}]:`, e.message);
    }
    return fallback;
}

function writeJsonSafe(filePath, data) {
    try {
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (e) {
        console.error(`❌ Write error [${path.basename(filePath)}]:`, e.message);
    }
}

function loadAccounts() { return readJsonSafe(DB_FILE, {}); }
function saveAccounts(accounts) { writeJsonSafe(DB_FILE, accounts); }
function loadProcessedTxns() { return readJsonSafe(PROCESSED_TXNS_FILE, {}); }
function saveProcessedTxns(txns) { writeJsonSafe(PROCESSED_TXNS_FILE, txns); }
function loadPendingOrders() { return readJsonSafe(PENDING_ORDERS_FILE, {}); }
function savePendingOrders(orders) { writeJsonSafe(PENDING_ORDERS_FILE, orders); }
function loadCreditFacilities() { return readJsonSafe(CREDIT_FACILITIES_FILE, {}); }
function saveCreditFacilities(facilities) { writeJsonSafe(CREDIT_FACILITIES_FILE, facilities); }
function loadAjoPlans() { return readJsonSafe(AJO_PLANS_FILE, {}); }
function saveAjoPlans(plans) { writeJsonSafe(AJO_PLANS_FILE, plans); }
function loadDisputes() { return readJsonSafe(DISPUTES_FILE, {}); }
function saveDisputes(disputes) { writeJsonSafe(DISPUTES_FILE, disputes); }
function loadAuditEvents() { return readJsonSafe(AUDIT_LOG_FILE, []); }
function saveAuditEvents(events) { writeJsonSafe(AUDIT_LOG_FILE, events); }

function appendAuditEvent(eventType, payload = {}) {
    const events = loadAuditEvents();
    events.unshift({
        eventId: `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        eventType,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        timestamp: new Date().toISOString(),
        ...payload
    });
    if (events.length > 5000) {
        events.length = 5000;
    }
    saveAuditEvents(events);
}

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
// WALLET FUNDING & HARDENED WEBHOOK RECONCILIATION (DIRECT CORPORATE VA)
// =========================================================================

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
        fundCustody: 'CORPORATE_SETTLED_LEDGER',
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
    description = `VA Inflow Settled to Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}`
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
        return {
            ok: true,
            statusCode: 200,
            duplicate: true,
            reference: txRef,
            balance: roundMoney(found.account.balance || 0),
            merchant: found.account,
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
    activeAccount.fundCustody = 'CORPORATE_SETTLED_LEDGER';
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
        fundCustody: 'CORPORATE_SETTLED_LEDGER',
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
        fundCustody: 'CORPORATE_SETTLED_LEDGER',
        credited: true,
        status: 'SUCCESS'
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
        message: `Credited ₦${formatMoneyNgn(amt)} to ${activeAccount.merchantName || merchantKey} Gateway Ledger (Ref: ${txRef}). Already settled in Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}.`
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
                description: body.description || `VA Top-Up Settled in Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}`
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
                balance: result.balance,
                newBalance: result.balance,
                fundCustody: 'CORPORATE_SETTLED_LEDGER',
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
        '/api/webhook/squad',
        '/api/v1/webhooks/squad',
        '/api/webhooks/squad'
    ],
    (req, res) => {
        try {
            const body = req.body || {};
            const data = body.data || body;

            const rawAmt =
                data.amount ??
                data.transaction_amount ??
                data.settled_amount ??
                body.amount ??
                body.transaction_amount;

            const parsedAmt = parseMoneyNumber(rawAmt);
            const eventName = String(body.Event || body.event || '').toLowerCase();
            const looksLikeKobo =
                body.isKobo === true ||
                ((eventName.includes('charge') || eventName.includes('transfer') || eventName.includes('va')) &&
                    Number.isFinite(parsedAmt) &&
                    parsedAmt >= 10000 &&
                    !String(rawAmt).includes('.'));

            const amountNgn = Number.isFinite(parsedAmt)
                ? roundMoney(looksLikeKobo ? parsedAmt / 100 : parsedAmt)
                : NaN;

            const rawFee = data.fee ?? data.squad_fee ?? body.processorFee ?? body.squadFee ?? 0;
            const parsedFee = parseMoneyNumber(rawFee);
            const processorFeeNgn = Number.isFinite(parsedFee) && parsedFee > 0
                ? roundMoney(looksLikeKobo ? parsedFee / 100 : parsedFee)
                : (body.applyDefaultSquadFee === true ? DEFAULT_SQUAD_VAM_FEE : 0);

            const txRef = String(
                data.transaction_ref ||
                data.reference ||
                data.gateway_ref ||
                body.transaction_ref ||
                body.reference ||
                `SQD-${Date.now()}`
            ).trim();

            const virtualNuban = String(
                data.virtual_account_number ||
                data.account_number ||
                data.destination_account ||
                body.virtualNuban ||
                body.nuban ||
                ''
            ).trim();

            const customerIdentifier = String(
                data.customer_identifier ||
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
                description: `VA Inflow (${virtualNuban || customerIdentifier || 'Squad'}) -> Corporate ${CORPORATE_BENEFICIARY_ACCOUNT}`
            });

            if (!result.ok) {
                return res.status(result.statusCode || 400).json({
                    status: 'error',
                    message: result.message
                });
            }

            const totalPayableQuote = calculateTotalPayableAmount(amountNgn, 'va');
            const gatewayMargin = calculatePrescribedVaCharge(amountNgn);
            return res.status(200).json({
                status: 'success',
                reference: result.reference,
                balance: result.balance,
                grossAmount: amountNgn,
                gatewayMargin,
                squadRailFee: processorFeeNgn,
                totalPayableQuote,
                fundCustody: 'CORPORATE_SETTLED_LEDGER',
                corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                message: result.message
            });
        } catch (err) {
            console.error('❌ Squad Webhook Error:', err.message);
            return res.status(500).json({ status: 'error', message: 'Webhook processing failed.' });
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

app.post(['/api/v1/products/pay', '/api/products/checkout', '/api/products/pay'], async (req, res) => {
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

// ============================================================================
// PERSISTENT FILE-BACKED STORAGE FOR RAILWAY VOLUME (`DATA_DIR`)
// Entity: ALL TIME BUSINESS LTD (RC: 950444)
// Place near top-level helpers in `server.js` (before VA / PairGate / auth routes).
// Set `RAILWAY_VOLUME_MOUNT_PATH` or `DATA_DIR` (e.g., `/data`) in Railway Variables
// and mount a Railway Volume at that exact path so data survives redeploys.
// ============================================================================
(() => {
  const fs = require("fs");
  const path = require("path");

  const resolvedDataDir = String(
    process.env.RAILWAY_VOLUME_MOUNT_PATH ||
      process.env.DATA_DIR ||
      (fs.existsSync("/data") ? "/data" : path.join(__dirname, "data"))
  ).trim();

  fs.mkdirSync(resolvedDataDir, { recursive: true });

  function createPersistentMap(filename) {
    const filePath = path.join(resolvedDataDir, filename);
    const map = new Map();

    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const [k, v] of parsed) {
            map.set(k, v);
          }
        } else if (parsed && typeof parsed === "object") {
          for (const [k, v] of Object.entries(parsed)) {
            map.set(k, v);
          }
        }
      }
    } catch (err) {
      console.error(`[Storage] Failed reading ${filename}:`, err.message);
    }

    function flush() {
      try {
        const tmpPath = `${filePath}.tmp`;
        const serialized = JSON.stringify(Array.from(map.entries()), null, 2);
        fs.writeFileSync(tmpPath, serialized, "utf8");
        fs.renameSync(tmpPath, filePath);
      } catch (err) {
        console.error(`[Storage] Failed writing ${filename}:`, err.message);
      }
    }

    return {
      get: (key) => map.get(key),
      has: (key) => map.has(key),
      set: (key, value) => {
        map.set(key, value);
        flush();
        return map;
      },
      delete: (key) => {
        const deleted = map.delete(key);
        if (deleted) flush();
        return deleted;
      },
      entries: () => Array.from(map.entries()),
      values: () => Array.from(map.values()),
      size: () => map.size,
      filePath,
    };
  }

  global.blsgStorage = {
    dataDir: resolvedDataDir,
    createPersistentMap,
    merchantVas: createPersistentMap("merchant-vas.json"),
    transactions: createPersistentMap("gateway-transactions.json"),
    merchants: createPersistentMap("merchants.json"),
  };

  console.log(`[Storage] Persistent store ready at ${resolvedDataDir}`);
})();

// =========================================================================
// UNIFIED SQUAD VA GENERATOR (BUSINESS + INDIVIDUAL)
// =========================================================================

async function createSquadVirtualAccount(input = {}) {
    const accountType = String(
        input.account_type || input.accountType || (input.business_name || input.businessName ? "business" : "individual")
    )
        .trim()
        .toLowerCase();

    const cleanPhone = normalizePhoneNumber(
        input.mobile_num || input.mobileNum || input.phone
    );
    const customerIdentifier = normalizeSquadCustomerIdentifier(
        input.customer_identifier || input.customerIdentifier,
        cleanPhone
    );
    const bvn = String(input.bvn || "").replace(/\D/g, "").trim();

    if (!SQUAD_SECRET_KEY) {
        return {
            success: false,
            error: "Missing SQUAD_SECRET_KEY in environment variables"
        };
    }

    if (!customerIdentifier || !cleanPhone || bvn.length !== 11) {
        return {
            success: false,
            error: "customer_identifier, mobile_num, and 11-digit bvn are required"
        };
    }

    let endpoint = "";
    let payload = {};

    if (accountType === "business") {
        const businessName = String(
            input.business_name || input.businessName || input.merchantName || ""
        ).trim();
        const beneficiaryAccount = String(
            input.beneficiary_account ||
            input.beneficiaryAccount ||
            MERCHANT_VA_BENEFICIARY_ACCOUNT ||
            CORPORATE_BENEFICIARY_ACCOUNT ||
            ""
        )
            .replace(/\D/g, "")
            .trim();

        if (!businessName || !beneficiaryAccount) {
            return {
                success: false,
                error: "For business VA: business_name and GTBank beneficiary_account are required"
            };
        }

        endpoint = `${SQUAD_BASE_URL}/virtual-account/business`;
        payload = {
            customer_identifier: customerIdentifier,
            business_name: businessName,
            mobile_num: cleanPhone,
            bvn,
            beneficiary_account: beneficiaryAccount,
            ...(input.email ? { email: String(input.email).trim() } : {})
        };
    } else {
        const firstName = String(input.first_name || input.firstName || "").trim();
        const lastName = String(input.last_name || input.lastName || "").trim();
        const email = String(input.email || "").trim();
        const dob = normalizeSquadDob(input.dob);

        if (!firstName || !lastName || !email || !dob) {
            return {
                success: false,
                error: "For individual VA: first_name, last_name, email, and dob (MM/DD/YYYY) are required"
            };
        }

        endpoint = `${SQUAD_BASE_URL}/virtual-account`;
        payload = {
            customer_identifier: customerIdentifier,
            first_name: firstName,
            last_name: lastName,
            ...(input.middle_name || input.middleName
                ? { middle_name: String(input.middle_name || input.middleName).trim() }
                : {}),
            mobile_num: cleanPhone,
            email,
            bvn,
            dob,
            ...(input.gender ? { gender: String(input.gender) } : {}),
            ...(input.address ? { address: String(input.address).trim() } : {})
        };
    }

    try {
        const response = await axios.post(endpoint, payload, {
            headers: {
                Authorization: `Bearer ${SQUAD_SECRET_KEY}`,
                "Content-Type": "application/json",
                Accept: "application/json"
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
                accountType,
                nuban: vaNumber,
                virtualAccountNumber: vaNumber,
                bank: vaData.bank_name || MASTER_SQUAD_BANK || "GTBank",
                accountName: vaData.account_name || input.business_name || `${input.first_name || ""} ${input.last_name || ""}`.trim(),
                customerIdentifier,
                vaStatus: "ACTIVE",
                raw: response.data
            };
        }

        return {
            success: false,
            accountType,
            error: response.data?.message || "Squad did not return a virtual_account_number",
            details: response.data
        };
    } catch (error) {
        return {
            success: false,
            accountType,
            error: error.response?.data?.message || error.message || "Squad virtual account creation failed",
            status: error.response?.status || 502,
            details: error.response?.data || null
        };
    }
}

async function generateMerchantVirtualAccount(merchantData = {}) {
    return createSquadVirtualAccount({
        ...merchantData,
        account_type:
            merchantData.account_type ||
            merchantData.accountType ||
            "business"
    });
}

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

function ajoBuildCalendar(cycleInfo = getCurrentCalendarMonthDetails(), dailyAmount = 1000) {
    const daysInMonth = Math.max(1, Math.min(31, Number(cycleInfo.daysInMonth || 31)));
    const year = Number(cycleInfo.year || 2026);
    const monthIndex = Number.isInteger(cycleInfo.monthIndex)
        ? cycleInfo.monthIndex
        : ajoMonthIndex(cycleInfo.monthName);
    const cal = [];

    for (let day = 1; day <= daysInMonth; day += 1) {
        const dt = new Date(Date.UTC(year, monthIndex, day));
        const dateIso = dt.toISOString().slice(0, 10);
        const isFirstOfMonth = day === 1;
        cal.push({
            dayNumber: day,
            date: dateIso,
            expectedAmount: roundMoney(dailyAmount),
            allocation: isFirstOfMonth ? 'GATEWAY_FIRST_CONTRIBUTION' : 'MEMBER_THRIFT_POOL',
            mark: 'PENDING',
            reference: null,
            markedAt: null
        });
    }
    return cal;
}

function ajoEnsureCalendar(plan) {
    const dailyAmt = roundMoney(plan.dailyAmount || 1000);
    const cycleDays = Number(plan.cycleDays || 31);
    if (!Array.isArray(plan.calendar) || plan.calendar.length !== cycleDays) {
        const parts = String(plan.cycleName || 'December 2026').split(/\s+/);
        plan.calendar = ajoBuildCalendar(
            {
                monthName: parts[0] || 'December',
                year: Number(parts[1]) || 2026,
                daysInMonth: cycleDays
            },
            dailyAmt
        );
    }
    return plan.calendar;
}

function ajoCalculatePayout(plan, exitType = 'MATURITY') {
    const grossPool = roundMoney(plan.accumulatedAmount || 0);
    const isEarlyExit = String(exitType || '').toUpperCase() === 'EARLY_EXIT';
    const penaltyRate = isEarlyExit ? AJO_EARLY_EXIT_PENALTY_RATE : 0;
    const penaltyAmount = roundMoney(grossPool * penaltyRate);
    const actualPayout = Math.max(0, roundMoney(grossPool - penaltyAmount));

    return {
        exitType: isEarlyExit ? 'EARLY_EXIT' : 'MATURITY',
        grossPool,
        gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
        penaltyRate,
        penaltyAmount,
        actualPayout
    };
}

function ajoGetTerms(cycleInfo = getCurrentCalendarMonthDetails()) {
    return {
        termsVersion: AJO_TERMS_VERSION,
        cycleName: `${cycleInfo.monthName} ${cycleInfo.year}`,
        cycleDays: cycleInfo.daysInMonth,
        firstContributionBelongsToGateway: true,
        earlyExitPenaltyRate: AJO_EARLY_EXIT_PENALTY_RATE,
        clauses: [
            'Merchant authenticates identity and accepts AJO EXPRESS T&C before auto-debit activation.',
            'The first contribution of every month (Day 1) belongs to the Gateway.',
            'Auto-daily deductions debit only available ledger balance; insufficient funds mark that day MARKED_MISSED without overdraft.',
            'Early exit attracts a 5% penalty on accumulated member contributions; full-cycle maturity has 0% early-exit penalty.',
            'Actual payout equals accumulated member contributions minus any applicable 5% early-exit penalty.'
        ]
    };
}

function ajoRunAutoDailyDeduction(plan, merchantAccount, merchantKey, dateStamp) {
    const dailyAmt = roundMoney(plan.dailyAmount || 0);
    const currentBal = roundMoney(merchantAccount.balance || 0);
    const calendar = ajoEnsureCalendar(plan);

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

    let slot = calendar.find((c) => c.date === dateStamp && c.mark === 'PENDING');
    if (!slot) {
        slot = calendar.find((c) => c.mark === 'PENDING');
    }
    if (!slot) {
        return {
            status: 'CALENDAR_COMPLETE',
            reason: 'All calendar days in this cycle have already been marked.'
        };
    }

    const nowIso = new Date().toISOString();
    const isGatewayDay = slot.dayNumber === 1 || slot.allocation === 'GATEWAY_FIRST_CONTRIBUTION';
    plan.history = Array.isArray(plan.history) ? plan.history : [];

    if (dailyAmt <= 0 || currentBal < dailyAmt) {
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
            balance: currentBal,
            status: 'MARKED_MISSED',
            at: nowIso
        });
        return {
            status: 'MARKED_MISSED',
            dayNumber: slot.dayNumber,
            date: slot.date,
            allocation: slot.allocation,
            requiredAmount: dailyAmt,
            availableBalance: currentBal
        };
    }

    const nextBalance = roundMoney(currentBal - dailyAmt);
    const txRef = `AJO-D${slot.dayNumber}-${plan.planId}-${slot.date.replace(/-/g, '')}`;

    merchantAccount.balance = nextBalance;
    slot.mark = 'MARKED_PAID';
    slot.reference = txRef;
    slot.markedAt = nowIso;
    plan.lastDeductionDate = slot.date;

    if (isGatewayDay) {
        plan.gatewayFirstContributionTotal = roundMoney(
            Number(plan.gatewayFirstContributionTotal || 0) + dailyAmt
        );
        plan.gatewayDaysMarked = Number(plan.gatewayDaysMarked || 0) + 1;
    } else {
        plan.accumulatedAmount = roundMoney(Number(plan.accumulatedAmount || 0) + dailyAmt);
        plan.daysDeducted = Number(plan.daysDeducted || 0) + 1;
    }

    const totalMarkedPaid = calendar.filter((c) => c.mark === 'MARKED_PAID').length;
    if (totalMarkedPaid >= calendar.length) {
        plan.status = 'READY_FOR_PAYOUT';
    }

    plan.history.unshift({
        date: slot.date,
        dayNumber: slot.dayNumber,
        type: isGatewayDay ? 'GATEWAY_FIRST_CONTRIBUTION' : 'AUTO_DAILY_DEBIT',
        allocation: slot.allocation,
        amount: dailyAmt,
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
        amount: dailyAmt,
        principalAmount: dailyAmt,
        gatewayCharge: isGatewayDay ? dailyAmt : 0,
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
        allocation: slot.allocation,
        amount: dailyAmt,
        principalAmount: dailyAmt,
        gatewayCharge: isGatewayDay ? dailyAmt : 0,
        accumulatedAmount: roundMoney(plan.accumulatedAmount || 0),
        status: 'SUCCESS'
    });

    return {
        status: 'MARKED_PAID',
        dayNumber: slot.dayNumber,
        date: slot.date,
        allocation: slot.allocation,
        reference: txRef,
        amount: dailyAmt,
        daysDeducted: Number(plan.daysDeducted || 0),
        accumulatedAmount: roundMoney(plan.accumulatedAmount || 0),
        gatewayFirstContributionTotal: roundMoney(plan.gatewayFirstContributionTotal || 0),
        balance: nextBalance
    };
}

function ajoBuildStatement(merchantKey, merchantAccount, plansMap, planIdFilter = '') {
    const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const selected = planIdFilter
        ? (list.find((p) => p.planId === planIdFilter) || list[0] || null)
        : (list[0] || null);
    const activePlan = selected ? { ...selected } : null;

    if (activePlan) {
        ajoEnsureCalendar(activePlan);
        activePlan.payoutProjection = ajoCalculatePayout(activePlan, 'MATURITY');
        activePlan.earlyExitProjection = ajoCalculatePayout(activePlan, 'EARLY_EXIT');
    }

    const csvRows = [
        ['Plan ID', 'Cycle', 'Day #', 'Date', 'Allocation', 'Mark', 'Amount (NGN)', 'Reference', 'Marked At']
    ];
    if (activePlan && Array.isArray(activePlan.calendar)) {
        activePlan.calendar.forEach((slot) => {
            csvRows.push([
                activePlan.planId,
                activePlan.cycleName,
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
        merchantPhone: merchantKey,
        merchantName: merchantAccount?.merchantName || '',
        ledgerBalance: roundMoney(merchantAccount?.balance || 0),
        activePlan,
        plans: list,
        statementCsv
    };
}

app.get(['/api/v1/ajo/terms', '/api/ajo/terms'], (req, res) => {
    const cycleInfo = getCurrentCalendarMonthDetails();
    return res.status(200).json({
        status: 'success',
        terms: ajoGetTerms(cycleInfo)
    });
});

app.get(['/api/v1/ajo/status', '/api/v1/ajo/status/:identifier', '/api/ajo/status', '/api/ajo/status/:identifier'], (req, res) => {
    const found = findMerchantAccountByIdentifier({
        phone: extractIdentifier(req),
        email: req.query?.email,
        customerIdentifier: req.query?.customerIdentifier
    });
    const merchantKey = found.account?.phone || found.cleanPhone || 'unassigned';
    const plansMap = loadAjoPlans();
    const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const cycleInfo = getCurrentCalendarMonthDetails();
    const activePlan = list[0] ? { ...list[0] } : null;

    if (activePlan) {
        ajoEnsureCalendar(activePlan);
        activePlan.payoutProjection = ajoCalculatePayout(activePlan, 'MATURITY');
        activePlan.earlyExitProjection = ajoCalculatePayout(activePlan, 'EARLY_EXIT');
    }

    return res.status(200).json({
        status: 'success',
        merchantPhone: merchantKey,
        cycle: cycleInfo,
        termsVersion: AJO_TERMS_VERSION,
        plans: list,
        activePlan
    });
});

app.get(['/api/v1/ajo/statement', '/api/v1/ajo/statement/:identifier', '/api/ajo/statement', '/api/ajo/statement/:identifier'], (req, res) => {
    const found = findMerchantAccountByIdentifier({
        phone: extractIdentifier(req),
        email: req.query?.email,
        customerIdentifier: req.query?.customerIdentifier
    });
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

        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier
        });
        if (!found.account || !found.key) {
            return res.status(404).json({
                status: 'error',
                message: 'Registered merchant account not found. Please sign in or complete merchant registration once.'
            });
        }

        const merchantKey = found.account.phone || found.key;
        const cycleInfo = getCurrentCalendarMonthDetails();
        const cycleDays = Number(body.cycleDays || body.days || cycleInfo.daysInMonth || 31);
        const gatewayFirstDayAmount = dailyAmount;
        const memberPoolTarget = roundMoney(dailyAmount * Math.max(0, cycleDays - 1));
        const targetTotal = roundMoney(dailyAmount * cycleDays);
        const nowIso = new Date().toISOString();
        const planId = `AJO-${Date.now()}`;
        const calendar = ajoBuildCalendar({ ...cycleInfo, daysInMonth: cycleDays }, dailyAmount);

        const newPlan = {
            planId,
            merchantPhone: merchantKey,
            merchantName: found.account.merchantName || body.merchantName || '',
            cycleName: `${cycleInfo.monthName} ${cycleInfo.year}`,
            cycleDays,
            dailyAmount,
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
                    dailyAmount,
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
            amount: targetTotal,
            principalAmount: dailyAmount,
            termsVersion: AJO_TERMS_VERSION,
            status: 'ACTIVE'
        });

        return res.status(201).json({
            status: 'success',
            message: `Authenticated ${planId} for ${newPlan.cycleName} (${cycleDays} days) at ₦${formatMoneyNgn(dailyAmount)}/day (Day 1 -> Gateway).`,
            plan: newPlan,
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
        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier
        });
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
            outcome,
            plan,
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
        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier
        });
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
        const paidCount = calendar.filter((c) => c.mark === 'MARKED_PAID').length;
        const routeEarly = String(req.path || '').includes('early-exit');
        const requestedExit = String(body.exitType || body.mode || (routeEarly ? 'EARLY_EXIT' : '')).toUpperCase();
        const effectiveExitType = requestedExit === 'EARLY_EXIT' || paidCount < plan.cycleDays
            ? 'EARLY_EXIT'
            : 'MATURITY';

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
        plan.payoutAmount = calc.actualPayout;
        plan.payoutReference = payoutRef;
        plan.payoutAt = nowIso;
        plan.status = effectiveExitType === 'EARLY_EXIT' ? 'EXITED_EARLY' : 'PAID_OUT';
        plan.history = Array.isArray(plan.history) ? plan.history : [];

        plan.history.unshift({
            type: effectiveExitType === 'EARLY_EXIT' ? 'EARLY_EXIT_PAYOUT_SETTLED' : 'MONTHLY_PAYOUT_SETTLED',
            exitType: effectiveExitType,
            grossPool: calc.grossPool,
            penaltyRate: calc.penaltyRate,
            penaltyAmount: calc.penaltyAmount,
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
            gatewayCharge: calc.penaltyAmount,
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
            penaltyAmount: calc.penaltyAmount,
            credited: true,
            status: 'PAID'
        });

        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);
        saveAjoPlans(plansMap);

        return res.status(200).json({
            status: 'success',
            message: `${effectiveExitType === 'EARLY_EXIT' ? 'Early exit (5% penalty)' : 'Monthly'} payout of ₦${formatMoneyNgn(calc.actualPayout)} settled to Gateway Ledger (${payoutRef}).`,
            payoutReference: payoutRef,
            breakdown: calc,
            balance: nextBalance,
            plan
        });
    } catch (err) {
        console.error('❌ AJO Payout Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process Ajo payout.' });
    }
});

// =========================================================================
// BETTING TOPUP, BILLS PURCHASE, CABLE PACKAGES, EPIN, NEWSLETTER & CHECKOUT
// =========================================================================

app.get(['/api/v1/bills/cable-packages', '/api/bills/cable-packages'], (req, res) => {
    const provider = String(req.query.provider || req.query.service || 'dstv').trim().toLowerCase();
    return res.status(200).json({
        status: 'success',
        provider,
        packages: CABLE_PACKAGES[provider] || CABLE_PACKAGES.dstv
    });
});

app.get(['/api/v1/epin/price', '/api/epin/price'], (req, res) => {
    const exam = String(req.query.exam || req.query.type || req.query.service || 'WAEC').trim().toUpperCase();
    const unitPrice = EPIN_PRICES[exam] || 4500;
    return res.status(200).json({
        status: 'success',
        exam,
        unitPrice,
        price: unitPrice
    });
});

app.get(['/api/v1/newsletter/feed', '/api/newsletter/feed'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        items: [
            {
                id: 'BLSG-NEWS-001',
                title: '@BL SOVEREIGN GATEWAY — Direct Corporate Settlement & Product Checkout Active',
                summary: `VA inflows settle straight to Corporate Account ${CORPORATE_BENEFICIARY_ACCOUNT}; merchants fund VAs for products and exact gateway charges.`,
                publishedAt: new Date().toISOString()
            }
        ]
    });
});

async function processBettingWalletFunding({ merchantPhone, bookmakerCode, customerId, amount, reference }) {
    const cleanBookmaker = normalizeBettingCompanyCode(bookmakerCode || 'sportybet');
    const cleanCustomerId = String(customerId || '').trim();
    const amt = roundMoney(parseMoneyNumber(amount));

    if (!cleanCustomerId) {
        return { ok: false, statusCode: 400, message: 'Betting User ID / Account ID is required.' };
    }
    if (!Number.isFinite(amt) || amt < 100) {
        return { ok: false, statusCode: 400, message: 'Funding amount must be at least ₦100.00.' };
    }

    const found = findMerchantAccountByIdentifier({ phone: merchantPhone });
    if (!found.account || !found.key) {
        return { ok: false, statusCode: 404, message: 'Merchant account not found. Please sign in first.' };
    }

    const merchantKey = found.key;
    const activeAccount = found.map[merchantKey] || found.account;
    const currentBal = roundMoney(activeAccount.balance || 0);
    const gatewayCharge = calculatePrescribedVaCharge(amt);
    const totalDebit = roundMoney(amt + gatewayCharge);

    if (currentBal < totalDebit) {
        return {
            ok: false,
            statusCode: 400,
            message: `Insufficient Gateway Wallet balance (₦${formatMoneyNgn(currentBal)}) for ₦${formatMoneyNgn(totalDebit)} including ₦${gatewayCharge.toFixed(2)} gateway fee.`
        };
    }

    const nextBalance = roundMoney(currentBal - totalDebit);
    const txRef = String(reference || `BLSG-BET-${Date.now()}`).trim();
    const bookmakerName = BETTING_BOOKMAKERS.find((b) => b.id === cleanBookmaker)?.name || cleanBookmaker.toUpperCase();

    activeAccount.balance = nextBalance;
    appendMerchantTransaction(activeAccount, {
        type: 'DEBIT',
        service: `BETTING_TOPUP_${cleanBookmaker.toUpperCase()}`,
        target: `${bookmakerName}:${cleanCustomerId}`,
        amount: totalDebit,
        principalAmount: amt,
        gatewayCharge,
        newBalance: nextBalance,
        reference: txRef,
        status: 'SUCCESS'
    });

    recordAuditTransaction(txRef, {
        type: 'BETTING_TOPUP',
        service: 'BETTING_TOPUP',
        bookmaker: cleanBookmaker,
        customerId: cleanCustomerId,
        merchantPhone: activeAccount.phone || merchantKey,
        amount: amt,
        principalAmount: amt,
        gatewayCharge,
        totalDebit,
        status: 'SUCCESS'
    });

    found.map[merchantKey] = activeAccount;
    saveAccounts(found.map);

    return {
        ok: true,
        statusCode: 200,
        orderRef: txRef,
        reference: txRef,
        newBalance: nextBalance,
        balance: nextBalance,
        message: `Funded ${bookmakerName} (${cleanCustomerId}) with ₦${formatMoneyNgn(amt)} via Gateway Wallet (Ref: ${txRef}).`
    };
}

app.post(['/api/v1/bills/purchase', '/api/bills/purchase'], async (req, res) => {
    try {
        const body = req.body || {};
        const category = String(body.category || '').trim().toUpperCase();
        if (category === 'BETTING' || body.bettingCompany || body.bettingId) {
            const result = await processBettingWalletFunding({
                merchantPhone: body.merchantPhone || body.phone,
                bookmakerCode: body.bettingCompany || body.providerCode || body.bookmaker,
                customerId: body.customerId || body.bettingId || body.userId,
                amount: body.amount,
                reference: body.reference
            });
            if (!result.ok) {
                return res.status(result.statusCode || 400).json({
                    status: 'error',
                    message: result.message
                });
            }
            return res.status(200).json({
                status: 'success',
                orderRef: result.orderRef,
                reference: result.reference,
                newBalance: result.newBalance,
                balance: result.balance,
                message: result.message
            });
        }

        return res.status(400).json({
            status: 'error',
            message: 'Unsupported bill category or missing parameters.'
        });
    } catch (err) {
        console.error('❌ Bills Purchase Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process bill purchase.' });
    }
});

app.post(['/api/v1/checkout/dynamic-account', '/api/checkout/dynamic-account'], async (req, res) => {
    try {
        const body = req.body || {};
        const amt = roundMoney(parseMoneyNumber(body.amount));
        if (!Number.isFinite(amt) || amt < 100) {
            return res.status(400).json({ status: 'error', message: 'Amount must be at least ₦100.00.' });
        }

        const serviceType = String(body.serviceType || 'Checkout').trim();
        const channel = String(body.channel || 'va').trim().toLowerCase();
        const orderRef = `BLSG-CHK-${Date.now()}`;
        const gatewayCharge = calculatePrescribedVaCharge(amt);
        const expectedAmount = calculateTotalPayableAmount(amt, channel);

        const vaResult = await createDynamicSquadCheckoutVA({
            orderRef,
            serviceType,
            mobileNum: body.mobileNum || body.phone || '08000000000',
            email: body.email || 'checkout@alltimebusiness.com.ng',
            dob: body.dob,
            bvn: body.bvn,
            gender: body.gender,
            address: body.address
        });

        const pendingOrders = loadPendingOrders();
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        pendingOrders[orderRef] = {
            orderRef,
            serviceType,
            targetInput: body.targetInput || body.customerId || '',
            merchantPhone: normalizePhoneNumber(body.mobileNum || body.phone || ''),
            principalAmount: amt,
            gatewayCharge,
            expectedAmount,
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
            orderRef,
            checkout: {
                orderRef,
                serviceType,
                principalAmount: amt,
                gatewayCharge,
                expectedAmount,
                corporateSettlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
                virtualNuban: vaResult.nuban,
                virtualBank: vaResult.bank,
                accountName: vaResult.accountName,
                expiresInMinutes: 15,
                expiresAt
            }
        });
    } catch (err) {
        console.error('❌ Dynamic Checkout Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to generate dynamic checkout account.' });
    }
});

app.all(
    [
        '/api/v1/checkout/status/:orderRef',
        '/api/v1/checkout/confirm',
        '/api/checkout/status/:orderRef',
        '/api/checkout/confirm'
    ],
    (req, res) => {
        try {
            const body = req.body || {};
            const orderRef = String(
                req.params?.orderRef || body.orderRef || req.query?.orderRef || ''
            ).trim();
            if (!orderRef) {
                return res.status(400).json({ status: 'error', message: 'orderRef is required.' });
            }

            const pendingOrders = loadPendingOrders();
            const order = pendingOrders[orderRef];
            if (!order) {
                return res.status(404).json({ status: 'error', message: 'Order reference not found.' });
            }

            const shouldSettle =
                req.method === 'POST' ||
                String(req.query?.confirm || '').toLowerCase() === 'true' ||
                Boolean(body.settled || body.paid || body.confirm);

            if (shouldSettle && order.status !== 'PAID') {
                const creditAmt = roundMoney(order.principalAmount || order.amount || 0);
                const fundRes = creditMerchantWallet({
                    phone: order.merchantPhone || body.phone,
                    virtualNuban: order.virtualNuban || order.nuban,
                    amount: creditAmt,
                    reference: orderRef,
                    service: order.serviceType || 'DYNAMIC_NUBAN_CHECKOUT',
                    description: `Settled Checkout Order ${orderRef} in Corporate ${CORPORATE_BENEFICIARY_ACCOUNT}`
                });

                order.status = fundRes.ok ? 'PAID' : 'SETTLEMENT_PENDING';
                order.settledAt = new Date().toISOString();
                pendingOrders[orderRef] = order;
                savePendingOrders(pendingOrders);
            }

            return res.status(200).json({
                status: 'success',
                order
            });
        } catch (err) {
            console.error('❌ Checkout Status/Confirm Error:', err.message);
            return res.status(500).json({ status: 'error', message: 'Unable to process checkout order status.' });
        }
    }
);

app.post(['/api/v1/betting/topup', '/api/betting/topup'], async (req, res) => {
    try {
        const body = req.body || {};
        const bookmakerCode = normalizeBettingCompanyCode(body.bookmaker || body.company || body.service || 'sportybet');
        const customerId = String(body.customerId || body.customer_id || body.userId || body.target || '').trim();
        const amount = roundMoney(parseMoneyNumber(body.amount));
        const paymentMethod = String(body.paymentMethod || body.payment_method || 'gateway_wallet')
            .trim()
            .toLowerCase();

        if (!customerId) {
            return res.status(400).json({ status: 'error', message: 'Betting User ID / Account ID is required.' });
        }
        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ status: 'error', message: 'Funding amount must be at least ₦100.00.' });
        }

        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier
        });
        const bookmakerName = BETTING_BOOKMAKERS.find((b) => b.id === bookmakerCode)?.name || bookmakerCode.toUpperCase();

        if (paymentMethod === 'dynamic_nuban' || paymentMethod === 'nuban' || paymentMethod === 'va' || paymentMethod === 'transfer') {
            const orderRef = `BET-VA-${bookmakerCode.toUpperCase()}-${Date.now()}`;
            const totalPayable = calculateTotalPayableAmount(amount, 'va');
            const gatewayCharge = calculatePrescribedVaCharge(amount);
            const activeAccount = found.account || {};
            const vaResult = await createDynamicSquadCheckoutVA({
                orderRef,
                serviceType: `Betting-${bookmakerName}`,
                mobileNum: activeAccount.phone || found.cleanPhone || '08000000000',
                email: activeAccount.email || body.email,
                dob: activeAccount.dob,
                bvn: activeAccount.bvn,
                gender: activeAccount.gender,
                address: activeAccount.address
            });

            const pendingOrders = loadPendingOrders();
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            pendingOrders[orderRef] = {
                orderRef,
                serviceType: 'BETTING_TOPUP',
                bookmaker: bookmakerCode,
                bookmakerName,
                customerId,
                merchantPhone: activeAccount.phone || found.cleanPhone || '',
                principalAmount: amount,
                gatewayCharge,
                totalPayable,
                nuban: vaResult.nuban,
                bank: vaResult.bank,
                accountName: vaResult.accountName,
                expiresAt,
                status: 'PENDING_PAYMENT',
                createdAt: new Date().toISOString()
            };
            savePendingOrders(pendingOrders);

            return res.status(200).json({
                status: 'success',
                paymentMethod: 'dynamic_nuban',
                orderRef,
                bookmaker: bookmakerCode,
                bookmakerName,
                customerId,
                principalAmount: amount,
                gatewayCharge,
                totalPayable,
                nuban: vaResult.nuban,
                bank: vaResult.bank,
                accountName: vaResult.accountName,
                expiresInMinutes: 15,
                expiresAt,
                message: `Transfer exactly ₦${formatMoneyNgn(totalPayable)} to ${vaResult.nuban} (${vaResult.bank}) within 15 minutes to fund ${bookmakerName} (${customerId}).`
            });
        }

        if (!found.account || !found.key) {
            return res.status(404).json({
                status: 'error',
                message: 'Please sign in first or select Dynamic 15-Min NUBAN.'
            });
        }

        const walletResult = await processBettingWalletFunding({
            merchantPhone: found.key,
            bookmakerCode,
            customerId,
            amount
        });

        if (!walletResult.ok) {
            return res.status(walletResult.statusCode || 400).json({
                status: 'error',
                message: walletResult.message
            });
        }

        return res.status(200).json({
            status: 'success',
            paymentMethod: 'gateway_wallet',
            message: walletResult.message,
            reference: walletResult.reference,
            newBalance: walletResult.newBalance,
            balance: walletResult.balance
        });
    } catch (err) {
        console.error('❌ Betting Topup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process betting topup.' });
    }
});

// =========================================================================
// BANKS, SIGNIN/LOGIN & ONE-OFF MERCHANT SIGNUP / PROFILE LOOKUP
// =========================================================================

app.get(['/api/v1/banks', '/api/banks'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        banks: NIGERIAN_BANKS
    });
});

app.get(['/api/v1/merchant/profile', '/api/merchant/profile'], (req, res) => {
    const found = findMerchantAccountByIdentifier({
        phone: extractIdentifier(req),
        email: req.query?.email,
        customerIdentifier: req.query?.customerIdentifier,
        virtualNuban: req.query?.virtualNuban
    });
    if (!found.account) {
        return res.status(404).json({
            status: 'error',
            message: 'Merchant account not found.'
        });
    }
    return res.status(200).json({
        status: 'success',
        merchant: found.account
    });
});

app.post(
    [
        '/api/v1/auth/signin',
        '/api/v1/auth/login',
        '/api/auth/signin',
        '/api/auth/login'
    ],
    (req, res) => {
        try {
            const body = req.body || {};
            const found = findMerchantAccountByIdentifier({
                phone: body.phone || body.mobile_num || body.identifier || '',
                email: body.email || '',
                customerIdentifier: body.customerIdentifier || body.customer_identifier || '',
                virtualNuban: body.virtualNuban || body.nuban || ''
            });

            if (!found.account) {
                return res.status(404).json({
                    status: 'error',
                    message: 'Merchant account not found. Please register first.'
                });
            }

            const rawPassword = String(body.password || body.pin || '').trim();
            if (rawPassword && found.account.passwordHash) {
                const validPass = bcrypt.compareSync(rawPassword, found.account.passwordHash);
                if (!validPass) {
                    return res.status(401).json({
                        status: 'error',
                        message: 'Invalid credentials.'
                    });
                }
            }

            return res.status(200).json({
                status: 'success',
                message: 'Signed in successfully.',
                merchant: found.account,
                balance: roundMoney(found.account.balance || 0)
            });
        } catch (err) {
            console.error('❌ Auth Signin Error:', err.message);
            return res.status(500).json({ status: 'error', message: 'Unable to sign in.' });
        }
    }
);

async function handleMerchantSignup(req, res) {
    try {
        const body = req.body || {};
        const cleanPhone = normalizePhoneNumber(
            body.phone || body.mobile_num || body.mobileNum || body.customerIdentifier || ''
        );
        const merchantName = String(
            body.merchantName || body.merchant_name || body.businessName || body.name || ''
        ).trim();
        const email = String(body.email || '').trim();
        const rawPassword = String(body.password || body.pin || '').trim();
        const forceZeroBalance = Boolean(body.resetZeroBalance || body.zeroBalance);

        if (!merchantName || cleanPhone.length < 10) {
            return res.status(400).json({
                status: 'error',
                message: 'Business/Merchant name and a valid phone number are required.'
            });
        }

        const accountsMap = loadAccounts();
        const existingMatch = findMerchantAccountByIdentifier({
            phone: cleanPhone,
            email,
            customerIdentifier: body.customerIdentifier || body.customer_identifier,
            virtualNuban: body.virtualNuban || body.nuban
        });
        const recordKey = existingMatch.key || cleanPhone;
        const isExistingMerchant = Boolean(existingMatch.account);
        const existing = isExistingMerchant ? existingMatch.account : {};
        const customerIdentifier = existing.customerIdentifier || normalizeSquadCustomerIdentifier(
            body.customerIdentifier || body.customer_identifier || cleanPhone,
            cleanPhone
        );
        const explicitVirtualNuban = String(body.virtualNuban || body.nuban || body.accountNumber || '').trim();

        let vaInfo = {
            nuban: explicitVirtualNuban || existing.virtualNuban || buildDedicatedFallbackNuban(cleanPhone, customerIdentifier),
            bank: String(body.virtualBank || existing.virtualBank || MASTER_SQUAD_BANK).trim(),
            accountName: existing.virtualAccountName || `${merchantName} (${customerIdentifier})`,
            customerIdentifier,
            vaStatus: existing.vaStatus || 'PROVISIONED_LOCAL'
        };

        if (!explicitVirtualNuban && !existing.virtualNuban) {
            const generated = await generateMerchantVirtualAccount({
                merchantName,
                phone: cleanPhone,
                email: email || existing.email || 'merchant@alltimebusiness.com.ng',
                bvn: body.bvn,
                dob: body.dob,
                gender: body.gender,
                address: body.address,
                customerIdentifier
            });
            if (generated) {
                vaInfo = { ...vaInfo, ...generated };
            }
        }

        const passwordHash = rawPassword
            ? bcrypt.hashSync(rawPassword, 8)
            : (existing.passwordHash || null);

        const initialBalance = (!isExistingMerchant || forceZeroBalance)
            ? 0
            : roundMoney(existing.balance ?? 0);

        const merchantRecord = {
            id: existing.id || `MCH-${Date.now()}`,
            merchantName,
            customerIdentifier,
            email: email || existing.email || '',
            phone: existing.phone || cleanPhone,
            bvn: String(body.bvn || existing.bvn || '').trim(),
            dob: String(body.dob || existing.dob || '').trim(),
            gender: String(body.gender || existing.gender || '1').trim(),
            address: String(body.address || existing.address || '').trim(),
            bankName: String(body.bankName || body.bank_name || existing.bankName || CORPORATE_BENEFICIARY_BANK).trim(),
            settlementAccount: String(
                body.settlementAccount || body.settlement_account || existing.settlementAccount || CORPORATE_BENEFICIARY_ACCOUNT
            ).replace(/\D/g, '') || CORPORATE_BENEFICIARY_ACCOUNT,
            virtualNuban: vaInfo.nuban,
            virtualBank: vaInfo.bank,
            virtualAccountName: vaInfo.accountName,
            vaStatus: vaInfo.vaStatus,
            fundCustody: 'CORPORATE_SETTLED_LEDGER',
            passwordHash,
            balance: initialBalance,
            transactions: forceZeroBalance ? [] : (Array.isArray(existing.transactions) ? existing.transactions : []),
            createdAt: existing.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        accountsMap[recordKey] = merchantRecord;
        saveAccounts(accountsMap);

        return res.status(isExistingMerchant ? 200 : 201).json({
            status: 'success',
            message: isExistingMerchant
                ? `Merchant profile preserved for ${merchantName} (₦${formatMoneyNgn(initialBalance)}).`
                : `Merchant onboarded for ${merchantName} with ₦${formatMoneyNgn(initialBalance)} ledger balance.`,
            merchant: merchantRecord
        });
    } catch (err) {
        console.error('❌ Auth Signup Error:', err.message);
        return res.status(500).json({
            status: 'error',
            message: err.message || 'Unable to complete signup.'
        });
    }
}

app.post(['/api/v1/auth/signup', '/api/auth/signup'], handleMerchantSignup);

app.post(['/api/v1/merchant/reset-zero', '/api/merchant/reset-zero'], (req, res) => {
    try {
        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: req.body?.email,
            customerIdentifier: req.body?.customerIdentifier,
            virtualNuban: req.body?.virtualNuban
        });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.key;
        const activeAccount = found.map[merchantKey] || found.account;
        activeAccount.balance = 0;
        activeAccount.transactions = [];
        activeAccount.updatedAt = new Date().toISOString();

        found.map[merchantKey] = activeAccount;
        saveAccounts(found.map);

        const facilitiesMap = loadCreditFacilities();
        if (facilitiesMap[merchantKey]) {
            delete facilitiesMap[merchantKey];
            saveCreditFacilities(facilitiesMap);
        }

        return res.status(200).json({
            status: 'success',
            message: `Reset ledger balance to ₦0.00 for ${merchantKey}.`,
            balance: 0,
            merchant: activeAccount
        });
    } catch (err) {
        console.error('❌ Reset Zero Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to reset merchant balance to zero.' });
    }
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

app.post(['/api/v1/merchant/register', '/api/merchant/register', '/api/register'], handleMerchantSignup);

// =========================================================================
// SAIL CREDIT FACILITY APPLICATION, CORPORATE FEE SETTLEMENT & REVIEW
// =========================================================================

function evaluateSailCreditTerms(rawAmount, tenorDays = 20) {
    const amount = roundMoney(parseFlexibleNairaAmount(rawAmount));
    const minLimit = 5000;
    const maxLimit = 100000;

    if (!Number.isFinite(amount) || amount < minLimit || amount > maxLimit) {
        return {
            valid: false,
            message: `Application Warning: Facility amount must be between ₦${minLimit.toLocaleString()} and ₦${maxLimit.toLocaleString()}.`
        };
    }

    const upfrontInterest = roundMoney(amount * 0.15);
    const upfrontInsurance = roundMoney(amount * 0.01);
    const totalUpfrontFee = roundMoney(upfrontInterest + upfrontInsurance);
    const dailyRepaymentTarget = roundMoney(amount * 0.05);
    const days = Math.max(1, parseInt(tenorDays, 10) || 20);
    const netDisbursedToLedger = roundMoney(amount - totalUpfrontFee);

    return {
        valid: true,
        requestedAmount: amount,
        facilityAmount: amount,
        upfrontInterest,
        upfrontInsurance,
        totalUpfrontFee,
        dailyRepaymentTarget,
        tenorWorkingDays: days,
        repaymentStart: 'Day 2 Post-Disbursement',
        netDisbursedToLedger
    };
}

function settleUpfrontFeeToCorporateWallet({
    merchantKey,
    merchantAccount,
    accountsMap,
    creditId,
    terms
}) {
    const feeAmount = roundMoney(terms.totalUpfrontFee || 0);
    if (feeAmount <= 0) {
        return { ok: true, feeAmount: 0 };
    }

    const currentMerchantBal = roundMoney(merchantAccount.balance || 0);
    if (currentMerchantBal < feeAmount) {
        return {
            ok: false,
            message: `Fund merchant wallet with at least ₦${formatMoneyNgn(feeAmount)} before paying the total upfront fee (current balance: ₦${formatMoneyNgn(currentMerchantBal)}).`
        };
    }

    const nextMerchantBal = roundMoney(currentMerchantBal - feeAmount);
    merchantAccount.balance = nextMerchantBal;
    appendMerchantTransaction(merchantAccount, {
        type: 'DEBIT',
        service: 'SAIL_UPFRONT_FEE_PAYMENT',
        target: CORPORATE_BENEFICIARY_ACCOUNT,
        description: `Upfront Interest (₦${formatMoneyNgn(terms.upfrontInterest)}) + Insurance (₦${formatMoneyNgn(terms.upfrontInsurance)}) for ${creditId}`,
        amount: feeAmount,
        principalAmount: feeAmount,
        gatewayCharge: 0,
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
        merchantBalance: nextMerchantBal,
        corporateBalance: corpCredit.balance
    };
}

async function handleSailCreditApply(req, res) {
    try {
        const body = req.body || {};
        const rawRequested =
            body.requestedAmount ??
            body.requested_amount ??
            body.amount ??
            body.facilityAmount ??
            body.facility_amount ??
            body.loanAmount ??
            body.loan_amount ??
            body.principal ??
            body.capital;

        const terms = evaluateSailCreditTerms(
            rawRequested,
            body.tenorDays ?? body.tenor ?? 20
        );

        if (!terms.valid) {
            return res.status(400).json({ status: 'error', message: terms.message });
        }

        const found = findMerchantAccountByIdentifier({
            phone: extractIdentifier(req),
            email: body.email,
            customerIdentifier: body.customerIdentifier,
            virtualNuban: body.virtualNuban
        });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
        }

        const merchantKey = found.key;
        const activeAccount = found.map[merchantKey] || found.account;
        const txCount = Array.isArray(activeAccount.transactions) ? activeAccount.transactions.length : 0;

        const nowIso = new Date().toISOString();
        const creditId = `SAIL-${Date.now()}`;
        const explicitApproval = Boolean(body.approve === true || body.approved === true || body.disburse === true);
        const payUpfrontFeeNow = Boolean(
            body.payUpfrontFee === true ||
            body.pay_upfront_fee === true ||
            body.settleUpfrontFee === true ||
            explicitApproval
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
                    message: upfrontSettlement.message
                });
            }
        }

        const initialStatus = explicitApproval ? 'APPROVED_DISBURSED' : 'PENDING_REVIEW';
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
            disbursedAmount: explicitApproval ? terms.netDisbursedToLedger : 0,
            createdAt: nowIso,
            updatedAt: nowIso
        };

        const facilitiesMap = loadCreditFacilities();
        if (!Array.isArray(facilitiesMap[merchantKey])) {
            facilitiesMap[merchantKey] = [];
        }
        facilitiesMap[merchantKey].unshift(facilityRecord);
        saveCreditFacilities(facilitiesMap);

        if (explicitApproval) {
            const refreshedMap = loadAccounts();
            const refreshedAccount = refreshedMap[merchantKey] || activeAccount;
            const nextBalance = roundMoney(Number(refreshedAccount.balance || 0) + terms.netDisbursedToLedger);
            refreshedAccount.balance = nextBalance;
            appendMerchantTransaction(refreshedAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: creditId,
                amount: terms.netDisbursedToLedger,
                principalAmount: terms.requestedAmount,
                gatewayCharge: terms.totalUpfrontFee,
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
                amount: terms.requestedAmount,
                principalAmount: terms.requestedAmount,
                upfrontFee: terms.totalUpfrontFee,
                netDisbursedToLedger: terms.netDisbursedToLedger,
                dailyRepaymentTarget: terms.dailyRepaymentTarget,
                status: 'APPROVED_DISBURSED'
            });

            refreshedMap[merchantKey] = refreshedAccount;
            saveAccounts(refreshedMap);

            return res.status(201).json({
                status: 'success',
                message: `SAIL Credit Line (${creditId}) for ₦${formatMoneyNgn(terms.requestedAmount)} approved and disbursed.`,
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
            message: upfrontSettlement && upfrontSettlement.ok
                ? `SAIL Credit Line (${creditId}) for ₦${formatMoneyNgn(terms.requestedAmount)} logged as PENDING_REVIEW and ₦${formatMoneyNgn(terms.totalUpfrontFee)} upfront fee settled to corporate account.`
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

app.post(
    [
        '/api/v1/credit/apply',
        '/api/v1/credit/request',
        '/api/v1/sail/apply',
        '/api/credit/apply',
        '/api/credit/request',
        '/api/sail/apply'
    ],
    handleSailCreditApply
);

app.get(['/api/v1/credit/applications', '/api/v1/credit/requests', '/api/credit/applications'], (req, res) => {
    try {
        const facilitiesMap = loadCreditFacilities();
        const rows = [];
        Object.keys(facilitiesMap || {}).forEach((phoneKey) => {
            const rawList = facilitiesMap[phoneKey];
            const items = Array.isArray(rawList) ? rawList : (rawList && typeof rawList === 'object' ? [rawList] : []);
            items.forEach((item) => {
                if (item && typeof item === 'object') {
                    const exactAmt = roundMoney(item.requestedAmount ?? item.facilityAmount ?? item.amount ?? 0);
                    rows.push({
                        ...item,
                        requestedAmount: exactAmt,
                        facilityAmount: exactAmt,
                        merchantPhone: item.merchantPhone || phoneKey
                    });
                }
            });
        });
        rows.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        return res.status(200).json({ status: 'success', applications: rows });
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
        const foundMerchant = findMerchantAccountByIdentifier({
            phone: body.merchantPhone || body.phone,
            email: body.email,
            customerIdentifier: body.customerIdentifier,
            virtualNuban: body.virtualNuban
        });
        const cleanPhone = foundMerchant.key || normalizePhoneNumber(body.merchantPhone || body.phone || '');
        const facilitiesMap = loadCreditFacilities();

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

        const exactRequested = roundMoney(facility.requestedAmount ?? facility.facilityAmount ?? facility.amount ?? 0);
        facility.requestedAmount = exactRequested;
        facility.facilityAmount = exactRequested;

        const nowIso = new Date().toISOString();
        facility.status = decision;
        facility.reviewedAt = nowIso;
        facility.updatedAt = nowIso;

        const found = findMerchantAccountByIdentifier({ phone: targetPhone });
        const merchantKey = found.key || targetPhone;
        const activeAccount = found.account || {};

        if (decision === 'APPROVED_DISBURSED' && found.account) {
            const payoutAmt = roundMoney(
                facility.netDisbursedToLedger ?? exactRequested
            );
            const nextBalance = roundMoney(Number(activeAccount.balance || 0) + payoutAmt);

            facility.disbursedAmount = payoutAmt;
            activeAccount.balance = nextBalance;

            appendMerchantTransaction(activeAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: facility.creditId,
                amount: payoutAmt,
                principalAmount: exactRequested,
                gatewayCharge: roundMoney(facility.totalUpfrontFee || 0),
                newBalance: nextBalance,
                reference: facility.creditId,
                status: 'SUCCESS'
            });

            recordAuditTransaction(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: activeAccount.phone || merchantKey,
                creditId: facility.creditId,
                requestedAmount: exactRequested,
                amount: payoutAmt,
                principalAmount: exactRequested,
                disbursedAmount: payoutAmt,
                credited: true,
                status: 'APPROVED_DISBURSED'
            });

            found.map[merchantKey] = activeAccount;
            saveAccounts(found.map);
        } else {
            facility.disbursedAmount = 0;
            recordAuditTransaction(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: activeAccount.phone || merchantKey,
                creditId: facility.creditId,
                requestedAmount: exactRequested,
                amount: exactRequested,
                status: decision
            });
        }

        saveCreditFacilities(facilitiesMap);

        return res.status(200).json({
            status: 'success',
            message: `Credit request ${facility.creditId} for ₦${formatMoneyNgn(exactRequested)} marked as ${decision === 'APPROVED_DISBURSED' ? 'APPROVED' : 'REJECTED'}.`,
            facility,
            balance: roundMoney(activeAccount.balance || 0)
        });
    } catch (err) {
        console.error('❌ Credit Review Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to update credit application status.' });
    }
});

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
    const allTxns = Array.isArray(account?.transactions) ? [...account.transactions] : [];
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
// PAGE ROUTES, HEALTH CHECK & SERVER STARTUP
// =========================================================================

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
    return res.status(200).json({
        status: 'ok',
        service: '@BL SOVEREIGN GATEWAY',
        entity: MASTER_SQUAD_ACCOUNT_NAME,
        corporateAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        corporateBank: CORPORATE_BENEFICIARY_BANK,
        squadBaseUrl: SQUAD_BASE_URL,
        dataDir: DATA_DIR,
        timestamp: new Date().toISOString()
    });
});

app.use((req, res) => {
    return res.status(404).json({
        status: 'error',
        message: `Route ${req.method} ${req.originalUrl} not found.`
    });
});

app.use((err, req, res, next) => {
    console.error('❌ Unhandled Server Error:', err.message || err);
    if (res.headersSent) return next(err);
    return res.status(500).json({
        status: 'error',
        message: 'Internal server error.'
    });
});

// ============================================================================
// PAIRGATE RAIL & SAFE STARTUP GUARD FOR @BL SOVEREIGN GATEWAY
// Entity: ALL TIME BUSINESS LTD (RC: 950444)
// Paste directly above `app.listen(...)` in `server.js`.
// Uses `app`, `crypto`, and `axios` already declared in `server.js`.
// ============================================================================
(() => {
  if (typeof app === "undefined" || typeof app.get !== "function" || typeof app.post !== "function") {
    console.warn("[PairGate] Express `app` not in scope at mount point; skipping PairGate route registration.");
    return;
  }

  const pgCrypto = typeof crypto !== "undefined" ? crypto : require("crypto");
  const pgAxios = typeof axios !== "undefined" ? axios : require("axios");

  const PG_API_KEY = String(
    process.env.PAIRGATE_LIVE_KEY ||
      process.env.PAIRGATE_API_KEY ||
      ""
  ).trim();

  const PG_BASE_URL = String(
    process.env.PAIRGATE_BASE_URL ||
      "https://pairgate.com/api/v1"
  ).replace(/\/+$/, "");

  const PG_USE_TEST =
    String(process.env.PAIRGATE_TEST_MODE || "false").toLowerCase() === "true";

  const PG_WEBHOOK_SECRET = String(process.env.PAIRGATE_WEBHOOK_SECRET || "").trim();
  const PG_CALLBACK_URL = String(process.env.PAIRGATE_CALLBACK_URL || "").trim();

  const PG_ENDPOINTS = {
    walletBalance: process.env.PAIRGATE_PATH_WALLET || "/wallet/balance",
    providers: process.env.PAIRGATE_PATH_PROVIDERS || "/providers",
    txStatus: process.env.PAIRGATE_PATH_TX_STATUS || "/transactions/status",
    airtimePurchase: process.env.PAIRGATE_PATH_AIRTIME || "/airtime/purchase",
    dataPlans: process.env.PAIRGATE_PATH_DATA_PLANS || "/data-plans",
    dataPurchase: process.env.PAIRGATE_PATH_DATA_PURCHASE || "/data/purchase",
    cablePackages: process.env.PAIRGATE_PATH_CABLE_PACKAGES || "/cable/packages",
    cableVerify: process.env.PAIRGATE_PATH_CABLE_VERIFY || "/cable/verify",
    cablePurchase: process.env.PAIRGATE_PATH_CABLE_PURCHASE || "/cable/purchase",
    electricityProviders:
      process.env.PAIRGATE_PATH_ELEC_PROVIDERS || "/electricity/providers",
    electricityVerify:
      process.env.PAIRGATE_PATH_ELEC_VERIFY || "/electricity/verify",
    electricityPurchase:
      process.env.PAIRGATE_PATH_ELEC_PURCHASE || "/electricity/purchase",
    epinDenominations:
      process.env.PAIRGATE_PATH_EPIN_DENOMS || "/epin/denominations",
    epinPurchase: process.env.PAIRGATE_PATH_EPIN_PURCHASE || "/epin/purchase",
    educationProviders:
      process.env.PAIRGATE_PATH_EDU_PROVIDERS || "/education/providers",
    educationPurchase:
      process.env.PAIRGATE_PATH_EDU_PURCHASE || "/education/purchase",
    bettingProviders:
      process.env.PAIRGATE_PATH_BETTING_PROVIDERS || "/betting/providers",
    bettingVerify: process.env.PAIRGATE_PATH_BETTING_VERIFY || "/bet/verify",
    bettingPurchase:
      process.env.PAIRGATE_PATH_BETTING_PURCHASE || "/bet/purchase",
  };

  const pgTxStore = new Map();

  function pgGenRef(prefix = "BLSG_PG") {
    return `${prefix}_${Date.now()}_${pgCrypto.randomBytes(3).toString("hex").toUpperCase()}`;
  }

  function pgBuildUrl(routePath, { allowTestPrefix = true } = {}) {
    const cleanPath = String(routePath || "").startsWith("/")
      ? String(routePath)
      : `/${String(routePath || "")}`;
    if (PG_USE_TEST && allowTestPrefix) {
      return `${PG_BASE_URL}/test${cleanPath}`;
    }
    return `${PG_BASE_URL}${cleanPath}`;
  }

  function pgClient() {
    if (!PG_API_KEY) {
      const err = new Error(
        "Missing PAIRGATE_LIVE_KEY or PAIRGATE_API_KEY in Railway variables"
      );
      err.statusCode = 503;
      throw err;
    }
    return pgAxios.create({
      timeout: 25000,
      headers: {
        Authorization: `Bearer ${PG_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "Cache-Control": "no-cache",
      },
    });
  }

  async function pgGet(routePath, params = {}, opts = {}) {
    const client = pgClient();
    const url = pgBuildUrl(routePath, { allowTestPrefix: false, ...opts });
    const res = await client.get(url, { params });
    return res.data;
  }

  async function pgPost(routePath, body = {}, opts = {}) {
    const client = pgClient();
    const url = pgBuildUrl(routePath, { allowTestPrefix: true, ...opts });
    const res = await client.post(url, body);
    return res.data;
  }

  function pgExtractBalance(payload) {
    if (!payload || typeof payload !== "object") return null;
    const candidates = [
      payload.balance,
      payload.wallet_balance,
      payload.walletBalance,
      payload.data?.balance,
      payload.data?.wallet_balance,
      payload.data?.walletBalance,
    ];
    for (const raw of candidates) {
      if (raw !== undefined && raw !== null && String(raw).trim() !== "") {
        const num = Number(String(raw).replace(/,/g, ""));
        return Number.isFinite(num) ? num : String(raw);
      }
    }
    return null;
  }

  function pgExtractTxBalances(payload) {
    const src =
      payload?.data && typeof payload.data === "object" ? payload.data : payload;
    return {
      balanceBefore: src?.balance_before ?? src?.balanceBefore ?? null,
      balanceAfter: src?.balance_after ?? src?.balanceAfter ?? null,
    };
  }

  function pgNormalizeStatus(payload) {
    const raw = String(
      payload?.status ??
        payload?.data?.status ??
        payload?.order_status ??
        payload?.transaction_status ??
        ""
    )
      .trim()
      .toUpperCase();

    if (
      ["SUCCESS", "SUCCESSFUL", "COMPLETED", "APPROVED", "PAID", "TRUE"].includes(
        raw
      )
    ) {
      return "COMPLETED";
    }
    if (["PENDING", "PROCESSING", "QUEUED", "INITIATED"].includes(raw)) {
      return "PROCESSING";
    }
    if (payload?.success === true || payload?.ok === true) {
      return "COMPLETED";
    }
    return raw || "UNKNOWN";
  }

  function pgSaveTx(reference, record) {
    const prev = pgTxStore.get(reference) || {};
    const merged = {
      ...prev,
      ...record,
      reference,
      provider: "pairgate",
      updatedAt: new Date().toISOString(),
    };
    pgTxStore.set(reference, merged);
    return merged;
  }

  function pgSendError(res, err, fallbackMessage = "PairGate request failed") {
    if (err && err.statusCode === 503) {
      return res.status(503).json({
        ok: false,
        success: false,
        provider: "pairgate",
        error: err.message,
      });
    }
    const status =
      err?.response?.status && err.response.status >= 400 && err.response.status < 600
        ? err.response.status
        : 502;
    return res.status(status).json({
      ok: false,
      success: false,
      provider: "pairgate",
      error: fallbackMessage,
      details: err?.response?.data || err?.message || "Unknown error",
    });
  }

  app.get("/api/gateway/readiness", async (req, res) => {
    const envCheck = {
      PAIRGATE_LIVE_KEY_OR_API_KEY: Boolean(PG_API_KEY),
      PAIRGATE_BASE_URL: Boolean(PG_BASE_URL),
      PAIRGATE_CALLBACK_URL: Boolean(PG_CALLBACK_URL),
      PAIRGATE_WEBHOOK_SECRET: Boolean(PG_WEBHOOK_SECRET),
    };

    if (!PG_API_KEY) {
      return res.status(503).json({
        ok: false,
        ready: false,
        provider: "pairgate",
        envCheck,
        error: "Set PAIRGATE_LIVE_KEY or PAIRGATE_API_KEY in Railway Variables",
      });
    }

    try {
      const data = await pgGet(PG_ENDPOINTS.walletBalance);
      const walletBalance = pgExtractBalance(data);
      return res.json({
        ok: true,
        ready: true,
        provider: "pairgate",
        walletBalance,
        balance: walletBalance,
        envCheck,
        providerResponse: data,
      });
    } catch (err) {
      return pgSendError(res, err, "Failed to read PairGate wallet balance");
    }
  });

  app.get(
    ["/api/gateway/wallet-balance", "/api/v1/pairgate/wallet-balance"],
    async (req, res) => {
      try {
        const data = await pgGet(PG_ENDPOINTS.walletBalance);
        const walletBalance = pgExtractBalance(data);
        return res.json({
          ok: true,
          success: true,
          provider: "pairgate",
          walletBalance,
          balance: walletBalance,
          data,
        });
      } catch (err) {
        return pgSendError(res, err, "Failed to fetch PairGate wallet balance");
      }
    }
  );

  app.get("/api/gateway/providers", async (req, res) => {
    try {
      const data = await pgGet(PG_ENDPOINTS.providers, req.query || {});
      return res.json({ ok: true, provider: "pairgate", data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch PairGate providers");
    }
  });

  app.get("/api/gateway/transactions/:reference", async (req, res) => {
    const { reference } = req.params;
    const cached = pgTxStore.get(reference) || null;
    try {
      const data = await pgGet(PG_ENDPOINTS.txStatus, { reference });
      const tx = pgSaveTx(reference, {
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      if (cached) {
        return res.json({ ok: true, transaction: cached, warning: err.message });
      }
      return res.status(404).json({
        ok: false,
        error: "Transaction not found",
        details: err?.response?.data || err?.message,
      });
    }
  });

  app.post("/api/gateway/airtime", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId = body.provider_id || body.providerId || body.mobileNetwork;
      const amount = Number(body.amount);
      const recipient = body.recipient || body.mobileNumber || body.phoneNo;
      const reference = body.reference || body.requestId || pgGenRef("AIR");

      if (!providerId || !Number.isFinite(amount) || amount <= 0 || !recipient) {
        return res.status(400).json({
          ok: false,
          error: "provider_id, positive amount, and recipient are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.airtimePurchase, {
        provider_id: providerId,
        amount,
        recipient,
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "AIRTIME",
        providerId,
        recipient,
        amount,
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Airtime purchase failed");
    }
  });

  app.get("/api/gateway/data/plans", async (req, res) => {
    try {
      const providerId =
        req.query.provider_id || req.query.providerId || req.query.mobileNetwork;
      const planType = req.query.plan_type || req.query.planType;
      if (!providerId) {
        return res
          .status(400)
          .json({ ok: false, error: "provider_id query parameter is required" });
      }
      const params = { provider_id: providerId };
      if (planType) params.plan_type = planType;
      const data = await pgGet(PG_ENDPOINTS.dataPlans, params);
      return res.json({ ok: true, provider: "pairgate", plans: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch data plans");
    }
  });

  app.post("/api/gateway/data", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId = body.provider_id || body.providerId || body.mobileNetwork;
      const planId = body.plan_id || body.planId || body.dataPlan;
      const recipient = body.recipient || body.mobileNumber || body.phoneNo;
      const reference = body.reference || body.requestId || pgGenRef("DAT");

      if (!providerId || !planId || !recipient) {
        return res.status(400).json({
          ok: false,
          error: "provider_id, plan_id, and recipient are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.dataPurchase, {
        provider_id: providerId,
        plan_id: planId,
        recipient,
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "DATA",
        providerId,
        planId,
        recipient,
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Data purchase failed");
    }
  });

  app.get("/api/gateway/bills/electricity/providers", async (req, res) => {
    try {
      const data = await pgGet(PG_ENDPOINTS.electricityProviders);
      return res.json({ ok: true, provider: "pairgate", providers: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch electricity providers");
    }
  });

  app.post("/api/gateway/bills/electricity/verify", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId =
        body.provider_id || body.providerId || body.electricCompany;
      const meterNumber =
        body.meter_number || body.meterNo || body.customer_id;
      const meterType = body.meter_type || body.meterType || "prepaid";

      if (!providerId || !meterNumber) {
        return res.status(400).json({
          ok: false,
          error: "provider_id and meter_number are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.electricityVerify, {
        provider_id: providerId,
        meter_number: meterNumber,
        meter_type: meterType,
      });
      return res.json({ ok: true, provider: "pairgate", verification: data });
    } catch (err) {
      return pgSendError(res, err, "Meter verification failed");
    }
  });

  app.post("/api/gateway/bills/electricity/pay", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId =
        body.provider_id || body.providerId || body.electricCompany;
      const meterNumber =
        body.meter_number || body.meterNo || body.customer_id;
      const meterType = body.meter_type || body.meterType || "prepaid";
      const amount = Number(body.amount);
      const phone = body.phone || body.phoneNo || body.recipient;
      const reference = body.reference || body.requestId || pgGenRef("ELEC");

      if (!providerId || !meterNumber || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({
          ok: false,
          error: "provider_id, meter_number, and positive amount are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.electricityPurchase, {
        provider_id: providerId,
        meter_number: meterNumber,
        meter_type: meterType,
        amount,
        ...(phone ? { phone } : {}),
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "ELECTRICITY",
        providerId,
        meterNumber,
        meterType,
        amount,
        token: data?.token || data?.data?.token || null,
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Electricity payment failed");
    }
  });

  app.get("/api/gateway/bills/cabletv/packages", async (req, res) => {
    try {
      const providerId =
        req.query.provider_id || req.query.providerId || req.query.cableTV;
      if (!providerId) {
        return res
          .status(400)
          .json({ ok: false, error: "provider_id query parameter is required" });
      }
      const data = await pgGet(PG_ENDPOINTS.cablePackages, {
        provider_id: providerId,
      });
      return res.json({ ok: true, provider: "pairgate", packages: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch cable packages");
    }
  });

  app.post("/api/gateway/bills/cabletv/verify", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId = body.provider_id || body.providerId || body.cableTV;
      const smartCardNumber =
        body.smart_card_number || body.smartCardNo || body.customer_id;

      if (!providerId || !smartCardNumber) {
        return res.status(400).json({
          ok: false,
          error: "provider_id and smart_card_number are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.cableVerify, {
        provider_id: providerId,
        smart_card_number: smartCardNumber,
      });
      return res.json({ ok: true, provider: "pairgate", verification: data });
    } catch (err) {
      return pgSendError(res, err, "Smartcard verification failed");
    }
  });

  app.post("/api/gateway/bills/cabletv/pay", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId = body.provider_id || body.providerId || body.cableTV;
      const smartCardNumber =
        body.smart_card_number || body.smartCardNo || body.customer_id;
      const packageCode =
        body.package_code || body.packageCode || body.plan_id;
      const amount = body.amount !== undefined ? Number(body.amount) : undefined;
      const reference = body.reference || body.requestId || pgGenRef("CABLE");

      if (!providerId || !smartCardNumber || !packageCode) {
        return res.status(400).json({
          ok: false,
          error: "provider_id, smart_card_number, and package_code are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.cablePurchase, {
        provider_id: providerId,
        smart_card_number: smartCardNumber,
        package_code: packageCode,
        ...(Number.isFinite(amount) && amount > 0 ? { amount } : {}),
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "CABLE_TV",
        providerId,
        smartCardNumber,
        packageCode,
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Cable TV payment failed");
    }
  });

  app.get("/api/gateway/epin/denominations", async (req, res) => {
    try {
      const providerId =
        req.query.provider_id || req.query.providerId || req.query.mobileNetwork;
      const data = await pgGet(
        PG_ENDPOINTS.epinDenominations,
        providerId ? { provider_id: providerId } : {}
      );
      return res.json({ ok: true, provider: "pairgate", denominations: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch e-PIN denominations");
    }
  });

  app.post("/api/gateway/epin", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId =
        body.provider_id || body.providerId || body.mobileNetwork;
      const denomination = Number(
        body.denomination || body.value || body.amount
      );
      const quantity = Number(body.quantity || 1);
      const reference = body.reference || body.requestId || pgGenRef("EPIN");

      if (!providerId || !Number.isFinite(denomination) || denomination <= 0) {
        return res.status(400).json({
          ok: false,
          error: "provider_id and positive denomination/value are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.epinPurchase, {
        provider_id: providerId,
        denomination,
        quantity,
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "EPIN",
        providerId,
        denomination,
        quantity,
        pins: data?.pins || data?.data?.pins || [],
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "e-PIN purchase failed");
    }
  });

  app.get("/api/gateway/education/providers", async (req, res) => {
    try {
      const data = await pgGet(PG_ENDPOINTS.educationProviders, req.query || {});
      return res.json({ ok: true, provider: "pairgate", providers: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch education providers");
    }
  });

  app.post("/api/gateway/education/epin", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId = body.provider_id || body.providerId || body.examBody;
      const planOrExamType =
        body.plan_id || body.planId || body.examType || body.package_code;
      const quantity = Number(body.quantity || 1);
      const recipient = body.recipient || body.phone || body.phoneNo;
      const profileId = body.profile_id || body.profileId;
      const reference = body.reference || body.requestId || pgGenRef("EDU");

      if (!providerId) {
        return res.status(400).json({
          ok: false,
          error: "provider_id is required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.educationPurchase, {
        provider_id: providerId,
        ...(planOrExamType
          ? { plan_id: planOrExamType, exam_type: planOrExamType }
          : {}),
        quantity,
        ...(recipient ? { recipient, phone: recipient } : {}),
        ...(profileId ? { profile_id: profileId } : {}),
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "EDUCATION_EPIN",
        providerId,
        planOrExamType,
        quantity,
        pins: data?.pins || data?.data?.pins || [],
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Education PIN purchase failed");
    }
  });

  app.get("/api/gateway/betting/providers", async (req, res) => {
    try {
      const data = await pgGet(PG_ENDPOINTS.bettingProviders);
      return res.json({ ok: true, provider: "pairgate", providers: data });
    } catch (err) {
      return pgSendError(res, err, "Failed to fetch betting providers");
    }
  });

  app.post("/api/gateway/betting/verify", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId =
        body.provider_id || body.providerId || body.bettingCompany;
      const customerId = body.customer_id || body.customerId;

      if (!providerId || !customerId) {
        return res.status(400).json({
          ok: false,
          error: "provider_id and customer_id are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.bettingVerify, {
        provider_id: providerId,
        customer_id: customerId,
      });
      return res.json({ ok: true, provider: "pairgate", verification: data });
    } catch (err) {
      return pgSendError(res, err, "Betting account verification failed");
    }
  });

  app.post("/api/gateway/betting/fund", async (req, res) => {
    try {
      const body = req.body || {};
      const providerId =
        body.provider_id || body.providerId || body.bettingCompany;
      const customerId = body.customer_id || body.customerId;
      const amount = Number(body.amount);
      const reference = body.reference || body.requestId || pgGenRef("BET");

      if (!providerId || !customerId || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({
          ok: false,
          error: "provider_id, customer_id, and positive amount are required",
        });
      }

      const data = await pgPost(PG_ENDPOINTS.bettingPurchase, {
        provider_id: providerId,
        customer_id: customerId,
        amount,
        reference,
        ...(PG_CALLBACK_URL ? { callback_url: PG_CALLBACK_URL } : {}),
      });

      const tx = pgSaveTx(reference, {
        service: "BETTING",
        providerId,
        customerId,
        amount,
        status: pgNormalizeStatus(data),
        ...pgExtractTxBalances(data),
        providerResponse: data,
      });
      return res.json({ ok: true, transaction: tx });
    } catch (err) {
      return pgSendError(res, err, "Betting wallet funding failed");
    }
  });

  app.post("/api/webhooks/pairgate", (req, res) => {
    if (PG_WEBHOOK_SECRET) {
      const signature =
        req.headers["x-pairgate-signature"] ||
        req.headers["x-webhook-signature"] ||
        "";
      const rawBody = JSON.stringify(req.body || {});
      const expected = pgCrypto
        .createHmac("sha256", PG_WEBHOOK_SECRET)
        .update(rawBody)
        .digest("hex");
      if (signature && signature !== expected) {
        return res
          .status(401)
          .json({ ok: false, error: "Invalid webhook signature" });
      }
    }

    const payload = req.body || {};
    const reference = payload.reference || payload.data?.reference;
    if (reference) {
      pgSaveTx(reference, {
        status: pgNormalizeStatus(payload),
        ...pgExtractTxBalances(payload),
        webhookPayload: payload,
      });
    }

    return res.status(200).json({ received: true, reference: reference || null });
  });

  console.log("[PairGate] Routes registered cleanly.");
})();

// ============================================================================
// SQUAD INCOMING VIRTUAL ACCOUNT WEBHOOK HANDLER + LEDGER CREDIT
// Entity: ALL TIME BUSINESS LTD (RC: 950444)
// Endpoint: POST /api/webhooks/squad
// Paste directly above `app.listen(...)` in `server.js` (after `app.use(...)` and
// after `global.blsgStorage` is initialized).
// ============================================================================
(() => {
  if (typeof app === "undefined" || typeof app.post !== "function") {
    console.warn("[Squad Webhook] Express `app` not in scope; skipping route.");
    return;
  }

  const crypto = require("crypto");

  const SQUAD_WEBHOOK_SECRET = String(
    process.env.SQUAD_WEBHOOK_SECRET ||
      process.env.SQUAD_LIVE_SECRET_KEY ||
      process.env.SQUAD_SECRET_KEY ||
      ""
  ).trim();

  // Ensure persistent storage maps exist even if called standalone
  const storage = global.blsgStorage || {};
  const merchantVas = storage.merchantVas || new Map();
  const merchants = storage.merchants || new Map();
  const transactions = storage.transactions || new Map();

  function verifySquadSignature(rawBodyBufferOrString, signatureHeader) {
    if (!SQUAD_WEBHOOK_SECRET) {
      // Allow testing if secret is not yet set, while logging a warning
      console.warn("[Squad Webhook] No SQUAD_WEBHOOK_SECRET / SQUAD_SECRET_KEY set; skipping signature check.");
      return true;
    }
    if (!signatureHeader) return false;

    const rawStr = Buffer.isBuffer(rawBodyBufferOrString)
      ? rawBodyBufferOrString.toString("utf8")
      : typeof rawBodyBufferOrString === "string"
      ? rawBodyBufferOrString
      : JSON.stringify(rawBodyBufferOrString || {});

    const expectedHex = crypto
      .createHmac("sha512", SQUAD_WEBHOOK_SECRET)
      .update(rawStr)
      .digest("hex");

    const received = String(signatureHeader).trim().toLowerCase();
    const expected = expectedHex.toLowerCase();

    if (received.length !== expected.length) return false;
    return crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
  }

  function findMerchantByVaOrIdentifier(vaNumber, customerIdentifier) {
    const cleanVa = String(vaNumber || "").trim();
    const cleanId = String(customerIdentifier || "").trim();

    if (cleanVa && typeof merchantVas.entries === "function") {
      for (const [key, record] of merchantVas.entries()) {
        const recVa = String(
          record?.virtual_account_number || record?.nuban || record?.account_number || ""
        ).trim();
        const recId = String(record?.customer_identifier || record?.customerIdentifier || key || "").trim();
        if (recVa && recVa === cleanVa) {
          return {
            customerIdentifier: recId || cleanId || cleanVa,
            vaNumber: cleanVa,
            vaRecord: record,
          };
        }
      }
    }

    if (cleanId) {
      const vaRec = typeof merchantVas.get === "function" ? merchantVas.get(cleanId) : null;
      return {
        customerIdentifier: cleanId,
        vaNumber: cleanVa || String(vaRec?.virtual_account_number || vaRec?.nuban || "").trim(),
        vaRecord: vaRec || null,
      };
    }

    if (cleanVa) {
      return {
        customerIdentifier: cleanVa,
        vaNumber: cleanVa,
        vaRecord: null,
      };
    }

    return null;
  }

  function creditMerchantLedger({ customerIdentifier, vaNumber, amountNaira, reference, eventType, rawPayload }) {
    const existingMerchant =
      (typeof merchants.get === "function" && merchants.get(customerIdentifier)) || {
        customer_identifier: customerIdentifier,
        virtual_account_number: vaNumber || "",
        balance: 0,
        ledger_balance: 0,
        created_at: new Date().toISOString(),
      };

    const currentBalance = Number(
      existingMerchant.balance ?? existingMerchant.ledger_balance ?? 0
    );
    const creditAmount = Number(amountNaira || 0);
    const nextBalance = Number((currentBalance + creditAmount).toFixed(2));

    const updatedMerchant = {
      ...existingMerchant,
      customer_identifier: customerIdentifier,
      virtual_account_number: vaNumber || existingMerchant.virtual_account_number || "",
      balance: nextBalance,
      ledger_balance: nextBalance,
      last_credit_at: new Date().toISOString(),
      last_reference: reference,
    };

    if (typeof merchants.set === "function") {
      merchants.set(customerIdentifier, updatedMerchant);
    }

    const txRecord = {
      reference,
      event: eventType,
      customer_identifier: customerIdentifier,
      virtual_account_number: vaNumber || "",
      amount: creditAmount,
      currency: "NGN",
      balance_before: currentBalance,
      balance_after: nextBalance,
      status: "CREDITED",
      credited_at: new Date().toISOString(),
      raw: rawPayload,
    };

    if (typeof transactions.set === "function") {
      transactions.set(reference, txRecord);
    }

    return { merchant: updatedMerchant, transaction: txRecord };
  }

  // POST /api/webhooks/squad
  app.post("/api/webhooks/squad", async (req, res) => {
    try {
      const signature =
        req.headers["x-squad-signature"] ||
        req.headers["X-Squad-Signature"] ||
        "";

      const rawSource = req.rawBody || req.body;
      if (!verifySquadSignature(rawSource, signature)) {
        console.warn("[Squad Webhook] Invalid signature rejected.");
        return res.status(401).json({ ok: false, error: "Invalid Squad signature" });
      }

      const payload = req.body || {};
      const eventType = String(
        payload.Event || payload.event || payload.event_type || "virtual_account.transfer"
      ).trim();

      const data = payload.Body || payload.body || payload.data || payload;

      const reference = String(
        data.transaction_reference ||
          data.reference ||
          data.payment_reference ||
          data.session_id ||
          ""
      ).trim();

      const vaNumber = String(
        data.virtual_account_number ||
          data.account_number ||
          data.recipient_account ||
          data.destination_account ||
          ""
      ).trim();

      const customerIdentifier = String(
        data.customer_identifier || data.customerIdentifier || ""
      ).trim();

      // Squad amounts are often in kobo (principal_amount / amount); normalize cleanly
      const rawAmount = Number(
        data.principal_amount ?? data.amount ?? data.settled_amount ?? 0
      );
      const isExplicitKobo =
        typeof data.is_kobo === "boolean"
          ? data.is_kobo
          : Number.isInteger(rawAmount) && rawAmount >= 1000 && !String(data.amount ?? "").includes(".");
      const amountNaira = isExplicitKobo ? Number((rawAmount / 100).toFixed(2)) : Number(rawAmount.toFixed(2));

      if (!reference) {
        return res.status(400).json({ ok: false, error: "Missing transaction reference in webhook payload" });
      }

      // Idempotency guard: never double-credit the same transaction reference
      if (typeof transactions.has === "function" && transactions.has(reference)) {
        return res.status(200).json({
          ok: true,
          duplicate: true,
          reference,
          message: "Transaction already credited",
        });
      }

      if (!Number.isFinite(amountNaira) || amountNaira <= 0) {
        return res.status(400).json({ ok: false, error: "Invalid or non-positive transfer amount" });
      }

      const matched = findMerchantByVaOrIdentifier(vaNumber, customerIdentifier);
      if (!matched || !matched.customerIdentifier) {
        console.warn(`[Squad Webhook] Unmatched VA/identifier for ref ${reference}: va=${vaNumber}, id=${customerIdentifier}`);
        return res.status(200).json({
          ok: true,
          unmatched: true,
          reference,
          virtual_account_number: vaNumber,
          message: "Webhook received; no matching merchant VA found yet",
        });
      }

      const result = creditMerchantLedger({
        customerIdentifier: matched.customerIdentifier,
        vaNumber: matched.vaNumber,
        amountNaira,
        reference,
        eventType,
        rawPayload: payload,
      });

      console.log(
        `[Squad Webhook] Credited NGN ${amountNaira.toFixed(2)} to VA ${matched.vaNumber || matched.customerIdentifier} (ref: ${reference}). New balance: NGN ${result.merchant.balance.toFixed(2)}`
      );

      return res.status(200).json({
        ok: true,
        duplicate: false,
        reference,
        customer_identifier: matched.customerIdentifier,
        virtual_account_number: matched.vaNumber,
        credited_amount: amountNaira,
        new_balance: result.merchant.balance,
      });
    } catch (err) {
      console.error("[Squad Webhook] Processing error:", err);
      return res.status(500).json({
        ok: false,
        error: "Failed to process Squad webhook",
        details: err?.message || "Unknown error",
      });
    }
  });

  // Helper endpoint to inspect a merchant's persisted balance & VA
  app.get("/api/ledger/merchant/:customerIdentifier", (req, res) => {
    const id = String(req.params.customerIdentifier || "").trim();
    const merchant = typeof merchants.get === "function" ? merchants.get(id) : null;
    const va = typeof merchantVas.get === "function" ? merchantVas.get(id) : null;

    if (!merchant && !va) {
      return res.status(404).json({ ok: false, error: "Merchant not found in persistent store" });
    }

    return res.json({
      ok: true,
      customer_identifier: id,
      virtual_account_number: va?.virtual_account_number || va?.nuban || merchant?.virtual_account_number || "",
      balance: Number(merchant?.balance ?? merchant?.ledger_balance ?? 0),
      merchant: merchant || null,
      va: va || null,
    });
  });

  console.log("[Squad Webhook] Incoming VA webhook & ledger routes registered at POST /api/webhooks/squad");
})();

// ============================================================================
// DASHBOARD API & SQUAD WEBHOOK PATH ALIGNMENT FOR `sovereign-rail`
// Entity: ALL TIME BUSINESS LTD (RC: 950444)
// Paste directly above `app.listen(...)` in `server.js` (after `global.blsgStorage`
// and Squad VA / webhook helpers).
// ============================================================================
(() => {
  if (typeof app === "undefined" || typeof app.get !== "function") {
    console.warn("[Dashboard API] Express `app` not in scope; skipping alignment routes.");
    return;
  }

  const crypto = require("crypto");
  const storage = global.blsgStorage || {};
  const merchantVas = storage.merchantVas || new Map();
  const merchants = storage.merchants || new Map();
  const transactions = storage.transactions || new Map();

  function resolveMerchantRecord(rawId) {
    const id = String(rawId || "").trim();
    const digitsOnly = id.replace(/\D/g, "");

    let mRec = typeof merchants.get === "function" ? merchants.get(id) : null;
    let vaRec = typeof merchantVas.get === "function" ? merchantVas.get(id) : null;

    if (!mRec && typeof merchants.entries === "function") {
      for (const [k, v] of merchants.entries()) {
        const kDigits = String(k || "").replace(/\D/g, "");
        const vPhone = String(v?.phone || v?.mobile_num || "").replace(/\D/g, "");
        const vVa = String(v?.virtual_account_number || v?.nuban || "").replace(/\D/g, "");
        if (
          k === id ||
          (digitsOnly && (kDigits === digitsOnly || vPhone === digitsOnly || vVa === digitsOnly))
        ) {
          mRec = v;
          break;
        }
      }
    }

    if (!vaRec && typeof merchantVas.entries === "function") {
      for (const [k, v] of merchantVas.entries()) {
        const kDigits = String(k || "").replace(/\D/g, "");
        const vPhone = String(v?.phone || v?.mobile_num || v?.customerIdentifier || "").replace(/\D/g, "");
        const vVa = String(v?.virtual_account_number || v?.nuban || "").replace(/\D/g, "");
        if (
          k === id ||
          (digitsOnly && (kDigits === digitsOnly || vPhone === digitsOnly || vVa === digitsOnly))
        ) {
          vaRec = v;
          break;
        }
      }
    }

    const vaNumber = String(
      vaRec?.virtual_account_number ||
        vaRec?.nuban ||
        vaRec?.account_number ||
        mRec?.virtual_account_number ||
        mRec?.nuban ||
        ""
    ).trim();

    const balance = Number(
      mRec?.balance ??
        mRec?.ledger_balance ??
        vaRec?.balance ??
        0
    );

    return {
      identifier: id || mRec?.customer_identifier || vaRec?.customer_identifier || "08022552528",
      virtual_account_number: vaNumber,
      bank_name: vaRec?.bank_name || mRec?.bank_name || "GTCO (Guaranty Trust Bank)",
      balance: Number.isFinite(balance) ? balance : 0,
      merchant: mRec || null,
      va: vaRec || null,
    };
  }

  // Handle `/api/v1/webhook/squad` by forwarding internally to `/api/webhooks/squad`
  app.post("/api/v1/webhook/squad", (req, res, next) => {
    req.url = "/api/webhooks/squad";
    next();
  });

  // Session endpoint queried by dashboard
  app.get("/api/v1/auth/session", (req, res) => {
    const defaultId = String(req.query.identifier || req.query.phone || "08022552528").trim();
    const record = resolveMerchantRecord(defaultId);
    return res.json({
      ok: true,
      authenticated: true,
      identifier: record.identifier,
      virtual_account_number: record.virtual_account_number,
      bank_name: record.bank_name,
      balance: record.balance,
      merchant: record.merchant,
    });
  });

  // Merchant ledger balance endpoint queried by dashboard
  app.get("/api/v1/merchant/balance/:identifier", (req, res) => {
    const record = resolveMerchantRecord(req.params.identifier);
    return res.json({
      ok: true,
      identifier: record.identifier,
      virtual_account_number: record.virtual_account_number,
      nuban: record.virtual_account_number,
      bank_name: record.bank_name,
      balance: record.balance,
      ledger_balance: record.balance,
      currency: "NGN",
    });
  });

  // Credit / SAIL status endpoint queried by dashboard
  app.get("/api/v1/credit/status/:identifier", (req, res) => {
    const record = resolveMerchantRecord(req.params.identifier);
    return res.json({
      ok: true,
      identifier: record.identifier,
      eligible: true,
      status: "ACTIVE",
      available_limit: 0,
      used_limit: 0,
      balance: record.balance,
    });
  });

  // AJO current-month endpoint queried by dashboard
  app.get("/api/v1/ajo/current-month", (req, res) => {
    const id = String(req.query.identifier || req.query.phone || "08022552528").trim();
    const record = resolveMerchantRecord(id);
    return res.json({
      ok: true,
      identifier: record.identifier,
      month: new Date().toISOString().slice(0, 7),
      total_contributed: 0,
      status: "ACTIVE",
    });
  });

  // Debug ledger endpoint queried by dashboard
  app.get("/api/v1/debug/ledger", (req, res) => {
    const allMerchants = typeof merchants.entries === "function" ? merchants.entries() : [];
    const allVas = typeof merchantVas.entries === "function" ? merchantVas.entries() : [];
    const allTx = typeof transactions.entries === "function" ? transactions.entries() : [];

    return res.json({
      ok: true,
      dataDir: storage.dataDir || "app/data",
      counts: {
        merchants: allMerchants.length,
        virtual_accounts: allVas.length,
        transactions: allTx.length,
      },
      merchants: allMerchants,
      virtual_accounts: allVas,
      transactions: allTx.slice(-25),
    });
  });

  console.log("[Dashboard API] Aligned /api/v1/webhook/squad and /api/v1/* dashboard routes.");
})();

git add server.js
git commit -m "Mount persistent store, Squad webhook, and /api/v1 routes ahead of catch-alls"
git push origin main

app.listen(PORT, () => {
    console.log(`✅ @BL SOVEREIGN GATEWAY running on port ${PORT}`);
    console.log(`🏦 Corporate Settlement Account: ${CORPORATE_BENEFICIARY_ACCOUNT} (${CORPORATE_BENEFICIARY_BANK})`);
    console.log(`📁 Persistent Data Directory: ${DATA_DIR}`);
});

module.exports = app;
