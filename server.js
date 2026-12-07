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
// 🔑 ENVIRONMENT VARIABLES & GATEWAY CREDENTIALS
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

// Corporate GTBank Settlement Account (Mandatory Squad beneficiary_account for all VA creations)
const CORPORATE_BENEFICIARY_ACCOUNT = (process.env.CORPORATE_BENEFICIARY_ACCOUNT || '3006003043').replace(/\D/g, '') || '3006003043';
const CORPORATE_BENEFICIARY_BANK = (process.env.CORPORATE_BENEFICIARY_BANK || 'Guaranty Trust Bank (GTBank)').trim();

// Master Squad Decal Virtual Account (Fallback NUBAN)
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
// 💾 PERSISTENT STORAGE & JSON LEDGER HANDLERS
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

let merchantAccounts = loadAccounts();
let broadcastPosts = loadBroadcasts();
let processedTxns = loadProcessedTxns();
let pendingOrders = loadPendingOrders();

// =========================================================================
// 📧 RESEND EMAIL & TERMII SMS DISPATCHERS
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
// 🛠️ NORMALIZERS, HELPERS & RECONCILIATION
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
        vaStatus: 'ACTIVE',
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
// 🧮 FEE CALCULATION, VA CHARGES & PRINCIPAL-PRESERVING ENGINE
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

// Adds gateway charges + Squad rail fee/VAT on top of principal so merchant principal remains intact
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
// 💳 SQUAD VIRTUAL ACCOUNT GENERATOR & DYNAMIC CHECKOUT VA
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

    // Squad requirement: beneficiary_account MUST ALWAYS be ALL TIME BUSINESS LTD's GTBank corporate account (3006003043)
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
            vaStatus: 'PENDING_SQUAD_ACTIVATION',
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
    const formattedDob = normalizeSquadDob(
        dob || process.env.MERCHANT_DOB || '01/01/1990'
    );

    const payload = {
        customer_identifier: String(orderRef || `BLSG-ORD-${Date.now()}`).trim(),
        business_name: `BLSG ${String(serviceType || 'GATEWAY_CHECKOUT').trim().toUpperCase()}`,
        mobile_num: normalizePhoneNumber(mobileNum) || '08022552528',
        email: String(email || 'checkout@alltimebusiness.com.ng').trim(),
        bvn: String(bvn || process.env.MERCHANT_BVN || '22169799230').trim(),
        dob: formattedDob,
        gender: String(gender || '1').trim(),
        address: String(address || 'Lagos, Nigeria').trim(),
        beneficiary_account: CORPORATE_BENEFICIARY_ACCOUNT
    };

    const dynRes = await axios.post(
        `${SQUAD_BASE_URL}/virtual-account/business`,
        payload,
        {
            headers: {
                Authorization: `Bearer ${SQUAD_SECRET_KEY}`,
                'Content-Type': 'application/json'
            },
            timeout: 12000
        }
    );

    return dynRes.data || {};
}

// =========================================================================
// 🔌 CLUBKONNECT CATALOG, TOKEN & ONE-FIT-FOR-ALL EPIN FULFILLMENT
// =========================================================================

const FALLBACK_CABLE_BOUQUETS = {
    dstv: [
        { code: 'dstv-padi', name: 'DStv Padi', amount: 4400 },
        { code: 'dstv-yanga', name: 'DStv Yanga', amount: 6000 },
        { code: 'dstv-confam', name: 'DStv Confam', amount: 11000 },
        { code: 'dstv79', name: 'DStv Compact', amount: 19000 },
        { code: 'dstv7', name: 'DStv Compact Plus', amount: 30000 },
        { code: 'dstv3', name: 'DStv Premium', amount: 44500 }
    ],
    gotv: [
        { code: 'gotv-smallie', name: 'GOtv Smallie', amount: 1900 },
        { code: 'gotv-jinja', name: 'GOtv Jinja', amount: 3900 },
        { code: 'gotv-jolli', name: 'GOtv Jolli', amount: 5800 },
        { code: 'gotv-max', name: 'GOtv Max', amount: 8500 },
        { code: 'gotv-supa', name: 'GOtv Supa', amount: 11400 },
        { code: 'gotv-supa-plus', name: 'GOtv Supa Plus', amount: 16800 }
    ],
    startimes: [
        { code: 'nova', name: 'StarTimes Nova', amount: 2100 },
        { code: 'basic', name: 'StarTimes Basic', amount: 4000 },
        { code: 'smart', name: 'StarTimes Smart', amount: 5100 },
        { code: 'classic', name: 'StarTimes Classic', amount: 6000 },
        { code: 'super', name: 'StarTimes Super', amount: 9800 }
    ],
    showmax: [
        { code: 'showmax-mobile', name: 'Showmax Entertainment Mobile', amount: 1600 },
        { code: 'showmax-full', name: 'Showmax Entertainment', amount: 3500 },
        { code: 'showmax-pro-mobile', name: 'Showmax Premier League Mobile', amount: 3200 }
    ]
};

async function fetchClubKonnectCableCatalog(provider) {
    const normalizedProvider = String(provider || 'dstv').trim().toLowerCase();

    if (CLUBKONNECT_USER_ID) {
        const url = `https://www.nellobytesystems.com/APICableTVPackagesV2.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`;
        const response = await axios.get(url, { timeout: 10000 });
        const raw = response.data || {};
        const tvGroup = raw.TV_ID || raw;

        if (tvGroup && typeof tvGroup === 'object') {
            const candidateKeys = Object.keys(tvGroup).filter((k) =>
                k.toLowerCase().includes(normalizedProvider)
            );
            const groupsToSearch = candidateKeys.length > 0
                ? candidateKeys.flatMap((k) => tvGroup[k] || [])
                : Object.values(tvGroup).flat();

            const products = groupsToSearch.flatMap((entry) =>
                Array.isArray(entry?.PRODUCT) ? entry.PRODUCT : [entry]
            );

            const parsed = products
                .map((item) => {
                    const code = String(item?.PACKAGE_ID || item?.PRODUCT_CODE || item?.code || '').trim();
                    const rawName = String(item?.PACKAGE_NAME || item?.PRODUCT_NAME || item?.name || code).trim();
                    const amount = parseFloat(item?.PACKAGE_AMOUNT || item?.PRODUCT_AMOUNT || item?.amount || 0);
                    return {
                        code,
                        name: stripPriceTagLabel(rawName),
                        rawName,
                        amount: isNaN(amount) ? 0 : amount
                    };
                })
                .filter((p) => p.code && p.name);

            if (parsed.length > 0) {
                return { packages: parsed, source: 'clubkonnect_live' };
            }
        }
    }

    const fallbackList = (FALLBACK_CABLE_BOUQUETS[normalizedProvider] || FALLBACK_CABLE_BOUQUETS.dstv).map((item) => ({
        code: item.code,
        name: stripPriceTagLabel(item.name),
        rawName: item.name,
        amount: item.amount
    }));

    return {
        packages: fallbackList,
        source: CLUBKONNECT_USER_ID ? 'clubkonnect_fallback' : 'sandbox_fallback'
    };
}

function extractEpinToken(ckResp) {
    if (!ckResp) return null;
    if (typeof ckResp === 'string') {
        const match = ckResp.match(/(?:PIN|TOKEN|E-?PIN)[:\s-]*([A-Z0-9-]{8,30})/i);
        return match ? match[1] : ckResp.trim();
    }
    return (
        ckResp.epin ||
        ckResp.pin ||
        ckResp.token ||
        ckResp.TXN_PIN ||
        ckResp.orderid ||
        ckResp.requestid ||
        null
    );
}

