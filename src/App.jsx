import React, { useState, useEffect, useMemo } from 'react';
import { calculateTaxes } from './utils/taxEngine';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const INITIAL_INCOME = {
  baseSalary: '130000',
  annualBonus: '20000',
  capitalGains: '10000',
  qualifiedDividends: '3000',
  ordinaryDividends: '2000',
  deduction401k: '15000',
  employerMatchPct: '4',
  deductionTradIRA: '0',
  contributionRothIRA: '0',
  deductionHSA: '4150'
};

const INITIAL_EXPENSES = [
  { id: '1', name: 'Rent', amount: '3000', isSavings: false },
  { id: '2', name: 'Investments', amount: '2000', isSavings: true },
  { id: '3', name: 'Utilities', amount: '200', isSavings: false },
];

function App() {
  const [incomeInputs, setIncomeInputs] = useState(() => {
    const saved = localStorage.getItem('budgetAppIncome_v10');
    return saved ? JSON.parse(saved) : INITIAL_INCOME;
  });

  const [expenses, setExpenses] = useState(() => {
    const saved = localStorage.getItem('budgetAppExpenses_v10');
    return saved ? JSON.parse(saved) : INITIAL_EXPENSES;
  });

  const [openMenuId, setOpenMenuId] = useState(null);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [showMagiInfo, setShowMagiInfo] = useState(false);

  useEffect(() => {
    localStorage.setItem('budgetAppIncome_v10', JSON.stringify(incomeInputs));
    localStorage.setItem('budgetAppExpenses_v10', JSON.stringify(expenses));
  }, [incomeInputs, expenses]);

  useEffect(() => {
    const handleClickOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleIncomeChange = (e) => {
    const { name, value } = e.target;
    setIncomeInputs(prev => ({ ...prev, [name]: value }));
  };

  const baseSalaryNum = Number(incomeInputs.baseSalary) || 0;

  const handleDualChange = (e, nameField) => {
    const pctStr = e.target.value;
    if (pctStr === '') {
      setIncomeInputs(prev => ({ ...prev, [nameField]: '' }));
      return;
    }
    const pct = Number(pctStr);
    if (!isNaN(pct)) {
      const newAmount = (pct / 100) * baseSalaryNum;
      setIncomeInputs(prev => ({ ...prev, [nameField]: newAmount.toString() }));
    }
  };

  const computePctString = (amountStr, total) => {
    if (amountStr === '' || amountStr === undefined) return '';
    const amt = Number(amountStr);
    if (isNaN(amt) || total <= 0) return '';
    const pct = (amt / total) * 100;
    return Number(pct.toFixed(2)).toString();
  };

  const taxInputs = useMemo(() => {
    return {
      baseSalary: baseSalaryNum,
      annualBonus: Number(incomeInputs.annualBonus) || 0,
      capitalGains: Number(incomeInputs.capitalGains) || 0,
      qualifiedDividends: Number(incomeInputs.qualifiedDividends) || 0,
      ordinaryDividends: Number(incomeInputs.ordinaryDividends) || 0,
      deduction401k: Number(incomeInputs.deduction401k) || 0,
      deductionTradIRA: Number(incomeInputs.deductionTradIRA) || 0,
      contributionRothIRA: Number(incomeInputs.contributionRothIRA) || 0,
      deductionHSA: Number(incomeInputs.deductionHSA) || 0,
    };
  }, [incomeInputs, baseSalaryNum]);

  const taxResults = useMemo(() => calculateTaxes(taxInputs), [taxInputs]);
  
  // Cashflow Engine: Isolate Monthly Paycheck vs Year-End Bonus
  // 401(k) and HSA are deducted from the Base Salary. 
  const tradIraBenefitActive = taxInputs.deductionTradIRA > 0 && taxResults.magi <= 87000;
  
  let yearlyBaseTakeHome = taxInputs.baseSalary - taxInputs.deduction401k - taxInputs.deductionHSA - taxResults.baseSalaryTaxes.total;
  let netBonus = taxInputs.annualBonus - taxResults.bonusTaxes.total;

  // IRA Routing: Drain from Bonus first, then fallback to Base Salary
  const totalIraCost = taxInputs.deductionTradIRA + taxInputs.contributionRothIRA;
  
  if (netBonus >= totalIraCost) {
    netBonus -= totalIraCost; // Fully funded from Bonus
  } else {
    const remainingIra = totalIraCost - netBonus;
    netBonus = 0;
    yearlyBaseTakeHome -= remainingIra; // Remainder bleeds into monthly take-home
  }

  const monthlyTakeHome = Math.max(0, yearlyBaseTakeHome / 12);

  // --- Expenses Logic ---
  const handleExpenseChange = (id, field, value) => {
    setExpenses(prev => prev.map(exp => exp.id === id ? { ...exp, [field]: value } : exp));
  };

  const handleExpensePercentChange = (id, newPercentStr) => {
    if (newPercentStr === '') {
      handleExpenseChange(id, 'amount', '');
      return;
    }
    const pct = Number(newPercentStr);
    if (!isNaN(pct)) {
      const newAmount = (pct / 100) * monthlyTakeHome;
      handleExpenseChange(id, 'amount', newAmount.toString());
    }
  };

  const addExpenseRow = () => {
    setExpenses(prev => [...prev, { id: Date.now().toString(), name: 'New Expense', amount: '0', isSavings: false }]);
  };

  const removeExpenseRow = (id) => {
    setExpenses(prev => prev.filter(exp => exp.id !== id));
  };

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => e.target.classList.add('dragging'), 0);
  };

  const handleDragEnd = (e) => {
    setDraggedIndex(null);
    e.target.classList.remove('dragging');
  };
  const handleDragOver = (e, index) => e.preventDefault();
  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === targetIndex) return;
    const newExpenses = [...expenses];
    const item = newExpenses.splice(draggedIndex, 1)[0];
    newExpenses.splice(targetIndex, 0, item);
    setExpenses(newExpenses);
  };

  const totalAssigned = expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const leftover = monthlyTakeHome - totalAssigned;

  // --- Wealth Growth ---
  const employee401k = taxInputs.deduction401k;
  const jobIncomeNum = taxInputs.baseSalary + taxInputs.annualBonus;
  const employerMatch = (jobIncomeNum * (Number(incomeInputs.employerMatchPct) || 0)) / 100;
  
  const totalRetirementSavings = employee401k + employerMatch + taxInputs.deductionTradIRA + taxInputs.contributionRothIRA;
  const monthlyPersonalSavings = expenses.filter(exp => exp.isSavings).reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const yearlyPersonalSavings = monthlyPersonalSavings * 12;
  
  // Total Savings = Retirement + Monthly Savings + Leftover Year-End Bonus
  const totalYearlySavings = totalRetirementSavings + yearlyPersonalSavings + netBonus;

  const pctOfJob = (val) => jobIncomeNum > 0 ? `(${((val / jobIncomeNum) * 100).toFixed(2)}%)` : '';
  const getPct = (val, total) => total > 0 ? ((val / total) * 100).toFixed(2) + '%' : '0.00%';
  
  const totalInvestments = taxInputs.capitalGains + taxInputs.qualifiedDividends + taxInputs.ordinaryDividends;
  
  const downloadAuditLog = () => {
    const blob = new Blob([taxResults.auditLog], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'tax_audit_log.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const chartData = [
    { name: 'Monthly Budget', amount: monthlyTakeHome },
    { name: 'Total Assigned', amount: totalAssigned }
  ];

  return (
    <div className="container">
      
      {/* SECTION 1: Income & Deductions */}
      <section>
        <div style={{ marginBottom: '1.5rem' }}>
          <h1 style={{ margin: 0 }}>Yearly Income & Deductions</h1>
          <p className="text-muted" style={{ fontSize: '0.9rem' }}>Enter your annualized figures below.</p>
        </div>
        
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div>
            <h3 style={{ marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>Earnings</h3>
            <div className="input-grid">
              <div>
                <label>Base Salary</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="baseSalary" value={incomeInputs.baseSalary} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
              <div>
                <label>Annual Bonus</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="annualBonus" value={incomeInputs.annualBonus} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
              <div>
                <label>Long-Term Cap Gains</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="capitalGains" value={incomeInputs.capitalGains} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
              <div>
                <label>Qualified Dividends</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="qualifiedDividends" value={incomeInputs.qualifiedDividends} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
              <div>
                <label>Ordinary Dividends</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="ordinaryDividends" value={incomeInputs.ordinaryDividends} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 style={{ marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>Pre-Tax Deductions</h3>
            <div className="input-grid">
              
              <div>
                <label>401(k) Employee Contrib.</label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <div className="input-prefix-wrapper" style={{ flex: 1.2 }}>
                    <span className="input-prefix">$</span>
                    <input type="number" name="deduction401k" value={incomeInputs.deduction401k} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                  </div>
                  <div className="input-prefix-wrapper" style={{ flex: 1 }}>
                    <input type="number" value={computePctString(incomeInputs.deduction401k, baseSalaryNum)} onChange={(e) => handleDualChange(e, 'deduction401k')} className="has-suffix" placeholder="0" />
                    <span className="input-suffix">%</span>
                  </div>
                </div>
              </div>
              
              <div>
                <label>Employer Match (% of Total Comp)</label>
                <div className="input-prefix-wrapper">
                  <input type="number" name="employerMatchPct" value={incomeInputs.employerMatchPct} onChange={handleIncomeChange} className="has-suffix" placeholder="0" />
                  <span className="input-suffix">%</span>
                </div>
              </div>

              <div>
                <label>Traditional IRA</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="deductionTradIRA" value={incomeInputs.deductionTradIRA} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>

              <div>
                <label>Health Ins. / FSA / HSA</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="deductionHSA" value={incomeInputs.deductionHSA} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 style={{ marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>After-Tax Contributions</h3>
            <div className="input-grid">
              <div>
                <label>Roth IRA</label>
                <div className="input-prefix-wrapper">
                  <span className="input-prefix">$</span>
                  <input type="number" name="contributionRothIRA" value={incomeInputs.contributionRothIRA} onChange={handleIncomeChange} className="has-prefix" placeholder="0" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION: IRA Status & Warnings */}
      <section>
        <div className="panel" style={{ backgroundColor: 'var(--bg-subtle)', padding: '1rem', fontSize: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.9rem' }}>IRA Status & Limits</h3>
            <button 
              className="icon-btn" 
              onClick={() => setShowMagiInfo(!showMagiInfo)}
              style={{ padding: '0 0.35rem', border: '1px solid var(--border-color)', borderRadius: '100px', fontSize: '0.65rem', fontWeight: 'bold' }}
              title="What is MAGI?"
            >
              i
            </button>
          </div>
          
          {showMagiInfo && (
            <div style={{ padding: '1rem', backgroundColor: 'var(--panel-bg)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius)', margin: '0.5rem 0 1rem 0', lineHeight: '1.5' }}>
              <div style={{ marginBottom: '0.5rem' }}>
                <strong style={{ color: 'var(--text-primary)' }}>What is MAGI?</strong>
                <p style={{ margin: '0.25rem 0', color: 'var(--text-secondary)' }}>
                  MAGI (Modified Adjusted Gross Income) determines your eligibility for IRA tax deductions and direct Roth contributions. For most typical situations, it is calculated as:
                </p>
                <div style={{ padding: '0.5rem', backgroundColor: 'var(--bg-subtle)', border: '1px dotted var(--text-tertiary)', borderRadius: '4px', fontFamily: 'monospace', margin: '0.5rem 0' }}>
                  Base Salary + Bonus + Investments - 401(k) - HSA
                </div>
              </div>
              
              <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.5rem' }}>
                <strong style={{ color: 'var(--text-primary)' }}>IRS Phase-Out Limits (Single Filer)</strong>
                <ul style={{ margin: '0.5rem 0 0 1.2rem', color: 'var(--text-secondary)', padding: 0 }}>
                  <li style={{ marginBottom: '0.25rem' }}><strong>Traditional IRA Deduction:</strong> Phases out completely if MAGI {`>`} $87,000.</li>
                  <li><strong>Direct Roth IRA:</strong> Prohibited if MAGI {`>`} $146,000 (Backdoor Roth strategy required).</li>
                </ul>
              </div>
            </div>
          )}

          <div className="data-row" style={{ paddingBottom: '0.5rem' }}>
            <span className="data-label">Calculated MAGI</span>
            <span className="data-value">${taxResults.magi.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
          </div>
          {taxResults.iraWarnings.length > 0 && (
            <div style={{ marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {taxResults.iraWarnings.map((warning, idx) => (
                <div key={idx} style={{ padding: '0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.1)', border: '1px solid var(--danger)', color: 'var(--text-primary)', borderRadius: 'var(--radius)', fontSize: '0.85rem' }}>
                  <strong>Warning:</strong> {warning}
                </div>
              ))}
            </div>
          )}
          {taxResults.iraWarnings.length === 0 && (
            <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>No IRA contribution limits triggered.</div>
          )}
        </div>
      </section>

      {/* SECTION 2: Tax Breakdown */}
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1.5rem' }}>
          <h1 style={{ margin: 0 }}>Yearly Tax Breakdown</h1>
          <button onClick={downloadAuditLog} className="secondary" style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            📄 Download Math Audit Log
          </button>
        </div>
        
        <div className="grid-cols-2">
          
          {/* Ordinary Income Taxes */}
          <div className="panel">
            <h2>Ordinary Income (W2)</h2>
            <div className="data-row">
              <span className="data-label"><strong>Base Salary</strong></span>
              <span className="data-value">${taxInputs.baseSalary.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
            
            <div style={{ margin: '0.5rem 0 1rem 0', paddingLeft: '1rem', borderLeft: '2px solid var(--border-color)' }}>
              <div className="data-row">
                <span className="data-label text-muted">Federal Tax <span className="badge">{getPct(taxResults.baseSalaryTaxes.fed, taxInputs.baseSalary)}</span></span>
                <span className="data-value text-muted">-${taxResults.baseSalaryTaxes.fed.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row">
                <span className="data-label text-muted">State & City <span className="badge">{getPct(taxResults.baseSalaryTaxes.nys + taxResults.baseSalaryTaxes.nyc, taxInputs.baseSalary)}</span></span>
                <span className="data-value text-muted">-${(taxResults.baseSalaryTaxes.nys + taxResults.baseSalaryTaxes.nyc).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row">
                <span className="data-label text-muted">FICA (SS/Med) <span className="badge">{getPct(taxResults.baseSalaryTaxes.fica, taxInputs.baseSalary)}</span></span>
                <span className="data-value text-muted">-${taxResults.baseSalaryTaxes.fica.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
            </div>

            {taxInputs.annualBonus > 0 && (
              <>
                <div className="data-row">
                  <span className="data-label"><strong>Annual Bonus</strong></span>
                  <span className="data-value">${taxInputs.annualBonus.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                
                <div style={{ margin: '0.5rem 0 1rem 0', paddingLeft: '1rem', borderLeft: '2px solid var(--border-color)' }}>
                  <div className="data-row">
                    <span className="data-label text-muted">Federal Tax (Marginal) <span className="badge">{getPct(taxResults.bonusTaxes.fed, taxInputs.annualBonus)}</span></span>
                    <span className="data-value text-muted">-${taxResults.bonusTaxes.fed.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="data-row">
                    <span className="data-label text-muted">State & City (Marginal) <span className="badge">{getPct(taxResults.bonusTaxes.nys + taxResults.bonusTaxes.nyc, taxInputs.annualBonus)}</span></span>
                    <span className="data-value text-muted">-${(taxResults.bonusTaxes.nys + taxResults.bonusTaxes.nyc).toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="data-row">
                    <span className="data-label text-muted">FICA (Marginal) <span className="badge">{getPct(taxResults.bonusTaxes.fica, taxInputs.annualBonus)}</span></span>
                    <span className="data-value text-muted">-${taxResults.bonusTaxes.fica.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                </div>
              </>
            )}

            <div className="data-row highlight">
              <span className="data-label">Total Salary Taxes <span className="badge">{pctOfJob(taxResults.salaryTaxesSubtotal)}</span></span>
              <span className="data-value">-${taxResults.salaryTaxesSubtotal.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
          </div>

          {/* Investment Taxes */}
          <div className="panel">
            <h2>Investments & Dividends</h2>
            
            {taxResults.investmentBreakdown.capGains.amount > 0 && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div className="data-row" style={{ paddingBottom: '0.2rem' }}>
                  <span className="data-label"><strong>Long-Term Cap Gains</strong></span>
                  <span className="data-value">${taxResults.investmentBreakdown.capGains.amount.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                <div style={{ paddingLeft: '1rem', borderLeft: '2px solid var(--border-color)', fontSize: '0.8rem' }}>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">Federal Tax (LTCG + NIIT) <span className="badge">{taxResults.investmentBreakdown.capGains.federal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.capGains.federal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">State & Local Tax <span className="badge">{taxResults.investmentBreakdown.capGains.stateLocal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.capGains.stateLocal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                </div>
                <div className="data-row" style={{ paddingLeft: '1rem' }}>
                  <span className="data-label text-muted"><strong>Total Subtracted</strong> <span className="badge">{taxResults.investmentBreakdown.capGains.totalRate}%</span></span>
                  <span className="data-value">-${taxResults.investmentBreakdown.capGains.totalTax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
              </div>
            )}

            {taxResults.investmentBreakdown.qualDivs.amount > 0 && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div className="data-row" style={{ paddingBottom: '0.2rem' }}>
                  <span className="data-label"><strong>Qualified Dividends</strong></span>
                  <span className="data-value">${taxResults.investmentBreakdown.qualDivs.amount.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                <div style={{ paddingLeft: '1rem', borderLeft: '2px solid var(--border-color)', fontSize: '0.8rem' }}>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">Federal Tax (LTCG + NIIT) <span className="badge">{taxResults.investmentBreakdown.qualDivs.federal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.qualDivs.federal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">State & Local Tax <span className="badge">{taxResults.investmentBreakdown.qualDivs.stateLocal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.qualDivs.stateLocal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                </div>
                <div className="data-row" style={{ paddingLeft: '1rem' }}>
                  <span className="data-label text-muted"><strong>Total Subtracted</strong> <span className="badge">{taxResults.investmentBreakdown.qualDivs.totalRate}%</span></span>
                  <span className="data-value">-${taxResults.investmentBreakdown.qualDivs.totalTax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
              </div>
            )}

            {taxResults.investmentBreakdown.ordDivs.amount > 0 && (
              <div style={{ marginBottom: '1.25rem' }}>
                <div className="data-row" style={{ paddingBottom: '0.2rem' }}>
                  <span className="data-label"><strong>Ordinary Dividends</strong></span>
                  <span className="data-value">${taxResults.investmentBreakdown.ordDivs.amount.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
                <div style={{ paddingLeft: '1rem', borderLeft: '2px solid var(--border-color)', fontSize: '0.8rem' }}>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">Federal Tax <span className="badge">{taxResults.investmentBreakdown.ordDivs.federal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.ordDivs.federal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                  <div className="data-row" style={{ padding: '0.1rem 0' }}>
                    <span className="data-label text-muted">State & Local Tax <span className="badge">{taxResults.investmentBreakdown.ordDivs.stateLocal.rate}%</span></span>
                    <span className="data-value text-muted">-${taxResults.investmentBreakdown.ordDivs.stateLocal.tax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                  </div>
                </div>
                <div className="data-row" style={{ paddingLeft: '1rem' }}>
                  <span className="data-label text-muted"><strong>Total Subtracted</strong> <span className="badge">{taxResults.investmentBreakdown.ordDivs.totalRate}%</span></span>
                  <span className="data-value">-${taxResults.investmentBreakdown.ordDivs.totalTax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
              </div>
            )}

            <div className="data-row highlight" style={{ marginTop: '1rem' }}>
              <span className="data-label">Total Inv. Taxes <span className="badge">{totalInvestments > 0 ? ((taxResults.investmentBreakdown.totalTax / totalInvestments) * 100).toFixed(2) : '0.00'}%</span></span>
              <span className="data-value">-${taxResults.investmentBreakdown.totalTax.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
            </div>
          </div>
          
        </div>
      </section>

      {/* SECTION 3: Budget & Wealth */}
      <section>
        <h1>Monthly Budget & Wealth Growth</h1>
        <div className="grid-cols-2">
          
          <div className="panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
              <div>
                <h2>Monthly Take-Home</h2>
                <span className="input-help">Predictable cash from Base Salary (after IRA funding gaps).</span>
              </div>
              <div style={{ fontSize: '1.75rem', fontWeight: '700', letterSpacing: '-0.02em', lineHeight: 1 }}>
                ${monthlyTakeHome.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3>Custom Expenses</h3>
              <button onClick={addExpenseRow} className="primary" style={{ padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}>+ Add Row</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {expenses.map((exp, index) => {
                const isDragging = draggedIndex === index;
                
                return (
                  <div 
                    key={exp.id} 
                    className={`clean-expense-row ${isDragging ? 'dragging' : ''}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, index)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => handleDragOver(e, index)}
                    onDrop={(e) => handleDrop(e, index)}
                  >
                    <div className="drag-handle" title="Drag to reorder" style={{ padding: '0 0.5rem 0 0.25rem', opacity: 0.5 }}>
                      ⋮⋮
                    </div>

                    <div style={{ flex: 2 }}>
                      <input type="text" className="clean-input" value={exp.name} onChange={(e) => handleExpenseChange(exp.id, 'name', e.target.value)} placeholder="Name" />
                    </div>
                    
                    <div style={{ flex: 1.5, display: 'flex', alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-tertiary)', fontSize: '0.9rem', marginRight: '0.25rem' }}>$</span>
                      <input type="number" className="clean-input" value={exp.amount} onChange={(e) => handleExpenseChange(exp.id, 'amount', e.target.value)} placeholder="0" />
                    </div>
                    
                    <div style={{ flex: 1.2, display: 'flex', alignItems: 'center' }}>
                      <input type="number" className="clean-input" style={{ textAlign: 'right', paddingRight: '0.25rem' }} value={computePctString(exp.amount, monthlyTakeHome)} onChange={(e) => handleExpensePercentChange(exp.id, e.target.value)} placeholder="0" />
                      <span style={{ color: 'var(--text-tertiary)', fontSize: '0.9rem' }}>%</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', marginLeft: '0.5rem' }}>
                      <button 
                        onClick={() => handleExpenseChange(exp.id, 'isSavings', !exp.isSavings)} 
                        className="icon-btn" 
                        style={{ padding: '0.2rem 0.4rem', fontSize: '1rem', opacity: exp.isSavings ? 1 : 0.3, filter: exp.isSavings ? 'none' : 'grayscale(100%)', transition: 'all 0.15s ease' }}
                        title="Mark as Savings (Adds to Wealth Growth)"
                      >
                        💰
                      </button>
                      <button 
                        onClick={() => removeExpenseRow(exp.id)} 
                        className="icon-btn" 
                        style={{ padding: '0.2rem 0.4rem', color: 'var(--text-tertiary)', fontWeight: 'bold' }}
                        title="Delete Row"
                        onMouseEnter={(e) => e.currentTarget.style.color = 'var(--danger)'}
                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-tertiary)'}
                      >
                        ✕
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
              <div className="data-row">
                <span className="data-label">Total Assigned</span>
                <span className="data-value">${totalAssigned.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row">
                <span className="data-label">Leftover (Unassigned)</span>
                <span className="data-value" style={{ color: leftover < 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
                  ${leftover.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            
            <div className="panel">
              <h2>Annual Wealth Growth</h2>
              
              <h3 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Retirement Accounts</h3>
              <div className="data-row" style={{ paddingBottom: '0.1rem' }}>
                <span className="data-label">401(k) Employee</span>
                <span className="data-value">${employee401k.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row" style={{ paddingBottom: '0.1rem' }}>
                <span className="data-label">401(k) Employer</span>
                <span className="data-value">${employerMatch.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row" style={{ paddingBottom: '0.1rem' }}>
                <span className="data-label">Traditional IRA</span>
                <span className="data-value">${taxInputs.deductionTradIRA.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row" style={{ paddingTop: '0.1rem', marginBottom: '0.5rem' }}>
                <span className="data-label">Roth IRA</span>
                <span className="data-value">${taxInputs.contributionRothIRA.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              <div className="data-row" style={{ paddingTop: '0.5rem', marginBottom: '1rem', borderTop: '1px dotted var(--border-color)', fontWeight: '600', color: 'var(--text-primary)' }}>
                <span className="data-label">Retirement Subtotal</span>
                <span className="data-value">${totalRetirementSavings.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>

              <h3 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>Personal Savings & Cash</h3>
              <div className="data-row" style={{ paddingBottom: '0.1rem' }}>
                <span className="data-label">From Monthly Budget</span>
                <span className="data-value">${yearlyPersonalSavings.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
              {taxInputs.annualBonus > 0 && (
                <div className="data-row">
                  <span className="data-label">Net Year-End Bonus <br/><span className="text-muted" style={{fontSize: '0.75rem'}}>(After taxes & IRA funding)</span></span>
                  <span className="data-value">${netBonus.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
                </div>
              )}

              <div className="data-row highlight" style={{ marginTop: '1.5rem' }}>
                <span className="data-label">Total Annual Savings</span>
                <span className="data-value" style={{ color: 'var(--success)' }}>+${totalYearlySavings.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}</span>
              </div>
            </div>

            <div className="panel">
              <h2>Monthly Cashflow Overview</h2>
              <div className="chart-container">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 0, right: 20, left: 0, bottom: 0 }} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-color)" />
                    <XAxis type="number" tick={{ fill: 'var(--text-tertiary)', fontSize: 12 }} />
                    <YAxis dataKey="name" type="category" width={100} tick={{ fill: 'var(--text-secondary)', fontSize: 12, fontWeight: 500 }} />
                    <Tooltip cursor={{fill: 'transparent'}} contentStyle={{ backgroundColor: 'var(--panel-bg)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius)' }} />
                    <Bar dataKey="amount" radius={[0, 4, 4, 0]}>
                      { chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={index === 0 ? 'var(--text-primary)' : 'var(--text-tertiary)'} />) }
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

          </div>

        </div>
      </section>
      
    </div>
  );
}

export default App;
