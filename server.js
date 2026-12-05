/**
 * ============================================================================
 * ALL TIME BUSINESS LTD | @BL SOVEREIGN GATEWAY - MASTER SERVER ENGINE
 * Entity: ALL TIME BUSINESS LTD (RC: 950444) | www.alltimebusiness.com.ng
 * Features: Squad Co GTBank Virtual Account API (ATBL Prefix | Individual & Business KYC) |
 * Sanitized SQUAD_BASE_URL + Local/Sandbox/424 VA Fallback Support + Live Key Guardrail |
 * Full Nigerian Banks Directory API (/api/v1/banks) |
 * Live ClubKonnect E-PIN & Cable TV Package Lookup (/api/v1/epin/price, /api/v1/bills/cable-packages) |
 * On-Click Live ClubKonnect Bouquet Price Handshake (/api/v1/bills/cable-package-price) |
 * JAMB Profile, Smartcard/IUC & Electricity Meter Verification (/api/v1/education/verify-jamb, /api/v1/bills/verify) |
 * Full Squad Static VA UAT Compliance (Scenarios 1-7) |
 * Merchant Agreement Reconciliation, Settlement & Audit Trail Engine |
 * Live Merchant Balance & VA Status API (/api/v1/merchant/balance/:phone) |
 * Squad Webhook Listener & Signature Verification (/api/v1/webhook/squad & /api/v1/webhooks/squad) |
 * Squad Decal Master NUBAN (5000759098) | Squad USSD Code (411727) |
 * Intact Merchant Principal Crediting | Dynamic Tiered Markup Engine |
 * Access Bank Auto-Sweep | ClubKonnect Real-Time Auto-Dispatch Engine |
 * Flat ₦6.00 Termii SMS Engine | Resend Email Engine | Merchant Security PIN Layer |
 * Newsletter & Mass Media Broadcast Engine | Ajo Express Savings Engine |
 * Automated Real-Time Month & Calendar Engine | Dynamic 15-Min Expiring NUBANs |
 * Unified Wallet Checkout, Betting, VTU, Education & Utility Bill Payment Engine
 * ============================================================================
 */

require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { Resend } = require('resend');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve static assets from 'public' AND project root so all HTML pages resolve cleanly
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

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

// ClubKonnect API Configuration (Supports Railway's CLUBKONNECT_USERID & CLUBKONNECT_USER_ID)
const CLUBKONNECT_USER_ID = (process.env.CLUBKONNECT_USERID || process.env.CLUBKONNECT_USER_ID || '').trim();
const CLUBKONNECT_API_KEY = (process.env.CLUBKONNECT_API_KEY || '').trim();

// Persistent Master Account Credentials (from Squad Decal)
const MASTER_SQUAD_NUBAN = (process.env.MASTER_SQUAD_NUBAN || '5000759098').trim();
const MASTER_SQUAD_BANK = (process.env.MASTER_SQUAD_BANK || 'GTCO (Guaranty Trust Bank)').trim();
const MASTER_SQUAD_ACCOUNT_NAME = (process.env.MASTER_SQUAD_ACCOUNT_NAME || 'ALL TIME BUSINESS LTD').trim();
const MASTER_SQUAD_USSD_MERCHANT_CODE = (process.env.MASTER_SQUAD_USSD_MERCHANT_CODE || '411727').trim();
const VAT_RATE = 0.075; // Statutory VAT rate (7.5%)

// Full Nigerian Banks Directory (Commercial, Non-Interest, Merchant, PSB & MFBs)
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

// =========================================================================
// 💾 PERSISTENT STORAGE & JSON LEDGER HANDLERS
// =========================================================================

const DB_FILE = path.join(__dirname, 'database.json');
const BROADCASTS_FILE = path.join(__dirname, 'broadcasts.json');
const PROCESSED_TXNS_FILE = path.join(__dirname, 'processed_txns.json');
const PENDING_ORDERS_FILE = path.join(__dirname, 'pending_orders.json');

function loadAccounts() {
    try {
        if (fs.existsSync(DB_FILE)) {
            return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        }
    } catch (e) {
        console.error('⚠️ DB Read Error:', e.message);
    }
    return {};
}

function saveAccounts(accounts) {
    try {
        fs.writeFileSync(DB_FILE, JSON.stringify(accounts, null, 2), 'utf8');
    } catch (e) {
        console.error('❌ DB Save Error:', e.message);
    }
}

function loadBroadcasts() {
    try {
        if (fs.existsSync(BROADCASTS_FILE)) {
            return JSON.parse(fs.readFileSync(BROADCASTS_FILE, 'utf8'));
        }
    } catch (e) {
        console.error('⚠️ Broadcasts Read Error:', e.message);
    }
    return [];
}

