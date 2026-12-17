/**
 * One way in for employee records that come from outside CRMX: an Excel or CSV upload,
 * SAP SuccessFactors, or Salesforce. Each source turns its rows into IncomingEmployee
 * records, and this file decides what to create, what to update and what to refuse, the
 * same way for all of them.
 *
 * - A person is matched by the source's own id first, then by employee number, then by work email,
 *   so a second sync updates people instead of duplicating them.
 * - Departments are matched by code, then by name, and created when missing.
 * - Managers are linked in a second pass, once everyone in the batch exists.
 * - New hires count against the company's plan; the whole batch is refused up front if it
 *   would go past the limit, so a half-imported company never happens.
 */
import { Types } from 'mongoose';
import { Employee, Department, User, Session } from '@super-crm/database';
import { BadRequestError } from '../middleware/errorHandler';
import { seatsLeft, seatLimit, seatsInUse, EMPLOYED_STATUSES } from './tenant-access';

export interface IncomingEmployee {
  /** The row's own id in the source system (SAP userId, Salesforce Id). */
  externalId?: string;
  employeeNumber?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  departmentCode?: string;
  departmentName?: string;
  jobTitle?: string;
  hireDate?: Date | null;
  dateOfBirth?: Date | null;
  gender?: string;
  employmentType?: string;
  status?: string;
  city?: string;
  country?: string;
  /** Points at the manager by the manager's external id, employee number or email. */
  managerRef?: string;
  /** Where the row came from, for error messages: "row 14", "SAP user 1023". */
  label?: string;
}

export interface SyncResult {
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  failed: number;
  departmentsCreated: number;
  managersLinked: number;
  errors: Array<{ row: string; error: string }>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'TEMPORARY', 'FREELANCE'];
const STATUSES = ['ACTIVE', 'ON_LEAVE', 'PROBATION', 'NOTICE_PERIOD', 'TERMINATED', 'RESIGNED', 'RETIRED', 'DECEASED'];
const GENDERS: Record<string, string> = { m: 'MALE', male: 'MALE', f: 'FEMALE', female: 'FEMALE', o: 'OTHER', other: 'OTHER', u: 'PREFER_NOT_TO_SAY', d: 'OTHER' };

const clean = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());

export function normalizeEmploymentType(v: unknown): string | undefined {
  const s = clean(v).toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (EMPLOYMENT_TYPES.includes(s)) return s;
  if (/^(FT|PERMANENT|REGULAR)$/.test(s)) return 'FULL_TIME';
  if (/^(PT)$/.test(s)) return 'PART_TIME';
  if (/CONTRACT|CONSULT/.test(s)) return 'CONTRACT';
  if (/INTERN|TRAINEE/.test(s)) return 'INTERN';
  return undefined;
}

export function normalizeStatus(v: unknown): string | undefined {
  const s = clean(v).toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return undefined;
  if (STATUSES.includes(s)) return s;
  if (['T', 'INACTIVE', 'FALSE', 'LEFT', 'EXITED', 'SEPARATED'].includes(s)) return 'TERMINATED';
  if (['A', 'TRUE', 'EMPLOYED'].includes(s)) return 'ACTIVE';
  if (s === 'U') return 'ON_LEAVE';
  return undefined;
}

export function normalizeGender(v: unknown): string | undefined {
  return GENDERS[clean(v).toLowerCase()];
}

function departmentCodeFor(name: string) {
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20);
  return base || 'DEPT';
}

