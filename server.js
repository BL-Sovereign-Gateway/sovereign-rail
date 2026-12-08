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
// 🏺 AJO EXPRESS THRIFT DESK (ONE-FIT-FOR-ALL: T&C, DAY-1 GATEWAY, 5% PENALTY,
//    AUTO-MARKING CALENDAR, STATEMENT & ACTUAL PAYOUT)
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
// 🎮 BETTING TOPUP API HANDLER (ONE-FIT-FOR-ALL)
// =========================================================================

app.post(['/api/v1/betting/topup', '/api/betting/topup'], (req, res) => {
    try {
        const body = req.body || {};
        const bookmakerCode = normalizeBettingCompanyCode(body.bookmaker || body.company || body.service || 'sportybet');
        const customerId = String(body.customerId || body.customer_id || body.userId || body.target || '').trim();
        const amount = ajoRound(parseMoneyNumber(body.amount));

        if (!customerId) {
            return res.status(400).json({ status: 'error', message: 'Betting User ID / Customer ID is required.' });
        }
        if (!Number.isFinite(amount) || amount < 100) {
            return res.status(400).json({ status: 'error', message: 'Amount must be at least ₦100.00.' });
        }

        const resolved = ajoResolveMerchant(ajoExtractIdentifier(req));
        const merchantKey = resolved.account?.phone || resolved.key;
        const activeAccount = resolved.map[merchantKey] || resolved.account;
        const currentBal = ajoRound(activeAccount.balance || 0);
        const gatewayCharge = calculatePrescribedVaCharge(amount);
        const totalDebit = ajoRound(amount + gatewayCharge);

        if (currentBal < totalDebit) {
            return res.status(400).json({
                status: 'error',
                message: `Insufficient Gateway Ledger balance (₦${currentBal.toLocaleString('en-NG', { minimumFractionDigits: 2 })}) for ₦${totalDebit.toLocaleString('en-NG', { minimumFractionDigits: 2 })} including ₦${gatewayCharge.toFixed(2)} gateway fee.`
            });
        }

        const nextBalance = ajoRound(currentBal - totalDebit);
        const txRef = `BET-${bookmakerCode.toUpperCase()}-${Date.now()}`;
        const bookmakerName = BETTING_BOOKMAKERS.find((b) => b.id === bookmakerCode)?.name || bookmakerCode.toUpperCase();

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
            message: `Funded ${bookmakerName} (${customerId}) with ₦${amount.toLocaleString('en-NG', { minimumFractionDigits: 2 })} (Ref: ${txRef}).`,
            reference: txRef,
            balance: nextBalance
        });
    } catch (err) {
        console.error('❌ Betting Topup Error:', err.message);
        return res.status(500).json({ status: 'error', message: 'Unable to process betting topup.' });
    }
});

