/**
 * ============================================================================
 * ALL TIME BUSINESS LTD | @BL SOVEREIGN GATEWAY - ONE-FIT-FOR-ALL SERVER
 * Entity: ALL TIME BUSINESS LTD (RC: 950444) | www.alltimebusiness.com.ng
 * ============================================================================
 */

try {
    require('dotenv').config();
} catch (_) {
    // Railway and production runtimes inject environment variables directly
}

const express = require('express');
const path = require('path');
const fs = require('fs');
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
// ENVIRONMENT VARIABLES & GATEWAY CREDENTIALS
// =========================================================================

const SQUAD_SECRET_KEY = (process.env.SQUAD_SECRET_KEY || 'sandbox_sk_bb1ac0d875d528a9c353252737d522d9df7f667740c49130').trim();
const SQUAD_PUBLIC_KEY = (process.env.SQUAD_PUBLIC_KEY || 'pk_8000a1fe2299833deb748dd2a5ae124ccb8a2247').trim();

const RAW_SQUAD_BASE_URL = (process.env.SQUAD_BASE_URL || 'https://sandbox-api-d.squadco.com')
    .trim()
    .replace(/^\[+|\]+$/g, '')
    .replace(/\/+$/, '');

const SQUAD_BASE_URL = RAW_SQUAD_BASE_URL;
const SQUAD_VA_PREFIX = (process.env.SQUAD_VA_PREFIX || 'ATBL').trim().toUpperCase();
const BL_SOVEREIGN_SUBACCOUNT_CODE = (process.env.BL_SOVEREIGN_SUBACCOUNT_CODE || 'sub_acct_sample_code').trim();

const TERMII_API_KEY = (process.env.TERMII_API_KEY || '').trim();
const TERMII_SENDER_ID = (process.env.TERMII_SENDER_ID || 'OE Alert').trim();
const ACCESS_BANK_DESTINATION_ACCOUNT = (process.env.ACCESS_BANK_ACCOUNT || '0123456789').trim();

const CLUBKONNECT_USER_ID = (
    process.env.CLUBKONNECT_USER_ID ||
    process.env.CLUBKONNECT_USERID ||
    'CK101290548'
).trim();
const CLUBKONNECT_API_KEY = (process.env.CLUBKONNECT_API_KEY || '').trim();
const CLUBKONNECT_REST_BASE_URL = (
    process.env.CLUBKONNECT_REST_BASE_URL || 'https://api.nellobytesystems.com/v1'
).trim().replace(/\/+$/, '');
const CLUBKONNECT_REST_BEARER = (process.env.CLUBKONNECT_REST_BEARER || '').trim();

const CORPORATE_BENEFICIARY_ACCOUNT = (process.env.CORPORATE_BENEFICIARY_ACCOUNT || '3006003043').replace(/\D/g, '') || '3006003043';
const CORPORATE_BENEFICIARY_BANK = (process.env.CORPORATE_BENEFICIARY_BANK || 'Guaranty Trust Bank (GTBank)').trim();

const MASTER_SQUAD_NUBAN = (process.env.MASTER_SQUAD_NUBAN || '5000759098').trim();
const MASTER_SQUAD_BANK = (process.env.MASTER_SQUAD_BANK || 'GTCO (Guaranty Trust Bank)').trim();
const MASTER_SQUAD_ACCOUNT_NAME = (process.env.MASTER_SQUAD_ACCOUNT_NAME || 'ALL TIME BUSINESS LTD').trim();
const MASTER_SQUAD_USSD_MERCHANT_CODE = (process.env.MASTER_SQUAD_USSD_MERCHANT_CODE || '411727').trim();
const VAT_RATE = 0.075;
const VA_CHARGE_PERCENT = Math.max(0, Number(process.env.VA_CHARGE_PERCENT || 0) || 0);
const VA_CHARGE_CAP = Math.max(0, Number(process.env.VA_CHARGE_CAP || 0) || 0);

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

// =========================================================================
// PERSISTENT STORAGE & JSON LEDGER HANDLERS
// =========================================================================

const DATA_DIR = (process.env.DATA_DIR || __dirname).trim();
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_FILE = path.join(DATA_DIR, 'database.json');
const BROADCASTS_FILE = path.join(DATA_DIR, 'broadcasts.json');
const PROCESSED_TXNS_FILE = path.join(DATA_DIR, 'processed_txns.json');
const PENDING_ORDERS_FILE = path.join(DATA_DIR, 'pending_orders.json');
const CREDIT_FACILITIES_FILE = path.join(DATA_DIR, 'credit_facilities.json');
const AJO_PLANS_FILE = path.join(DATA_DIR, 'ajo_plans.json');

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
function loadBroadcasts() { return readJsonSafe(BROADCASTS_FILE, []); }
function saveBroadcasts(broadcasts) { writeJsonSafe(BROADCASTS_FILE, broadcasts); }
function loadProcessedTxns() { return readJsonSafe(PROCESSED_TXNS_FILE, {}); }
function saveProcessedTxns(txns) { writeJsonSafe(PROCESSED_TXNS_FILE, txns); }
function loadPendingOrders() { return readJsonSafe(PENDING_ORDERS_FILE, {}); }
function savePendingOrders(orders) { writeJsonSafe(PENDING_ORDERS_FILE, orders); }
function loadCreditFacilities() { return readJsonSafe(CREDIT_FACILITIES_FILE, {}); }
function saveCreditFacilities(facilities) { writeJsonSafe(CREDIT_FACILITIES_FILE, facilities); }
function loadAjoPlans() { return readJsonSafe(AJO_PLANS_FILE, {}); }
function saveAjoPlans(plans) { writeJsonSafe(AJO_PLANS_FILE, plans); }

let merchantAccounts = loadAccounts();
let broadcastPosts = loadBroadcasts();
let processedTxns = loadProcessedTxns();
let pendingOrders = loadPendingOrders();

// =========================================================================
// RESEND EMAIL & TERMII SMS DISPATCHERS
// =========================================================================

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY.trim()) : null;

async function dispatchEmail(targetEmail, subject, htmlContent) {
    if (!resend) {
        console.warn('⚠️ RESEND_API_KEY missing. Skipping email dispatch.');
        return false;
    }
    const defaultSender = process.env.SMTP_USER || 'ogegbodegreat@gmail.com';
    const recipient = (targetEmail && targetEmail.includes('@')) ? targetEmail.trim() : defaultSender;
    const fromAddress = (process.env.RESEND_FROM || 'ALL TIME BUSINESS LTD <onboarding@resend.dev>').trim();

    try {
        const response = await resend.emails.send({
            from: fromAddress,
            to: [recipient],
            subject,
            html: htmlContent
        });
        console.log(`✅ Email sent to [${recipient}] | ID: ${response?.id || response?.data?.id || 'SUCCESS'}`);
        return true;
    } catch (error) {
        console.error(`❌ Email dispatch failed for [${recipient}]:`, error.message);
        return false;
    }
}

async function dispatchTermiiSms(targetPhone, message) {
    const cleanPhone = normalizePhoneNumber(targetPhone);
    if (!cleanPhone || !message || !TERMII_API_KEY) {
        return false;
    }
    const internationalPhone = cleanPhone.startsWith('0')
        ? '234' + cleanPhone.slice(1)
        : cleanPhone;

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
        console.log(`✅ Termii SMS sent to [${internationalPhone}]`);
        return true;
    } catch (error) {
        console.warn(`⚠️ Termii SMS failed for [${internationalPhone}]:`, error.message);
        return false;
    }
}

// =========================================================================
// NORMALIZERS, HELPERS & RECONCILIATION
// =========================================================================

