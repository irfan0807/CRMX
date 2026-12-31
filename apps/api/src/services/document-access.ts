import fs from 'fs';
import { AuthRequest, hasPermission } from '../middleware/auth';
import { seesWholeCompany } from './access-scope';

/**
 * Who may see a document:
 * - the person it is about, and whoever uploaded it;
 * - HR and admins (documents write or manage, or the read-only "documents:read-all");
 * - a file marked confidential needs documents:manage when it is about someone else.
 * A company file (not about one person) that isn't confidential is open to anyone with documents:read.
 */
export function visibleDocuments(req: AuthRequest): Record<string, any> {
  if (hasPermission(req, 'documents:manage')) return {};
  const mine: Record<string, any>[] = [{ uploadedById: req.user!.id }];
  if (req.user!.employeeId) mine.push({ employeeId: req.user!.employeeId });
  const open = { isConfidential: { $ne: true } };
  if (seesWholeCompany(req, 'documents', 'documents:update')) return { $or: [...mine, open] };
  if (hasPermission(req, 'documents:read')) return { $or: [...mine, { ...open, employeeId: null }] };
  return { $or: mine };
}

/** Whether the caller may change a document (or delete it) that they can already see. */
export function mayChangeDocument(req: AuthRequest, document: any, action: 'update' | 'delete'): boolean {
  if (hasPermission(req, 'documents:manage')) return true;
  if (req.user!.employeeId && String(document.employeeId) === req.user!.employeeId) return true;
  return !document.isConfidential && hasPermission(req, `documents:${action}`);
}

/** The document as sent to clients: a link that works, and no server file path. */
export function forClient(document: any): any {
  if (!document) return document;
  const out = typeof document.toJSON === 'function' ? document.toJSON() : { ...document };
  delete out.filePath;
  out.fileUrl = `/api/v1/documents/${out._id}/file`;
  return out;
}

/** Removes files that were received for a request that was then refused. */
export function discardUploads(req: any) {
  const files = [req.file, ...(Array.isArray(req.files) ? req.files : [])].filter(Boolean);
  for (const f of files) fs.rm(f.path, { force: true }, () => undefined);
}