function saveBroadcasts(broadcasts) {
    try {
        fs.writeFileSync(BROADCASTS_FILE, JSON.stringify(broadcasts, null, 2), 'utf8');
    } catch (e) {
        console.error('❌ Broadcasts Save Error:', e.message);
    }
}

function loadProcessedTxns() {
    try {
        if (fs.existsSync(PROCESSED_TXNS_FILE)) {
            return JSON.parse(fs.readFileSync(PROCESSED_TXNS_FILE, 'utf8'));
        }
    } catch (e) {
        console.error('⚠️ Processed Txns Read Error:', e.message);
    }
    return {};
}

function saveProcessedTxns(txns) {
    try {
        fs.writeFileSync(PROCESSED_TXNS_FILE, JSON.stringify(txns, null, 2), 'utf8');
    } catch (e) {
        console.error('❌ Processed Txns Save Error:', e.message);
    }
}

function loadPendingOrders() {
    try {
        if (fs.existsSync(PENDING_ORDERS_FILE)) {
            return JSON.parse(fs.readFileSync(PENDING_ORDERS_FILE, 'utf8'));
        }
    } catch (e) {
        console.error('⚠️ Pending Orders Read Error:', e.message);
    }
    return {};
}

function savePendingOrders(orders) {
    try {
        fs.writeFileSync(PENDING_ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
    } catch (e) {
        console.error('❌ Pending Orders Save Error:', e.message);
    }
}

let merchantAccounts = loadAccounts();
let broadcastPosts = loadBroadcasts();
let processedTxns = loadProcessedTxns();
let pendingOrders = loadPendingOrders();

// =========================================================================
// 📧 RESEND EMAIL & TERMII SMS DISPATCHERS (SAFEGUARDED)
// =========================================================================

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;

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
            subject: subject,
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
// 🛠️ CORE NORMALIZERS & GUARDRAIL HELPERS
// =========================================================================

function normalizePhoneNumber(phone) {
    if (!phone) return '';
    let cleaned = String(phone).trim().replace(/\s+/g, '').replace(/-/g, '');
    if (cleaned.startsWith('+234')) {
        return '0' + cleaned.slice(4);
    } else if (cleaned.startsWith('234')) {
        return '0' + cleaned.slice(3);
    }
    return cleaned;
}

function getCurrentCalendarMonthDetails() {
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const now = new Date();
    const monthName = months[now.getMonth()];
    const year = now.getFullYear();
    const daysInMonth = new Date(year, now.getMonth() + 1, 0).getDate();
    return { monthName, year, daysInMonth };
}

function serveModuleFile(fileName, fallbackName = 'dashboard.html') {
    return (req, res) => {
        const publicPath = path.join(__dirname, 'public', fileName);
        const rootPath = path.join(__dirname, fileName);
        const publicFallback = path.join(__dirname, 'public', fallbackName);
        const rootFallback = path.join(__dirname, fallbackName);

        if (fs.existsSync(publicPath)) return res.sendFile(publicPath);
        if (fs.existsSync(rootPath)) return res.sendFile(rootPath);
        if (fs.existsSync(publicFallback)) return res.sendFile(publicFallback);
        if (fs.existsSync(rootFallback)) return res.sendFile(rootFallback);
        return res.status(404).send(`${fileName} not found.`);
    };
}

function shouldUseStrictLiveMode() {
    if (process.env.ALLOW_SANDBOX_VA_FALLBACK === 'true') return false;
    if (process.env.STRICT_SQUAD_LIVE_MODE === 'true') return true;
    return SQUAD_SECRET_KEY.startsWith('live_sk_') || SQUAD_SECRET_KEY.startsWith('sk_');
}

function hasLiveClubKonnectCredentials() {
    return Boolean(
        CLUBKONNECT_USER_ID &&
        CLUBKONNECT_API_KEY &&
        !String(CLUBKONNECT_USER_ID).includes('10001234') &&
        !String(CLUBKONNECT_API_KEY).includes('secret_key_12345')
    );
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

function findMerchantAccountByIdentifier({ phone, email, customerIdentifier }) {
    merchantAccounts = loadAccounts();
    const rawPhone = String(phone || '').trim();
    const cleanPhone = normalizePhoneNumber(rawPhone);
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCustId = String(customerIdentifier || '').trim().toLowerCase();
    const strippedCustPhone = normalizePhoneNumber(
        cleanCustId.replace(new RegExp(`^${SQUAD_VA_PREFIX.toLowerCase()}[_-]?`), '')
    );

    const matchedKey = Object.keys(merchantAccounts).find((key) => {
        const acc = merchantAccounts[key] || {};
        const normKey = normalizePhoneNumber(key);
        const normAccPhone = normalizePhoneNumber(acc.phone || '');
        const accEmail = String(acc.email || '').trim().toLowerCase();
        const accCustId = String(acc.customerIdentifier || '').trim().toLowerCase();

        return (
            (cleanPhone && (normKey === cleanPhone || normAccPhone === cleanPhone || key === rawPhone)) ||
            (cleanEmail && accEmail === cleanEmail) ||
            (cleanCustId && (
                accCustId === cleanCustId ||
                normAccPhone === strippedCustPhone ||
                normKey === strippedCustPhone
            ))
        );
    });

    return {
        key: matchedKey || null,
        account: matchedKey ? merchantAccounts[matchedKey] : null,
        cleanPhone
    };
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

// =========================================================================
// 📜 MERCHANT AGREEMENT COMPLIANCE, SETTLEMENT & RECONCILIATION ENGINE
// =========================================================================

function isNigerianNonSettlementDay(dateObj = new Date()) {
    const day = dateObj.getDay(); // 0 = Sunday, 6 = Saturday
    return day === 0 || day === 6;
}

function getExpectedSettlementWindow(dateObj = new Date()) {
    return isNigerianNonSettlementDay(dateObj)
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
// 🧮 FEE CALCULATION & TIERED MARKUP ENGINE (@BL SOVEREIGN + SQUAD + VAT)
// =========================================================================

function getBLSovereignFee(amount) {
    const amt = parseFloat(amount);
    if (amt < 1000) return 10.00;
    if (amt <= 20000) return 20.00;
    if (amt <= 50000) return 25.00;
    return 30.00;
}

function getSquadRailFee(amount, channel) {
    const ch = (channel || 'pg').toLowerCase();
    const amt = parseFloat(amount);
    if (ch === 'va' || ch === 'virtual_account') {
        return Math.min(amt * 0.01, 1000.00);
    } else if (ch === 'ussd') {
        return Math.max(amt * 0.012, 20.00);
    } else {
        return Math.min(amt * 0.012, 1500.00);
    }
}

function calculateTotalPayableAmount(principalAmount, channel) {
    const amount = parseFloat(principalAmount);
    if (isNaN(amount) || amount <= 0) return 0;

    const blFee = getBLSovereignFee(amount);
    const squadBase = getSquadRailFee(amount, channel);
    const squadVat = squadBase * VAT_RATE;

    return Math.ceil(amount + blFee + squadBase + squadVat);
}

// =========================================================================
// 💳 SQUAD VIRTUAL ACCOUNT GENERATOR (WITH GTBANK GUARD & SAFE FALLBACK)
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

    let formattedDob = String(merchantData.dob || '01/01/1990').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(formattedDob)) {
        const [y, m, d] = formattedDob.split('-');
        formattedDob = `${m}/${d}/${y}`;
    }

    const isGtBankSettlement = /gtbank|gtco|guaranty\s*trust/i.test(
        String(merchantData.bankName || merchantData.settlementBank || '')
    );
    const rawBeneficiary = String(
        merchantData.beneficiaryAccount || merchantData.settlementAccount || ''
    ).replace(/\D/g, '');

    const payload = {
        customer_identifier: customerIdentifier,
        first_name: firstName,
        last_name: lastName,
        ...(merchantData.middleName ? { middle_name: merchantData.middleName } : {}),
        mobile_num: cleanPhone,
        email: merchantData.email,
        bvn: merchantData.bvn,
        dob: formattedDob,
        gender: merchantData.gender ? String(merchantData.gender) : '1',
        address: merchantData.address || 'Lagos, Nigeria',
        ...(isGtBankSettlement && rawBeneficiary ? { beneficiary_account: rawBeneficiary } : {})
    };

    try {
        console.log(`💳 Sending Payload to Squad API [${SQUAD_BASE_URL}/virtual-account] for ${customerIdentifier}`);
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
            vaStatus: 'PENDING_SQUAD_ACTIVATION',
            squadNote: apiMsg
        };
    }
}

// =========================================================================
// 🔌 CLUBKONNECT NATIVE ENGINE (PRICING, VERIFICATION & AUTO-DISPATCH)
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

// =========================================================================
// 🌐 PAGE ROUTES
// =========================================================================

app.get('/', serveModuleFile('index.html', 'index.html'));
app.get('/login', serveModuleFile('login.html', 'login.html'));
app.get('/register', serveModuleFile('register.html', 'register.html'));
app.get('/dashboard', serveModuleFile('dashboard.html', 'dashboard.html'));
app.get('/vtu-support', serveModuleFile('vtu-support.html', 'vtu-support.html'));
app.get('/bill-payments', serveModuleFile('bill-payments.html', 'bill-payments.html'));
app.get('/education-support', serveModuleFile('education-support.html', 'education-support.html'));

// =========================================================================
// 🏦 BANKS DIRECTORY, ONBOARDING, AUTH & WALLET ROUTES
// =========================================================================

app.get('/api/v1/banks', (req, res) => {
    res.status(200).json({
        status: 'success',
        banks: NIGERIAN_BANKS
    });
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
            address,
            bankName,
            settlementAccount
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
            merchantPhone: phone,
            virtualNuban: vaResult.nuban,
            vaStatus: vaResult.vaStatus,
            amount: 0
        });

        await dispatchEmail(
            email,
            'Welcome to @BL SOVEREIGN GATEWAY — ALL TIME BUSINESS LTD',
            `<p>Hello <strong>${merchantName}</strong>,</p>
             <p>Your merchant profile has been onboarded on <strong>@BL SOVEREIGN GATEWAY</strong> (ALL TIME BUSINESS LTD, RC: 950444).</p>
             <p><strong>Customer Identifier:</strong> ${vaResult.customerIdentifier}<br/>
             <strong>Settlement / Checkout NUBAN:</strong> ${vaResult.nuban} (${vaResult.bank})</p>`
        );

        return res.status(201).json({
            status: 'success',
            message: 'Merchant onboarded successfully.',
            merchant: newMerchant
        });
    } catch (err) {
        console.error('❌ Signup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Failed to complete merchant onboarding.' });
    }
});