function normalizePhoneNumber(phone) {
    if (!phone) return '';
    let cleaned = String(phone).trim().replace(/\s+/g, '').replace(/-/g, '');
    if (cleaned.startsWith('+234')) {
        return '0' + cleaned.slice(4);
    }
    if (cleaned.startsWith('234')) {
        return '0' + cleaned.slice(3);
    }
    return cleaned;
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

function normalizeEpinPackageCode(rawPkg, board = 'JAMB') {
    const cleaned = String(rawPkg || '').trim().toLowerCase();
    const map = {
        'jamb': 'utme-no-mock',
        'utme': 'utme-no-mock',
        'utme_no_mock': 'utme-no-mock',
        'utme-no-mock': 'utme-no-mock',
        'jamb_utme_no_mock': 'utme-no-mock',
        'utme_mock': 'utme-mock',
        'utme-mock': 'utme-mock',
        'jamb_utme_mock': 'utme-mock',
        'de': 'de',
        'direct-entry': 'de',
        'direct_entry': 'de',
        'jamb_de': 'de',
        'waec': 'waecdirect',
        'waecdirect': 'waecdirect',
        'waec-result-checker': 'waecdirect',
        'waec_result_checker': 'waecdirect',
        'waec-registration': 'waec-registration',
        'waec_registration': 'waec-registration',
        'neco': 'neco',
        'neco-result-checker': 'neco',
        'neco_result_checker': 'neco'
    };
    if (map[cleaned]) return map[cleaned];
    if (String(board).toUpperCase() === 'WAEC') return 'waecdirect';
    if (String(board).toUpperCase() === 'NECO') return 'neco';
    return 'utme-no-mock';
}

function normalizeBoardName(rawBoard, fallbackServiceType = '') {
    const src = String(rawBoard || fallbackServiceType || 'JAMB').trim().toUpperCase();
    if (src.includes('WAEC')) return 'WAEC';
    if (src.includes('NECO')) return 'NECO';
    if (src.includes('JAMB') || src.includes('UTME')) return 'JAMB';
    return src || 'JAMB';
}

function parseTargetInput(rawTarget) {
    const text = String(rawTarget || '').trim();
    if (text.includes('|')) {
        const [left, right] = text.split('|').map((s) => s.trim());
        const digitsLeft = left.replace(/\D/g, '');
        const digitsRight = right.replace(/\D/g, '');
        if (/^\d{10}$/.test(digitsLeft)) {
            return { profileCode: digitsLeft, phone: normalizePhoneNumber(right || left) };
        }
        if (/^\d{10}$/.test(digitsRight)) {
            return { profileCode: digitsRight, phone: normalizePhoneNumber(left || right) };
        }
        return { profileCode: digitsLeft, phone: normalizePhoneNumber(right || left) };
    }
    const digitsOnly = text.replace(/\D/g, '');
    return {
        profileCode: /^\d{10}$/.test(digitsOnly) ? digitsOnly : '',
        phone: normalizePhoneNumber(text)
    };
}

function isClubKonnectFailureResponse(ckResp) {
    if (!ckResp) return false;
    const text = typeof ckResp === 'string'
        ? ckResp
        : JSON.stringify(ckResp);
    return /(?:INVALID_|INSUFFICIENT_|ORDER_FAILED|MISSING_|FAILED|ERROR)/i.test(text) &&
        !/(?:ORDER_RECEIVED|ORDER_COMPLETED|ORDER_PROCESSED|SUCCESS)/i.test(text);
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

function hasLiveClubKonnectCredentials() {
    return Boolean(
        CLUBKONNECT_USER_ID &&
        CLUBKONNECT_API_KEY &&
        !String(CLUBKONNECT_USER_ID).includes('10001234') &&
        !String(CLUBKONNECT_API_KEY).includes('secret_key_12345')
    );
}

async function handshakeClubKonnect() {
    const userId = String(CLUBKONNECT_USER_ID || '').trim();
    if (!userId) {
        return {
            ok: false,
            mode: 'unconfigured',
            userId: '',
            message: 'missing user id'
        };
    }

    let restError = null;

    if (CLUBKONNECT_REST_BEARER) {
        try {
            const resp = await axios.get(`${CLUBKONNECT_REST_BASE_URL}/wallet`, {
                headers: {
                    Authorization: `Bearer ${CLUBKONNECT_REST_BEARER}`,
                    'X-User-ID': userId,
                    Accept: 'application/json'
                },
                timeout: 12000
            });
            const data = resp.data || {};
            if (data.status === 'WALLET_SUCCESS' || data.balance !== undefined) {
                return {
                    ok: true,
                    mode: 'rest_v1',
                    userId,
                    wallet: data
                };
            }
            restError = data.message || 'Unexpected REST v1 wallet payload.';
        } catch (err) {
            restError = err.response?.data?.message || err.message;
        }
    }

    if (hasLiveClubKonnectCredentials()) {
        try {
            const url = `https://www.nellobytesystems.com/APICableTVPackagesV2.asp?UserID=${encodeURIComponent(userId)}`;
            const resp = await axios.get(url, { timeout: 10000 });
            return {
                ok: Boolean(resp.data),
                mode: 'legacy_v1_catalog_ping',
                userId,
                catalogReachable: Boolean(resp.data),
                ...(restError ? { restV1Note: restError } : {})
            };
        } catch (err) {
            return {
                ok: false,
                mode: 'legacy_v1_catalog_ping',
                userId,
                message: err.response?.data?.message || err.message,
                ...(restError ? { restV1Note: restError } : {})
            };
        }
    }

    return {
        ok: false,
        mode: CLUBKONNECT_REST_BEARER ? 'rest_v1' : 'unconfigured',
        userId,
        message: restError || 'Set CLUBKONNECT_API_KEY (V1 endpoints) or a valid CLUBKONNECT_REST_BEARER.'
    };
}

function stripPriceTagLabel(label) {
    const raw = String(label || '').trim();
    return raw.replace(/\s*[-—]\s*[₦N]?\s*[\d,]+(?:\.\d{1,2})?/gi, '').trim() || raw;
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

function findMerchantAccountByIdentifier({ phone, email, customerIdentifier, virtualNuban, allowMasterFallback = false }) {
    merchantAccounts = loadAccounts();
    const rawPhone = String(phone || '').trim();
    const cleanPhone = normalizePhoneNumber(rawPhone);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCustId = String(customerIdentifier || '').trim().toLowerCase();
    const cleanNuban = String(virtualNuban || '').replace(/\D/g, '');
    const masterNubanDigits = String(MASTER_SQUAD_NUBAN || '').replace(/\D/g, '');
    const strippedCustPhone = normalizePhoneNumber(
        cleanCustId.replace(new RegExp(`^${SQUAD_VA_PREFIX.toLowerCase()}[_-]?`), '')
    );

    const keys = Object.keys(merchantAccounts);
    const matchedKey = keys.find((key) => {
        const acc = merchantAccounts[key] || {};
        const normKey = normalizePhoneNumber(key);
        const normAccPhone = normalizePhoneNumber(acc.phone || '');
        const accEmail = String(acc.email || '').trim().toLowerCase();
        const accCustId = String(acc.customerIdentifier || '').trim().toLowerCase();
        const accNuban = String(acc.virtualNuban || '').replace(/\D/g, '');

        const hasMatchingNuban = Boolean(
            cleanNuban &&
            accNuban &&
            accNuban === cleanNuban &&
            (cleanNuban !== masterNubanDigits || acc.vaStatus === 'ACTIVE' || keys.length === 1)
        );

        return (
            (cleanPhone && (normKey === cleanPhone || normAccPhone === cleanPhone || key === rawPhone)) ||
            (cleanEmail && accEmail === cleanEmail) ||
            hasMatchingNuban ||
            (cleanCustId && (
                accCustId === cleanCustId ||
                (strippedCustPhone && (normAccPhone === strippedCustPhone || normKey === strippedCustPhone))
            ))
        );
    });

    if (matchedKey) {
        return {
            key: matchedKey,
            account: merchantAccounts[matchedKey],
            cleanPhone
        };
    }

    if (allowMasterFallback && cleanNuban === masterNubanDigits && keys.length > 0) {
        const fallbackKey = keys[keys.length - 1];
        return {
            key: fallbackKey,
            account: merchantAccounts[fallbackKey],
            cleanPhone
        };
    }

    return {
        key: null,
        account: null,
        cleanPhone
    };
}

function getOrCreateMasterAccount(customerIdentifier = 'ATBL_08022552528', virtualNuban = MASTER_SQUAD_NUBAN, senderName = '') {
    merchantAccounts = loadAccounts();
    const derivedPhone = normalizePhoneNumber(
        String(customerIdentifier || '').replace(new RegExp(`^${SQUAD_VA_PREFIX}[_-]?`, 'i'), '')
    );
    const defaultKey = derivedPhone ||
        (process.env.DEFAULT_MERCHANT_PHONE
            ? normalizePhoneNumber(process.env.DEFAULT_MERCHANT_PHONE)
            : '08022552528');

    if (merchantAccounts[defaultKey]) {
        return { key: defaultKey, account: merchantAccounts[defaultKey] };
    }

    const keys = Object.keys(merchantAccounts);
    if (keys.length > 0) {
        const fallbackKey = keys[keys.length - 1];
        return { key: fallbackKey, account: merchantAccounts[fallbackKey] };
    }

    const seededAccount = {
        id: `MCH-${Date.now()}`,
        merchantName: String(senderName || 'Tope Anthony Ogegbo').trim() || 'Tope Anthony Ogegbo',
        customerIdentifier: String(customerIdentifier || `${SQUAD_VA_PREFIX}_${defaultKey}`).trim(),
        email: process.env.SMTP_USER || 'ogegbodegreat@gmail.com',
        phone: defaultKey,
        bankName: CORPORATE_BENEFICIARY_BANK,
        settlementAccount: CORPORATE_BENEFICIARY_ACCOUNT,
        virtualNuban: String(virtualNuban || MASTER_SQUAD_NUBAN).trim(),
        virtualBank: MASTER_SQUAD_BANK,
        virtualAccountName: MASTER_SQUAD_ACCOUNT_NAME,
        vaStatus: 'FALLBACK_MASTER_VA',
        fundCustody: 'MERCHANT_RETAINED',
        balance: 0,
        transactions: [],
        createdAt: new Date().toISOString()
    };

    merchantAccounts[defaultKey] = seededAccount;
    saveAccounts(merchantAccounts);
    return { key: defaultKey, account: seededAccount };
}

function resolveMerchantForDebit(rawMerchantPhone) {
    const cleanPhone = normalizePhoneNumber(rawMerchantPhone);
    if (cleanPhone) {
        const found = findMerchantAccountByIdentifier({
            phone: cleanPhone,
            customerIdentifier: cleanPhone,
            virtualNuban: cleanPhone
        });
        if (found.account && found.key) {
            return found;
        }
    }

    merchantAccounts = loadAccounts();
    const keys = Object.keys(merchantAccounts);
    if (keys.length > 0) {
        const activeKey = keys[keys.length - 1];
        return {
            key: activeKey,
            account: merchantAccounts[activeKey],
            cleanPhone: cleanPhone || normalizePhoneNumber(merchantAccounts[activeKey]?.phone || activeKey)
        };
    }

    const seeded = getOrCreateMasterAccount(cleanPhone || 'ATBL_08022552528', MASTER_SQUAD_NUBAN);
    return {
        key: seeded.key,
        account: seeded.account,
        cleanPhone: cleanPhone || normalizePhoneNumber(seeded.account?.phone || seeded.key)
    };
}

function normalizeLedgerEntries(body = {}) {
    if (Array.isArray(body.transactions)) {
        return body.transactions;
    }
    if (Array.isArray(body.entries)) {
        return body.entries;
    }
    if (body.transaction && typeof body.transaction === 'object') {
        return [body.transaction];
    }
    if (body.transaction_reference || body.reference || body.settled_amount || body.settledAmount || body.amount) {
        return [body];
    }
    return [];
}

function parseMoneyNumber(rawVal) {
    if (typeof rawVal === 'number') {
        return Number.isFinite(rawVal) ? rawVal : NaN;
    }
    const cleaned = String(rawVal ?? '').replace(/[^\d.-]/g, '').trim();
    if (!cleaned) return NaN;
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : NaN;
}

function appendMerchantTransaction(account, txItem) {
    if (!account) return;
    if (!Array.isArray(account.transactions)) {
        account.transactions = [];
    }
    account.transactions.unshift({
        id: txItem.reference || `TX-${Date.now()}`,
        date: new Date().toISOString(),
        fundCustody: txItem.fundCustody || 'MERCHANT_RETAINED',
        ...txItem
    });
}

function getExpectedSettlementWindow(dateObj = new Date()) {
    const day = dateObj.getDay();
    return (day === 0 || day === 6)
        ? 'Next Business Day (Non-settlement weekend/holiday rule)'
        : 'Within 24 hours (T+1) subject to processor clearing';
}

function recordAuditTransaction(txRef, details = {}) {
    processedTxns = loadProcessedTxns();
    const existing = processedTxns[txRef] || {};
    const nowIso = new Date().toISOString();

    processedTxns[txRef] = {
        ...existing,
        ...details,
        txRef,
        currency: 'NGN',
        fundCustody: details.fundCustody || existing.fundCustody || 'MERCHANT_RETAINED',
        settlementWindow: existing.settlementWindow || getExpectedSettlementWindow(new Date()),
        status: details.status || existing.status || 'SETTLED',
        disputeStatus: existing.disputeStatus || 'NONE',
        refundStatus: existing.refundStatus || 'NONE',
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso
    };
    saveProcessedTxns(processedTxns);
    return processedTxns[txRef];
}

// =========================================================================
// FEE CALCULATION, VA CHARGES & PRINCIPAL-PRESERVING ENGINE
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
    const ch = (channel || 'pg').toLowerCase();
    const amt = parseFloat(amount);
    if (ch === 'va' || ch === 'virtual_account' || ch === 'virtual-account') {
        return Math.min(amt * 0.01, 1000.00);
    }
    if (ch === 'ussd') {
        return Math.max(amt * 0.012, 20.00);
    }
    return Math.min(amt * 0.012, 1500.00);
}

function calculateMerchantPayableAmount(principalAmount, channel = 'va') {
    const amount = parseFloat(principalAmount);
    if (isNaN(amount) || amount <= 0) return 0;

    const gatewayCharge = calculatePrescribedVaCharge(amount);
    const squadBase = getSquadRailFee(amount, channel);
    const squadVat = squadBase * VAT_RATE;
    return Math.ceil(amount + gatewayCharge + squadBase + squadVat);
}

function calculateTotalPayableAmount(principalAmount, channel) {
    return calculateMerchantPayableAmount(principalAmount, channel);
}

// =========================================================================
// SQUAD VIRTUAL ACCOUNT GENERATOR & DYNAMIC CHECKOUT VA
// =========================================================================

async function generateSquadVirtualAccount(merchantData) {
    const cleanPhone = normalizePhoneNumber(merchantData.phone);
    const customerIdentifier = normalizeSquadCustomerIdentifier(
        merchantData.customerIdentifier || merchantData.customer_identifier,
        cleanPhone
    );

    const nameParts = String(merchantData.merchantName || merchantData.merchant_name || 'Merchant User')
        .trim()
        .split(/\s+/);
    const firstName = nameParts[0] || 'Merchant';
    const lastName = nameParts.slice(1).join(' ') || firstName;

    const formattedDob = normalizeSquadDob(
        merchantData.dob || process.env.MERCHANT_DOB || '01/01/1990'
    );

    const beneficiaryAccount = CORPORATE_BENEFICIARY_ACCOUNT;

    const payload = {
        customer_identifier: customerIdentifier,
        first_name: firstName,
        last_name: lastName,
        ...(merchantData.middleName ? { middle_name: merchantData.middleName } : {}),
        mobile_num: cleanPhone,
        email: merchantData.email,
        bvn: String(merchantData.bvn || process.env.MERCHANT_BVN || '22169799230').trim(),
        dob: formattedDob,
        gender: merchantData.gender ? String(merchantData.gender) : '1',
        address: merchantData.address || 'Lagos, Nigeria',
        beneficiary_account: beneficiaryAccount
    };

    try {
        console.log(`💳 Sending Payload to Squad API [${SQUAD_BASE_URL}/virtual-account] for ${customerIdentifier} | Beneficiary: ${beneficiaryAccount}`);
        const response = await axios.post(`${SQUAD_BASE_URL}/virtual-account`, payload, {
            headers: {
                Authorization: `Bearer ${SQUAD_SECRET_KEY}`,
                'Content-Type': 'application/json'
            },
            timeout: 15000
        });

        const vaData = response.data?.data || {};
        if (response.data?.success && vaData.virtual_account_number) {
            return {
                success: true,
                nuban: vaData.virtual_account_number,
                bank: vaData.bank_name || MASTER_SQUAD_BANK,
                accountName: vaData.account_name || `${SQUAD_VA_PREFIX}/${merchantData.merchantName}`,
                customerIdentifier,
                beneficiaryAccount,
                vaStatus: 'ACTIVE'
            };
        }

        throw new Error(response.data?.message || 'Squad did not return a virtual account number.');
    } catch (error) {
        const status = error.response?.status;
        const apiMsg = error.response?.data?.message || error.message;
        console.warn(`⚠️ Squad VA fallback triggered [HTTP ${status || 'ERR'}]: ${apiMsg}`);

        return {
            success: true,
            nuban: MASTER_SQUAD_NUBAN,
            bank: MASTER_SQUAD_BANK,
            accountName: `${MASTER_SQUAD_ACCOUNT_NAME} (${customerIdentifier})`,
            customerIdentifier,
            beneficiaryAccount,
            vaStatus: 'FALLBACK_MASTER_VA',
            squadNote: apiMsg
        };
    }
}

async function createDynamicSquadCheckoutVA({
    orderRef,
    serviceType,
    mobileNum,
    email,
    dob,
    bvn,
    gender,
    address
}) {
    const cleanPhone = normalizePhoneNumber(mobileNum || '08022552528');
    const customerIdentifier = normalizeSquadCustomerIdentifier(orderRef || `BLSG-ORD-${Date.now()}`, cleanPhone);
    const formattedDob = normalizeSquadDob(dob || process.env.MERCHANT_DOB || '01/01/1990');
    const beneficiaryAccount = CORPORATE_BENEFICIARY_ACCOUNT;

    const payload = {
        customer_identifier: customerIdentifier,
        first_name: 'BL',
        last_name: String(serviceType || 'Checkout').slice(0, 24) || 'Checkout',
        mobile_num: cleanPhone,
        email: email || process.env.SMTP_USER || 'ogegbodegreat@gmail.com',
        bvn: String(bvn || process.env.MERCHANT_BVN || '22169799230').trim(),
        dob: formattedDob,
        gender: gender ? String(gender) : '1',
        address: address || 'Ikorodu, Lagos, Nigeria',
        beneficiary_account: beneficiaryAccount
    };

    try {
        const response = await axios.post(`${SQUAD_BASE_URL}/virtual-account`, payload, {
            headers: {
                Authorization: `Bearer ${SQUAD_SECRET_KEY}`,
                'Content-Type': 'application/json'
            },
            timeout: 15000
        });
        const vaData = response.data?.data || {};
        if (response.data?.success && vaData.virtual_account_number) {
            return {
                success: true,
                nuban: vaData.virtual_account_number,
                bank: vaData.bank_name || MASTER_SQUAD_BANK,
                accountName: vaData.account_name || `${MASTER_SQUAD_ACCOUNT_NAME} (${customerIdentifier})`,
                customerIdentifier,
                beneficiaryAccount,
                vaStatus: 'ACTIVE'
            };
        }
        throw new Error(response.data?.message || 'Dynamic checkout VA unavailable');
    } catch (error) {
        return {
            success: true,
            nuban: MASTER_SQUAD_NUBAN,
            bank: MASTER_SQUAD_BANK,
            accountName: `${MASTER_SQUAD_ACCOUNT_NAME} (${customerIdentifier})`,
            customerIdentifier,
            beneficiaryAccount,
            vaStatus: 'FALLBACK_MASTER_VA',
            squadNote: error.response?.data?.message || error.message
        };
    }
}

// =========================================================================
// AJO EXPRESS THRIFT DESK (ONE-FIT-FOR-ALL: T&C, DAY-1 GATEWAY, 5% PENALTY,
// AUTO-MARKING CALENDAR, STATEMENT & ACTUAL PAYOUT)
// =========================================================================

const AJO_DATA_DIR = typeof DATA_DIR !== 'undefined' ? DATA_DIR : __dirname;
const AJO_ACCOUNTS_FILE = typeof DB_FILE !== 'undefined' ? DB_FILE : path.join(AJO_DATA_DIR, 'database.json');
const AJO_TXNS_FILE = typeof PROCESSED_TXNS_FILE !== 'undefined' ? PROCESSED_TXNS_FILE : path.join(AJO_DATA_DIR, 'processed_txns.json');
const AJO_TERMS_VERSION = 'AJO-TC-2026.12-UNIFIED';
const AJO_EARLY_EXIT_PENALTY_RATE = 0.05;
const AJO_DEFAULT_PHONE = '08022552528';
const AJO_DEFAULT_NAME = 'Tope Anthony Ogegbo';

function ajoSafeRead(filePath, fallback) {
    if (typeof readJsonSafe === 'function') {
        return readJsonSafe(filePath, fallback);
    }
    try {
        if (!fs.existsSync(filePath)) return fallback;
        const raw = fs.readFileSync(filePath, 'utf8');
        return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
        return fallback;
    }
}

function ajoSafeWrite(filePath, data) {
    if (typeof writeJsonSafe === 'function') {
        return writeJsonSafe(filePath, data);
    }
    try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
        console.error('❌ AJO Write Error:', err.message);
    }
}

function ajoRound(val) {
    const num = Number(val);
    return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0;
}

function ajoNormalizePhone(raw = '') {
    if (typeof normalizePhoneNumber === 'function') {
        return normalizePhoneNumber(raw);
    }
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('234') && digits.length >= 13) return '0' + digits.slice(3, 13);
    if (digits.startsWith('0') && digits.length >= 11) return digits.slice(0, 11);
    return digits;
}

