// 2026 Tax Brackets (Estimated for Single Filers post TCJA expiration)
const TAX_BRACKETS = {
  FEDERAL: [
    { upTo: 11925, rate: 0.10 },
    { upTo: 48475, rate: 0.12 },
    { upTo: 103350, rate: 0.22 },
    { upTo: 197300, rate: 0.24 },
    { upTo: 250525, rate: 0.32 },
    { upTo: 640600, rate: 0.35 },
    { upTo: Infinity, rate: 0.37 },
  ],
  NYS: [
    { upTo: 8500, rate: 0.040 },
    { upTo: 11700, rate: 0.045 },
    { upTo: 13900, rate: 0.0525 },
    { upTo: 80650, rate: 0.055 },
    { upTo: 215400, rate: 0.0585 },
    { upTo: 1077550, rate: 0.0625 },
    { upTo: 5000000, rate: 0.0685 },
    { upTo: 25000000, rate: 0.103 },
    { upTo: Infinity, rate: 0.109 },
  ],
  NYC: [
    { upTo: 12000, rate: 0.03078 },
    { upTo: 25000, rate: 0.03762 },
    { upTo: 50000, rate: 0.03819 },
    { upTo: Infinity, rate: 0.03876 },
  ],
  CAPITAL_GAINS: [
    { upTo: 48350, rate: 0.00 },
    { upTo: 536800, rate: 0.15 },
    { upTo: Infinity, rate: 0.20 },
  ]
};

const STANDARD_DEDUCTION_FED = 16100; // 2026 Single
const STANDARD_DEDUCTION_NYS = 8000;  // 2024 NYS Single
const SS_WAGE_CAP = 176100;
const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;
const MEDICARE_SURCHARGE_THRESHOLD = 200000;
const MEDICARE_SURCHARGE_RATE = 0.009;
const NIIT_THRESHOLD = 200000;
const NIIT_RATE = 0.038;

function calculateProgressiveTax(income, brackets, auditLog = null, logPrefix = '') {
  let tax = 0;
  let previousLimit = 0;
  for (let bracket of brackets) {
    if (income > previousLimit) {
      const taxableInThisBracket = Math.min(income - previousLimit, bracket.upTo - previousLimit);
      const taxForBracket = taxableInThisBracket * bracket.rate;
      tax += taxForBracket;
      if (auditLog && taxForBracket > 0) {
        auditLog.push(`    ${logPrefix} [${(bracket.rate*100).toFixed(2)}% bracket]: $${taxForBracket.toFixed(2)} (on $${taxableInThisBracket.toFixed(2)})`);
      }
      previousLimit = bracket.upTo;
    } else {
      break;
    }
  }
  return tax;
}

function calculateNYSTax(incomeStack, brackets, auditLog = null, logPrefix = '', nyAGI = 0) {
  const NYS_CLIFF_THRESHOLD = 107650;
  
  if (nyAGI > NYS_CLIFF_THRESHOLD) {
    // Tax Benefit Recapture Rule: Flat tax at the highest marginal bracket
    let flatRate = 0;
    for (let bracket of brackets) {
      if (nyAGI > bracket.upTo) continue;
      flatRate = bracket.rate;
      break;
    }
    if (flatRate === 0) flatRate = brackets[brackets.length-1].rate;

    const tax = incomeStack * flatRate;
    if (auditLog && tax > 0) {
      auditLog.push(`    ${logPrefix} [NYS CLIFF RECAPTURE] Flat ${(flatRate*100).toFixed(2)}% on cumulative $${incomeStack.toFixed(2)}: $${tax.toFixed(2)}`);
    }
    return tax;
  }
  
  return calculateProgressiveTax(incomeStack, brackets, auditLog, logPrefix);
}