async function fulfillEpinOrder({
    merchantPhone,
    board = 'JAMB',
    pkg = 'utme-no-mock',
    packageCode = '',
    profileCode = '',
    profileId = '',
    recipientPhone,
    candidatePhone = '',
    email = '',
    amount,
    txRef,
    reference = '',
    debitWallet = false
}) {
    const resolvedRef = String(txRef || reference || `BLSG-EDU-${Date.now()}`).trim();
    const cleanRecipientPhone = normalizePhoneNumber(
        recipientPhone || candidatePhone || merchantPhone
    );
    const chargeAmount = parseFloat(String(amount || '').replace(/[^\d.]/g, ''));

    const upperBoard = normalizeBoardName(board);
    const normalizedPkg = normalizeEpinPackageCode(
        pkg || packageCode || upperBoard.toLowerCase(),
        upperBoard
    );
    const cleanProfileCode = String(profileCode || profileId || '').replace(/\D/g, '').trim();
    const cleanEmail = String(email || '').trim();

    if (!cleanRecipientPhone || isNaN(chargeAmount) || chargeAmount <= 0) {
        return {
            ok: false,
            status: 400,
            message: 'Recipient phone and positive amount are required.'
        };
    }

    if (upperBoard === 'JAMB' && cleanProfileCode && !/^\d{10}$/.test(cleanProfileCode)) {
        return {
            ok: false,
            status: 400,
            message: 'JAMB Profile Code must be a valid 10-digit code.'
        };
    }

    const found = resolveMerchantForDebit(merchantPhone);
    if (!found.account || !found.key) {
        return {
            ok: false,
            status: 404,
            message: 'Merchant wallet not found.'
        };
    }

    merchantAccounts = loadAccounts();
    const activeAccount = merchantAccounts[found.key] || found.account;
    const vaCharge = debitWallet ? calculatePrescribedVaCharge(chargeAmount) : 0;
    const totalDebit = Math.round((chargeAmount + vaCharge) * 100) / 100;
    let currentBalance = Number(activeAccount.balance || 0);
    if (debitWallet && currentBalance < totalDebit) {
        return {
            ok: false,
            status: 400,
            message: `Insufficient gateway wallet balance (Available: ₦${currentBalance.toFixed(2)}, Required: ₦${totalDebit.toFixed(2)} including ₦${vaCharge.toFixed(2)} gateway charge).`
        };
    }

    let epinValue = null;
    let providerResponse = null;

    try {
        if (hasLiveClubKonnectCredentials()) {
            const endpoint = upperBoard === 'JAMB' ? 'APIJAMBV1.asp' : 'APIEPINV1.asp';
            const params = new URLSearchParams({
                UserID: CLUBKONNECT_USER_ID,
                APIKey: CLUBKONNECT_API_KEY,
                ExamType: normalizedPkg,
                ...(upperBoard === 'JAMB' && cleanProfileCode ? { ProfileID: cleanProfileCode } : {}),
                PhoneNo: cleanRecipientPhone,
                RequestID: resolvedRef
            });

            const ckResp = await axios.get(
                `https://www.nellobytesystems.com/${endpoint}?${params.toString()}`,
                { timeout: 20000 }
            );
            providerResponse = ckResp.data;
            console.log(`🎓 ClubKonnect [${endpoint}] response [${resolvedRef}]:`, JSON.stringify(providerResponse));

            if (isClubKonnectFailureResponse(providerResponse)) {
                return {
                    ok: false,
                    status: 502,
                    message: 'ClubKonnect rejected the e-PIN request.',
                    providerResponse
                };
            }

            epinValue = extractEpinToken(providerResponse);
        } else {
            epinValue = `SOV-${Math.floor(100000000000 + Math.random() * 900000000000)}`;
        }
    } catch (apiErr) {
        console.error(`❌ ClubKonnect e-PIN Dispatch Error [${resolvedRef}]:`, apiErr.message);
        return {
            ok: false,
            status: 502,
            message: 'Unable to reach ClubKonnect e-PIN service right now.'
        };
    }

    if (debitWallet) {
        currentBalance = Math.round((currentBalance - totalDebit) * 100) / 100;
        activeAccount.balance = currentBalance;
    }

    const txStatus = epinValue ? 'SUCCESS' : 'PROCESSING';
    const ledgerPin = epinValue || 'PENDING_PROVIDER_PIN';

    appendMerchantTransaction(activeAccount, {
        type: debitWallet ? 'DEBIT' : 'CREDIT_VEND',
        service: `EPIN_${upperBoard}_${normalizedPkg.toUpperCase()}`,
        target: cleanRecipientPhone,
        profileCode: cleanProfileCode || null,
        amount: debitWallet ? totalDebit : chargeAmount,
        principalAmount: chargeAmount,
        gatewayCharge: vaCharge,
        newBalance: activeAccount.balance,
        epin: ledgerPin,
        reference: resolvedRef,
        status: txStatus
    });

    merchantAccounts[found.key] = activeAccount;
    saveAccounts(merchantAccounts);

    recordAuditTransaction(resolvedRef, {
        type: 'EDUCATION_EPIN',
        service: `EPIN_${upperBoard}_${normalizedPkg.toUpperCase()}`,
        merchantPhone: activeAccount.phone || found.key,
        board: upperBoard,
        packageCode: normalizedPkg,
        profileCode: cleanProfileCode || null,
        recipientPhone: cleanRecipientPhone,
        amount: debitWallet ? totalDebit : chargeAmount,
        principalAmount: chargeAmount,
        gatewayCharge: vaCharge,
        epin: epinValue || null,
        providerResponse,
        status: txStatus
    });

    if (epinValue) {
        await dispatchTermiiSms(
            cleanRecipientPhone,
            `@BL SOVEREIGN GATEWAY: Your ${upperBoard} e-PIN is ${epinValue}. Ref: ${resolvedRef}`
        );

        if (cleanEmail) {
            await dispatchEmail(
                cleanEmail,
                `Your ${upperBoard} e-PIN Receipt — @BL SOVEREIGN GATEWAY`,
                `<p><strong>Service:</strong> ${upperBoard} (${normalizedPkg})</p>
                 ${cleanProfileCode ? `<p><strong>Profile Code:</strong> ${cleanProfileCode}</p>` : ''}
                 <p><strong>e-PIN:</strong> <strong>${epinValue}</strong></p>
                 <p><strong>Phone:</strong> ${cleanRecipientPhone} | <strong>Ref:</strong> ${resolvedRef}</p>`
            );
        }
    }

    return {
        ok: true,
        status: 200,
        orderRef: resolvedRef,
        epin: epinValue,
        newBalance: activeAccount.balance,
        providerResponse
    };
}

// =========================================================================
// 🌐 PAGE ROUTES (DEDICATED MODULE RESOLUTION — NO UTILITY FALLBACK FOR BETTING)
// =========================================================================

app.get('/', serveModuleFile('index.html', 'index.html'));
app.get('/login', serveModuleFile('login.html', 'login.html'));
app.get('/register', serveModuleFile('register.html', 'register.html'));
app.get('/dashboard', serveModuleFile('dashboard.html', 'dashboard.html'));
app.get('/vtu-support', serveModuleFile('vtu-support.html', 'vtu-support.html'));
app.get('/bill-payments', serveModuleFile('bill-payments.html', 'bill-payments.html'));
app.get('/education-support', serveModuleFile('education-support.html', 'education-support.html'));
app.get('/credit-support', serveModuleFile('credit-support.html', 'dashboard.html'));

app.get('/betting-topup', (req, res) => {
    const candidates = [
        path.join(__dirname, 'public', 'betting-topup.html'),
        path.join(__dirname, 'betting-topup.html')
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) return res.sendFile(found);
    return res.status(404).send('betting-topup.html not found in public/ or project root.');
});

app.get('/:page', (req, res, next) => {
    const slug = String(req.params.page || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!slug || slug === 'api') return next();
    const candidates = [
        path.join(__dirname, 'public', `${slug}.html`),
        path.join(__dirname, `${slug}.html`)
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (found) return res.sendFile(found);
    return next();
});

// =========================================================================
// 🏦 BANKS, BETTING PROVIDERS, ONBOARDING, AUTH & WALLET ROUTES
// =========================================================================

app.get('/api/v1/banks', (req, res) => {
    res.status(200).json({ status: 'success', banks: NIGERIAN_BANKS });
});

app.get('/api/v1/betting/providers', (req, res) => {
    res.status(200).json({ status: 'success', data: BETTING_BOOKMAKERS, providers: BETTING_BOOKMAKERS });
});

app.post('/api/v1/auth/signup', async (req, res) => {
    try {
        const body = req.body || {};
        const merchantName = String(body.merchantName || body.merchant_name || body.businessName || '').trim();
        const email = String(body.email || body.businessEmail || '').trim();
        const phone = normalizePhoneNumber(body.phone || body.mobileNum || body.customerIdentifier);
        const bvn = String(body.bvn || '').trim();
        const dob = String(body.dob || '').trim();
        const gender = String(body.gender || '1').trim();
        const password = String(body.password || '');
        const address = String(body.address || '').trim();
        const bankName = String(body.bankName || body.settlementBank || '').trim();
        const settlementAccount = String(body.settlementAccount || body.beneficiaryAccount || '').trim();

        if (!merchantName || !phone || !email) {
            return res.status(400).json({
                status: 'error',
                message: 'Business/Merchant Name, Phone Number, and Email are required.'
            });
        }

        const existingLookup = findMerchantAccountByIdentifier({
            phone,
            email,
            customerIdentifier: body.customerIdentifier
        });

        if (existingLookup.account) {
            return res.status(200).json({
                status: 'success',
                message: 'Merchant account already registered; session restored.',
                oneOffSignIn: true,
                requiresDedicatedVa: existingLookup.account.vaStatus !== 'ACTIVE',
                merchant: existingLookup.account
            });
        }

        const vaResult = await generateSquadVirtualAccount({
            merchantName,
            customerIdentifier: body.customerIdentifier || phone,
            middleName: body.middleName,
            email,
            phone,
            bvn,
            dob,
            gender,
            address
        });

        const hashedPassword = password ? bcrypt.hashSync(password, 10) : '';
        const newMerchant = {
            id: `MCH-${Date.now()}`,
            merchantName,
            customerIdentifier: vaResult.customerIdentifier,
            email,
            phone,
            bvn,
            dob,
            gender,
            password: hashedPassword,
            address,
            bankName,
            settlementAccount,
            corporateBeneficiaryAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            virtualNuban: vaResult.nuban,
            virtualBank: vaResult.bank,
            virtualAccountName: vaResult.accountName,
            vaStatus: vaResult.vaStatus,
            balance: 0,
            transactions: [],
            createdAt: new Date().toISOString()
        };

        merchantAccounts = loadAccounts();
        merchantAccounts[phone] = newMerchant;
        saveAccounts(merchantAccounts);

        recordAuditTransaction(vaResult.customerIdentifier, {
            type: 'MERCHANT_ONBOARDING',
            service: 'MERCHANT_ONBOARDING',
            merchantPhone: phone,
            virtualNuban: vaResult.nuban,
            corporateBeneficiaryAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            vaStatus: vaResult.vaStatus,
            amount: 0
        });

        await dispatchEmail(
            email,
            'Welcome to @BL SOVEREIGN GATEWAY — ALL TIME BUSINESS LTD',
            `<p>Hello <strong>${merchantName}</strong>,</p>
             <p>Your merchant profile has been onboarded on <strong>@BL SOVEREIGN GATEWAY</strong> (ALL TIME BUSINESS LTD, RC: 950444).</p>
             <p><strong>Customer Identifier:</strong> ${vaResult.customerIdentifier}<br/>
             <strong>Virtual NUBAN:</strong> ${vaResult.nuban} (${vaResult.bank})</p>`
        );

        return res.status(201).json({
            status: 'success',
            message: 'Merchant onboarded successfully.',
            oneOffSignIn: true,
            requiresDedicatedVa: vaResult.vaStatus !== 'ACTIVE',
            merchant: newMerchant
        });
    } catch (err) {
        console.error('❌ Signup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Failed to complete merchant onboarding.' });
    }
});