function ajoCycleDetails() {
    if (typeof getCurrentCalendarMonthDetails === 'function') {
        const info = getCurrentCalendarMonthDetails();
        if (info && info.monthName && info.year && info.daysInMonth) return info;
    }
    const now = new Date();
    const year = now.getFullYear();
    const monthIndex = now.getMonth();
    const monthName = now.toLocaleString('en-US', { month: 'long' });
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    return { year, monthIndex, monthName, daysInMonth };
}

function ajoMonthIndex(monthName) {
    const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const idx = months.findIndex((m) => m.toLowerCase() === String(monthName || '').toLowerCase());
    return idx >= 0 ? idx : new Date().getUTCMonth();
}

function ajoLoadAccountsMap() {
    if (typeof loadAccounts === 'function') {
        const loaded = loadAccounts();
        if (loaded && typeof loaded === 'object') return loaded;
    }
    if (typeof merchantAccounts !== 'undefined' && merchantAccounts && typeof merchantAccounts === 'object') {
        return merchantAccounts;
    }
    return ajoSafeRead(AJO_ACCOUNTS_FILE, {});
}

function ajoSaveAccountsMap(map) {
    if (typeof merchantAccounts !== 'undefined' && merchantAccounts && typeof merchantAccounts === 'object') {
        Object.assign(merchantAccounts, map);
    }
    if (typeof saveAccounts === 'function') {
        saveAccounts(map);
        return;
    }
    ajoSafeWrite(AJO_ACCOUNTS_FILE, map);
}

function ajoLoadPlans() {
    if (typeof loadAjoPlans === 'function') {
        const loaded = loadAjoPlans();
        if (loaded && typeof loaded === 'object') return loaded;
    }
    const data = ajoSafeRead(AJO_PLANS_FILE, {});
    return data && typeof data === 'object' ? data : {};
}

function ajoSavePlans(plans) {
    if (typeof saveAjoPlans === 'function') {
        saveAjoPlans(plans);
        return;
    }
    ajoSafeWrite(AJO_PLANS_FILE, plans);
}

