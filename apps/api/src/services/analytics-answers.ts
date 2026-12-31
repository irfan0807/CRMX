import { Types } from 'mongoose';
import { db } from '../config/database';
import { tenantToday } from './tenant-time';
import { EMPLOYED_STATUSES } from './tenant-access';

export interface Answer {
  /** A sentence to show the person. */
  answer: string;
  /** The figures behind it. */
  data?: Array<{ label: string; value: number | string }>;
}

const rupees = (n: number) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n)}`;
const label = (status: string) => status.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const working = (tenantId: Types.ObjectId) => ({ tenantId, deletedAt: null, status: { $in: [...EMPLOYED_STATUSES] } });

async function departmentNames(tenantId: Types.ObjectId): Promise<Map<string, string>> {
  const rows = await db.Department.find({ tenantId }).select('name').lean();
  return new Map(rows.map((d: any) => [String(d._id), d.name]));
}

export async function headcountByDepartment(tenantId: Types.ObjectId): Promise<Array<{ label: string; value: number }>> {
  const names = await departmentNames(tenantId);
  const rows = await db.Employee.aggregate([
    { $match: working(tenantId) },
    { $group: { _id: '$departmentId', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ]);
  return rows.map((r: any) => ({ label: names.get(String(r._id)) || 'No department', value: r.count }));
}

const EXAMPLES = 'how many employees you have, headcount by department, attendance today or this month, pending leave, average salary by department, people who left, last month\'s payroll, or top performers';

type Rule = [(q: string) => boolean, (tenantId: Types.ObjectId) => Promise<Answer>];
const has = (...words: string[]) => (q: string) => words.every((w) => new RegExp(w).test(q));

// The first rule that fits answers, so the narrower ones stand first.
const RULES: Rule[] = [
  [has('salar|\\bpay\\b|earn', 'average|avg|mean|department'), async (tenantId) => {
    const names = await departmentNames(tenantId);
    const rows = await db.SalaryRecord.aggregate([
      { $match: { tenantId, status: 'ACTIVE' } },
      { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'e' } },
      { $unwind: '$e' },
      { $match: { 'e.deletedAt': null, 'e.status': { $in: [...EMPLOYED_STATUSES] } } },
      { $group: { _id: '$e.departmentId', avg: { $avg: '$basicSalary' }, n: { $sum: 1 } } },
      { $sort: { avg: -1 } },
    ]);
    if (!rows.length) return { answer: 'No salaries are recorded yet.' };
    const people = rows.reduce((n: number, r: any) => n + r.n, 0);
    const avg = rows.reduce((n: number, r: any) => n + r.avg * r.n, 0) / people;
    return {
      answer: `The average basic salary is ${rupees(avg)} a month across ${people} people with a salary on record.`,
      data: rows.map((r: any) => ({ label: names.get(String(r._id)) || 'No department', value: rupees(r.avg) })),
    };
  }],
  [has('payroll|payslip|wage bill|salary cost'), async (tenantId) => {
    const rows = await db.Payslip.aggregate([
      { $match: { tenantId, status: { $ne: 'CANCELLED' } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$payPeriodStart' } }, net: { $sum: '$netSalary' }, gross: { $sum: '$grossSalary' }, n: { $sum: 1 } } },
      { $sort: { _id: -1 } }, { $limit: 3 },
    ]);
    if (!rows.length) return { answer: 'No payslips have been made yet.' };
    const last = rows[0];
    return {
      answer: `The latest payroll, ${last._id}, came to ${rupees(last.net)} net (${rupees(last.gross)} gross) for ${last.n} payslips.`,
      data: rows.map((r: any) => ({ label: r._id, value: rupees(r.net) })),
    };
  }],
  [has('leave', 'pending|waiting|approv|request'), async (tenantId) => {
    const n = await db.LeaveRequest.countDocuments({ tenantId, status: 'PENDING' });
    return { answer: n === 1 ? '1 leave request is waiting for approval.' : `${n} leave requests are waiting for approval.` };
  }],
  [has('attendance|present|absent', 'today'), async (tenantId) => {
    const today = await tenantToday(String(tenantId));
    const rows = await db.AttendanceRecord.aggregate([
      { $match: { tenantId, date: { $gte: new Date(today), $lt: new Date(Date.parse(today) + 86400000) } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { count: -1 } },
    ]);
    const n = rows.reduce((sum: number, r: any) => sum + r.count, 0);
    if (!n) return { answer: 'No attendance has been recorded today yet.' };
    return { answer: `${n} attendance records so far today.`, data: rows.map((r: any) => ({ label: label(r._id), value: r.count })) };
  }],
  [has('attendance|absen'), async (tenantId) => {
    const names = await departmentNames(tenantId);
    const month = (await tenantToday(String(tenantId))).slice(0, 7);
    const rows = await db.AttendanceRecord.aggregate([
      { $match: { tenantId, date: { $gte: new Date(`${month}-01`) }, status: { $nin: ['HOLIDAY', 'WEEKEND', 'ON_LEAVE'] } } },
      { $lookup: { from: 'employees', localField: 'employeeId', foreignField: '_id', as: 'e' } },
      { $unwind: '$e' },
      { $group: { _id: '$e.departmentId', days: { $sum: 1 }, came: { $sum: { $cond: [{ $eq: ['$status', 'ABSENT'] }, 0, 1] } } } },
    ]);
    if (!rows.length) return { answer: 'No attendance has been recorded this month yet.' };
    const list = rows.map((r: any) => ({ label: names.get(String(r._id)) || 'No department', rate: (r.came / r.days) * 100 })).sort((a, b) => b.rate - a.rate);
    return {
      answer: `${list[0].label} has the highest attendance this month, at ${list[0].rate.toFixed(1)}%.`,
      data: list.map((r) => ({ label: r.label, value: `${r.rate.toFixed(1)}%` })),
    };
  }],
  [has('turnover|attrition|left|resign|exit'), async (tenantId) => {
    const year = Number((await tenantToday(String(tenantId))).slice(0, 4));
    const rows = await db.Employee.aggregate([
      { $match: { tenantId, terminationDate: { $gte: new Date(Date.UTC(year, 0, 1)), $lte: new Date() } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$terminationDate' } }, count: { $sum: 1 } } }, { $sort: { _id: 1 } },
    ]);
    const n = rows.reduce((sum: number, r: any) => sum + r.count, 0);
    const staff = await db.Employee.countDocuments(working(tenantId));
    if (!n) return { answer: `Nobody has left so far in ${year}.` };
    return {
      answer: `${n} ${n === 1 ? 'person has' : 'people have'} left so far in ${year}. ${staff} are employed now.`,
      data: rows.map((r: any) => ({ label: r._id, value: r.count })),
    };
  }],
  [has('perform|top|best|rating'), async (tenantId) => {
    const rows = await db.PerformanceReview.aggregate([
      { $match: { tenantId, status: { $in: ['SUBMITTED', 'ACKNOWLEDGED', 'COMPLETED'] }, overallRating: { $gt: 0 }, submittedAt: { $gte: new Date(Date.now() - 365 * 86400000) } } },
      { $group: { _id: '$employeeId', rating: { $avg: '$overallRating' } } },
      { $lookup: { from: 'employees', localField: '_id', foreignField: '_id', as: 'e' } },
      { $unwind: '$e' }, { $match: { 'e.deletedAt': null } },
      { $sort: { rating: -1, 'e.lastName': 1 } }, { $limit: 5 },
    ]);
    if (!rows.length) return { answer: 'No performance reviews have been submitted in the last 12 months.' };
    return {
      answer: `${rows[0].e.firstName} ${rows[0].e.lastName} has the highest average review rating of the last 12 months.`,
      data: rows.map((r: any) => ({ label: `${r.e.firstName} ${r.e.lastName}`, value: `${r.rating.toFixed(1)} / 5` })),
    };
  }],
  [has('department'), async (tenantId) => {
    const data = await headcountByDepartment(tenantId);
    if (!data.length) return { answer: 'There are no employees yet.' };
    return { answer: `${data[0].label} is the largest department, with ${data[0].value} ${data[0].value === 1 ? 'person' : 'people'}.`, data };
  }],
  [has('employee|staff|people|headcount', 'count|how many|number|total|headcount'), async (tenantId) => {
    const n = await db.Employee.countDocuments(working(tenantId));
    return { answer: `You have ${n} ${n === 1 ? 'employee' : 'employees'}.` };
  }],
];

/** Answers the questions this screen knows, from the company's own records. No outside service is used. */
export async function answerQuestion(tenantId: Types.ObjectId, question: string): Promise<Answer & { understood: boolean }> {
  const q = question.toLowerCase();
  const rule = RULES.find(([fits]) => fits(q));
  if (rule) return { understood: true, ...(await rule[1](tenantId)) };
  return { understood: false, answer: `I can't answer that one yet. Try asking about ${EXAMPLES}.` };
}