function handleMerchantLogin(req, res) {
    const body = req.body || {};
    const identifier = String(
        body.identifier || body.phone || body.email || body.customerIdentifier || body.virtualNuban || ''
    ).trim();
    const password = String(body.password || '');
    const isOneOffRequest = Boolean(body.oneOffSignIn || body.postOnboarding || body.autoResume);

    const found = findMerchantAccountByIdentifier({
        phone: identifier,
        email: identifier,
        customerIdentifier: identifier,
        virtualNuban: identifier
    });

    if (!found.account) {
        return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
    }

    if (found.account.password && password) {
        const isHash = found.account.password.startsWith('$2');
        const valid = isHash
            ? bcrypt.compareSync(password, found.account.password)
            : found.account.password === password;
        if (!valid) {
            return res.status(401).json({ status: 'error', message: 'Invalid password.' });
        }
    } else if (found.account.password && !password && !isOneOffRequest) {
        return res.status(401).json({ status: 'error', message: 'Account password is required.' });
    }

    return res.status(200).json({
        status: 'success',
        oneOffSignIn: true,
        merchant: found.account
    });
}

app.post('/api/v1/auth/login', handleMerchantLogin);
app.post('/api/v1/auth/signin', handleMerchantLogin);

app.get('/api/v1/merchant/balance/:phone', (req, res) => {
    const lookupValue = String(req.params.phone || '').trim();
    const found = findMerchantAccountByIdentifier({
        phone: lookupValue,
        email: lookupValue,
        customerIdentifier: lookupValue,
        virtualNuban: lookupValue
    });
    if (!found.account) {
        return res.status(404).json({ status: 'error', message: 'Merchant not found.' });
    }
    return res.status(200).json({
        status: 'success',
        balance: Number(found.account.balance || 0),
        virtualNuban: found.account.virtualNuban,
        virtualBank: found.account.virtualBank,
        vaStatus: found.account.vaStatus,
        merchant: found.account
    });
});

app.post('/api/v1/wallet/credit', (req, res) => {
    const rawIdentifier = String(req.body?.phone || req.body?.identifier || req.body?.virtualNuban || '').trim();
    const cleanPhone = normalizePhoneNumber(rawIdentifier);
    const amount = parseFloat(req.body?.amount || 0);
    if (!rawIdentifier || isNaN(amount) || amount <= 0) {
        return res.status(400).json({ status: 'error', message: 'Valid phone/account and positive amount are required.' });
    }

    let found = findMerchantAccountByIdentifier({
        phone: cleanPhone || rawIdentifier,
        customerIdentifier: rawIdentifier,
        virtualNuban: rawIdentifier
    });
    if (!found.account || !found.key) {
        const seeded = getOrCreateMasterAccount(
            rawIdentifier || `ATBL_${cleanPhone || '08022552528'}`,
            MASTER_SQUAD_NUBAN
        );
        found = seeded;
    }

    merchantAccounts = loadAccounts();
    const activeAccount = merchantAccounts[found.key] || found.account;
    activeAccount.balance = Math.round((Number(activeAccount.balance || 0) + amount) * 100) / 100;
    const txRef = req.body?.reference || `BLSG-TOPUP-${Date.now()}`;
    appendMerchantTransaction(activeAccount, {
        type: 'CREDIT',
        service: 'WALLET_TOPUP',
        channel: 'WALLET_TOPUP',
        amount,
        principalAmount: amount,
        gatewayCharge: 0,
        newBalance: activeAccount.balance,
        reference: txRef,
        status: 'SUCCESS'
    });
    merchantAccounts[found.key] = activeAccount;
    saveAccounts(merchantAccounts);
    recordAuditTransaction(txRef, {
        type: 'CREDIT',
        service: 'WALLET_TOPUP',
        channel: 'WALLET_TOPUP',
        merchantPhone: activeAccount.phone || cleanPhone || found.key,
        amount,
        principalAmount: amount,
        gatewayCharge: 0,
        credited: true,
        status: 'PAID'
    });

    return res.status(200).json({
        status: 'success',
        balance: activeAccount.balance,
        merchant: activeAccount
    });
});

// =========================================================================
// 💳 SAIL CREDIT WORKING CAPITAL ROUTES (MAX FACILITY: ₦100,000)
// =========================================================================

function evaluateSailCreditTerms(rawAmount, merchantPhone = '', tenorDays = 20) {
    const requestedAmount = parseFloat(String(rawAmount ?? '').replace(/[^\d.]/g, ''));
    const validAmount = Number.isFinite(requestedAmount) ? requestedAmount : 0;
    const clampedPrincipal = Math.min(100000, Math.max(5000, Math.round(validAmount * 100) / 100));

    const upfrontInterest = Math.round(clampedPrincipal * 0.15 * 100) / 100;
    const upfrontInsurance = Math.round(clampedPrincipal * 0.01 * 100) / 100;
    const totalUpfrontFee = Math.round((upfrontInterest + upfrontInsurance) * 100) / 100;
    const netDisbursementIfDeducted = Math.round((clampedPrincipal - totalUpfrontFee) * 100) / 100;
    const dailyRepaymentTarget = Math.round(clampedPrincipal * 0.05 * 100) / 100;

    const cleanPhone = normalizePhoneNumber(merchantPhone);
    const accLookup = cleanPhone
        ? findMerchantAccountByIdentifier({ phone: cleanPhone, customerIdentifier: cleanPhone })
        : { account: null };
    const txCount = Array.isArray(accLookup.account?.transactions) ? accLookup.account.transactions.length : 0;
    const ledgerBalance = Number(accLookup.account?.balance || 0);

    return {
        minFacility: 5000,
        maxFacility: 100000,
        requestedAmount: validAmount,
        principalAmount: clampedPrincipal,
        upfrontInterestRate: 0.15,
        upfrontInterest,
        upfrontInsuranceRate: 0.01,
        upfrontInsurance,
        totalUpfrontFee,
        netDisbursementIfDeducted,
        dailyRepaymentRate: 0.05,
        dailyRepaymentTarget,
        tenorWorkingDays: Number(tenorDays) || 20,
        repaymentStartRule: 'Starts Day 2 Post-Disbursement',
        evaluationMode: 'Live Transaction Volume Auto-Evaluation Enabled',
        merchantLedgerBalance: ledgerBalance,
        merchantTransactionCount: txCount,
        eligible: validAmount >= 5000 && validAmount <= 100000
    };
}

function handleSailCreditQuote(req, res) {
    const src = { ...(req.query || {}), ...(req.body || {}) };
    const terms = evaluateSailCreditTerms(
        src.amount ?? src.facilityAmount ?? src.loanAmount ?? 50000,
        src.merchantPhone || src.phone || src.identifier || '',
        src.tenorWorkingDays || src.tenorDays || 20
    );
    return res.status(200).json({
        status: 'success',
        terms
    });
}