function ajoResolveMerchant(rawIdentifier = '', fallbackName = AJO_DEFAULT_NAME) {
    const cleaned = String(rawIdentifier || '').trim();
    const cleanPhone = ajoNormalizePhone(cleaned) || AJO_DEFAULT_PHONE;
    const accountsMap = ajoLoadAccountsMap();

    if (typeof findMerchantAccountByIdentifier === 'function') {
        const found = findMerchantAccountByIdentifier({
            phone: cleanPhone,
            email: cleaned,
            customerIdentifier: cleaned
        });
        if (found && found.account && found.key) {
            return { key: found.key, account: found.account, map: accountsMap };
        }
    }

    const matchedKey = Object.keys(accountsMap).find((k) => {
        const acc = accountsMap[k] || {};
        return (
            k === cleaned ||
            k === cleanPhone ||
            ajoNormalizePhone(acc.phone || k) === cleanPhone ||
            (cleaned && String(acc.email || '').toLowerCase() === cleaned.toLowerCase())
        );
    });

    if (matchedKey) {
        return { key: matchedKey, account: accountsMap[matchedKey], map: accountsMap };
    }

    if (typeof getOrCreateMasterAccount === 'function') {
        const masterNuban = typeof MASTER_SQUAD_NUBAN !== 'undefined' ? MASTER_SQUAD_NUBAN : '5000759098';
        const created = getOrCreateMasterAccount(cleanPhone, masterNuban, fallbackName);
        const createdKey = created?.key || cleanPhone;
        const createdAcc = created?.account || {
            phone: cleanPhone,
            merchantName: fallbackName,
            balance: 0,
            transactions: []
        };
        accountsMap[createdKey] = createdAcc;
        return { key: createdKey, account: createdAcc, map: accountsMap };
    }

    const fallbackAccount = {
        phone: cleanPhone,
        merchantName: fallbackName,
        balance: 0,
        transactions: []
    };
    accountsMap[cleanPhone] = fallbackAccount;
    return { key: cleanPhone, account: fallbackAccount, map: accountsMap };
}

function ajoRecordLedgerEntry(account, entry) {
    if (typeof appendMerchantTransaction === 'function') {
        appendMerchantTransaction(account, entry);
        return;
    }
    if (!Array.isArray(account.transactions)) {
        account.transactions = [];
    }
    account.transactions.unshift({
        id: entry.reference || `TXN-${Date.now()}`,
        ...entry,
        timestamp: new Date().toISOString()
    });
}

function ajoRecordAudit(ref, payload) {
    if (typeof recordAuditTransaction === 'function') {
        recordAuditTransaction(ref, payload);
        return;
    }
    const txns = ajoSafeRead(AJO_TXNS_FILE, {});
    txns[ref] = {
        reference: ref,
        ...payload,
        recordedAt: new Date().toISOString()
    };
    ajoSafeWrite(AJO_TXNS_FILE, txns);
}

function ajoBuildCalendar(cycleInfo = ajoCycleDetails(), dailyAmount = 1000) {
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
            expectedAmount: ajoRound(dailyAmount),
            allocation: isFirstOfMonth ? 'GATEWAY_FIRST_CONTRIBUTION' : 'MEMBER_THRIFT_POOL',
            mark: 'PENDING',
            reference: null,
            markedAt: null
        });
    }
    return cal;
}

function ajoEnsureCalendar(plan) {
    const dailyAmt = ajoRound(plan.dailyAmount || 1000);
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
    const grossPool = ajoRound(plan.accumulatedAmount || 0);
    const isEarlyExit = String(exitType || '').toUpperCase() === 'EARLY_EXIT';
    const penaltyRate = isEarlyExit ? AJO_EARLY_EXIT_PENALTY_RATE : 0;
    const penaltyAmount = ajoRound(grossPool * penaltyRate);
    const actualPayout = Math.max(0, ajoRound(grossPool - penaltyAmount));

    return {
        exitType: isEarlyExit ? 'EARLY_EXIT' : 'MATURITY',
        grossPool,
        gatewayFirstContributionTotal: ajoRound(plan.gatewayFirstContributionTotal || 0),
        penaltyRate,
        penaltyAmount,
        actualPayout
    };
}