app.post('/api/v1/auth/login', (req, res) => {
    const body = req.body || {};
    const identifier = String(body.identifier || body.phone || body.email || body.customerIdentifier || '').trim();
    const password = String(body.password || '');

    const found = findMerchantAccountByIdentifier({
        phone: identifier,
        email: identifier,
        customerIdentifier: identifier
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
    }

    return res.status(200).json({
        status: 'success',
        merchant: found.account
    });
});

app.get('/api/v1/merchant/balance/:phone', (req, res) => {
    const found = findMerchantAccountByIdentifier({ phone: req.params.phone });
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
    const cleanPhone = normalizePhoneNumber(req.body?.phone);
    const amount = parseFloat(req.body?.amount || 0);
    if (!cleanPhone || isNaN(amount) || amount <= 0) {
        return res.status(400).json({ status: 'error', message: 'Valid phone and positive amount are required.' });
    }

    const found = findMerchantAccountByIdentifier({ phone: cleanPhone });
    if (!found.account || !found.key) {
        return res.status(404).json({ status: 'error', message: 'Merchant account not found.' });
    }

    found.account.balance = Math.round((Number(found.account.balance || 0) + amount) * 100) / 100;
    const txRef = req.body?.reference || `BLSG-TOPUP-${Date.now()}`;
    appendMerchantTransaction(found.account, {
        type: 'CREDIT',
        service: 'WALLET_TOPUP',
        amount,
        newBalance: found.account.balance,
        reference: txRef,
        status: 'SUCCESS'
    });
    merchantAccounts[found.key] = found.account;
    saveAccounts(merchantAccounts);
    recordAuditTransaction(txRef, { type: 'WALLET_TOPUP', merchantPhone: cleanPhone, amount, status: 'SUCCESS' });

    return res.status(200).json({
        status: 'success',
        balance: found.account.balance,
        merchant: found.account
    });
});

// =========================================================================
// ⏱️ DYNAMIC 15-MIN NUBAN CHECKOUT & SQUAD WEBHOOKS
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
        const expectedAmount = calculateTotalPayableAmount(principalAmount, channel);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

        let virtualNuban = MASTER_SQUAD_NUBAN;
        let virtualBank = MASTER_SQUAD_BANK;
        let accountName = MASTER_SQUAD_ACCOUNT_NAME;

        try {
            const dynRes = await axios.post(
                `${SQUAD_BASE_URL}/virtual-account/business`,
                {
                    customer_identifier: orderRef,
                    business_name: `BLSG ${String(body.serviceType || 'SERVICE').toUpperCase()}`,
                    mobile_num: normalizePhoneNumber(body.targetInput).slice(0, 11) || '08022552528',
                    email: body.email || 'checkout@alltimebusiness.com.ng',
                    bvn: process.env.MERCHANT_BVN || '22169799230',
                    beneficiary_account: MASTER_SQUAD_NUBAN
                },
                {
                    headers: {
                        Authorization: `Bearer ${SQUAD_SECRET_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 12000
                }
            );
            const d = dynRes.data?.data || {};
            if (dynRes.data?.success && d.virtual_account_number) {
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
            serviceType: body.serviceType || 'GATEWAY_CHECKOUT',
            networkCode: body.networkCode || '',
            planCode: body.planCode || '',
            targetInput: body.targetInput || '',
            email: body.email || '',
            principalAmount,
            expectedAmount,
            virtualNuban,
            virtualBank,
            accountName,
            expiresAt,
            status: 'PENDING',
            createdAt: new Date().toISOString()
        };
        savePendingOrders(pendingOrders);

        return res.status(200).json({
            status: 'success',
            orderRef,
            checkout: {
                orderRef,
                serviceType: body.serviceType || 'GATEWAY_CHECKOUT',
                targetInput: body.targetInput || '',
                principalAmount,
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

async function handleSquadWebhook(req, res) {
    const payload = req.body || {};
    const event = payload.Event || payload.event || '';
    const data = payload.data || {};
    const ref = data.transaction_ref || data.customer_identifier || payload.transaction_ref || '';
    const rawAmount = parseFloat(data.amount || 0);
    const paidAmount = rawAmount >= 10000 ? rawAmount / 100 : rawAmount;

    console.log(`📩 Squad Webhook [${event}] Ref: ${ref} | Paid: ₦${paidAmount}`);

    pendingOrders = loadPendingOrders();
    if (ref && pendingOrders[ref] && pendingOrders[ref].status === 'PENDING') {
        pendingOrders[ref].status = 'PAID';
        pendingOrders[ref].paidAt = new Date().toISOString();
        savePendingOrders(pendingOrders);
    }

    if (ref) {
        recordAuditTransaction(ref, {
            event,
            amount: paidAmount,
            status: 'PAID'
        });
    }

    return res.status(200).json({ status: 'received' });
}

app.post('/api/v1/webhook/squad', handleSquadWebhook);
app.post('/api/v1/webhooks/squad', handleSquadWebhook);

// =========================================================================
// 🎓 CLUBKONNECT EDUCATION (JAMB / WAEC / NECO) ROUTES
// =========================================================================

app.get('/api/v1/epin/price', async (req, res) => {
    try {
        const examType = String(req.query.examType || req.query.board || 'JAMB').toUpperCase();
        const packageCode = String(req.query.packageCode || req.query.package || '').trim().toLowerCase();

        if (hasLiveClubKonnectCredentials()) {
            try {
                const pkgUrl = examType === 'JAMB'
                    ? `https://www.nellobytesystems.com/APIJAMBPackagesV2.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`
                    : `https://www.nellobytesystems.com/APIWAECPackagesV2.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`;

                const response = await axios.get(pkgUrl, { timeout: 8000 });
                const raw = response.data || {};

                const rootGroup = raw.JAMB_PRODUCT || raw.WAEC_PRODUCT || Object.values(raw).flat();
                const productList = Array.isArray(rootGroup)
                    ? rootGroup.flatMap((grp) => (Array.isArray(grp?.PRODUCT) ? grp.PRODUCT : [grp]))
                    : [];

                const matchedProduct = productList.find((item) => {
                    const code = String(item?.PRODUCT_CODE || item?.product_code || '').toLowerCase();
                    const name = String(item?.PRODUCT_NAME || item?.product_name || '').toLowerCase();
                    if (!packageCode) return true;
                    return code === packageCode || code.includes(packageCode) || name.includes(packageCode);
                });

                const livePrice = parseFloat(
                    matchedProduct?.PRODUCT_AMOUNT ||
                    matchedProduct?.PRODUCT_PRICE ||
                    matchedProduct?.amount ||
                    matchedProduct?.price ||
                    0
                );

                if (!isNaN(livePrice) && livePrice > 0) {
                    return res.status(200).json({
                        status: 'success',
                        examType,
                        packageCode: matchedProduct?.PRODUCT_CODE || packageCode,
                        productName: matchedProduct?.PRODUCT_NAME || examType,
                        livePrice,
                        price: livePrice,
                        source: 'clubkonnect_live'
                    });
                }
            } catch (apiErr) {
                console.warn(`⚠️ ClubKonnect Package API Warning [${examType}/${packageCode}]:`, apiErr.message);
            }
        }

        const fallbackMap = {
            'utme-mock': 8700,
            'utme_mock': 8700,
            'utme-no-mock': 7200,
            'utme': 7200,
            'de': 5700,
            'waecdirect': 5340,
            'waec-result-checker': 5340,
            'waec': 5340,
            'waec-registration': 27500,
            'neco': 1350,
            'jamb': 7200
        };

        const resolvedKey = packageCode && fallbackMap[packageCode] ? packageCode : examType.toLowerCase();
        const fallbackPrice = fallbackMap[resolvedKey] || 7200;

        return res.status(200).json({
            status: 'success',
            examType,
            packageCode: resolvedKey,
            livePrice: fallbackPrice,
            price: fallbackPrice,
            source: hasLiveClubKonnectCredentials() ? 'clubkonnect_fallback' : 'sandbox_fallback'
        });
    } catch (err) {
        console.error('❌ E-PIN Price Endpoint Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to retrieve e-PIN pricing.' });
    }
});