async function handleSailCreditApplication(req, res) {
    try {
        const body = req.body || {};
        const rawAmount = body.amount ?? body.facilityAmount ?? body.loanAmount ?? 50000;
        const amount = parseFloat(String(rawAmount).replace(/[^\d.]/g, ''));

        if (!Number.isFinite(amount) || amount < 5000 || amount > 100000) {
            return res.status(400).json({
                status: 'error',
                message: 'Facility amount must be between ₦5,000 and ₦100,000.'
            });
        }

        const rawIdentifier = String(
            body.merchantPhone || body.phone || body.identifier || body.customerIdentifier || body.email || ''
        ).trim();
        const cleanPhone = normalizePhoneNumber(rawIdentifier);

        let found = findMerchantAccountByIdentifier({
            phone: cleanPhone || rawIdentifier,
            email: rawIdentifier,
            customerIdentifier: rawIdentifier
        });

        if (!found.account || !found.key) {
            found = getOrCreateMasterAccount(
                rawIdentifier || `ATBL_${cleanPhone || '08022552528'}`,
                MASTER_SQUAD_NUBAN,
                body.merchantName || 'Tope Anthony Ogegbo'
            );
        }

        const terms = evaluateSailCreditTerms(amount, found.key, body.tenorWorkingDays || 20);
        const creditId = `SAIL-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const day2Start = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

        const creditRecord = {
            creditId,
            merchantPhone: found.account.phone || found.key,
            merchantName: found.account.merchantName || body.merchantName || 'Tope Anthony Ogegbo',
            principalAmount: terms.principalAmount,
            upfrontInterest: terms.upfrontInterest,
            upfrontInsurance: terms.upfrontInsurance,
            totalUpfrontFee: terms.totalUpfrontFee,
            dailyRepaymentTarget: terms.dailyRepaymentTarget,
            tenorWorkingDays: terms.tenorWorkingDays,
            repaymentStartsAt: day2Start,
            repaymentScheduleNote: '20 Working Days (Starts Day 2 Post-Disbursement)',
            outstandingPrincipal: terms.principalAmount,
            repaidAmount: 0,
            status: 'APPROVED_PENDING_DISBURSEMENT',
            createdAt: nowIso
        };

        const facilities = loadCreditFacilities();
        const merchantKey = found.account.phone || found.key;
        if (!Array.isArray(facilities[merchantKey])) {
            facilities[merchantKey] = [];
        }
        facilities[merchantKey].unshift(creditRecord);
        saveCreditFacilities(facilities);

        recordAuditTransaction(creditId, {
            type: 'SAIL_CREDIT_APPLICATION',
            service: 'SAIL_CREDIT',
            merchantPhone: merchantKey,
            amount: terms.principalAmount,
            principalAmount: terms.principalAmount,
            upfrontInterest: terms.upfrontInterest,
            upfrontInsurance: terms.upfrontInsurance,
            totalUpfrontFee: terms.totalUpfrontFee,
            dailyRepaymentTarget: terms.dailyRepaymentTarget,
            tenorWorkingDays: terms.tenorWorkingDays,
            status: 'APPROVED_PENDING_DISBURSEMENT'
        });

        return res.status(201).json({
            status: 'success',
            message: `SAIL Credit facility (${creditId}) for ₦${terms.principalAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} logged for evaluation & settlement.`,
            creditId,
            terms,
            facility: creditRecord
        });
    } catch (err) {
        console.error('❌ SAIL Credit Application Error:', err.message);
        return res.status(500).json({
            status: 'error',
            message: 'Unable to process SAIL Credit application right now.'
        });
    }
}

app.get('/api/v1/credit/quote', handleSailCreditQuote);
app.post('/api/v1/credit/quote', handleSailCreditQuote);

app.post('/api/v1/credit/apply', handleSailCreditApplication);
app.post('/api/v1/sail-credit/apply', handleSailCreditApplication);

app.get('/api/v1/credit/status/:identifier', (req, res) => {
    const rawId = String(req.params.identifier || '').trim();
    const cleanPhone = normalizePhoneNumber(rawId);
    const found = findMerchantAccountByIdentifier({
        phone: cleanPhone || rawId,
        email: rawId,
        customerIdentifier: rawId
    });
    const merchantKey = found.account?.phone || cleanPhone || rawId;
    const facilities = loadCreditFacilities();
    const list = facilities[merchantKey] || [];

    return res.status(200).json({
        status: 'success',
        merchantPhone: merchantKey,
        facilities: list,
        latest: list[0] || null
    });
});

// =========================================================================
// ⏱️ DYNAMIC 15-MIN NUBAN CHECKOUT, SQUAD WEBHOOKS & AUTO-EPIN RELEASE
// =========================================================================

app.post('/api/v1/checkout/dynamic-account', async (req, res) => {
    try {
        const body = req.body || {};
        const principalAmount = parseFloat(body.amount || 0);
        if (isNaN(principalAmount) || principalAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Valid checkout amount is required.' });
        }

        const orderRef = `BLSG-ORD-${Date.now()}`;
        const channel = String(body.channel || 'va');
        const gatewayCharge = calculatePrescribedVaCharge(principalAmount);
        const expectedAmount = calculateMerchantPayableAmount(principalAmount, channel);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

        const serviceType = String(body.serviceType || 'GATEWAY_CHECKOUT').trim();
        const board = normalizeBoardName(body.board || body.examType, serviceType);
        const packageCode = normalizeEpinPackageCode(
            body.packageCode || body.package || body.planCode,
            board
        );
        const parsedTarget = parseTargetInput(body.targetInput || '');
        const profileCode = String(body.profileCode || body.profileId || parsedTarget.profileCode || '').replace(/\D/g, '').trim();

        const merchantLookup = body.merchantPhone
            ? findMerchantAccountByIdentifier({ phone: body.merchantPhone })
            : { account: null };

        let virtualNuban = MASTER_SQUAD_NUBAN;
        let virtualBank = MASTER_SQUAD_BANK;
        let accountName = MASTER_SQUAD_ACCOUNT_NAME;

        try {
            const dynData = await createDynamicSquadCheckoutVA({
                orderRef,
                serviceType,
                mobileNum: body.phone || parsedTarget.phone || merchantLookup.account?.phone || '08022552528',
                email: body.email || merchantLookup.account?.email || 'checkout@alltimebusiness.com.ng',
                dob: body.dob || merchantLookup.account?.dob || process.env.MERCHANT_DOB,
                bvn: body.bvn || merchantLookup.account?.bvn || process.env.MERCHANT_BVN,
                gender: body.gender || merchantLookup.account?.gender || '1',
                address: body.address || merchantLookup.account?.address || 'Lagos, Nigeria'
            });

            const d = dynData?.data || {};
            if (dynData?.success && d.virtual_account_number) {
                virtualNuban = d.virtual_account_number;
                virtualBank = d.bank_name || virtualBank;
                accountName = d.account_name || accountName;
            }
        } catch (err) {
            console.warn(`⚠️ Dynamic checkout VA fallback [${orderRef}]:`, err.response?.data?.message || err.message);
        }

        pendingOrders = loadPendingOrders();
        pendingOrders[orderRef] = {
            orderRef,
            serviceType,
            board,
            packageCode,
            profileCode,
            merchantPhone: normalizePhoneNumber(body.merchantPhone || ''),
            networkCode: body.networkCode || '',
            planCode: body.planCode || '',
            targetInput: body.targetInput || parsedTarget.phone || '',
            email: body.email || '',
            principalAmount,
            gatewayCharge,
            expectedAmount,
            virtualNuban,
            virtualBank,
            accountName,
            expiresAt,
            status: 'PENDING',
            epinFulfilled: false,
            epin: null,
            createdAt: new Date().toISOString()
        };
        savePendingOrders(pendingOrders);

        return res.status(200).json({
            status: 'success',
            orderRef,
            checkout: {
                orderRef,
                serviceType,
                board,
                packageCode,
                profileCode: profileCode || null,
                targetInput: body.targetInput || parsedTarget.phone || '',
                principalAmount,
                gatewayCharge,
                expectedAmount,
                virtualNuban,
                virtualBank,
                accountName,
                expiresAt
            }
        });
    } catch (err) {
        console.error('❌ Dynamic Checkout Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to initialize 15-minute checkout account.' });
    }
});

app.get('/api/v1/checkout/status/:orderRef', (req, res) => {
    const orderRef = String(req.params.orderRef || '').trim();
    pendingOrders = loadPendingOrders();
    processedTxns = loadProcessedTxns();

    const order = pendingOrders[orderRef] || null;
    const audit = processedTxns[orderRef] || null;

    if (!order && !audit) {
        return res.status(404).json({ status: 'error', message: 'Order reference not found.' });
    }

    return res.status(200).json({
        status: 'success',
        orderRef,
        orderStatus: order?.status || audit?.status || 'PENDING',
        epinFulfilled: Boolean(order?.epinFulfilled || audit?.epin),
        epin: order?.epin || audit?.epin || null,
        principalAmount: order?.principalAmount ?? audit?.principalAmount ?? null,
        gatewayCharge: order?.gatewayCharge ?? audit?.gatewayCharge ?? null,
        expectedAmount: order?.expectedAmount ?? audit?.amount ?? null,
        order
    });
});

async function handleSquadWebhook(req, res) {
    const payload = req.body || {};
    console.log('📩 Squad Raw Webhook Payload:', JSON.stringify(payload));

    const data = (payload.data && typeof payload.data === 'object')
        ? { ...payload, ...payload.data }
        : payload;

    const event = String(
        data.Event || data.event || data.type || data.topic ||
        (data.transaction_indicator === 'C' ? 'virtual_account.credit' : '')
    ).toLowerCase();

    const ref = String(
        data.transaction_reference ||
        data.transaction_ref ||
        data.TransactionRef ||
        data.customer_identifier ||
        ''
    ).trim();

    const rawSettled = parseMoneyNumber(data.settled_amount ?? '');
    const rawPrincipal = parseMoneyNumber(data.principal_amount ?? data.amount ?? data.Amount ?? 0);
    const chosenRawStr = String(
        (!Number.isNaN(rawSettled) && rawSettled > 0)
            ? data.settled_amount
            : (data.principal_amount ?? data.amount ?? data.Amount ?? '0')
    ).trim();

    let paidAmount = parseFloat(chosenRawStr);
    if (isNaN(paidAmount) || paidAmount <= 0) {
        paidAmount = !isNaN(rawPrincipal) && rawPrincipal > 0 ? rawPrincipal : 0;
    } else if (!chosenRawStr.includes('.') && Number.isInteger(paidAmount) && paidAmount >= 10000) {
        paidAmount = paidAmount / 100;
    }

    const indicator = String(data.transaction_indicator || '').toUpperCase();
    const isDebit = indicator === 'D' || event.includes('debit') || event.includes('failed');

    pendingOrders = loadPendingOrders();
    processedTxns = loadProcessedTxns();

    let matchedOrderKey = ref && pendingOrders[ref] ? ref : null;
    if (!matchedOrderKey && !isDebit && paidAmount > 0) {
        matchedOrderKey = Object.keys(pendingOrders).find((k) => {
            const ord = pendingOrders[k];
            return ord &&
                ord.status === 'PENDING' &&
                Number(ord.expectedAmount) === Math.round(paidAmount);
        }) || null;
    }

    if (matchedOrderKey && pendingOrders[matchedOrderKey] && !isDebit) {
        pendingOrders[matchedOrderKey].status = 'PAID';
        pendingOrders[matchedOrderKey].paidAt = new Date().toISOString();
        savePendingOrders(pendingOrders);
    }

    const txnKey = matchedOrderKey || ref || `SQD-${Date.now()}`;
    let breakdown = {
        principalAmount: 0,
        squadFee: 0,
        settledAmount: 0,
        gatewayCharge: 0,
        merchantPrincipalCredited: 0
    };

    if (paidAmount > 0 && !isDebit && !processedTxns[txnKey]?.credited) {
        const ord = matchedOrderKey ? pendingOrders[matchedOrderKey] : null;
        const found = findMerchantAccountByIdentifier({
            phone: data.customer_phone || data.mobile_num || data.phone || ord?.merchantPhone,
            email: data.email || data.customer_email || ord?.email,
            customerIdentifier: data.customer_identifier,
            virtualNuban: data.virtual_account_number || data.account_number,
            allowMasterFallback: true
        });

        let targetKey = found.key;
        let targetAccount = found.account;

        if (!targetAccount) {
            const derivedPhone = normalizePhoneNumber(
                data.customer_phone ||
                data.mobile_num ||
                data.phone ||
                String(data.customer_identifier || '').replace(new RegExp(`^${SQUAD_VA_PREFIX}[_-]?`, 'i'), '') ||
                '08022552528'
            );

            merchantAccounts = loadAccounts();
            if (derivedPhone && merchantAccounts[derivedPhone]) {
                targetKey = derivedPhone;
                targetAccount = merchantAccounts[derivedPhone];
            } else {
                const seeded = getOrCreateMasterAccount(
                    data.customer_identifier || `${SQUAD_VA_PREFIX}_${derivedPhone || '08022552528'}`,
                    data.virtual_account_number || MASTER_SQUAD_NUBAN,
                    data.sender_name
                );
                targetKey = seeded.key;
                targetAccount = seeded.account;
                if (data.virtual_account_number && !targetAccount.virtualNuban) {
                    targetAccount.virtualNuban = String(data.virtual_account_number).trim();
                }
            }
        }

        const rawPrincipalNum = !Number.isNaN(rawPrincipal) && rawPrincipal > 0
            ? Math.round(rawPrincipal * 100) / 100
            : Math.round(paidAmount * 100) / 100;
        const principalVal = ord && Number(ord.principalAmount) > 0
            ? Math.round(Number(ord.principalAmount) * 100) / 100
            : rawPrincipalNum;

        const explicitFee = parseMoneyNumber(data.fee_charged ?? data.fee ?? '');
        const squadFeeVal = !Number.isNaN(explicitFee) && explicitFee >= 0
            ? Math.round(explicitFee * 100) / 100
            : Math.max(0, Math.round((rawPrincipalNum - paidAmount) * 100) / 100);

        const gatewayCharge = calculatePrescribedVaCharge(principalVal);
        const merchantPrincipalCredited = principalVal;

        breakdown = {
            principalAmount: principalVal,
            squadFee: squadFeeVal,
            settledAmount: Math.round(paidAmount * 100) / 100,
            gatewayCharge,
            merchantPrincipalCredited
        };

        console.log(
            `💰 VA Principal Intact [${txnKey}]: Principal=₦${breakdown.principalAmount.toFixed(2)} | ` +
            `SquadFee=₦${breakdown.squadFee.toFixed(2)} | Settled=₦${breakdown.settledAmount.toFixed(2)} | ` +
            `GatewayCharge=₦${breakdown.gatewayCharge.toFixed(2)} | Credited=₦${breakdown.merchantPrincipalCredited.toFixed(2)}`
        );

        merchantAccounts = loadAccounts();
        if (targetAccount && targetKey) {
            const activeAccount = merchantAccounts[targetKey] || targetAccount;
            activeAccount.balance = Math.round((Number(activeAccount.balance || 0) + merchantPrincipalCredited) * 100) / 100;
            appendMerchantTransaction(activeAccount, {
                type: 'CREDIT',
                service: 'SQUAD_WEBHOOK_DEPOSIT',
                channel: data.channel || 'virtual-account',
                amount: merchantPrincipalCredited,
                settledAmount: breakdown.settledAmount,
                principalAmount: breakdown.principalAmount,
                squadFee: breakdown.squadFee,
                feeCharged: breakdown.squadFee,
                gatewayCharge: breakdown.gatewayCharge,
                netCredited: breakdown.merchantPrincipalCredited,
                senderName: data.sender_name || null,
                virtualNuban: data.virtual_account_number || activeAccount.virtualNuban || MASTER_SQUAD_NUBAN,
                newBalance: activeAccount.balance,
                reference: txnKey,
                status: 'SUCCESS'
            });
            merchantAccounts[targetKey] = activeAccount;
            saveAccounts(merchantAccounts);
        }

        recordAuditTransaction(txnKey, {
            event: event || 'virtual_account.credit',
            type: 'CREDIT',
            service: 'SQUAD_WEBHOOK_DEPOSIT',
            channel: data.channel || 'virtual-account',
            amount: merchantPrincipalCredited,
            settledAmount: breakdown.settledAmount,
            principalAmount: breakdown.principalAmount,
            squadFee: breakdown.squadFee,
            feeCharged: breakdown.squadFee,
            gatewayCharge: breakdown.gatewayCharge,
            netCredited: breakdown.merchantPrincipalCredited,
            virtualNuban: data.virtual_account_number || targetAccount?.virtualNuban || MASTER_SQUAD_NUBAN,
            senderName: data.sender_name || null,
            credited: Boolean(targetAccount),
            creditedMerchant: targetAccount?.phone || targetKey || null,
            status: 'PAID'
        });

        const isEpinOrder = ord && /^epin/i.test(String(ord.serviceType || ''));
        const epinMerchantPhone = ord?.merchantPhone || targetAccount?.phone || targetKey;
        if (isEpinOrder && !ord.epinFulfilled && epinMerchantPhone) {
            const parsed = parseTargetInput(ord.targetInput);
            const vendResult = await fulfillEpinOrder({
                merchantPhone: epinMerchantPhone,
                board: ord.board,
                pkg: ord.packageCode,
                profileCode: ord.profileCode || parsed.profileCode,
                recipientPhone: parsed.phone,
                email: ord.email || data.email || data.customer_email || '',
                amount: principalVal,
                txRef: matchedOrderKey,
                debitWallet: false
            });

            pendingOrders = loadPendingOrders();
            if (pendingOrders[matchedOrderKey]) {
                pendingOrders[matchedOrderKey].epinFulfilled = vendResult.ok;
                pendingOrders[matchedOrderKey].epin = vendResult.epin || null;
                pendingOrders[matchedOrderKey].vendError = vendResult.ok ? null : vendResult.message;
                savePendingOrders(pendingOrders);
            }
        }
    }

    return res.status(200).json({
        status: 'received',
        reference: txnKey,
        ...breakdown
    });
}

app.post('/api/v1/webhook/squad', handleSquadWebhook);
app.post('/api/v1/webhooks/squad', handleSquadWebhook);

app.post('/api/v1/ledger/reconcile-squad', (req, res) => {
    try {
        const body = req.body || {};
        const entries = normalizeLedgerEntries(body);
        const targetPhone = normalizePhoneNumber(
            body.phone ||
            body.merchantPhone ||
            body.mobile_num ||
            body.customer_phone ||
            entries[0]?.phone ||
            entries[0]?.merchantPhone ||
            ''
        );

        let found = resolveMerchantForDebit(targetPhone);
        if (!found.account || !found.key) {
            found = getOrCreateMasterAccount(body.customer_identifier, body.virtual_account_number, body.sender_name);
        }

        if (entries.length === 0) {
            return res.status(400).json({
                status: 'error',
                message: 'No valid settlement transactions provided to reconcile.'
            });
        }

        processedTxns = loadProcessedTxns();
        merchantAccounts = loadAccounts();

        const currentAccount = merchantAccounts[found.key] || found.account;
        const resolvedMerchantPhone = normalizePhoneNumber(currentAccount.phone || found.key);

        let creditedTotal = 0;
        let creditedCount = 0;
        let skippedDuplicates = 0;
        const reconciledRefs = [];

        for (let i = 0; i < entries.length; i += 1) {
            const item = entries[i] || {};
            const ref = String(
                item.transaction_reference ||
                item.reference ||
                item.txRef ||
                item.orderRef ||
                ''
            ).trim();

            const rawSettled = parseMoneyNumber(
                item.settled_amount ?? item.settledAmount ?? item.amount
            );
            const rawPrincipal = parseMoneyNumber(
                item.principal_amount ?? item.principalAmount ?? rawSettled
            );
            const rawFee = parseMoneyNumber(
                item.fee_charged ?? item.feeCharged ?? item.fee ?? 0
            );

            const settled = !Number.isNaN(rawSettled) && rawSettled > 0
                ? Math.round(rawSettled * 100) / 100
                : (!Number.isNaN(rawPrincipal) && rawPrincipal > 0
                    ? Math.round(rawPrincipal * 100) / 100
                    : NaN);

            const principal = !Number.isNaN(rawPrincipal) && rawPrincipal > 0
                ? Math.round(rawPrincipal * 100) / 100
                : settled;

            const squadFee = !Number.isNaN(rawFee) && rawFee >= 0
                ? Math.round(rawFee * 100) / 100
                : Math.max(0, Math.round((principal - settled) * 100) / 100);

            const gatewayCharge = calculatePrescribedVaCharge(principal);
            const merchantPrincipalCredited = principal;

            if (!ref || Number.isNaN(settled) || settled <= 0) {
                continue;
            }

            if (processedTxns[ref]?.credited) {
                skippedDuplicates += 1;
                continue;
            }

            const senderName = String(
                item.sender_name ||
                item.senderName ||
                body.sender_name ||
                MASTER_SQUAD_ACCOUNT_NAME ||
                'ALL TIME BUSINESS LTD'
            ).trim();

            const virtualNuban = String(
                item.virtual_account_number ||
                item.virtualNuban ||
                currentAccount.virtualNuban ||
                MASTER_SQUAD_NUBAN
            ).trim();

            currentAccount.balance = Math.round((Number(currentAccount.balance || 0) + merchantPrincipalCredited) * 100) / 100;

            appendMerchantTransaction(currentAccount, {
                type: 'CREDIT',
                service: 'SQUAD_SETTLEMENT_SYNC',
                channel: 'SQUAD_VA',
                amount: merchantPrincipalCredited,
                settledAmount: settled,
                principalAmount: principal,
                squadFee,
                feeCharged: squadFee,
                gatewayCharge,
                netCredited: merchantPrincipalCredited,
                senderName,
                virtualNuban,
                newBalance: currentAccount.balance,
                reference: ref,
                status: 'SUCCESS'
            });

            recordAuditTransaction(ref, {
                event: 'virtual_account.credit',
                type: 'CREDIT',
                service: 'SQUAD_SETTLEMENT_SYNC',
                channel: 'SQUAD_VA',
                merchantPhone: resolvedMerchantPhone,
                amount: merchantPrincipalCredited,
                settledAmount: settled,
                principalAmount: principal,
                squadFee,
                feeCharged: squadFee,
                gatewayCharge,
                netCredited: merchantPrincipalCredited,
                virtualNuban,
                senderName,
                credited: true,
                creditedMerchant: resolvedMerchantPhone,
                status: 'PAID'
            });

            processedTxns = loadProcessedTxns();
            creditedTotal = Math.round((creditedTotal + merchantPrincipalCredited) * 100) / 100;
            creditedCount += 1;
            reconciledRefs.push(ref);
        }

        merchantAccounts[found.key] = currentAccount;
        saveAccounts(merchantAccounts);

        return res.status(200).json({
            status: 'success',
            merchantPhone: resolvedMerchantPhone,
            creditedCount,
            skippedDuplicates,
            creditedTotal,
            reconciledRefs,
            balance: currentAccount.balance
        });
    } catch (err) {
        console.error('❌ Squad Ledger Reconcile Error:', err.message);
        return res.status(500).json({
            status: 'error',
            message: 'Unable to reconcile Squad settlements.'
        });
    }
});

app.get('/api/v1/reconciliation/daily', (req, res) => {
    processedTxns = loadProcessedTxns();
    const list = Object.values(processedTxns).sort((a, b) =>
        String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
    );
    const totalPrincipal = list.reduce((sum, item) => sum + (Number(item.principalAmount ?? item.amount ?? 0) || 0), 0);
    const totalSettled = list.reduce((sum, item) => sum + (Number(item.settledAmount ?? item.amount ?? 0) || 0), 0);
    const totalSquadFees = list.reduce((sum, item) => sum + (Number(item.squadFee ?? item.feeCharged ?? 0) || 0), 0);
    const totalGatewayCharges = list.reduce((sum, item) => sum + (Number(item.gatewayCharge || 0) || 0), 0);

    res.status(200).json({
        status: 'success',
        count: list.length,
        totalPrincipal: Math.round(totalPrincipal * 100) / 100,
        totalSettled: Math.round(totalSettled * 100) / 100,
        totalSquadFees: Math.round(totalSquadFees * 100) / 100,
        totalGatewayCharges: Math.round(totalGatewayCharges * 100) / 100,
        transactions: list
    });
});

app.get('/api/v1/ajo/current-month', (req, res) => {
    res.status(200).json({
        status: 'success',
        ...getCurrentCalendarMonthDetails()
    });
});

// =========================================================================
// 🎓 CLUBKONNECT EDUCATION (JAMB / WAEC / NECO) ROUTES — ONE-FIT-FOR-ALL
// =========================================================================

app.get('/api/v1/epin/price', async (req, res) => {
    try {
        const rawBoard = String(req.query.examType || req.query.board || req.query.service || 'JAMB')
            .trim()
            .toUpperCase();
        const rawPkg = String(req.query.packageCode || req.query.package || req.query.code || '')
            .trim()
            .toLowerCase();

        const boardAliases = {
            'JAMB_UTME_NO_MOCK': { board: 'JAMB', pkg: 'utme-no-mock' },
            'JAMB_UTME_MOCK': { board: 'JAMB', pkg: 'utme-mock' },
            'JAMB_DE': { board: 'JAMB', pkg: 'de' },
            'WAECDIRECT': { board: 'WAEC', pkg: 'waecdirect' },
            'WAEC-REGISTRATION': { board: 'WAEC', pkg: 'waec-registration' },
            'NECO': { board: 'NECO', pkg: 'neco' }
        };

        const boardOverride = boardAliases[rawBoard];
        const examType = boardOverride
            ? boardOverride.board
            : normalizeBoardName(rawBoard);

        const normalizedCode = normalizeEpinPackageCode(
            rawPkg || (boardOverride ? boardOverride.pkg : rawBoard.toLowerCase()),
            examType
        );

        const gatewayMarkup = Math.max(0, Number(process.env.EPIN_MARKUP || 0) || 0);

        const fallbackMap = {
            'utme-no-mock': 7200,
            'utme-mock': 8700,
            'de': 5700,
            'waecdirect': 5340,
            'waec-registration': 27500,
            'neco': 1350,
            'jamb': 7200,
            'waec': 5340
        };

        const extractProducts = (payload) => {
            if (!payload) return [];
            if (Array.isArray(payload)) {
                return payload.flatMap((entry) =>
                    Array.isArray(entry?.PRODUCT) ? entry.PRODUCT : (Array.isArray(entry) ? extractProducts(entry) : [entry])
                );
            }
            if (typeof payload === 'object') {
                const prioritized = [
                    ...(Array.isArray(payload.JAMB_PRODUCT) ? payload.JAMB_PRODUCT : []),
                    ...(Array.isArray(payload.WAEC_PRODUCT) ? payload.WAEC_PRODUCT : []),
                    ...(Array.isArray(payload.NECO_PRODUCT) ? payload.NECO_PRODUCT : [])
                ];
                const sourceList = prioritized.length > 0 ? prioritized : Object.values(payload).flat();
                return extractProducts(sourceList);
            }
            return [];
        };

        if (CLUBKONNECT_USER_ID && (examType === 'JAMB' || examType === 'WAEC' || examType === 'NECO')) {
            try {
                const pkgEndpoint = examType === 'JAMB'
                    ? 'APIJAMBPackagesV2.asp'
                    : (examType === 'WAEC' ? 'APIWAECPackagesV2.asp' : 'APINECOPackagesV2.asp');
                const pkgUrl = `https://www.nellobytesystems.com/${pkgEndpoint}?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`;

                const response = await axios.get(pkgUrl, { timeout: 8000 });
                const productList = extractProducts(response.data);

                const matchedProduct =
                    productList.find((item) => {
                        const code = String(item?.PRODUCT_CODE || item?.PACKAGE_ID || item?.product_code || '').trim().toLowerCase();
                        return code === normalizedCode;
                    }) ||
                    productList.find((item) => {
                        const code = String(item?.PRODUCT_CODE || item?.PACKAGE_ID || item?.product_code || '').trim().toLowerCase();
                        const name = String(item?.PRODUCT_NAME || item?.PACKAGE_NAME || item?.product_name || '').trim().toLowerCase();
                        return normalizedCode && (code.includes(normalizedCode) || name.includes(normalizedCode));
                    });

                const providerCost = parseFloat(
                    matchedProduct?.PRODUCT_AMOUNT ??
                    matchedProduct?.PACKAGE_AMOUNT ??
                    matchedProduct?.PRODUCT_PRICE ??
                    matchedProduct?.amount ??
                    matchedProduct?.price ??
                    0
                );

                if (!isNaN(providerCost) && providerCost > 0) {
                    const sellingPrice = Math.ceil(providerCost + gatewayMarkup);
                    return res.status(200).json({
                        status: 'success',
                        examType,
                        packageCode: String(matchedProduct?.PRODUCT_CODE || matchedProduct?.PACKAGE_ID || normalizedCode).trim(),
                        productName: String(matchedProduct?.PRODUCT_NAME || matchedProduct?.PACKAGE_NAME || examType).trim(),
                        providerCost,
                        markup: gatewayMarkup,
                        livePrice: sellingPrice,
                        price: sellingPrice,
                        source: 'clubkonnect_live'
                    });
                }
            } catch (apiErr) {
                console.warn(`⚠️ ClubKonnect Package API Warning [${examType}/${normalizedCode}]:`, apiErr.message);
            }
        }

        const resolvedKey = fallbackMap[normalizedCode] ? normalizedCode : examType.toLowerCase();
        const basePrice = fallbackMap[resolvedKey] || 7200;
        const sellingPrice = Math.ceil(basePrice + gatewayMarkup);

        return res.status(200).json({
            status: 'success',
            examType,
            packageCode: resolvedKey,
            providerCost: basePrice,
            markup: gatewayMarkup,
            livePrice: sellingPrice,
            price: sellingPrice,
            source: 'fallback_schedule'
        });
    } catch (err) {
        console.error('❌ E-PIN Price Endpoint Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to retrieve e-PIN pricing.' });
    }
});