export async function syncEmployees(
  tenantId: string,
  rows: IncomingEmployee[],
  opts: { source: 'EXCEL' | 'SAP' | 'SALESFORCE' | 'CSV'; updateExisting?: boolean; createDepartments?: boolean } = { source: 'EXCEL' },
): Promise<SyncResult> {
  const updateExisting = opts.updateExisting !== false;
  const createDepartments = opts.createDepartments !== false;
  const tid = new Types.ObjectId(tenantId);
  const result: SyncResult = { total: rows.length, created: 0, updated: 0, unchanged: 0, failed: 0, departmentsCreated: 0, managersLinked: 0, errors: [] };
  const fail = (r: IncomingEmployee, i: number, error: string) => {
    result.failed++;
    result.errors.push({ row: r.label || `row ${i + 1}`, error });
  };

  // Everyone the company already has, keyed every way a row can point at them.
  const existing = await Employee.find({ tenantId: tid, deletedAt: null })
    .select('_id employeeNumber email externalId status departmentId').lean();
  const byExt = new Map<string, any>(); const byNum = new Map<string, any>(); const byEmail = new Map<string, any>();
  for (const e of existing as any[]) {
    if (e.externalId) byExt.set(String(e.externalId), e);
    byNum.set(String(e.employeeNumber).toLowerCase(), e);
    byEmail.set(String(e.email).toLowerCase(), e);
  }
  const findExisting = (r: IncomingEmployee) =>
    (r.externalId && byExt.get(r.externalId)) || (r.employeeNumber && byNum.get(r.employeeNumber.toLowerCase())) || (r.email && byEmail.get(r.email.toLowerCase()));

  // Check every row before writing anything.
  const valid: Array<{ r: IncomingEmployee; i: number; match: any }> = [];
  const seenKeys = new Set<string>();
  rows.forEach((r, i) => {
    r.email = clean(r.email).toLowerCase() || undefined;
    r.employeeNumber = clean(r.employeeNumber) || undefined;
    r.externalId = clean(r.externalId) || undefined;
    const missing = ['firstName', 'lastName', 'email'].filter((k) => !clean((r as any)[k]));
    if (missing.length) return fail(r, i, `Missing ${missing.join(', ')}`);
    if (!EMAIL_RE.test(r.email!)) return fail(r, i, `Email "${r.email}" doesn't look like an email address`);
    const key = r.externalId || r.employeeNumber || r.email!;
    if (seenKeys.has(key) || seenKeys.has(r.email!)) return fail(r, i, `Appears twice in this import (${key})`);
    seenKeys.add(key); seenKeys.add(r.email!);
    const match = findExisting(r);
    if (!match && !r.hireDate) r.hireDate = new Date();
    valid.push({ r, i, match });
  });

  // The plan limit: count only new people who will be employed.
  const employedNew = valid.filter(({ r, match }) => !match && (EMPLOYED_STATUSES as readonly string[]).includes(normalizeStatus(r.status) || 'ACTIVE')).length;
  const left = await seatsLeft(tenantId);
  if (employedNew > left) {
    const [limit, inUse] = await Promise.all([seatLimit(tenantId), seatsInUse(tenantId)]);
    throw new BadRequestError(
      `This import would add ${employedNew} employees, but the plan allows ${limit} and the company has ${inUse}. Nothing was imported. Ask your CRMX account manager to raise the limit, or import fewer people.`,
      { code: 'SEAT_LIMIT', limit, inUse, adding: employedNew },
    );
  }

  // Departments: by code, then by name; create the missing ones.
  const depts = await Department.find({ tenantId: tid, deletedAt: null }).select('_id code name').lean();
  const deptByCode = new Map(depts.map((d: any) => [String(d.code).toLowerCase(), d._id]));
  const deptByName = new Map(depts.map((d: any) => [String(d.name).toLowerCase(), d._id]));
  let fallbackDept: Types.ObjectId | null = null;
  const resolveDept = async (r: IncomingEmployee): Promise<Types.ObjectId | null> => {
    const code = clean(r.departmentCode); const name = clean(r.departmentName);
    if (code && deptByCode.has(code.toLowerCase())) return deptByCode.get(code.toLowerCase());
    if (name && deptByName.has(name.toLowerCase())) return deptByName.get(name.toLowerCase());
    if (code && !name && deptByName.has(code.toLowerCase())) return deptByName.get(code.toLowerCase());
    if ((code || name) && createDepartments) {
      let newCode = code || departmentCodeFor(name);
      while (deptByCode.has(newCode.toLowerCase())) newCode = `${newCode}-${Math.floor(Math.random() * 90 + 10)}`;
      const d = await Department.create({ tenantId: tid, name: name || code, code: newCode, isActive: true });
      deptByCode.set(newCode.toLowerCase(), d._id); deptByName.set((name || code).toLowerCase(), d._id);
      result.departmentsCreated++;
      return d._id as Types.ObjectId;
    }
    if (code || name) return null;
    // No department given: put new people in "Unassigned" so they can be sorted later.
    if (!fallbackDept) {
      fallbackDept = deptByCode.get('unassigned') || deptByName.get('unassigned') || null;
      if (!fallbackDept) {
        const d = await Department.create({ tenantId: tid, name: 'Unassigned', code: 'UNASSIGNED', isActive: true });
        deptByCode.set('unassigned', d._id); result.departmentsCreated++;
        fallbackDept = d._id as Types.ObjectId;
      }
    }
    return fallbackDept;
  };

  // Employee numbers for people who come without one.
  let nextNumber = (await Employee.countDocuments({ tenantId: tid })) + 1;
  const freshNumber = () => {
    let n: string;
    do { n = `EMP${String(nextNumber++).padStart(5, '0')}`; } while (byNum.has(n.toLowerCase()));
    return n;
  };

  const written: Array<{ r: IncomingEmployee; id: Types.ObjectId }> = [];
  for (const { r, i, match } of valid) {
    try {
      const fields: Record<string, any> = {
        firstName: clean(r.firstName),
        lastName: clean(r.lastName),
        email: r.email,
      };
      if (r.phone) fields.phone = clean(r.phone);
      if (r.dateOfBirth) fields.dateOfBirth = r.dateOfBirth;
      const gender = normalizeGender(r.gender); if (gender) fields.gender = gender;
      const type = normalizeEmploymentType(r.employmentType); if (type) fields.employmentType = type;
      const status = normalizeStatus(r.status); if (status) fields.status = status;
      if (r.jobTitle) fields['customFields.jobTitle'] = clean(r.jobTitle);
      if (r.city) fields['currentAddress.city'] = clean(r.city);
      if (r.country) fields['currentAddress.country'] = clean(r.country);
      if (r.externalId) { fields.externalId = r.externalId; fields[`externalIds.${opts.source}`] = r.externalId; }
      if (r.departmentCode || r.departmentName) {
        const dept = await resolveDept(r);
        if (!dept) { fail(r, i, `Department "${r.departmentCode || r.departmentName}" not found`); continue; }
        fields.departmentId = dept;
      }

      if (match) {
        if (!updateExisting) { result.unchanged++; written.push({ r, id: match._id }); continue; }
        // A rehire through an import still takes a seat; that was counted above only for new people.
        if (fields.status && (EMPLOYED_STATUSES as readonly string[]).includes(fields.status) && !(EMPLOYED_STATUSES as readonly string[]).includes(match.status) && (await seatsLeft(tenantId)) < 1) {
          fail(r, i, 'Bringing this person back would go past the plan limit'); continue;
        }
        if (r.hireDate) fields.hireDate = r.hireDate;
        const leaving = fields.status && !(EMPLOYED_STATUSES as readonly string[]).includes(fields.status) && (EMPLOYED_STATUSES as readonly string[]).includes(match.status);
        if (leaving) { fields.terminationDate = new Date(); fields.lastWorkingDay = fields.terminationDate; }
        // Write without touching updatedAt, so a re-import of the same data counts as unchanged.
        const res = await Employee.updateOne({ _id: match._id, tenantId: tid }, { $set: fields }, { runValidators: true, timestamps: false });
        if (res.modifiedCount) {
          result.updated++;
          await Employee.updateOne({ _id: match._id }, { $set: { updatedAt: new Date() } }, { timestamps: false });
        } else result.unchanged++;
        if (fields.status) match.status = fields.status;
        if (leaving) {
          // Someone who left in SAP or Salesforce loses CRMX access too.
          const users = await User.find({ tenantId: tid, employeeId: match._id }).select('_id').lean();
          if (users.length) {
            await User.updateMany({ _id: { $in: users.map((u: any) => u._id) } }, { status: 'INACTIVE' });
            await Session.deleteMany({ userId: { $in: users.map((u: any) => u._id) } });
          }
        }
        written.push({ r, id: match._id });
      } else {
        if (!fields.departmentId) fields.departmentId = await resolveDept(r);
        const doc: Record<string, any> = {
          tenantId: tid,
          employeeNumber: r.employeeNumber || freshNumber(),
          hireDate: r.hireDate,
          status: fields.status || 'ACTIVE',
          employmentType: fields.employmentType || 'FULL_TIME',
        };
        for (const [k, v] of Object.entries(fields)) {
          if (k.includes('.')) {
            const [a, b] = k.split('.');
            doc[a] = { ...(doc[a] || {}), [b]: v };
          } else doc[k] = v;
        }
        const created = await Employee.create(doc);
        byNum.set(String(created.employeeNumber).toLowerCase(), created);
        byEmail.set(String(created.email).toLowerCase(), created);
        if (r.externalId) byExt.set(r.externalId, created);
        result.created++;
        written.push({ r, id: created._id as Types.ObjectId });
      }
    } catch (e: any) {
      const msg = e?.code === 11000 ? 'An employee with this employee number or email already exists' : e.message;
      fail(r, i, msg);
    }
  }

  // Second pass: managers, now that everyone exists.
  for (const { r, id } of written) {
    const ref = clean(r.managerRef);
    if (!ref) continue;
    const mgr = byExt.get(ref) || byNum.get(ref.toLowerCase()) || byEmail.get(ref.toLowerCase());
    if (!mgr) { result.errors.push({ row: r.label || r.email || '', error: `Manager "${ref}" not found; imported without a manager` }); continue; }
    if (String(mgr._id) === String(id)) continue;
    await Employee.updateOne({ _id: id, tenantId: tid }, { $set: { managerId: mgr._id } });
    result.managersLinked++;
  }

  return result;
}