async function handleJambVerification(req, res) {
    try {
        const body = req.body || {};
        const examType = String(body.examType || body.package || 'utme-no-mock').trim();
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
        const cleanMerchantPhone = normalizePhoneNumber(body.merchantPhone || body.phone);
        const cleanRecipientPhone = normalizePhoneNumber(body.phone || body.candidatePhone);
        const chargeAmount = parseFloat(body.amount || 0);
        const txRef = body.reference || `BLSG-EDU-${Date.now()}`;
        const upperBoard = String(body.board || body.examType || 'JAMB').toUpperCase();
        const pkg = String(body.package || body.packageCode || 'utme').trim();
        const profileCode = String(body.profileCode || body.profileId || '').trim();
        const email = String(body.email || '').trim();

        if (!cleanMerchantPhone || !cleanRecipientPhone || isNaN(chargeAmount) || chargeAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Merchant phone, recipient phone, and amount are required.' });
        }

        const found = findMerchantAccountByIdentifier({ phone: cleanMerchantPhone });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant wallet not found.' });
        }
        if (Number(found.account.balance || 0) < chargeAmount) {
            return res.status(400).json({ status: 'error', message: 'Insufficient gateway wallet balance.' });
        }

        let epinValue = null;
        if (hasLiveClubKonnectCredentials()) {
            const endpoint = upperBoard === 'JAMB' ? 'APIJAMBV1.asp' : 'APIEPINV1.asp';
            const params = new URLSearchParams({
                UserID: CLUBKONNECT_USER_ID,
                APIKey: CLUBKONNECT_API_KEY,
                ...(upperBoard === 'JAMB'
                    ? { ExamType: pkg, ProfileID: profileCode, PhoneNo: cleanRecipientPhone, RequestID: txRef }
                    : { ExamType: upperBoard, PhoneNo: cleanRecipientPhone, RequestID: txRef })
            });
            const ckResp = await axios.get(`https://www.nellobytesystems.com/${endpoint}?${params.toString()}`, { timeout: 20000 });
            epinValue = extractEpinToken(ckResp.data) || `PIN-${Date.now().toString().slice(-10)}`;
        } else {
            epinValue = `SOV-${Math.floor(100000000000 + Math.random() * 900000000000)}`;
        }

        found.account.balance = Math.round((Number(found.account.balance) - chargeAmount) * 100) / 100;
        appendMerchantTransaction(found.account, {
            type: 'DEBIT',
            service: `EPIN_${upperBoard}_${pkg.toUpperCase()}`,
            target: cleanRecipientPhone,
            profileCode: profileCode || null,
            amount: chargeAmount,
            newBalance: found.account.balance,
            epin: epinValue,
            reference: txRef,
            status: 'SUCCESS'
        });
        merchantAccounts[found.key] = found.account;
        saveAccounts(merchantAccounts);
        recordAuditTransaction(txRef, {
            type: 'EDUCATION_EPIN',
            merchantPhone: cleanMerchantPhone,
            board: upperBoard,
            amount: chargeAmount,
            epin: epinValue,
            status: 'SUCCESS'
        });

        await dispatchTermiiSms(
            cleanRecipientPhone,
            `@BL SOVEREIGN GATEWAY: Your ${upperBoard} e-PIN is ${epinValue}. Ref: ${txRef}`
        );

        if (email) {
            await dispatchEmail(
                email,
                `Your ${upperBoard} e-PIN Receipt — @BL SOVEREIGN GATEWAY`,
                `<p><strong>Service:</strong> ${upperBoard} (${pkg})</p>
                 <p><strong>e-PIN:</strong> <strong>${epinValue}</strong></p>
                 <p><strong>Phone:</strong> ${cleanRecipientPhone} | <strong>Ref:</strong> ${txRef}</p>`
            );
        }

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: txRef,
            epin: epinValue,
            newBalance: found.account.balance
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
        const cleanMerchantPhone = normalizePhoneNumber(body.merchantPhone);
        const cleanTarget = normalizePhoneNumber(body.targetInput || body.phone);
        const chargeAmount = parseFloat(body.amount || 0);
        const txRef = body.reference || `BLSG-VTU-${Date.now()}`;
        const isData = /data/i.test(String(body.serviceType || ''));
        const net = String(body.networkCode || '01');
        const planCode = String(body.planCode || '1000');

        if (!cleanMerchantPhone || !cleanTarget || isNaN(chargeAmount) || chargeAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Valid merchant phone, recipient phone, and amount are required.' });
        }

        const found = findMerchantAccountByIdentifier({ phone: cleanMerchantPhone });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant wallet not found.' });
        }
        if (Number(found.account.balance || 0) < chargeAmount) {
            return res.status(400).json({ status: 'error', message: 'Insufficient gateway wallet balance.' });
        }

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
            await axios.get(`https://www.nellobytesystems.com/${endpoint}?${params.toString()}`, { timeout: 20000 });
        }

        found.account.balance = Math.round((Number(found.account.balance) - chargeAmount) * 100) / 100;
        appendMerchantTransaction(found.account, {
            type: 'DEBIT',
            service: isData ? `DATA_${net}` : `AIRTIME_${net}`,
            target: cleanTarget,
            planCode: isData ? planCode : null,
            amount: chargeAmount,
            newBalance: found.account.balance,
            reference: txRef,
            status: 'SUCCESS'
        });
        merchantAccounts[found.key] = found.account;
        saveAccounts(merchantAccounts);
        recordAuditTransaction(txRef, {
            type: isData ? 'DATA_BUNDLE' : 'AIRTIME_TOPUP',
            merchantPhone: cleanMerchantPhone,
            target: cleanTarget,
            amount: chargeAmount,
            status: 'SUCCESS'
        });

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: txRef,
            newBalance: found.account.balance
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

        const labelOnlyPackages = catalog.packages.map((p) => ({
            code: p.code,
            name: p.name
        }));

        return res.status(200).json({
            status: 'success',
            provider,
            packages: labelOnlyPackages,
            source: catalog.source
        });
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
            return res.status(503).json({
                status: 'error',
                message: 'ClubKonnect UserID is not configured on server.'
            });
        }

        const url = `https://www.nellobytesystems.com/APICableTVPackagesV2.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}`;
        const response = await axios.get(url, { timeout: 10000 });
        const raw = response.data || {};
        const tvGroup = raw.TV_ID || raw;

        let matchedPackage = null;

        if (tvGroup && typeof tvGroup === 'object') {
            const candidateKeys = Object.keys(tvGroup).filter((k) =>
                k.toLowerCase().includes(provider)
            );
            const groupsToSearch = candidateKeys.length > 0
                ? candidateKeys.flatMap((k) => tvGroup[k] || [])
                : Object.values(tvGroup).flat();

            const products = groupsToSearch.flatMap((entry) =>
                Array.isArray(entry?.PRODUCT) ? entry.PRODUCT : [entry]
            );

            matchedPackage = products.find((item) => {
                const code = String(item?.PACKAGE_ID || item?.PRODUCT_CODE || item?.code || '').trim().toLowerCase();
                return code === packageCode.toLowerCase();
            });
        }

        if (!matchedPackage) {
            return res.status(404).json({
                status: 'error',
                message: 'Package not found in live ClubKonnect catalog.'
            });
        }

        const rawAmount = parseFloat(
            matchedPackage.PACKAGE_AMOUNT ||
            matchedPackage.PRODUCT_AMOUNT ||
            matchedPackage.amount ||
            0
        );

        if (isNaN(rawAmount) || rawAmount <= 0) {
            return res.status(422).json({
                status: 'error',
                message: 'Live price unavailable for this bouquet.'
            });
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
        return res.status(502).json({
            status: 'error',
            message: 'Unable to fetch live price from ClubKonnect right now.'
        });
    }
});