async function handleJambVerification(req, res) {
    try {
        const body = req.body || {};
        const rawPkg = String(body.examType || body.package || body.packageCode || 'utme-no-mock').trim();
        const examType = normalizeEpinPackageCode(rawPkg, 'JAMB');
        const profileId = String(body.profileId || body.profileCode || '').trim();

        if (!profileId) {
            return res.status(400).json({ status: 'error', message: 'JAMB Profile Code is required.' });
        }

        if (!hasLiveClubKonnectCredentials()) {
            return res.status(200).json({
                status: 'success',
                verified: true,
                customerName: 'SANDBOX CANDIDATE PROFILE',
                candidateName: 'SANDBOX CANDIDATE PROFILE',
                profileId,
                source: 'sandbox_fallback'
            });
        }

        const verifyUrl = `https://www.nellobytesystems.com/APIVerifyJAMBV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&ExamType=${encodeURIComponent(examType)}&ProfileID=${encodeURIComponent(profileId)}`;
        const response = await axios.get(verifyUrl, { timeout: 8000 });
        const data = response.data || {};
        const customerName = data.customer_name || data.Customer_Name || data.name || '';

        if (customerName && !String(customerName).toUpperCase().includes('INVALID')) {
            return res.status(200).json({
                status: 'success',
                verified: true,
                customerName,
                candidateName: customerName,
                profileId,
                raw: data
            });
        }

        return res.status(400).json({
            status: 'error',
            verified: false,
            message: data.status || 'Invalid JAMB Profile Code.'
        });
    } catch (err) {
        console.error('❌ JAMB Verification Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'JAMB verification service unavailable.' });
    }
}

app.post('/api/v1/education/verify-jamb', handleJambVerification);
app.post('/api/v1/epin/verify-jamb', handleJambVerification);

app.post('/api/v1/education/purchase', async (req, res) => {
    try {
        const body = req.body || {};
        const rawMerchantPhone = body.merchantPhone || body.senderPhone || body.accountPhone || '';
        const cleanRecipientPhone = normalizePhoneNumber(body.phone || body.candidatePhone || rawMerchantPhone);
        const chargeAmount = parseFloat(String(body.amount || '').replace(/[^\d.]/g, ''));
        const txRef = body.reference || `BLSG-EDU-${Date.now()}`;
        const upperBoard = normalizeBoardName(body.board || body.examType);
        const pkg = normalizeEpinPackageCode(body.package || body.packageCode || 'utme-no-mock', upperBoard);
        const profileCode = String(body.profileCode || body.profileId || '').trim();
        const email = String(body.email || '').trim();

        const result = await fulfillEpinOrder({
            merchantPhone: rawMerchantPhone,
            board: upperBoard,
            pkg,
            profileCode,
            recipientPhone: cleanRecipientPhone,
            email,
            amount: chargeAmount,
            txRef,
            debitWallet: true
        });

        if (!result.ok) {
            return res.status(result.status || 502).json({
                status: 'error',
                message: result.message,
                ...(result.providerResponse ? { providerResponse: result.providerResponse } : {})
            });
        }

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: result.orderRef,
            epin: result.epin,
            newBalance: result.newBalance
        });
    } catch (err) {
        console.error('❌ Education Purchase Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Unable to vend e-PIN right now.' });
    }
});

