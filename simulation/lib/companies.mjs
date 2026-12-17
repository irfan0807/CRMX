// The made-up customer companies the simulation can build. Everything here is synthetic.

export const PROFILES = {
  supermology: {
    company: 'Supermology Pvt Ltd', slug: 'supermology', domain: 'supermology.in', prefix: 'SPM',
    size: 640, seed: 20261216, hq: 'Bengaluru', founded: '2017-04-01', femaleShare: 0.38,
    workingDaysPerWeek: 5,
    subscription: { tier: 'ENTERPRISE', maxEmployees: 2000, maxAdmins: 10 },
    payroll: { payDay: 30, name: 'Supermology India payroll' },
    why: 'Mid-market Indian tech services company near the middle of the 200-2,000 employee target range: large enough to need pagination, concurrency and multi-level approvals, small enough to run on a laptop.',
    holidays: [
      { name: 'Gandhi Jayanti', date: '2026-10-02', type: 'PUBLIC' },
      { name: 'Vijayadashami', date: '2026-10-20', type: 'PUBLIC' },
      { name: 'Kannada Rajyotsava (Bengaluru)', date: '2026-11-02', type: 'REGIONAL', locations: ['Bengaluru'] },
      { name: 'Deepavali', date: '2026-11-09', type: 'PUBLIC' },
      { name: 'Christmas', date: '2026-12-25', type: 'PUBLIC' },
    ],
    // share = part of total headcount; cities = office split
    departments: [
      { code: 'EXE', name: 'Leadership', share: 0.01, cities: { Bengaluru: 1 } },
      { code: 'ENG', name: 'Engineering', children: [
        { code: 'ENG-PLAT', name: 'Platform Engineering', share: 0.12 },
        { code: 'ENG-PROD', name: 'Product Engineering', share: 0.18 },
        { code: 'ENG-QA', name: 'Quality Engineering', share: 0.08 },
        { code: 'ENG-DATA', name: 'Data and AI', share: 0.07 },
        { code: 'ENG-SRE', name: 'DevOps and SRE', share: 0.05 },
      ], cities: { Bengaluru: 0.55, Pune: 0.2, Hyderabad: 0.25 } },
      { code: 'PRD', name: 'Product and Design', share: 0.05, cities: { Bengaluru: 0.8, Pune: 0.2 } },
      { code: 'SAL', name: 'Sales', children: [
        { code: 'SAL-ENT', name: 'Enterprise Sales', share: 0.05 },
        { code: 'SAL-INS', name: 'Inside Sales', share: 0.05 },
      ], cities: { Gurugram: 0.4, Bengaluru: 0.3, Chennai: 0.15, Pune: 0.15 } },
      { code: 'MKT', name: 'Marketing', share: 0.04, cities: { Bengaluru: 0.7, Gurugram: 0.3 } },
      { code: 'CS', name: 'Customer Success and Support', share: 0.09, cities: { Chennai: 0.5, Bengaluru: 0.5 } },
      { code: 'FIN', name: 'Finance and Accounts', share: 0.03, cities: { Bengaluru: 1 } },
      { code: 'HR', name: 'People and HR', share: 0.03, cities: { Bengaluru: 0.8, Hyderabad: 0.2 } },
      { code: 'OPS', name: 'Operations and Admin', share: 0.06, cities: { Bengaluru: 0.5, Chennai: 0.2, Pune: 0.15, Hyderabad: 0.15 } },
      { code: 'IT', name: 'IT and Security', share: 0.03, cities: { Bengaluru: 1 } },
      { code: 'LEG', name: 'Legal and Compliance', share: 0.01, cities: { Bengaluru: 1 } },
    ],
    // Annual CTC bands in INR by level (made-up, mid-market Bengaluru-like)
    levels: {
      1: { title: 'Associate', ctc: [420000, 750000] },
      2: { title: 'Engineer / Executive', ctc: [700000, 1300000] },
      3: { title: 'Senior', ctc: [1200000, 2100000] },
      4: { title: 'Lead', ctc: [2000000, 3200000] },
      5: { title: 'Manager', ctc: [2800000, 4500000] },
      6: { title: 'Director', ctc: [5000000, 8000000] },
      7: { title: 'Chief', ctc: [9000000, 15000000] },
    },
    icLevelMix: [[1, 30], [2, 40], [3, 30]],
    padTeam: 'ENG-PROD',
    joiners: 18, joinTeams: ['ENG-PROD', 'ENG-PLAT', 'ENG-QA', 'ENG-DATA', 'CS', 'SAL-INS', 'OPS'],
    exits: 12,
    moves: 10, moveFrom: ['ENG-PLAT', 'ENG-PROD', 'ENG-QA', 'ENG-DATA', 'ENG-SRE'], moveTo: ['ENG-PLAT', 'ENG-PROD', 'ENG-DATA', 'ENG-SRE'],
    revisions: [12, 3],
    leaveTypes: [
      { code: 'CL', name: 'Casual Leave', defaultDays: 12, maxConsecutive: 3, isPaid: true },
      { code: 'SL', name: 'Sick Leave', defaultDays: 12, isPaid: true },
      { code: 'EL', name: 'Earned Leave', defaultDays: 18, allowCarryForward: true, maxCarryForward: 30, isPaid: true },
      { code: 'ML', name: 'Maternity Leave', defaultDays: 182, applicableGender: 'FEMALE', isPaid: true },
      { code: 'PTL', name: 'Paternity Leave', defaultDays: 5, applicableGender: 'MALE', isPaid: true },
    ],
  },

  // A second, quite different customer: smaller, lower-paid, six-day week, warehouses in four
  // states, a cheaper plan with a 300-employee cap, and the same department and leave codes as
  // Supermology (HR, FIN, OPS, CL, SL, EL...) with different rules behind them.
  kairos: {
    company: 'Kairos Logistics Pvt Ltd', slug: 'kairos', domain: 'kairoslogistics.in', prefix: 'KRS',
    size: 260, seed: 20261217, hq: 'Chennai', founded: '2019-06-01', femaleShare: 0.24,
    workingDaysPerWeek: 6,
    subscription: { tier: 'PROFESSIONAL', maxEmployees: 300, maxAdmins: 3 },
    payroll: { payDay: 7, name: 'Kairos monthly payroll' },
    why: 'Smaller logistics company at the low end of the 200-2,000 target range, chosen to differ from Supermology in every setting that could leak between customers: work week, pay levels (ESI applies), states (West Bengal and Maharashtra professional tax), holidays, leave rules and plan limits.',
    holidays: [
      { name: 'Gandhi Jayanti', date: '2026-10-02', type: 'PUBLIC' },
      { name: 'Ayudha Pooja', date: '2026-10-19', type: 'PUBLIC' },
      { name: 'Deepavali', date: '2026-11-09', type: 'PUBLIC' },
      { name: 'Kairos Foundation Day', date: '2026-11-24', type: 'COMPANY' },
      { name: 'Christmas', date: '2026-12-25', type: 'PUBLIC' },
    ],
    departments: [
      { code: 'EXE', name: 'Leadership', share: 0.01, cities: { Chennai: 1 } },
      { code: 'OPS', name: 'Operations', children: [
        { code: 'OPS-WH', name: 'Warehousing', share: 0.38 },
        { code: 'OPS-FLT', name: 'Fleet and Transport', share: 0.2 },
        { code: 'OPS-DSP', name: 'Dispatch and Control Tower', share: 0.1 },
      ], cities: { Chennai: 0.4, Mumbai: 0.3, Kolkata: 0.2, Hyderabad: 0.1 } },
      { code: 'SAL', name: 'Sales and Key Accounts', share: 0.06, cities: { Mumbai: 0.5, Chennai: 0.5 } },
      { code: 'CS', name: 'Customer Service', share: 0.08, cities: { Chennai: 0.7, Kolkata: 0.3 } },
      { code: 'FIN', name: 'Finance and Billing', share: 0.05, cities: { Chennai: 1 } },
      { code: 'HR', name: 'People Operations', share: 0.03, cities: { Chennai: 1 } },
      { code: 'IT', name: 'Technology', share: 0.05, cities: { Chennai: 0.6, Hyderabad: 0.4 } },
    ],
    levels: {
      1: { title: 'Associate', ctc: [216000, 312000] },
      2: { title: 'Executive', ctc: [360000, 600000] },
      3: { title: 'Senior Executive', ctc: [600000, 900000] },
      4: { title: 'Supervisor', ctc: [900000, 1400000] },
      5: { title: 'Manager', ctc: [1400000, 2400000] },
      6: { title: 'Head', ctc: [3000000, 4800000] },
      7: { title: 'Chief', ctc: [6000000, 9000000] },
    },
    icLevelMix: [[1, 60], [2, 30], [3, 10]],
    padTeam: 'OPS-WH',
    joiners: 10, joinTeams: ['OPS-WH', 'OPS-FLT', 'OPS-DSP', 'CS'],
    exits: 9,
    moves: 5, moveFrom: ['OPS-WH', 'OPS-FLT', 'OPS-DSP'], moveTo: ['OPS-WH', 'OPS-FLT', 'OPS-DSP'],
    revisions: [6, 2],
    leaveTypes: [
      { code: 'CL', name: 'Casual Leave', defaultDays: 8, maxConsecutive: 2, isPaid: true },
      { code: 'SL', name: 'Sick Leave', defaultDays: 10, isPaid: true },
      { code: 'EL', name: 'Earned Leave', defaultDays: 15, allowCarryForward: true, maxCarryForward: 45, isPaid: true },
      { code: 'ML', name: 'Maternity Leave', defaultDays: 182, applicableGender: 'FEMALE', isPaid: true },
      { code: 'PTL', name: 'Paternity Leave', defaultDays: 7, applicableGender: 'MALE', isPaid: true },
    ],
  },
};

/** Which company a simulation run is for, and where its data and results live. */
export function runTarget(env = process.env) {
  const company = env.SIM_COMPANY || 'supermology';
  return { company, dataFile: `data/${company}.json`, resultsDir: env.SIM_RESULTS || 'results' };
}

/** The made-up password every synthetic employee of a company signs in with, e.g. Kairos@2026. */
export function userPassword(meta) { return `${meta.company.split(' ')[0]}@2026`; }