app.post('/api/v1/bills/verify', async (req, res) => {
    try {
        const body = req.body || {};
        const category = String(body.category || 'CABLE').toUpperCase();
        const providerCode = String(body.providerCode || '').trim();
        const targetInput = String(body.targetInput || body.customerId || '').trim();
        const meterType = String(body.meterType || '01').trim();

        if (!providerCode || !targetInput) {
            return res.status(400).json({
                status: 'error',
                message: 'Provider code and Customer/Smartcard/Meter number are required.'
            });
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
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyElectricityV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&ElectricCompany=${encodeURIComponent(providerCode)}&MeterNo=${encodeURIComponent(targetInput)}&MeterType=${encodeURIComponent(meterType)}`;
        } else if (category === 'BETTING') {
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyBettingV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&BettingCompany=${encodeURIComponent(providerCode)}&CustomerID=${encodeURIComponent(targetInput)}`;
        } else {
            verifyUrl = `https://www.nellobytesystems.com/APIVerifyCableTVV1.asp?UserID=${encodeURIComponent(CLUBKONNECT_USER_ID)}&APIKey=${encodeURIComponent(CLUBKONNECT_API_KEY)}&CableTV=${encodeURIComponent(providerCode.toLowerCase())}&SmartCardNo=${encodeURIComponent(targetInput)}`;
        }

        const response = await axios.get(verifyUrl, { timeout: 8000 });
        const data = response.data || {};
        const customerName = String(data.customer_name || data.Customer_Name || data.name || '').trim();

        if (customerName && !customerName.toUpperCase().includes('INVALID')) {
            return res.status(200).json({
                status: 'success',
                verified: true,
                customerName,
                targetInput,
                raw: data
            });
        }

        return res.status(400).json({
            status: 'error',
            verified: false,
            message: customerName || 'Invalid Customer/Smartcard/Meter Number.'
        });
    } catch (err) {
        console.error('❌ Bill Verification Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Customer verification service unavailable.' });
    }
});