// =========================================================================
// 📞 CLUBKONNECT VTU (AIRTIME & DATA) ROUTE
// =========================================================================

app.post('/api/v1/vtu/purchase', async (req, res) => {
    try {
        const body = req.body || {};
        const rawMerchantPhone = body.merchantPhone || body.senderPhone || body.accountPhone || '';
        const cleanTarget = normalizePhoneNumber(body.targetInput || body.phone || body.mobileNumber);
        const chargeAmount = parseFloat(String(body.amount || '').replace(/[^\d.]/g, ''));
        const txRef = body.reference || `BLSG-VTU-${Date.now()}`;
        const isData = /data/i.test(String(body.serviceType || ''));
        const net = String(body.networkCode || body.network || '01').trim();
        const planCode = String(body.planCode || '1000').trim();

        if (!cleanTarget || isNaN(chargeAmount) || chargeAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Valid recipient phone and positive amount are required.' });
        }

        const found = resolveMerchantForDebit(rawMerchantPhone);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant wallet not found.' });
        }

        merchantAccounts = loadAccounts();
        const activeAccount = merchantAccounts[found.key] || found.account;
        const vaCharge = calculatePrescribedVaCharge(chargeAmount);
        const totalDebit = Math.round((chargeAmount + vaCharge) * 100) / 100;
        const currentBalance = Number(activeAccount.balance || 0);
        if (currentBalance < totalDebit) {
            return res.status(400).json({
                status: 'error',
                message: `Insufficient gateway wallet balance (Available: ₦${currentBalance.toFixed(2)}, Required: ₦${totalDebit.toFixed(2)} including ₦${vaCharge.toFixed(2)} gateway charge).`
            });
        }

        let ckResponseData = null;
        if (hasLiveClubKonnectCredentials()) {
            const endpoint = isData ? 'APIDataV1.asp' : 'APIAirtimeV1.asp';
            const params = new URLSearchParams({
                UserID: CLUBKONNECT_USER_ID,
                APIKey: CLUBKONNECT_API_KEY,
                MobileNetwork: net,
                ...(isData
                    ? { DataPlan: planCode, MobileNumber: cleanTarget, RequestID: txRef }
                    : { Amount: String(chargeAmount), MobileNumber: cleanTarget, RequestID: txRef })
            });
            const ckResp = await axios.get(`https://www.nellobytesystems.com/${endpoint}?${params.toString()}`, { timeout: 20000 });
            ckResponseData = ckResp.data;
            console.log(`📞 ClubKonnect [${endpoint}] response for ${cleanTarget}:`, JSON.stringify(ckResponseData));
            if (isClubKonnectFailureResponse(ckResponseData)) {
                return res.status(502).json({
                    status: 'error',
                    message: 'ClubKonnect rejected the VTU request.',
                    providerResponse: ckResponseData
                });
            }
        }

        activeAccount.balance = Math.round((currentBalance - totalDebit) * 100) / 100;
        appendMerchantTransaction(activeAccount, {
            type: 'DEBIT',
            service: isData ? `DATA_${net}` : `AIRTIME_${net}`,
            target: cleanTarget,
            planCode: isData ? planCode : null,
            amount: totalDebit,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            newBalance: activeAccount.balance,
            reference: txRef,
            status: 'SUCCESS'
        });
        merchantAccounts[found.key] = activeAccount;
        saveAccounts(merchantAccounts);
        recordAuditTransaction(txRef, {
            type: isData ? 'DATA_BUNDLE' : 'AIRTIME_TOPUP',
            service: isData ? `DATA_${net}` : `AIRTIME_${net}`,
            merchantPhone: activeAccount.phone || found.key,
            target: cleanTarget,
            amount: totalDebit,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            status: 'SUCCESS'
        });

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: txRef,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            totalDebited: totalDebit,
            newBalance: activeAccount.balance,
            providerResponse: ckResponseData
        });
    } catch (err) {
        console.error('❌ VTU Purchase Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Unable to dispatch VTU order right now.' });
    }
});