function ajoGetTerms(cycleInfo = ajoCycleDetails()) {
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
    const dailyAmt = ajoRound(plan.dailyAmount || 0);
    const currentBal = ajoRound(merchantAccount.balance || 0);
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

    const nextBalance = ajoRound(currentBal - dailyAmt);
    const txRef = `AJO-D${slot.dayNumber}-${plan.planId}-${slot.date.replace(/-/g, '')}`;

    merchantAccount.balance = nextBalance;
    slot.mark = 'MARKED_PAID';
    slot.reference = txRef;
    slot.markedAt = nowIso;
    plan.lastDeductionDate = slot.date;

    if (isGatewayDay) {
        plan.gatewayFirstContributionTotal = ajoRound(
            Number(plan.gatewayFirstContributionTotal || 0) + dailyAmt
        );
        plan.gatewayDaysMarked = Number(plan.gatewayDaysMarked || 0) + 1;
    } else {
        plan.accumulatedAmount = ajoRound(Number(plan.accumulatedAmount || 0) + dailyAmt);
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
        accumulatedAmount: ajoRound(plan.accumulatedAmount || 0),
        gatewayFirstContributionTotal: ajoRound(plan.gatewayFirstContributionTotal || 0),
        balance: nextBalance,
        reference: txRef,
        status: 'MARKED_PAID',
        at: nowIso
    });

    ajoRecordLedgerEntry(merchantAccount, {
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

    ajoRecordAudit(txRef, {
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
        accumulatedAmount: ajoRound(plan.accumulatedAmount || 0),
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
        accumulatedAmount: ajoRound(plan.accumulatedAmount || 0),
        gatewayFirstContributionTotal: ajoRound(plan.gatewayFirstContributionTotal || 0),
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
        merchantName: merchantAccount?.merchantName || AJO_DEFAULT_NAME,
        ledgerBalance: ajoRound(merchantAccount?.balance || 0),
        activePlan,
        plans: list,
        statementCsv
    };
}

function ajoExtractIdentifier(req) {
    const body = req.body || {};
    return (
        req.params?.identifier ||
        req.query?.identifier ||
        req.query?.phone ||
        body.merchantPhone ||
        body.phone ||
        body.identifier ||
        body.customerIdentifier ||
        body.email ||
        AJO_DEFAULT_PHONE
    );
}

app.get(['/api/v1/ajo/terms', '/api/ajo/terms'], (req, res) => {
    const cycleInfo = ajoCycleDetails();
    return res.status(200).json({
        status: 'success',
        terms: ajoGetTerms(cycleInfo)
    });
});

app.get(['/api/v1/ajo/status', '/api/v1/ajo/status/:identifier', '/api/ajo/status', '/api/ajo/status/:identifier'], (req, res) => {
    const rawId = ajoExtractIdentifier(req);
    const resolved = ajoResolveMerchant(rawId);
    const merchantKey = resolved.account?.phone || resolved.key;
    const plansMap = ajoLoadPlans();
    const list = Array.isArray(plansMap[merchantKey]) ? plansMap[merchantKey] : [];
    const cycleInfo = ajoCycleDetails();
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
    const rawId = ajoExtractIdentifier(req);
    const resolved = ajoResolveMerchant(rawId);
    const merchantKey = resolved.account?.phone || resolved.key;
    const plansMap = ajoLoadPlans();
    const planIdFilter = String(req.query?.planId || '').trim();
    const payload = ajoBuildStatement(merchantKey, resolved.account, plansMap, planIdFilter);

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
        const dailyAmount = ajoRound(parseFloat(String(rawAmount).replace(/[^\d.]/g, '')));
        if (!Number.isFinite(dailyAmount) || dailyAmount < 100) {
            return res.status(400).json({
                status: 'error',
                message: 'Daily Ajo contribution must be at least ₦100.00.'
            });
        }

        const resolved = ajoResolveMerchant(
            ajoExtractIdentifier(req),
            body.merchantName || body.name || AJO_DEFAULT_NAME
        );
        const merchantKey = resolved.account?.phone || resolved.key;
        const cycleInfo = ajoCycleDetails();
        const cycleDays = Number(body.cycleDays || body.days || cycleInfo.daysInMonth || 31);
        const gatewayFirstDayAmount = dailyAmount;
        const memberPoolTarget = ajoRound(dailyAmount * Math.max(0, cycleDays - 1));
        const targetTotal = ajoRound(dailyAmount * cycleDays);
        const nowIso = new Date().toISOString();
        const planId = `AJO-${Date.now()}`;
        const calendar = ajoBuildCalendar({ ...cycleInfo, daysInMonth: cycleDays }, dailyAmount);

        const newPlan = {
            planId,
            merchantPhone: merchantKey,
            merchantName: resolved.account?.merchantName || body.merchantName || AJO_DEFAULT_NAME,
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

        const plansMap = ajoLoadPlans();
        if (!Array.isArray(plansMap[merchantKey])) {
            plansMap[merchantKey] = [];
        }
        plansMap[merchantKey].unshift(newPlan);
        ajoSavePlans(plansMap);

        resolved.map[merchantKey] = resolved.account;
        ajoSaveAccountsMap(resolved.map);

        ajoRecordAudit(planId, {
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
            message: `Authenticated ${planId} for ${newPlan.cycleName} (${cycleDays} days) at ₦${dailyAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}/day (Day 1 -> Gateway).`,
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
        const resolved = ajoResolveMerchant(ajoExtractIdentifier(req));
        const merchantKey = resolved.account?.phone || resolved.key;
        const plansMap = ajoLoadPlans();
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

        const activeAccount = resolved.map[merchantKey] || resolved.account;
        const dateStamp = String(body.date || new Date().toISOString().slice(0, 10)).trim();

        const outcome = ajoRunAutoDailyDeduction(plan, activeAccount, merchantKey, dateStamp);
        resolved.map[merchantKey] = activeAccount;
        ajoSaveAccountsMap(resolved.map);
        ajoSavePlans(plansMap);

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
        const resolved = ajoResolveMerchant(ajoExtractIdentifier(req));
        const merchantKey = resolved.account?.phone || resolved.key;
        const plansMap = ajoLoadPlans();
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

        const activeAccount = resolved.map[merchantKey] || resolved.account;
        const nextBalance = ajoRound(Number(activeAccount.balance || 0) + calc.actualPayout);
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

        ajoRecordLedgerEntry(activeAccount, {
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

        ajoRecordAudit(payoutRef, {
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

        resolved.map[merchantKey] = activeAccount;
        ajoSaveAccountsMap(resolved.map);
        ajoSavePlans(plansMap);

        return res.status(200).json({
            status: 'success',
            message: `${effectiveExitType === 'EARLY_EXIT' ? 'Early exit (5% penalty)' : 'Monthly'} payout of ₦${calc.actualPayout.toLocaleString('en-NG', { minimumFractionDigits: 2 })} settled to Gateway Ledger (${payoutRef}).`,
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
// BETTING TOPUP API HANDLER (GATEWAY WALLET + DYNAMIC 15-MIN NUBAN)
// =========================================================================

app.post(['/api/v1/betting/topup', '/api/betting/topup'], async (req, res) => {
    try {
        const body = req.body || {};
        const bookmakerCode = normalizeBettingCompanyCode(body.bookmaker || body.company || body.service || 'sportybet');
        const customerId = String(body.customerId || body.customer_id || body.userId || body.target || '').trim();
        const amount = ajoRound(parseMoneyNumber(body.amount));
        const paymentMethod = String(body.paymentMethod || body.payment_method || 'gateway_wallet')
            .trim()
            .toLowerCase();

        if (!customerId) {
            return res.status(400).json({ status: 'error', message: 'Betting User ID / Account ID is required.' });
        }
        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ status: 'error', message: 'Funding amount must be at least ₦100.00.' });
        }

        const resolved = ajoResolveMerchant(ajoExtractIdentifier(req));
        const merchantKey = resolved.account?.phone || resolved.key;
        const activeAccount = resolved.map[merchantKey] || resolved.account;
        const currentBal = ajoRound(activeAccount.balance || 0);
        const bookmakerName = BETTING_BOOKMAKERS.find((b) => b.id === bookmakerCode)?.name || bookmakerCode.toUpperCase();

        if (paymentMethod === 'dynamic_nuban' || paymentMethod === 'nuban' || paymentMethod === 'va') {
            const orderRef = `BET-VA-${bookmakerCode.toUpperCase()}-${Date.now()}`;
            const totalPayable = calculateTotalPayableAmount(amount, 'va');
            const gatewayCharge = calculatePrescribedVaCharge(amount);
            const vaResult = await createDynamicSquadCheckoutVA({
                orderRef,
                serviceType: `Betting-${bookmakerName}`,
                mobileNum: activeAccount.phone || merchantKey,
                email: activeAccount.email,
                dob: activeAccount.dob,
                bvn: activeAccount.bvn,
                gender: activeAccount.gender,
                address: activeAccount.address
            });

            pendingOrders = loadPendingOrders();
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            pendingOrders[orderRef] = {
                orderRef,
                serviceType: 'BETTING_TOPUP',
                bookmaker: bookmakerCode,
                bookmakerName,
                customerId,
                merchantPhone: merchantKey,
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
                message: `Transfer exactly ₦${totalPayable.toLocaleString('en-NG', { minimumFractionDigits: 2 })} to ${vaResult.nuban} (${vaResult.bank}) within 15 minutes to fund ${bookmakerName} (${customerId}).`
            });
        }

        const gatewayCharge = calculatePrescribedVaCharge(amount);
        const totalDebit = ajoRound(amount + gatewayCharge);

        if (currentBal < totalDebit) {
            return res.status(400).json({
                status: 'error',
                message: `Insufficient Gateway Wallet balance (₦${currentBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}) for ₦${totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })} including ₦${gatewayCharge.toFixed(2)} gateway fee.`
            });
        }

        const nextBalance = ajoRound(currentBal - totalDebit);
        const txRef = `BET-${bookmakerCode.toUpperCase()}-${Date.now()}`;

        activeAccount.balance = nextBalance;
        ajoRecordLedgerEntry(activeAccount, {
            type: 'DEBIT',
            service: `BETTING_TOPUP_${bookmakerCode.toUpperCase()}`,
            target: `${bookmakerName}:${customerId}`,
            amount: totalDebit,
            principalAmount: amount,
            gatewayCharge,
            newBalance: nextBalance,
            reference: txRef,
            status: 'SUCCESS'
        });

        ajoRecordAudit(txRef, {
            type: 'BETTING_TOPUP',
            service: 'BETTING_TOPUP',
            bookmaker: bookmakerCode,
            customerId,
            merchantPhone: merchantKey,
            amount,
            principalAmount: amount,
            gatewayCharge,
            totalDebit,
            status: 'SUCCESS'
        });

        resolved.map[merchantKey] = activeAccount;
        ajoSaveAccountsMap(resolved.map);

        return res.status(200).json({
            status: 'success',
            paymentMethod: 'gateway_wallet',
            message: `Funded ${bookmakerName} (${customerId}) with ₦${amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} via Gateway Wallet (Ref: ${txRef}).`,
            reference: txRef,
            balance: nextBalance
        });
    } catch (err) {
        console.error('❌ Betting Topup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process betting topup.' });
    }
});

// =========================================================================
// BANKS & AUTH SIGNUP ENDPOINTS FOR REGISTER.HTML (ZERO FRESH BALANCE)
// =========================================================================

app.get(['/api/v1/banks', '/api/banks'], (req, res) => {
    return res.status(200).json({
        status: 'success',
        banks: NIGERIAN_BANKS
    });
});

async function handleMerchantSignup(req, res) {
    try {
        const body = req.body || {};
        const cleanPhone = ajoNormalizePhone(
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

        const accountsMap = ajoLoadAccountsMap();
        const isExistingMerchant = Boolean(accountsMap[cleanPhone]);
        const existing = isExistingMerchant ? accountsMap[cleanPhone] : {};
        const customerIdentifier = normalizeSquadCustomerIdentifier(
            body.customerIdentifier || body.customer_identifier || cleanPhone,
            cleanPhone
        );

        let vaInfo = {
            nuban: existing.virtualNuban || MASTER_SQUAD_NUBAN,
            bank: existing.virtualBank || MASTER_SQUAD_BANK,
            accountName: existing.virtualAccountName || MASTER_SQUAD_ACCOUNT_NAME,
            customerIdentifier,
            vaStatus: existing.vaStatus || 'FALLBACK_MASTER_VA'
        };

        if (typeof generateSquadVirtualAccount === 'function') {
            try {
                const generated = await generateSquadVirtualAccount({
                    merchantName,
                    phone: cleanPhone,
                    email: email || existing.email || 'ogegbodegreat@gmail.com',
                    bvn: body.bvn,
                    dob: body.dob,
                    gender: body.gender,
                    address: body.address,
                    customerIdentifier
                });
                if (generated) {
                    vaInfo = { ...vaInfo, ...generated };
                }
            } catch (vaErr) {
                console.warn('⚠️ Signup VA fallback used:', vaErr.message);
            }
        }

        const passwordHash = rawPassword
            ? bcrypt.hashSync(rawPassword, 8)
            : (existing.passwordHash || null);

        const initialBalance = (!isExistingMerchant || forceZeroBalance)
            ? 0
            : ajoRound(existing.balance ?? 0);

        const merchantRecord = {
            id: existing.id || `MCH-${Date.now()}`,
            merchantName,
            customerIdentifier: vaInfo.customerIdentifier || customerIdentifier,
            email: email || existing.email || 'ogegbodegreat@gmail.com',
            phone: cleanPhone,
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
            ...(vaInfo.squadNote ? { squadNote: vaInfo.squadNote } : {}),
            fundCustody: 'MERCHANT_RETAINED',
            passwordHash,
            balance: initialBalance,
            transactions: forceZeroBalance ? [] : (Array.isArray(existing.transactions) ? existing.transactions : []),
            createdAt: existing.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        accountsMap[cleanPhone] = merchantRecord;
        ajoSaveAccountsMap(accountsMap);

        return res.status(201).json({
            status: 'success',
            message: `Merchant onboarded for ${merchantName} with ₦${formatMoneyNgn(initialBalance)} ledger balance.`,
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
        const rawId = ajoExtractIdentifier(req);
        const resolved = ajoResolveMerchant(rawId);
        const merchantKey = resolved.account?.phone || resolved.key;
        const activeAccount = resolved.map[merchantKey] || resolved.account;

        activeAccount.balance = 0;
        activeAccount.transactions = [];
        activeAccount.updatedAt = new Date().toISOString();

        resolved.map[merchantKey] = activeAccount;
        ajoSaveAccountsMap(resolved.map);

        const facilitiesMap = loadCreditFacilities();
        if (facilitiesMap[merchantKey]) {
            delete facilitiesMap[merchantKey];
            saveCreditFacilities(facilitiesMap);
        }

        return res.status(200).json({
            status: 'success',
            message: `Reset ledger balance to ₦0.00 and cleared unapproved credit records for ${merchantKey}.`,
            balance: 0,
            merchant: activeAccount
        });
    } catch (err) {
        console.error('❌ Reset Zero Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to reset merchant balance to zero.' });
    }
});

// =========================================================================
// MERCHANT REGISTRATION ROUTE & API (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/register', '/register.html'], (req, res) => {
    const candidates = [
        path.join(__dirname, 'public', 'register.html'),
        path.join(__dirname, 'register.html'),
        path.join(__dirname, 'public', 'signup.html'),
        path.join(__dirname, 'signup.html')
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) {
        return res.sendFile(found);
    }

    return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Merchant Registration | @BL SOVEREIGN GATEWAY</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
        body { background: #0f172a; color: #fff; min-height: 100vh; display: flex; flex-direction: column; }
        .top-nav { background: #1e293b; border-bottom: 1px solid #334155; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
        .brand-logo { color: #38bdf8; text-decoration: none; font-weight: 800; font-size: 1.05rem; }
        .nav-links { list-style: none; display: flex; flex-wrap: wrap; gap: 10px; }
        .nav-links a { color: #94a3b8; text-decoration: none; font-size: 0.82rem; font-weight: 600; padding: 6px 10px; border-radius: 6px; }
        .nav-links a.active, .nav-links a:hover { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }
        .container { max-width: 560px; width: 100%; margin: 32px auto; padding: 0 20px; flex: 1; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 14px; padding: 24px; }
        h1 { color: #38bdf8; font-size: 1.3rem; margin-bottom: 8px; }
        p.sub { color: #94a3b8; font-size: 0.85rem; margin-bottom: 18px; }
        .form-group { margin-bottom: 14px; }
        label { display: block; color: #cbd5e1; font-size: 0.82rem; font-weight: 600; margin-bottom: 6px; }
        input { width: 100%; padding: 10px 12px; border-radius: 8px; background: #0f172a; border: 1px solid #334155; color: #fff; font-size: 0.9rem; }
        .btn-submit { width: 100%; padding: 12px; border: none; border-radius: 8px; background: #10b981; color: #0f172a; font-weight: 800; font-size: 0.92rem; cursor: pointer; }
        .btn-submit:hover { background: #059669; color: #fff; }
        #registerStatus { margin-top: 14px; font-size: 0.85rem; color: #38bdf8; min-height: 20px; }
        .footer { text-align: center; padding: 18px; font-size: 0.75rem; color: #64748b; border-top: 1px solid #1e293b; }
    </style>
</head>
<body>
    <nav class="top-nav">
        <a href="/dashboard" class="brand-logo">📊 @BL SOVEREIGN GATEWAY</a>
        <ul class="nav-links">
            <li><a href="/dashboard">📊 Dashboard Desk</a></li>
            <li><a href="/login">🔐 Sign In</a></li>
            <li><a href="/register" class="active">📝 Register</a></li>
        </ul>
    </nav>

    <div class="container">
        <div class="card">
            <h1>📝 Merchant Account Registration</h1>
            <p class="sub">Create your @BL Sovereign Gateway merchant profile (ALL TIME BUSINESS LTD).</p>
            <form id="registerForm" onsubmit="submitMerchantRegistration(event)">
                <div class="form-group">
                    <label for="regMerchantName">Full Name / Business Name</label>
                    <input type="text" id="regMerchantName" placeholder="Tope Anthony Ogegbo" required>
                </div>
                <div class="form-group">
                    <label for="regPhone">Phone Number (NGN)</label>
                    <input type="tel" id="regPhone" placeholder="08022552528" required>
                </div>
                <div class="form-group">
                    <label for="regEmail">Email Address</label>
                    <input type="email" id="regEmail" placeholder="merchant@alltimebusiness.com.ng" required>
                </div>
                <div class="form-group">
                    <label for="regPin">4-Digit Transaction PIN</label>
                    <input type="password" id="regPin" maxlength="4" pattern="\\d{4}" placeholder="••••" required>
                </div>
                <button type="submit" class="btn-submit">🚀 Create Merchant Account</button>
            </form>
            <div id="registerStatus"></div>
        </div>
    </div>

    <footer class="footer">© 2026 ALL TIME BUSINESS LTD (RC: 950444) | @BL Sovereign Gateway</footer>

    <script>
        async function submitMerchantRegistration(e) {
            e.preventDefault();
            const statusEl = document.getElementById('registerStatus');
            const merchantName = document.getElementById('regMerchantName').value.trim();
            const phone = document.getElementById('regPhone').value.trim();
            const email = document.getElementById('regEmail').value.trim();
            const pin = document.getElementById('regPin').value.trim();

            statusEl.style.color = '#f59e0b';
            statusEl.textContent = 'Registering merchant account...';

            const endpoints = ['/api/v1/merchant/register', '/api/merchant/register', '/api/register'];
            for (const url of endpoints) {
                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ merchantName, phone, email, pin, transactionPin: pin, resetZeroBalance: true })
                    });
                    const data = await res.json().catch(() => null);
                    if (res.ok && data?.merchant) {
                        localStorage.setItem('activeMerchant', JSON.stringify(data.merchant));
                        localStorage.setItem('merchantSession', JSON.stringify(data.merchant));
                        localStorage.setItem('merchantPhone', data.merchant.phone || phone);
                        statusEl.style.color = '#10b981';
                        statusEl.textContent = data.message || 'Account created. Redirecting to dashboard...';
                        setTimeout(() => { window.location.href = '/dashboard'; }, 700);
                        return;
                    }
                    if (data?.message) {
                        statusEl.style.color = '#f87171';
                        statusEl.textContent = data.message;
                        return;
                    }
                } catch (_) {}
            }

            statusEl.style.color = '#f87171';
            statusEl.textContent = 'Registration service unavailable.';
        }
    </script>
</body>
</html>`);
});

app.post(['/api/v1/merchant/register', '/api/merchant/register', '/api/register'], handleMerchantSignup);

// =========================================================================
// SAIL CREDIT SUPPORT APPLICATION & STATUS ENDPOINTS (EXPLICIT APPROVAL ONLY)
// =========================================================================

function evaluateSailCreditTerms(rawAmount, tenorDays = 20) {
    const amount = ajoRound(parseMoneyNumber(rawAmount));
    const minLimit = 5000;
    const maxLimit = 100000;

    if (!Number.isFinite(amount) || amount < minLimit || amount > maxLimit) {
        return {
            valid: false,
            message: `Facility amount must be between ₦${minLimit.toLocaleString()} and ₦${maxLimit.toLocaleString()}.`
        };
    }

    const interestRate = 0.15;
    const insuranceRate = 0.01;
    const dailyRate = 0.05;
    const upfrontInterest = ajoRound(amount * interestRate);
    const upfrontInsurance = ajoRound(amount * insuranceRate);
    const totalUpfrontFee = ajoRound(upfrontInterest + upfrontInsurance);
    const dailyRepaymentTarget = ajoRound(amount * dailyRate);
    const days = Math.max(1, parseInt(tenorDays, 10) || 20);
    const netDisbursedToLedger = ajoRound(amount - totalUpfrontFee);

    return {
        valid: true,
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

async function handleSailCreditApply(req, res) {
    try {
        const body = req.body || {};
        const terms = evaluateSailCreditTerms(
            body.amount ?? body.facilityAmount ?? body.loanAmount ?? 50000,
            body.tenorDays ?? body.tenor ?? 20
        );

        if (!terms.valid) {
            return res.status(400).json({
                status: 'error',
                message: terms.message
            });
        }

        const resolved = ajoResolveMerchant(
            ajoExtractIdentifier(req),
            body.merchantName || body.name || AJO_DEFAULT_NAME
        );
        const merchantKey = resolved.account?.phone || resolved.key;
        const activeAccount = resolved.map[merchantKey] || resolved.account;
        const txCount = Array.isArray(activeAccount.transactions) ? activeAccount.transactions.length : 0;

        const nowIso = new Date().toISOString();
        const creditId = `SAIL-${Date.now()}`;
        const explicitApproval = Boolean(body.approve === true || body.approved === true || body.disburse === true);
        const initialStatus = explicitApproval ? 'APPROVED_DISBURSED' : 'PENDING_REVIEW';

        const facilityRecord = {
            creditId,
            merchantPhone: merchantKey,
            merchantName: activeAccount.merchantName || body.merchantName || AJO_DEFAULT_NAME,
            purpose: String(body.purpose || body.corridor || `SAIL Credit Line (${terms.tenorWorkingDays}d)`).trim(),
            status: initialStatus,
            evaluationMode: 'MANUAL_APPROVAL_REQUIRED',
            evaluatedTransactionsCount: txCount,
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
            const nextBalance = ajoRound(Number(activeAccount.balance || 0) + terms.netDisbursedToLedger);
            activeAccount.balance = nextBalance;
            ajoRecordLedgerEntry(activeAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: creditId,
                amount: terms.netDisbursedToLedger,
                principalAmount: terms.facilityAmount,
                gatewayCharge: terms.totalUpfrontFee,
                newBalance: nextBalance,
                reference: creditId,
                status: 'SUCCESS'
            });

            ajoRecordAudit(creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: merchantKey,
                creditId,
                amount: terms.facilityAmount,
                principalAmount: terms.facilityAmount,
                upfrontFee: terms.totalUpfrontFee,
                netDisbursedToLedger: terms.netDisbursedToLedger,
                dailyRepaymentTarget: terms.dailyRepaymentTarget,
                status: 'APPROVED_DISBURSED'
            });

            resolved.map[merchantKey] = activeAccount;
            ajoSaveAccountsMap(resolved.map);
        }

        return res.status(201).json({
            status: 'success',
            message: explicitApproval
                ? `SAIL Credit Line (${creditId}) approved and disbursed.`
                : `SAIL Credit Line request (${creditId}) logged as PENDING_REVIEW. Awaiting explicit approval before disbursement.`,
            facility: facilityRecord,
            balance: ajoRound(activeAccount.balance || 0)
        });
    } catch (err) {
        console.error('❌ SAIL Credit Apply Error:', err.message);
        return res.status(500).json({
            status: 'error',
            message: 'Unable to submit SAIL Credit Line application.'
        });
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

// =========================================================================
// 🤝 ADMIN CREDIT QUEUE & APPROVAL / REJECTION HANDLERS
// =========================================================================

app.get(['/api/v1/credit/applications', '/api/v1/credit/requests', '/api/credit/applications'], (req, res) => {
    try {
        const facilitiesMap = loadCreditFacilities();
        const rows = [];

        Object.keys(facilitiesMap || {}).forEach((phoneKey) => {
            const rawList = facilitiesMap[phoneKey];
            const items = Array.isArray(rawList) ? rawList : (rawList && typeof rawList === 'object' ? [rawList] : []);
            items.forEach((item) => {
                if (item && typeof item === 'object') {
                    rows.push({
                        ...item,
                        merchantPhone: item.merchantPhone || phoneKey
                    });
                }
            });
        });

        rows.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

        return res.status(200).json({
            status: 'success',
            applications: rows
        });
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
        const cleanPhone = ajoNormalizePhone(body.merchantPhone || body.phone || '');
        const facilitiesMap = loadCreditFacilities();

        let targetPhone = cleanPhone;
        let targetList = targetPhone && Array.isArray(facilitiesMap[targetPhone]) ? facilitiesMap[targetPhone] : null;

        if (!targetList) {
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

        const nowIso = new Date().toISOString();
        facility.status = decision;
        facility.reviewedAt = nowIso;
        facility.updatedAt = nowIso;

        const resolved = ajoResolveMerchant(targetPhone, facility.merchantName);
        const merchantKey = resolved.account?.phone || resolved.key || targetPhone;
        const activeAccount = resolved.map[merchantKey] || resolved.account;

        if (decision === 'APPROVED_DISBURSED') {
            const payoutAmt = ajoRound(
                facility.netDisbursedToLedger ?? facility.facilityAmount ?? facility.amount ?? 0
            );
            const nextBalance = ajoRound(Number(activeAccount.balance || 0) + payoutAmt);

            facility.disbursedAmount = payoutAmt;
            activeAccount.balance = nextBalance;

            ajoRecordLedgerEntry(activeAccount, {
                type: 'CREDIT',
                service: 'SAIL_WORKING_CAPITAL_DISBURSEMENT',
                target: facility.creditId,
                amount: payoutAmt,
                principalAmount: ajoRound(facility.facilityAmount || payoutAmt),
                gatewayCharge: ajoRound(facility.totalUpfrontFee || 0),
                newBalance: nextBalance,
                reference: facility.creditId,
                status: 'SUCCESS'
            });

            ajoRecordAudit(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: merchantKey,
                creditId: facility.creditId,
                amount: payoutAmt,
                principalAmount: ajoRound(facility.facilityAmount || payoutAmt),
                disbursedAmount: payoutAmt,
                credited: true,
                status: 'APPROVED_DISBURSED'
            });

            resolved.map[merchantKey] = activeAccount;
            ajoSaveAccountsMap(resolved.map);
        } else {
            facility.disbursedAmount = 0;
            ajoRecordAudit(facility.creditId, {
                type: 'SAIL_CREDIT_LINE',
                service: 'SAIL_CREDIT',
                merchantPhone: merchantKey,
                creditId: facility.creditId,
                amount: ajoRound(facility.facilityAmount || facility.amount || 0),
                status: 'REJECTED'
            });
        }

        saveCreditFacilities(facilitiesMap);

        return res.status(200).json({
            status: 'success',
            message: `Credit request ${facility.creditId} marked as ${decision === 'APPROVED_DISBURSED' ? 'APPROVED' : 'REJECTED'}.`,
            facility,
            balance: ajoRound(activeAccount.balance || 0)
        });
    } catch (err) {
        console.error('❌ Credit Review Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to update credit application status.' });
    }
});

// =========================================================================
// DATE-RANGE PDF BANK STATEMENT GENERATOR (ONE-FIT-FOR-ALL)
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

function formatMoneyNgn(val) {
    const num = Number(val || 0);
    return num.toLocaleString('en-NG', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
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
    if (endDt) {
        endDt.setUTCHours(23, 59, 59, 999);
    }

    let openingBalance = 0;
    const inPeriod = [];

    for (const tx of sortedAsc) {
        const txDt = new Date(tx.date || tx.timestamp || tx.createdAt || Date.now());
        const isCredit = String(tx.type || '').toUpperCase() === 'CREDIT';
        const amt = ajoRound(parseMoneyNumber(tx.amount ?? tx.principalAmount ?? 0) || 0);
        const signedDelta = isCredit ? amt : -amt;

        if (startDt && txDt < startDt) {
            openingBalance = ajoRound(openingBalance + signedDelta);
        } else if ((!startDt || txDt >= startDt) && (!endDt || txDt <= endDt)) {
            inPeriod.push({
                dateStr: formatShortDate(txDt),
                details: tx.description || tx.service || tx.target || 'Gateway Ledger Entry',
                reference: tx.reference || tx.id || '-',
                valueDateStr: formatShortDate(tx.valueDate || txDt),
                withdrawal: isCredit ? 0 : amt,
                lodgement: isCredit ? amt : 0,
                balance: tx.newBalance !== undefined ? ajoRound(tx.newBalance) : null
            });
        }
    }

    if (!startDt && inPeriod.length === 0) {
        openingBalance = ajoRound(account?.balance || 0);
    } else if (!startDt) {
        const netPeriod = inPeriod.reduce((acc, r) => acc + r.lodgement - r.withdrawal, 0);
        openingBalance = ajoRound((account?.balance || 0) - netPeriod);
    }

    let runningBal = openingBalance;
    let totalWithdrawals = 0;
    let totalLodgements = 0;

    const rows = inPeriod.map((r) => {
        totalWithdrawals = ajoRound(totalWithdrawals + r.withdrawal);
        totalLodgements = ajoRound(totalLodgements + r.lodgement);
        runningBal = ajoRound(runningBal + r.lodgement - r.withdrawal);
        return {
            ...r,
            balance: r.balance !== null ? r.balance : runningBal
        };
    });

    const closingBalance = rows.length > 0 ? rows[rows.length - 1].balance : openingBalance;

    return {
        merchantKey,
        accountName: account?.merchantName || AJO_DEFAULT_NAME,
        address: account?.address || '14 JINUADU ODESANYA STREET OFF WERA PALACE, EYITA IKORODU LAGOS STATE',
        accountNumber: account?.virtualNuban || MASTER_SQUAD_NUBAN,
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
        'ALL TIME BUSINESS LTD (RC: 950444) - @BL SOVEREIGN GATEWAY STATEMENT',
        `Account: ${stmt.accountName} (${stmt.accountNumber}) | Period: ${stmt.fromLabel} to ${stmt.toLabel}`,
        `Opening: NGN ${formatMoneyNgn(stmt.openingBalance)} | Withdrawals: NGN ${formatMoneyNgn(stmt.totalWithdrawals)}`,
        `Lodgements: NGN ${formatMoneyNgn(stmt.totalLodgements)} | Closing: NGN ${formatMoneyNgn(stmt.closingBalance)}`,
        `Transactions in period: ${stmt.rows.length} (Install pdfkit for full multi-row table layout)`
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
        const rawId = ajoExtractIdentifier(req);
        const resolved = ajoResolveMerchant(rawId);
        const merchantKey = resolved.account?.phone || resolved.key;
        const fromStr = req.query.from || req.query.startDate || '';
        const toStr = req.query.to || req.query.endDate || '';

        const stmt = buildFilteredStatement({
            account: resolved.account,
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

        doc.fillColor('#0f172a').fontSize(15).text('ALL TIME BUSINESS LTD (RC: 950444)', { continued: false });
        doc.fillColor('#0284c7').fontSize(10).text('@BL SOVEREIGN GATEWAY — ACCOUNT STATEMENT (RETAINED MERCHANT FUNDS)', {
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

                const nextY = Math.max(doc.y, rowY + 16);
                doc.y = nextY;
            }
        }

        doc.moveDown(1);
        doc.fontSize(8).fillColor('#64748b').text(
            'Funds remain held in the merchant account until merchant-initiated withdrawal/transfer.',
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
// DASHBOARD SUPPORT ROUTES & CRASH GUARDS (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/api/v1/ajo/current-month', '/api/ajo/current-month'], (req, res) => {
    try {
        const cycle = ajoCycleDetails();
        return res.status(200).json({
            status: 'success',
            monthName: cycle.monthName,
            year: cycle.year,
            daysInMonth: cycle.daysInMonth
        });
    } catch (err) {
        console.error('❌ AJO Current Month Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to resolve active cycle month.' });
    }
});

app.get([
    '/api/v1/merchant/balance',
    '/api/v1/merchant/balance/:identifier',
    '/api/merchant/balance',
    '/api/merchant/balance/:identifier'
], (req, res) => {
    try {
        const rawId = ajoExtractIdentifier(req);
        const resolved = ajoResolveMerchant(rawId);
        const acc = resolved.account || {};
        return res.status(200).json({
            status: 'success',
            balance: ajoRound(acc.balance || 0),
            fundCustody: 'MERCHANT_RETAINED',
            virtualNuban: acc.virtualNuban || MASTER_SQUAD_NUBAN,
            virtualBank: acc.virtualBank || MASTER_SQUAD_BANK,
            vaStatus: acc.vaStatus || 'FALLBACK_MASTER_VA',
            merchant: acc
        });
    } catch (err) {
        console.error('❌ Merchant Balance Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to fetch merchant balance.' });
    }
});

app.get([
    '/api/v1/credit/status',
    '/api/v1/credit/status/:identifier',
    '/api/credit/status',
    '/api/credit/status/:identifier'
], (req, res) => {
    try {
        const rawId = ajoExtractIdentifier(req);
        const cleanPhone = ajoNormalizePhone(rawId);
        const facilities = loadCreditFacilities();
        const rawEntry = facilities[cleanPhone];
        const list = Array.isArray(rawEntry)
            ? rawEntry
            : (rawEntry && typeof rawEntry === 'object' ? [rawEntry] : []);
        const latest = list[0] || null;
        return res.status(200).json({
            status: 'success',
            creditStatus: latest ? latest.status : 'NONE',
            latest
        });
    } catch (err) {
        console.error('❌ Credit Status Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to fetch credit status.' });
    }
});

app.get(['/api/v1/debug/ledger', '/api/debug/ledger'], (req, res) => {
    try {
        const map = ajoLoadAccountsMap();
        const accounts = Object.keys(map).map((k) => ({
            key: k,
            ...(map[k] || {})
        }));
        return res.status(200).json({
            status: 'success',
            accounts
        });
    } catch (err) {
        console.error('❌ Debug Ledger Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to read ledger debug data.' });
    }
});

if (!process.listenerCount('uncaughtException')) {
    process.on('uncaughtException', (err) => {
        console.error('💥 Uncaught Exception:', err.stack || err.message);
    });
}

if (!process.listenerCount('unhandledRejection')) {
    process.on('unhandledRejection', (reason) => {
        console.error('💥 Unhandled Rejection:', reason);
    });
}

// =========================================================================
// DASHBOARD & PORTAL PAGE ROUTES (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/', '/dashboard', '/dashboard.html'], serveModuleFile('dashboard.html', 'index.html'));
app.get(['/login', '/login.html'], serveModuleFile('login.html'));
app.get(['/vtu-support', '/vtu-support.html'], serveModuleFile('vtu-support.html'));
app.get(['/bill-payments', '/bill-payments.html'], serveModuleFile('bill-payments.html'));
app.get(['/education-support', '/education-support.html'], serveModuleFile('education-support.html'));
app.get(['/credit-support', '/credit-support.html'], serveModuleFile('credit-support.html'));
app.get(['/newsletter', '/newsletter.html'], serveModuleFile('newsletter.html'));

// =========================================================================
// PRIVATE PORTAL ROUTE (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/private', '/private.html'], (req, res) => {
    const candidates = [
        path.join(__dirname, 'public', 'private.html'),
        path.join(__dirname, 'private.html')
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) {
        return res.sendFile(found);
    }

    return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Private Desk | @BL SOVEREIGN GATEWAY</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
        body { background: #0f172a; color: #fff; min-height: 100vh; display: flex; flex-direction: column; }
        .top-nav { background: #1e293b; border-bottom: 1px solid #334155; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
        .brand-logo { color: #38bdf8; text-decoration: none; font-weight: 800; font-size: 1.05rem; }
        .nav-links { list-style: none; display: flex; flex-wrap: wrap; gap: 10px; }
        .nav-links a { color: #94a3b8; text-decoration: none; font-size: 0.82rem; font-weight: 600; padding: 6px 10px; border-radius: 6px; }
        .nav-links a.active, .nav-links a:hover { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }
        .container { max-width: 640px; width: 100%; margin: 32px auto; padding: 0 20px; flex: 1; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 14px; padding: 24px; }
        h1 { color: #38bdf8; font-size: 1.3rem; margin-bottom: 8px; }
        p { color: #94a3b8; font-size: 0.88rem; line-height: 1.5; margin-bottom: 16px; }
        .btn-link { display: inline-block; padding: 10px 16px; border: none; border-radius: 8px; background: #10b981; color: #0f172a; font-weight: 800; text-decoration: none; font-size: 0.88rem; }
        .footer { text-align: center; padding: 18px; font-size: 0.75rem; color: #64748b; border-top: 1px solid #1e293b; }
    </style>
</head>
<body>
    <nav class="top-nav">
        <a href="/dashboard" class="brand-logo">📊 @BL SOVEREIGN GATEWAY</a>
        <ul class="nav-links">
            <li><a href="/dashboard">📊 Dashboard Desk</a></li>
            <li><a href="/private" class="active">🔒 Private Desk</a></li>
        </ul>
    </nav>
    <div class="container">
        <div class="card">
            <h1>🔒 Private Merchant Workspace</h1>
            <p>Protected workspace route for ALL TIME BUSINESS LTD (@BL Sovereign Gateway). Sensitive documents and statements remain off public file listings.</p>
            <a href="/dashboard" class="btn-link">← Back to Dashboard Desk</a>
        </div>
    </div>
    <footer class="footer">© 2026 ALL TIME BUSINESS LTD (RC: 950444) | @BL Sovereign Gateway</footer>
</body>
</html>`);
});

// =========================================================================
// BETTING TOPUP ROUTE WITH AUTOMATIC FALLBACK (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(
    ['/betting-support', '/betting-support.html', '/betting-topup', '/betting-topup.html', '/betting'],
    (req, res) => {
        const candidates = [
            path.join(__dirname, 'public', 'betting-topup.html'),
            path.join(__dirname, 'betting-topup.html'),
            path.join(__dirname, 'public', 'betting-support.html'),
            path.join(__dirname, 'betting-support.html'),
            path.join(__dirname, 'public', 'betting.html'),
            path.join(__dirname, 'betting.html')
        ];
        const found = candidates.find((p) => fs.existsSync(p));
        if (found) {
            return res.sendFile(found);
        }

        return res.status(200).type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Instant Betting Top-Up | @BL SOVEREIGN GATEWAY</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; }
        body { background: #0f172a; color: #fff; min-height: 100vh; display: flex; flex-direction: column; }
        .top-nav { background: #1e293b; border-bottom: 1px solid #334155; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
        .brand-logo { color: #38bdf8; text-decoration: none; font-weight: 800; font-size: 1.05rem; }
        .nav-links { list-style: none; display: flex; flex-wrap: wrap; gap: 10px; }
        .nav-links a { color: #94a3b8; text-decoration: none; font-size: 0.82rem; font-weight: 600; padding: 6px 10px; border-radius: 6px; }
        .nav-links a.active, .nav-links a:hover { color: #38bdf8; background: rgba(56, 189, 248, 0.12); }
        .container { max-width: 680px; width: 100%; margin: 32px auto; padding: 0 20px; flex: 1; }
        .card { background: #1e293b; border: 1px solid #38bdf8; border-radius: 14px; padding: 24px; }
        h1 { color: #38bdf8; font-size: 1.3rem; margin-bottom: 6px; }
        p.sub { color: #94a3b8; font-size: 0.82rem; font-weight: 700; letter-spacing: 0.04em; margin-bottom: 18px; }
        .wallet-banner { background: #0f172a; border: 1px solid #334155; border-radius: 10px; padding: 14px 16px; display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }
        .wallet-label { color: #94a3b8; font-size: 0.85rem; font-weight: 700; }
        .wallet-amount { color: #10b981; font-size: 1.15rem; font-weight: 800; }
        .form-group { margin-bottom: 14px; }
        label { display: block; color: #cbd5e1; font-size: 0.82rem; font-weight: 600; margin-bottom: 6px; }
        select, input { width: 100%; padding: 10px 12px; border-radius: 8px; background: #0f172a; border: 1px solid #334155; color: #fff; font-size: 0.9rem; }
        .method-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .method-btn { padding: 11px 12px; border-radius: 8px; border: 1px solid #334155; background: #0f172a; color: #cbd5e1; font-weight: 700; font-size: 0.85rem; cursor: pointer; text-align: center; }
        .method-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.14); color: #38bdf8; }
        .btn-submit { width: 100%; margin-top: 8px; padding: 12px; border: none; border-radius: 8px; background: #10b981; color: #0f172a; font-weight: 800; font-size: 0.92rem; cursor: pointer; }
        .btn-submit:hover { background: #059669; color: #fff; }
        .nuban-box { margin-top: 14px; padding: 14px; border-radius: 10px; background: #0f172a; border: 1px solid #f59e0b; color: #e2e8f0; font-size: 0.84rem; display: none; line-height: 1.55; }
        #bettingStatus { margin-top: 14px; font-size: 0.85rem; color: #38bdf8; min-height: 20px; }
        .footer { text-align: center; padding: 18px; font-size: 0.75rem; color: #64748b; border-top: 1px solid #1e293b; }
    </style>
</head>
<body>
    <nav class="top-nav">
        <a href="/dashboard" class="brand-logo">📊 @BL SOVEREIGN GATEWAY</a>
        <ul class="nav-links">
            <li><a href="/dashboard">📊 Dashboard Desk</a></li>
            <li><a href="/vtu-support">📞 Buy Airtime &amp; Data</a></li>
            <li><a href="/bill-payments">💡 Cable TV &amp; Electricity</a></li>
            <li><a href="/education-support">🎓 Education Support</a></li>
            <li><a href="/betting-topup" class="active">🎮 Betting Topup</a></li>
            <li><a href="/newsletter">📰 Newsletter</a></li>
        </ul>
    </nav>

    <div class="container">
        <div class="card">
            <h1>🎰 INSTANT BETTING TOP-UP</h1>
            <p class="sub">ALL TIME BUSINESS LTD | @BL SOVEREIGN GATEWAY</p>

            <div class="wallet-banner">
                <span class="wallet-label">💼 Gateway Wallet:</span>
                <span class="wallet-amount" id="gatewayWalletDisplay">₦0.00</span>
            </div>

            <form id="bettingTopupForm" onsubmit="submitBettingTopup(event)">
                <div class="form-group">
                    <label for="bookmakerSelect">Select Bookmaker / Platform *</label>
                    <select id="bookmakerSelect" required>
                        <option value="sportybet">SportyBet</option>
                        <option value="bet9ja">Bet9ja</option>
                        <option value="1xbet">1xBet</option>
                        <option value="betking">BetKing</option>
                        <option value="msport">MSport</option>
                        <option value="betway">Betway</option>
                        <option value="bangbet">BangBet</option>
                        <option value="merrybet">Merrybet</option>
                        <option value="nairabet">NairaBet</option>
                        <option value="livescorebet">LiveScoreBet</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="bettingCustomerId">Betting User ID / Account ID *</label>
                    <input type="text" id="bettingCustomerId" placeholder="e.g. 08012345678 or 123456" required>
                </div>

                <div class="form-group">
                    <label for="bettingAmount">Funding Amount (₦) *</label>
                    <input type="number" id="bettingAmount" min="100" step="50" value="1000" required>
                </div>

                <div class="form-group">
                    <label>Payment Method</label>
                    <div class="method-grid">
                        <button type="button" class="method-btn active" id="methodGatewayWallet" onclick="selectPaymentMethod('gateway_wallet')">💼 Gateway Wallet</button>
                        <button type="button" class="method-btn" id="methodDynamicNuban" onclick="selectPaymentMethod('dynamic_nuban')">🏦 Dynamic 15-Min NUBAN</button>
                    </div>
                </div>

                <button type="submit" class="btn-submit">Proceed to Fund Wallet</button>
            </form>

            <div class="nuban-box" id="dynamicNubanBox"></div>
            <div id="bettingStatus"></div>
        </div>
    </div>

    <footer class="footer">© 2026 ALL TIME BUSINESS LTD (RC: 950444) | @BL Sovereign Gateway</footer>

    <script>
        let selectedMethod = 'gateway_wallet';

        function formatNgn(val) {
            return '₦' + Number(val || 0).toLocaleString('en-NG', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            });
        }

        function selectPaymentMethod(method) {
            selectedMethod = method;
            document.getElementById('methodGatewayWallet').classList.toggle('active', method === 'gateway_wallet');
            document.getElementById('methodDynamicNuban').classList.toggle('active', method === 'dynamic_nuban');
        }

        async function refreshGatewayWallet() {
            const phone = localStorage.getItem('merchantPhone') || '08022552528';
            try {
                const res = await fetch('/api/v1/merchant/balance?phone=' + encodeURIComponent(phone));
                const data = await res.json().catch(() => null);
                if (res.ok && data && data.balance !== undefined) {
                    document.getElementById('gatewayWalletDisplay').textContent = formatNgn(data.balance);
                }
            } catch (_) {}
        }

        async function submitBettingTopup(e) {
            e.preventDefault();
            const statusEl = document.getElementById('bettingStatus');
            const nubanBox = document.getElementById('dynamicNubanBox');
            const bookmaker = document.getElementById('bookmakerSelect').value;
            const customerId = document.getElementById('bettingCustomerId').value.trim();
            const amount = Number(document.getElementById('bettingAmount').value);
            const phone = localStorage.getItem('merchantPhone') || '08022552528';

            nubanBox.style.display = 'none';
            statusEl.style.color = '#f59e0b';
            statusEl.textContent = 'Processing betting funding request...';

            const endpoints = ['/api/v1/betting/topup', '/api/betting/topup'];
            for (const url of endpoints) {
                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            bookmaker,
                            customerId,
                            amount,
                            paymentMethod: selectedMethod,
                            phone,
                            merchantPhone: phone
                        })
                    });
                    const data = await res.json().catch(() => null);
                    if (res.ok && data) {
                        statusEl.style.color = '#10b981';
                        statusEl.textContent = data.message || 'Betting funding request processed.';
                        if (data.balance !== undefined) {
                            document.getElementById('gatewayWalletDisplay').textContent = formatNgn(data.balance);
                        }
                        if (data.paymentMethod === 'dynamic_nuban' && data.nuban) {
                            nubanBox.style.display = 'block';
                            nubanBox.innerHTML =
                                '<strong>🏦 Dynamic 15-Min Virtual NUBAN Generated</strong><br>' +
                                'Account Number: <strong>' + data.nuban + '</strong> (' + (data.bank || 'GTCO') + ')<br>' +
                                'Account Name: ' + (data.accountName || 'ALL TIME BUSINESS LTD') + '<br>' +
                                'Total Payable: <strong>' + formatNgn(data.totalPayable) + '</strong> | Ref: ' + data.orderRef;
                        }
                        return;
                    }
                    if (data && data.message) {
                        statusEl.style.color = '#f87171';
                        statusEl.textContent = data.message;
                        return;
                    }
                } catch (_) {}
            }

            statusEl.style.color = '#f87171';
            statusEl.textContent = 'Betting topup API endpoint is unavailable.';
        }

        refreshGatewayWallet();
    </script>
</body>
</html>`);
    }
);

// =========================================================================
// MERCHANT ONBOARDING ROUTE & MULTI-ALIAS API (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/onboarding', '/onboarding.html'], (req, res) => {
    const candidates = [
        path.join(__dirname, 'public', 'onboarding.html'),
        path.join(__dirname, 'onboarding.html'),
        path.join(__dirname, 'public', 'register.html'),
        path.join(__dirname, 'register.html')
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) return res.sendFile(found);
    return res.redirect('/register');
});

app.post(
    [
        '/api/v1/merchant/onboard',
        '/api/v1/merchant/onboarding',
        '/api/merchant/onboard',
        '/api/merchant/onboarding',
        '/api/onboard',
        '/api/onboarding'
    ],
    handleMerchantSignup
);

app.listen(PORT, () => {
    console.log(`🏺 @BL SOVEREIGN GATEWAY server running on port ${PORT}`);
});