function calculateFederalLTCG(ltcgBase, ordinaryTaxableBase, auditLog = null, logPrefix = '') {
  let tax = 0;
  if (ltcgBase > 0) {
    let remainingLtcg = ltcgBase;
    let currentStack = ordinaryTaxableBase;
    for (let bracket of TAX_BRACKETS.CAPITAL_GAINS) {
      if (remainingLtcg <= 0) break;
      if (currentStack < bracket.upTo) {
        const room = bracket.upTo - currentStack;
        const toTax = Math.min(remainingLtcg, room);
        const taxForBracket = toTax * bracket.rate;
        tax += taxForBracket;
        if (auditLog && taxForBracket > 0) {
          auditLog.push(`    ${logPrefix} LTCG [${(bracket.rate*100).toFixed(2)}% bracket]: $${taxForBracket.toFixed(2)} (on $${toTax.toFixed(2)})`);
        }
        currentStack += toTax;
        remainingLtcg -= toTax;
      }
    }
  }
  return tax;
}

function calcFICA(base) {
  const ss = Math.min(base, SS_WAGE_CAP) * SS_RATE;
  let med = base * MEDICARE_RATE;
  if (base > MEDICARE_SURCHARGE_THRESHOLD) {
    med += (base - MEDICARE_SURCHARGE_THRESHOLD) * MEDICARE_SURCHARGE_RATE;
  }
  return { ss, med, total: ss + med };
}