// =========================================================================
// 💡 CLUBKONNECT BILLS (CABLE TV, ELECTRICITY & SPORTS BETTING) ROUTES
// =========================================================================

app.get('/api/v1/bills/cable-packages', async (req, res) => {
    try {
        const provider = String(req.query.provider || 'dstv').trim().toLowerCase();
        let catalog;
        try {
            catalog = await fetchClubKonnectCableCatalog(provider);
        } catch (apiErr) {
            console.warn(`⚠️ ClubKonnect Cable TV Packages Warning [${provider}]:`, apiErr.message);
            const fallbackList = (FALLBACK_CABLE_BOUQUETS[provider] || FALLBACK_CABLE_BOUQUETS.dstv).map((item) => ({
                code: item.code,
                name: stripPriceTagLabel(item.name)
            }));
            return res.status(200).json({
                status: 'success',
                provider,
                packages: fallbackList,
                source: 'fallback_bouquets'
            });
        }

        const labelOnlyPackages = catalog.packages.map((p) => ({ code: p.code, name: p.name }));
        return res.status(200).json({ status: 'success', provider, packages: labelOnlyPackages, source: catalog.source });
    } catch (err) {
        console.error('❌ Cable Packages Endpoint Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to load cable packages.' });
    }
});

app.get('/api/v1/bills/cable-package-price', async (req, res) => {
    try {
        const provider = String(req.query.provider || 'dstv').trim().toLowerCase();
        const packageCode = String(req.query.packageCode || '').trim();

        if (!packageCode) {
            return res.status(400).json({ status: 'error', message: 'packageCode is required.' });
        }
        if (!CLUBKONNECT_USER_ID) {
            return res.status(503).json({ status: 'error', message: 'ClubKonnect UserID is not configured on server.' });
        }

        const url = `https://www.nellobytesystems.com/APICableTVPackagesV2.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`;
        const response = await axios.get(url, { timeout: 10000 });
        const raw = response.data || {};
        const tvGroup = raw.TV_ID || raw;
        let matchedPackage = null;

        if (tvGroup && typeof tvGroup === 'object') {
            const candidateKeys = Object.keys(tvGroup).filter((k) => k.toLowerCase().includes(provider));
            const groupsToSearch = candidateKeys.length > 0
                ? candidateKeys.flatMap((k) => tvGroup[k] || [])
                : Object.values(tvGroup).flat();
            const products = groupsToSearch.flatMap((entry) => (Array.isArray(entry?.PRODUCT) ? entry.PRODUCT : [entry]));

            matchedPackage = products.find((item) => {
                const code = String(item?.PACKAGE_ID || item?.PRODUCT_CODE || item?.code || '').trim().toLowerCase();
                return code === packageCode.toLowerCase();
            });
        }

        if (!matchedPackage) {
            return res.status(404).json({ status: 'error', message: 'Package not found in live ClubKonnect catalog.' });
        }

        const rawAmount = parseFloat(
            matchedPackage.PACKAGE_AMOUNT || matchedPackage.PRODUCT_AMOUNT || matchedPackage.amount || 0
        );
        if (isNaN(rawAmount) || rawAmount <= 0) {
            return res.status(422).json({ status: 'error', message: 'Live price unavailable for this bouquet.' });
        }

        return res.status(200).json({
            status: 'success',
            provider,
            packageCode: matchedPackage.PACKAGE_ID || packageCode,
            packageName: stripPriceTagLabel(matchedPackage.PACKAGE_NAME || packageCode),
            amount: rawAmount,
            source: 'clubkonnect_live'
        });
    } catch (err) {
        console.error('❌ Live Bouquet Price Handshake Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Unable to fetch live price from ClubKonnect right now.' });
    }
});