// =========================================================================
// 🏦 BANKS & AUTH SIGNUP ENDPOINTS FOR REGISTER.HTML (ONE-FIT-FOR-ALL)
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

        if (!merchantName || cleanPhone.length < 10) {
            return res.status(400).json({
                status: 'error',
                message: 'Business/Merchant name and a valid phone number are required.'
            });
        }

        const accountsMap = ajoLoadAccountsMap();
        const existing = accountsMap[cleanPhone] || {};
        const customerIdentifier = normalizeSquadCustomerIdentifier(
            body.customerIdentifier || body.customer_identifier || cleanPhone,
            cleanPhone
        );

        let vaInfo = {
            nuban: existing.virtualNuban || MASTER_SQUAD_NUBAN,
            bank: existing.virtualBank || MASTER_SQUAD_BANK,
            accountName: existing.virtualAccountName || MASTER_SQUAD_ACCOUNT_NAME,
            customerIdentifier,
            vaStatus: existing.vaStatus || 'ACTIVE'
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
            fundCustody: 'MERCHANT_RETAINED',
            passwordHash,
            balance: ajoRound(existing.balance ?? 0),
            transactions: Array.isArray(existing.transactions) ? existing.transactions : [],
            createdAt: existing.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        accountsMap[cleanPhone] = merchantRecord;
        ajoSaveAccountsMap(accountsMap);

        return res.status(201).json({
            status: 'success',
            message: `Merchant onboarded for ${merchantName}.`,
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

// =========================================================================
// 📝 MERCHANT REGISTRATION ROUTE & API (ONE-FIT-FOR-ALL)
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
                        body: JSON.stringify({ merchantName, phone, email, pin, transactionPin: pin })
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
// 💳 SAIL CREDIT SUPPORT APPLICATION & STATUS ENDPOINTS (ONE-FIT-FOR-ALL)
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
        const nextBalance = ajoRound(Number(activeAccount.balance || 0) + terms.netDisbursedToLedger);

        const facilityRecord = {
            creditId,
            merchantPhone: merchantKey,
            merchantName: activeAccount.merchantName || body.merchantName || AJO_DEFAULT_NAME,
            status: 'APPROVED_DISBURSED',
            evaluationMode: 'LIVE_TRANSACTION_VOLUME_AUTO',
            evaluatedTransactionsCount: txCount,
            ...terms,
            createdAt: nowIso,
            updatedAt: nowIso
        };

        const facilitiesMap = readJsonSafe(CREDIT_FACILITIES_FILE, {});
        if (!Array.isArray(facilitiesMap[merchantKey])) {
            facilitiesMap[merchantKey] = [];
        }
        facilitiesMap[merchantKey].unshift(facilityRecord);
        writeJsonSafe(CREDIT_FACILITIES_FILE, facilitiesMap);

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

        return res.status(201).json({
            status: 'success',
            message: `SAIL Credit Line (${creditId}) approved for ₦${terms.facilityAmount.toLocaleString('en-NG', { minimumFractionDigits: 2 })}. Net ₦${terms.netDisbursedToLedger.toLocaleString('en-NG', { minimumFractionDigits: 2 })} credited after ₦${terms.totalUpfrontFee.toLocaleString('en-NG', { minimumFractionDigits: 2 })} upfront fee.`,
            facility: facilityRecord,
            balance: nextBalance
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
// 📄 DATE-RANGE PDF BANK STATEMENT GENERATOR (ONE-FIT-FOR-ALL)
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

        const doc = new PDFDocument({ margin: 36, size: 'A4' });
        const fileName = `statement-${merchantKey}-${stmt.fromLabel}-to-${stmt.toLabel}.pdf`;

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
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
// 🛡️ DASHBOARD SUPPORT ROUTES & CRASH GUARDS (ONE-FIT-FOR-ALL)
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
        const facilities = readJsonSafe(CREDIT_FACILITIES_FILE, {});
        const rawEntry = facilities[cleanPhone];
        const list = Array.isArray(rawEntry)
            ? rawEntry
            : (rawEntry && typeof rawEntry === 'object' ? [rawEntry] : []);
        return res.status(200).json({
            status: 'success',
            latest: list[0] || null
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
// 🌐 DASHBOARD & PORTAL PAGE ROUTES (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(['/', '/dashboard', '/dashboard.html'], serveModuleFile('dashboard.html', 'index.html'));
app.get(['/login', '/login.html'], serveModuleFile('login.html'));
app.get(['/vtu-support', '/vtu-support.html'], serveModuleFile('vtu-support.html'));
app.get(['/bill-payments', '/bill-payments.html'], serveModuleFile('bill-payments.html'));
app.get(['/education-support', '/education-support.html'], serveModuleFile('education-support.html'));
app.get(['/credit-support', '/credit-support.html'], serveModuleFile('credit-support.html'));
app.get(['/newsletter', '/newsletter.html'], serveModuleFile('newsletter.html'));

// =========================================================================
// 🔒 PRIVATE PORTAL ROUTE (ONE-FIT-FOR-ALL)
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
        .btn-link { display: inline-block; padding: 10px 16px; border-radius: 8px; background: #10b981; color: #0f172a; font-weight: 800; text-decoration: none; font-size: 0.88rem; }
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
// 🎮 BETTING TOPUP ROUTE WITH AUTOMATIC FALLBACK (ONE-FIT-FOR-ALL)
// =========================================================================

app.get(
    ['/betting-support', '/betting-support.html', '/betting-topup', '/betting-topup.html', '/betting'],
    (req, res) => {
        const candidates = [
            path.join(__dirname, 'public', 'betting-support.html'),
            path.join(__dirname, 'betting-support.html'),
            path.join(__dirname, 'public', 'betting-topup.html'),
            path.join(__dirname, 'betting-topup.html'),
            path.join(__dirname, 'public', 'betting.html'),
            path.join(__dirname, 'betting.html')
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
    <title>Betting Topup | @BL SOVEREIGN GATEWAY</title>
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
        h1 { color: #38bdf8; font-size: 1.3rem; margin-bottom: 8px; }
        p.sub { color: #94a3b8; font-size: 0.85rem; margin-bottom: 18px; }
        .form-group { margin-bottom: 14px; }
        label { display: block; color: #cbd5e1; font-size: 0.82rem; font-weight: 600; margin-bottom: 6px; }
        select, input { width: 100%; padding: 10px 12px; border-radius: 8px; background: #0f172a; border: 1px solid #334155; color: #fff; font-size: 0.9rem; }
        .btn-submit { width: 100%; padding: 12px; border: none; border-radius: 8px; background: #10b981; color: #0f172a; font-weight: 800; font-size: 0.92rem; cursor: pointer; }
        .btn-submit:hover { background: #059669; color: #fff; }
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
            <li><a href="/betting-support" class="active">🎮 Betting Topup</a></li>
            <li><a href="/newsletter">📰 Newsletter</a></li>
        </ul>
    </nav>

    <div class="container">
        <div class="card">
            <h1>🎮 Betting Wallet Topup</h1>
            <p class="sub">Instant betting wallet funding via @BL Sovereign Gateway (ALL TIME BUSINESS LTD).</p>
            <form id="bettingTopupForm" onsubmit="submitBettingTopup(event)">
                <div class="form-group">
                    <label for="bookmakerSelect">Bookmaker</label>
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
                    <label for="bettingCustomerId">Betting User ID / Customer ID</label>
                    <input type="text" id="bettingCustomerId" placeholder="Enter your bookmaker User ID" required>
                </div>
                <div class="form-group">
                    <label for="bettingAmount">Amount (₦)</label>
                    <input type="number" id="bettingAmount" min="100" step="50" value="1000" required>
                </div>
                <button type="submit" class="btn-submit">⚡ Fund Betting Wallet</button>
            </form>
            <div id="bettingStatus"></div>
        </div>
    </div>

    <footer class="footer">© 2026 ALL TIME BUSINESS LTD (RC: 950444) | @BL Sovereign Gateway</footer>

    <script>
        async function submitBettingTopup(e) {
            e.preventDefault();
            const statusEl = document.getElementById('bettingStatus');
            const bookmaker = document.getElementById('bookmakerSelect').value;
            const customerId = document.getElementById('bettingCustomerId').value.trim();
            const amount = Number(document.getElementById('bettingAmount').value);
            const phone = localStorage.getItem('merchantPhone') || '08022552528';

            statusEl.style.color = '#f59e0b';
            statusEl.textContent = 'Processing betting topup request...';

            const endpoints = ['/api/v1/betting/topup', '/api/betting/topup'];
            for (const url of endpoints) {
                try {
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ bookmaker, customerId, amount, phone, merchantPhone: phone })
                    });
                    const data = await res.json().catch(() => null);
                    if (res.ok && data) {
                        statusEl.style.color = '#10b981';
                        statusEl.textContent = data.message || 'Betting topup processed.';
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
            statusEl.textContent = 'Betting topup API endpoint is not yet connected on the server.';
        }
    </script>
</body>
</html>`);
    }
);

// =========================================================================
// 🚀 MERCHANT ONBOARDING ROUTE & MULTI-ALIAS API (ONE-FIT-FOR-ALL)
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