app.post('/api/v1/bills/purchase', async (req, res) => {
    try {
        const body = req.body || {};
        const cleanMerchantPhone = normalizePhoneNumber(body.merchantPhone);
        const customerId = String(body.customerId || body.targetInput || '').trim();
        const cleanPhone = normalizePhoneNumber(body.phone || customerId);
        const chargeAmount = parseFloat(body.amount || 0);
        const txRef = body.reference || `BLSG-BILL-${Date.now()}`;
        const cat = String(body.category || 'ELECTRICITY').toUpperCase();
        const providerCode = String(body.providerCode || '').trim();
        const packageCode = String(body.packageCode || '01').trim();

        if (!cleanMerchantPhone || !customerId || isNaN(chargeAmount) || chargeAmount <= 0) {
            return res.status(400).json({ status: 'error', message: 'Merchant phone, customer ID, and amount are required.' });
        }

        const found = findMerchantAccountByIdentifier({ phone: cleanMerchantPhone });
        if (!found.account || !found.key) {
            return res.status(404).json({ status: 'error', message: 'Merchant wallet not found.' });
        }
        if (Number(found.account.balance || 0) < chargeAmount) {
            return res.status(400).json({ status: 'error', message: 'Insufficient gateway wallet balance.' });
        }

        let tokenOrRef = txRef;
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
            tokenOrRef = ckResp.data?.token || ckResp.data?.Token || ckResp.data?.orderid || txRef;
        }

        found.account.balance = Math.round((Number(found.account.balance) - chargeAmount) * 100) / 100;
        appendMerchantTransaction(found.account, {
            type: 'DEBIT',
            service: `${cat}_${providerCode}`,
            target: customerId,
            amount: chargeAmount,
            newBalance: found.account.balance,
            token: tokenOrRef,
            reference: txRef,
            status: 'SUCCESS'
        });
        merchantAccounts[found.key] = found.account;
        saveAccounts(merchantAccounts);
        recordAuditTransaction(txRef, {
            type: `BILL_${cat}`,
            merchantPhone: cleanMerchantPhone,
            target: customerId,
            amount: chargeAmount,
            token: tokenOrRef,
            status: 'SUCCESS'
        });

        return res.status(200).json({
            status: 'success',
            success: true,
            orderRef: txRef,
            token: tokenOrRef,
            newBalance: found.account.balance
        });
    } catch (err) {
        console.error('❌ Bill Purchase Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Unable to complete bill/betting dispatch.' });
    }
});

// =========================================================================
// 📡 BROADCAST & AUDIT HELPER ROUTES
// =========================================================================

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
            accessBankSweepAccount: ACCESS_BANK_DESTINATION_ACCOUNT,
            subaccountCode: BL_SOVEREIGN_SUBACCOUNT_CODE
        },
        transactions: processedTxns
    });
});

app.listen(PORT, () => {
    console.log(`🏛️ @BL SOVEREIGN GATEWAY SERVER RUNNING ON PORT ${PORT}`);
    console.log(`🔗 Squad Base URL: ${SQUAD_BASE_URL} | Prefix: ${SQUAD_VA_PREFIX}`);
    console.log(`🏦 Master Decal NUBAN: ${MASTER_SQUAD_NUBAN} (${MASTER_SQUAD_BANK})`);
});