export function calculateTaxes(inputs) {
  const auditLog = [];
  
  const {
    baseSalary = 0,
    annualBonus = 0,
    capitalGains = 0,
    qualifiedDividends = 0,
    ordinaryDividends = 0,
    deduction401k = 0,
    deductionTradIRA = 0,
    contributionRothIRA = 0,
    deductionHSA = 0,
  } = inputs;

  const jobIncome = baseSalary + annualBonus;
  const totalInvestmentIncome = capitalGains + qualifiedDividends + ordinaryDividends;
  
  auditLog.push(`========================================================`);
  auditLog.push(`--- TAX RULES APPLIED (2026 TCJA EXPIRATION ESTIMATES) ---`);
  auditLog.push(`Standard Deduction (Federal): $${STANDARD_DEDUCTION_FED}`);
  auditLog.push(`Standard Deduction (NYS/NYC): $${STANDARD_DEDUCTION_NYS}`);
  auditLog.push(`FICA: SS Wage Cap $${SS_WAGE_CAP}, SS Rate ${SS_RATE*100}%, Med Rate ${MEDICARE_RATE*100}%, Med Surcharge >$${MEDICARE_SURCHARGE_THRESHOLD} at ${MEDICARE_SURCHARGE_RATE*100}%`);
  auditLog.push(`NIIT: >$${NIIT_THRESHOLD} at ${NIIT_RATE*100}%`);
  auditLog.push(`Federal Brackets: ${JSON.stringify(TAX_BRACKETS.FEDERAL)}`);
  auditLog.push(`NYS Brackets: ${JSON.stringify(TAX_BRACKETS.NYS)}`);
  auditLog.push(`NYC Brackets: ${JSON.stringify(TAX_BRACKETS.NYC)}`);
  auditLog.push(`LTCG Brackets: ${JSON.stringify(TAX_BRACKETS.CAPITAL_GAINS)}`);
  auditLog.push(`========================================================\n`);

  auditLog.push(`--- GROSS INCOME & DEDUCTIONS INPUTS ---`);
  auditLog.push(`Base Salary: $${baseSalary}`);
  auditLog.push(`Annual Bonus: $${annualBonus}`);
  auditLog.push(`Capital Gains: $${capitalGains}`);
  auditLog.push(`Qualified Dividends: $${qualifiedDividends}`);
  auditLog.push(`Ordinary Dividends: $${ordinaryDividends}`);
  auditLog.push(`Employee 401(k) Deduction: $${deduction401k}`);
  auditLog.push(`Traditional IRA Deduction: $${deductionTradIRA}`);
  auditLog.push(`Roth IRA Contribution (After-Tax): $${contributionRothIRA}`);
  auditLog.push(`Health Ins. / FSA / HSA Deduction (FICA Exempt): $${deductionHSA}`);
  auditLog.push(`Total Investment Income: $${totalInvestmentIncome}\n`);

  // -- MAGI and IRA Warnings --
  const magi = jobIncome + totalInvestmentIncome - deduction401k - deductionHSA;
  let deductibleTradIRA = deductionTradIRA;
  const iraWarnings = [];
  
  auditLog.push(`--- MAGI & DEDUCTIONS ---`);
  auditLog.push(`MAGI Calculation: Job Income + Investments - 401k - HSA = $${magi}`);
  
  const totalIRA = deductionTradIRA + contributionRothIRA;
  if (totalIRA > 7500) {
    iraWarnings.push(`Total IRA contributions ($${totalIRA.toLocaleString()}) exceed the $7,500 annual limit.`);
    auditLog.push(`WARNING: Total IRA > 7500 limit.`);
  }

  if (deductionTradIRA > 0 && magi > 87000) {
    deductibleTradIRA = 0; 
    iraWarnings.push(`MAGI ($${magi.toLocaleString()}) > $87,000. Traditional IRA is completely non-deductible. (Tax benefit removed from calculations)`);
    auditLog.push(`WARNING: MAGI > 87,000. Trad IRA deduction ($${deductionTradIRA}) removed.`);
  }

  if (contributionRothIRA > 0 && magi > 146000) {
    iraWarnings.push(`MAGI ($${magi.toLocaleString()}) > $146,000. Direct Roth IRA prohibited. Assuming Backdoor Roth conversion.`);
    auditLog.push(`WARNING: MAGI > 146,000. Direct Roth IRA prohibited.`);
  }

  // NY AGI for the Tax Cliff
  const nyAGI = jobIncome + totalInvestmentIncome - deduction401k - deductionHSA - deductibleTradIRA;
  auditLog.push(`NY State AGI Calculated: $${nyAGI}`);

  // --- STACK 1: BASE SALARY ---
  // Deductions are applied exclusively to base salary for cashflow purposes
  const w2BaseTaxable = Math.max(0, baseSalary - deductionHSA - deduction401k - deductibleTradIRA);
  
  // Bifurcated Standard Deductions
  const baseSalaryTaxableFed = Math.max(0, w2BaseTaxable - STANDARD_DEDUCTION_FED);
  const baseSalaryTaxableNYS = Math.max(0, w2BaseTaxable - STANDARD_DEDUCTION_NYS);
  
  auditLog.push(`\n--- BASE SALARY TAXES ---`);
  auditLog.push(`Base Salary Taxable Federal (Base - HSA - 401k - Trad IRA - StdDed Fed): $${baseSalaryTaxableFed}`);
  auditLog.push(`Base Salary Taxable State (Base - HSA - 401k - Trad IRA - StdDed NYS): $${baseSalaryTaxableNYS}`);
  
  const baseFedTax = calculateProgressiveTax(baseSalaryTaxableFed, TAX_BRACKETS.FEDERAL, auditLog, 'Fed');
  const baseNysTax = calculateNYSTax(baseSalaryTaxableNYS, TAX_BRACKETS.NYS, auditLog, 'NYS', nyAGI);
  const baseNycTax = calculateProgressiveTax(baseSalaryTaxableNYS, TAX_BRACKETS.NYC, auditLog, 'NYC');
  
  const baseFicaBase = Math.max(0, baseSalary - deductionHSA);
  const baseFica = calcFICA(baseFicaBase);
  const baseTotalTaxes = baseFedTax + baseNysTax + baseNycTax + baseFica.total;

  auditLog.push(`Base FICA Tax: $${baseFica.total.toFixed(2)}`);
  auditLog.push(`Base Fed Tax Total: $${baseFedTax.toFixed(2)}`);
  auditLog.push(`Base NYS Tax Total: $${baseNysTax.toFixed(2)}`);
  auditLog.push(`Base NYC Tax Total: $${baseNycTax.toFixed(2)}`);

  // --- STACK 2: ANNUAL BONUS (MARGINAL) ---
  const w2BonusStack = w2BaseTaxable + annualBonus;
  const bonusSalaryTaxableFed = Math.max(0, w2BonusStack - STANDARD_DEDUCTION_FED);
  const bonusSalaryTaxableNYS = Math.max(0, w2BonusStack - STANDARD_DEDUCTION_NYS);
  
  auditLog.push(`\n--- TOTAL W2 (BASE + BONUS) TAXES ---`);
  const totalW2FedTax = calculateProgressiveTax(bonusSalaryTaxableFed, TAX_BRACKETS.FEDERAL, auditLog, 'Total Fed');
  const totalW2NysTax = calculateNYSTax(bonusSalaryTaxableNYS, TAX_BRACKETS.NYS, auditLog, 'Total NYS', nyAGI);
  const totalW2NycTax = calculateProgressiveTax(bonusSalaryTaxableNYS, TAX_BRACKETS.NYC, auditLog, 'Total NYC');
  
  const bonusFicaBase = baseFicaBase + annualBonus;
  const totalW2Fica = calcFICA(bonusFicaBase);
  
  const bonusFedTax = totalW2FedTax - baseFedTax;
  const bonusNysTax = totalW2NysTax - baseNysTax;
  const bonusNycTax = totalW2NycTax - baseNycTax;
  const bonusFicaTax = totalW2Fica.total - baseFica.total;
  const bonusTotalTaxes = bonusFedTax + bonusNysTax + bonusNycTax + bonusFicaTax;

  auditLog.push(`\n--- BONUS TAXES (MARGINAL DIFFERENCE) ---`);
  auditLog.push(`Bonus Marginal Fed Tax: $${bonusFedTax.toFixed(2)}`);
  auditLog.push(`Bonus Marginal NYS Tax: $${bonusNysTax.toFixed(2)}`);
  auditLog.push(`Bonus Marginal NYC Tax: $${bonusNycTax.toFixed(2)}`);
  auditLog.push(`Bonus Marginal FICA Tax: $${bonusFicaTax.toFixed(2)}`);

  // --- STACK 3: ORDINARY DIVIDENDS ---
  const ordStackFed = bonusSalaryTaxableFed + ordinaryDividends;
  const ordStackNYS = bonusSalaryTaxableNYS + ordinaryDividends;
  
  auditLog.push(`\n--- ORDINARY DIVIDENDS TAXES (STACK 3) ---`);
  const fedTaxOrdStack = calculateProgressiveTax(ordStackFed, TAX_BRACKETS.FEDERAL, auditLog, 'Fed + OrdDiv');
  const nysTaxOrdStack = calculateNYSTax(ordStackNYS, TAX_BRACKETS.NYS, auditLog, 'NYS + OrdDiv', nyAGI);
  const nycTaxOrdStack = calculateProgressiveTax(ordStackNYS, TAX_BRACKETS.NYC, auditLog, 'NYC + OrdDiv');

  const fedOrdDivTax = fedTaxOrdStack - totalW2FedTax;
  const nysOrdDivTax = nysTaxOrdStack - totalW2NysTax;
  const nycOrdDivTax = nycTaxOrdStack - totalW2NycTax;

  // --- STACK 4: QUALIFIED DIVIDENDS ---
  const qualStackFed = ordStackFed + qualifiedDividends;
  const qualStackNYS = ordStackNYS + qualifiedDividends;
  
  auditLog.push(`\n--- QUALIFIED DIVIDENDS TAXES (STACK 4) ---`);
  const nysTaxQualStack = calculateNYSTax(qualStackNYS, TAX_BRACKETS.NYS, auditLog, 'NYS + QualDiv', nyAGI);
  const nycTaxQualStack = calculateProgressiveTax(qualStackNYS, TAX_BRACKETS.NYC, auditLog, 'NYC + QualDiv');

  const fedQualDivTax = calculateFederalLTCG(qualifiedDividends, ordStackFed, auditLog, 'Fed QualDiv');
  const nysQualDivTax = nysTaxQualStack - nysTaxOrdStack;
  const nycQualDivTax = nycTaxQualStack - nycTaxOrdStack;

  // --- STACK 5: CAPITAL GAINS ---
  const cgStackFed = qualStackFed + capitalGains;
  const cgStackNYS = qualStackNYS + capitalGains;
  
  auditLog.push(`\n--- CAPITAL GAINS TAXES (STACK 5) ---`);
  const nysTaxCgStack = calculateNYSTax(cgStackNYS, TAX_BRACKETS.NYS, auditLog, 'NYS + CapGains', nyAGI);
  const nycTaxCgStack = calculateProgressiveTax(cgStackNYS, TAX_BRACKETS.NYC, auditLog, 'NYC + CapGains');

  const fedCgLTCGTaxTotal = calculateFederalLTCG(qualifiedDividends + capitalGains, ordStackFed, auditLog, 'Fed CapGains Total');
  const fedCgTax = fedCgLTCGTaxTotal - fedQualDivTax; 
  
  auditLog.push(`    -> Total Cumulative LTCG Tax Computed (QualDiv + CapGains): $${fedCgLTCGTaxTotal.toFixed(2)}`);
  auditLog.push(`    -> Minus Already Taxed QualDivs: -$${fedQualDivTax.toFixed(2)}`);
  auditLog.push(`    -> Net CapGains Tax for this bucket: $${fedCgTax.toFixed(2)}\n`);
  
  const nysCgTax = nysTaxCgStack - nysTaxQualStack;
  const nycCgTax = nycTaxCgStack - nycTaxQualStack;

  // --- STACK 6: NIIT ---
  const magiForNIIT = w2BonusStack + totalInvestmentIncome;
  let niitTax = 0;
  let capGainsNIIT = 0;
  let qualDivNIIT = 0;
  let ordDivNIIT = 0;
  
  if (magiForNIIT > NIIT_THRESHOLD && totalInvestmentIncome > 0) {
    const niitBase = Math.min(totalInvestmentIncome, magiForNIIT - NIIT_THRESHOLD);
    niitTax = niitBase * NIIT_RATE;
    capGainsNIIT = niitTax * (capitalGains / totalInvestmentIncome);
    qualDivNIIT = niitTax * (qualifiedDividends / totalInvestmentIncome);
    ordDivNIIT = niitTax * (ordinaryDividends / totalInvestmentIncome);
  }

  // Final exact tax per bucket
  const getRate = (tax, income) => income > 0 ? ((tax / income) * 100).toFixed(2) : '0.00';

  const capFed = fedCgTax + capGainsNIIT;
  const capState = nysCgTax + nycCgTax;
  
  const qualFed = fedQualDivTax + qualDivNIIT;
  const qualState = nysQualDivTax + nycQualDivTax;
  
  const ordFed = fedOrdDivTax + ordDivNIIT;
  const ordState = nysOrdDivTax + nycOrdDivTax;

  const finalCapGainsTax = capFed + capState;
  const finalQualDivTax = qualFed + qualState;
  const finalOrdDivTax = ordFed + ordState;
  const totalInvestmentTax = finalCapGainsTax + finalQualDivTax + finalOrdDivTax;

  const investmentBreakdown = {
    capGains: { amount: capitalGains, federal: { tax: capFed, rate: getRate(capFed, capitalGains) }, stateLocal: { tax: capState, rate: getRate(capState, capitalGains) }, totalTax: finalCapGainsTax, totalRate: getRate(finalCapGainsTax, capitalGains) },
    qualDivs: { amount: qualifiedDividends, federal: { tax: qualFed, rate: getRate(qualFed, qualifiedDividends) }, stateLocal: { tax: qualState, rate: getRate(qualState, qualifiedDividends) }, totalTax: finalQualDivTax, totalRate: getRate(finalQualDivTax, qualifiedDividends) },
    ordDivs: { amount: ordinaryDividends, federal: { tax: ordFed, rate: getRate(ordFed, ordinaryDividends) }, stateLocal: { tax: ordState, rate: getRate(ordState, ordinaryDividends) }, totalTax: finalOrdDivTax, totalRate: getRate(finalOrdDivTax, ordinaryDividends) },
    totalTax: totalInvestmentTax
  };

  const totalOrdinaryTaxesOnJob = baseTotalTaxes + bonusTotalTaxes;
  const totalTaxes = totalOrdinaryTaxesOnJob + totalInvestmentTax;
  const grossIncome = jobIncome + totalInvestmentIncome;
  
  return {
    baseSalaryTaxes: {
      fed: baseFedTax,
      nys: baseNysTax,
      nyc: baseNycTax,
      fica: baseFica.total,
      total: baseTotalTaxes
    },
    bonusTaxes: {
      fed: bonusFedTax,
      nys: bonusNysTax,
      nyc: bonusNycTax,
      fica: bonusFicaTax,
      total: bonusTotalTaxes
    },
    salaryTaxesSubtotal: totalOrdinaryTaxesOnJob,
    investmentBreakdown,
    magi,
    iraWarnings,
    totalTaxes,
    grossIncome,
    auditLog: auditLog.join('\n')
  };
}