app.post('/api/v1/bills/verify', async (req, res) => {
    try {
        const body = req.body || {};
        const category = String(body.category || 'CABLE').toUpperCase();
        const rawProvider = String(body.providerCode || body.bettingCompany || body.cableTV || body.electricCompany || '').trim();
        const targetInput = String(body.targetInput || body.customerId || body.bettingId || body.smartCardNo || body.meterNo || '').trim();
        const meterType = String(body.meterType || '01').trim();

        if (!rawProvider || !targetInput) {
            return res.status(400).json({ status: 'error', message: 'Provider code and Customer/Smartcard/Meter number are required.' });
        }

        if (!hasLiveClubKonnectCredentials()) {
            return res.status(200).json({
                status: 'success',
                verified: true,
                customerName: 'SANDBOX VERIFIED CUSTOMER',
                targetInput,
                source: 'sandbox_fallback'
            });
        }

        let verifyUrl;
        if (category === 'ELECTRICITY') {
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyElectricityV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&ElectricCompany=${encodeURIComponent(rawProvider)}&MeterNo=${encodeURIComponent(targetInput)}&MeterType=${encodeURIComponent(meterType)}`;
        } else if (category === 'BETTING') {
            const bettingCode = normalizeBettingCompanyCode(rawProvider);
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyBettingV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&BettingCompany=${encodeURIComponent(bettingCode)}&CustomerID=${encodeURIComponent(targetInput)}`;
        } else {
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyCableTVV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&CableTV=${encodeURIComponent(rawProvider.toLowerCase())}&SmartCardNo=${encodeURIComponent(targetInput)}`;
        }

        const response = await axios.get(verifyUrl, { timeout: 8000 });
        const data = response.data || {};
        const customerName = String(data.customer_name || data.Customer_Name || data.name || '').trim();

        if (customerName && !customerName.toUpperCase().includes('INVALID')) {
            return res.status(200).json({ status: 'success', verified: true, customerName, targetInput, raw: data });
        }

        return res.status(400).json({ status: 'error', verified: false, message: customerName || 'Invalid Customer/Smartcard/Meter Number.' });
    } catch (err) {
        console.error('❌ Bill Verification Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Customer verification service unavailable.' });
    }
});

app.post('/api/v1/bills/purchase', async (req, res) => {
    try {
        const body = req.body || {};
        const rawMerchantPhone = body.merchantPhone || body.senderPhone || body.accountPhone || '';
        const customerId = String(body.customerId || body.targetInput || body.bettingId || body.smartCardNo || body.meterNo || '').trim();
        const cleanPhone = normalizePhoneNumber(body.phone || customerId);
        const chargeAmount = parseFloat(String(body.amount || '').replace(/[^\d.]/g, ''));
        const txRef = body.reference || `BLSG-BILL-${Date.now()}`;
        const cat = String(body.category || 'ELECTRICITY').toUpperCase();
        const rawProvider = String(body.providerCode || body.bettingCompany || body.cableTV || body.electricCompany || '').trim();
        const providerCode = cat === 'BETTING' ? normalizeBettingCompanyCode(rawProvider) : rawProvider;
        const packageCode = String(body.packageCode || body.meterType || '01').trim();

        if (!customerId || isNaN(chargeAmount) || chargeAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Customer/Betting ID and positive amount are required.' });
        }

        const found = resolveMerchantForDebit(rawMerchantPhone);
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant wallet not found.' });
        }

        merchantAccounts = loadAccounts();
        const activeAccount = merchantAccounts[found.key] || found.account;
        const vaCharge = calculatePrescribedVaCharge(chargeAmount);
        const totalDebit = Math.round((chargeAmount + vaCharge) * 100) / 100;
        const currentBalance = Number(activeAccount.balance || 0);
        if (currentBalance < totalDebit) {
            return res.status(400).json({
                status: 'error',
                message: `Insufficient gateway wallet balance (Available: ₦${currentBalance.toFixed(2)}, Required: ₦${totalDebit.toFixed(2)} including ₦${vaCharge.toFixed(2)} gateway charge).`
            });
        }

        let tokenOrRef = txRef;
        let ckResponseData = null;
        if (hasLiveClubKonnectCredentials()) {
            let endpoint = 'APIElectricityV1.asp';
            let params = new URLSearchParams({
                UserID: CLUBKONNECT_USER_ID,
                APIKey: CLUBKONNECT_API_KEY,
                ElectricCompany: providerCode,
                MeterType: packageCode,
                MeterNo: customerId,
                Amount: String(chargeAmount),
                PhoneNo: cleanPhone || '08022552528',
                RequestID: txRef
            });

            if (cat === 'CABLE') {
                endpoint = 'APICableTVV1.asp';
                params = new URLSearchParams({
                    UserID: CLUBKONNECT_USER_ID,
                    APIKey: CLUBKONNECT_API_KEY,
                    CableTV: providerCode.toLowerCase(),
                    Package: packageCode,
                    SmartCardNo: customerId,
                    PhoneNo: cleanPhone || '08022552528',
                    RequestID: txRef
                });
            } else if (cat === 'BETTING') {
                endpoint = 'APIBettingV1.asp';
                params = new URLSearchParams({
                    UserID: CLUBKONNECT_USER_ID,
                    APIKey: CLUBKONNECT_API_KEY,
                    BettingCompany: providerCode,
                    CustomerID: customerId,
                    Amount: String(chargeAmount),
                    RequestID: txRef
                });
            }

            const ckResp = await axios.get(`https://www.nellobytesystems.com/${endpoint}?${params.toString()}`, { timeout: 20000 });
            ckResponseData = ckResp.data;
            console.log(`💡 ClubKonnect [${endpoint}] response for ${customerId}:`, JSON.stringify(ckResponseData));

            if (isClubKonnectFailureResponse(ckResponseData)) {
                return res.status(502).json({
                    status: 'error',
                    message: 'ClubKonnect rejected the bill/betting request.',
                    providerResponse: ckResponseData
                });
            }

            tokenOrRef = ckResponseData?.token || ckResponseData?.Token || ckResponseData?.orderid || txRef;
        }

        activeAccount.balance = Math.round((currentBalance - totalDebit) * 100) / 100;
        appendMerchantTransaction(activeAccount, {
            type: 'DEBIT',
            service: `${cat}_${providerCode.toUpperCase()}`,
            target: customerId,
            amount: totalDebit,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            newBalance: activeAccount.balance,
            token: tokenOrRef,
            reference: txRef,
            status: 'SUCCESS'
        });
        merchantAccounts[found.key] = activeAccount;
        saveAccounts(merchantAccounts);
        recordAuditTransaction(txRef, {
            type: `BILL_${cat}`,
            service: `${cat}_${providerCode.toUpperCase()}`,
            merchantPhone: activeAccount.phone || found.key,
            target: customerId,
            amount: totalDebit,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            token: tokenOrRef,
            status: 'SUCCESS'
        });

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: txRef,
            token: tokenOrRef,
            principalAmount: chargeAmount,
            gatewayCharge: vaCharge,
            totalDebited: totalDebit,
            newBalance: activeAccount.balance,
            providerResponse: ckResponseData
        });
    } catch (err) {
        console.error('❌ Bill Purchase Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Unable to complete bill/betting dispatch.' });
    }
});

// =========================================================================
// 📡 BROADCAST, AUDIT, HANDSHAKE & DEBUG LEDGER HELPER ROUTES
// =========================================================================

app.get('/api/v1/clubkonnect/handshake', async (req, res) => {
    const result = await handshakeClubKonnect();
    return res.status(result.ok ? 200 : 502).json({
        status: result.ok ? 'success' : 'error',
        ...result
    });
});

app.get('/api/v1/broadcasts', (req, res) => {
    broadcastPosts = loadBroadcasts();
    res.status(200).json({ status: 'success', broadcasts: broadcastPosts });
});

app.post('/api/v1/broadcasts', (req, res) => {
    const title = String(req.body?.title || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!title || !message) {
        return res.status(400).json({ status: 'error', message: 'Title and message are required.' });
    }
    broadcastPosts = loadBroadcasts();
    const post = {
        id: `BCAST-${Date.now()}`,
        title,
        message,
        calendar: getCurrentCalendarMonthDetails(),
        createdAt: new Date().toISOString()
    };
    broadcastPosts.unshift(post);
    saveBroadcasts(broadcastPosts);
    return res.status(201).json({ status: 'success', broadcast: post });
});

app.get('/api/v1/audit/transactions', (req, res) => {
    processedTxns = loadProcessedTxns();
    res.status(200).json({
        status: 'success',
        masterAccount: {
            nuban: MASTER_SQUAD_NUBAN,
            bank: MASTER_SQUAD_BANK,
            accountName: MASTER_SQUAD_ACCOUNT_NAME,
            ussdCode: MASTER_SQUAD_USSD_MERCHANT_CODE,
            corporateBeneficiaryAccount: CORPORATE_BENEFICIARY_ACCOUNT,
            corporateBeneficiaryBank: CORPORATE_BENEFICIARY_BANK,
            accessBankSweepAccount: ACCESS_BANK_DESTINATION_ACCOUNT,
            subaccountCode: BL_SOVEREIGN_SUBACCOUNT_CODE
        },
        transactions: processedTxns
    });
});

app.get('/api/v1/debug/ledger', (req, res) => {
    const accounts = loadAccounts();
    const txns = loadProcessedTxns();
    const summary = Object.entries(accounts).map(([key, acc]) => ({
        key,
        phone: acc.phone,
        email: acc.email,
        customerIdentifier: acc.customerIdentifier,
        virtualNuban: acc.virtualNuban,
        corporateBeneficiaryAccount: acc.corporateBeneficiaryAccount || CORPORATE_BENEFICIARY_ACCOUNT,
        vaStatus: acc.vaStatus,
        balance: acc.balance
    }));
    res.status(200).json({
        status: 'success',
        storageDir: DATA_DIR,
        accountCount: summary.length,
        accounts: summary,
        recentTransactions: Object.values(txns).slice(-10)
    });
});

app.listen(PORT, () => {
    console.log(`🏛️ @BL SOVEREIGN GATEWAY SERVER RUNNING ON PORT ${PORT}`);
    console.log(`💾 Storage Directory: ${DATA_DIR}`);
    console.log(`🔗 Squad Base URL: ${SQUAD_BASE_URL} | Prefix: ${SQUAD_VA_PREFIX}`);
    console.log(`🏦 Master Decal NUBAN: ${MASTER_SQUAD_NUBAN} (${MASTER_SQUAD_BANK})`);
    console.log(`🏦 Corporate Beneficiary Account: ${CORPORATE_BENEFICIARY_ACCOUNT} (${CORPORATE_BENEFICIARY_BANK})`);
    handshakeClubKonnect().then((hs) => {
        console.log(`🔌 ClubKonnect [${hs.userId}] Handshake (${hs.mode}):`, hs.ok ? 'CONNECTED' : hs.message);
    });
});
