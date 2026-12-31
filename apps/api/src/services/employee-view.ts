import { AuthRequest, hasFullAccess, hasPermission } from '../middleware/auth';

// Bank details, PAN and tax choices are seen only by the person, HR with full employee access,
// and people with payroll access. Pay is seen only by the person and people with payroll access.
const PRIVATE_FIELDS = ['bankName', 'bankAccountNumber', 'bankRoutingNumber', 'bankIban', 'bankSwift', 'taxId', 'taxFilingStatus', 'taxRegime', 'taxDeclarations'];
// Home and family details are for the person, HR and their direct manager.
const PERSONAL_FIELDS = ['personalEmail', 'dateOfBirth', 'maritalStatus', 'nationality', 'bloodGroup', 'currentAddress', 'permanentAddress', 'emergencyContact', 'leaveBalances'];

const idOf = (v: any) => (v ? String(v._id ?? v.id ?? v) : '');

/** An employee record with only the fields the signed-in person may see. */
export function forViewer(req: AuthRequest, doc: any): any {
  if (!doc) return doc;
  const out = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const me = req.user!.employeeId ? String(req.user!.employeeId) : '';
  const self = Boolean(me) && me === idOf(out);
  const payroll = hasPermission(req, 'payroll:read');
  const hr = payroll || hasFullAccess(req, 'employees');
  if (!self && !hr) for (const f of PRIVATE_FIELDS) delete out[f];
  if (!self && !payroll) delete out.salaryRecords;
  const manager = Boolean(me) && me === idOf(out.managerId ?? out.manager);
  if (!self && !hr && !manager && !hasPermission(req, 'employees:update')) for (const f of PERSONAL_FIELDS) delete out[f];
  return out;
}
