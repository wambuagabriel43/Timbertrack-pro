import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  AuditContext,
  AuditLog,
  ProjectShare,
  ShareScope,
} from '../types';

export const SHARE_QUERY_PARAM = 'share';

export const SHARE_SCOPE_OPTIONS: {
  value: ShareScope;
  label: string;
  description: string;
}[] = [
  {
    value: 'full',
    label: 'Full access',
    description: 'Project briefing AND all media / photos',
  },
  {
    value: 'briefing',
    label: 'Briefing only',
    description: 'Brief, scope, notes and key dates only',
  },
  {
    value: 'media',
    label: 'Media & photos only',
    description: 'Photo and video gallery only',
  },
];

export function scopeLabel(scope: ShareScope): string {
  return SHARE_SCOPE_OPTIONS.find((o) => o.value === scope)?.label ?? 'Shared';
}

export function canViewBriefing(scope: ShareScope): boolean {
  return scope === 'full' || scope === 'briefing';
}

export function canViewMedia(scope: ShareScope): boolean {
  return scope === 'full' || scope === 'media';
}

function randomToken(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildShareUrl(token: string): string {
  if (typeof window === 'undefined') return `?${SHARE_QUERY_PARAM}=${token}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?${SHARE_QUERY_PARAM}=${token}`;
}

export function buildWhatsAppShareUrl(token: string, projectName: string): string {
  const url = buildShareUrl(token);
  const text = `Hi! Here is the shared project "${projectName}" on TimberTrack:\n${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy method
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.top = '-1000px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export async function createProjectShare(input: {
  projectId: string;
  projectName: string;
  scope: ShareScope;
  canEdit: boolean;
  label?: string;
  createdBy: string;
}): Promise<ProjectShare> {
  const token = randomToken();
  const share: ProjectShare = {
    id: token,
    projectId: input.projectId,
    projectName: input.projectName,
    scope: input.scope,
    canEdit: input.canEdit,
    label: input.label?.trim() || undefined,
    createdBy: input.createdBy,
    createdAt: new Date().toISOString(),
    revoked: false,
    viewCount: 0,
  };

  const payload = JSON.parse(JSON.stringify(share)) as ProjectShare;
  await setDoc(doc(db, 'project_shares', token), payload);
  return share;
}

export async function getProjectShare(token: string): Promise<ProjectShare | null> {
  const snap = await getDoc(doc(db, 'project_shares', token));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<ProjectShare, 'id'>) };
}

export function isShareActive(share: ProjectShare): boolean {
  if (share.revoked) return false;
  if (share.expiresAt && new Date(share.expiresAt).getTime() < Date.now()) return false;
  return true;
}

export function subscribeToProjectShares(
  projectId: string,
  callback: (shares: ProjectShare[]) => void,
): () => void {
  const q = query(collection(db, 'project_shares'), where('projectId', '==', projectId));
  return onSnapshot(
    q,
    (snapshot) => {
      const shares = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProjectShare, 'id'>),
      }));
      shares.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      callback(shares);
    },
    (error) => console.error('Failed to subscribe to project shares:', error),
  );
}

export async function updateProjectShare(
  token: string,
  patch: Partial<Pick<ProjectShare, 'scope' | 'canEdit' | 'label' | 'revoked'>>,
): Promise<void> {
  await updateDoc(doc(db, 'project_shares', token), JSON.parse(JSON.stringify(patch)));
}

export async function deleteProjectShare(token: string): Promise<void> {
  await deleteDoc(doc(db, 'project_shares', token));
}

export async function registerShareAccess(share: ProjectShare): Promise<void> {
  try {
    await updateDoc(doc(db, 'project_shares', share.id), {
      lastAccessedAt: new Date().toISOString(),
      viewCount: (share.viewCount || 0) + 1,
    });
  } catch (error) {
    console.error('Failed to register share access:', error);
  }
}

// --- AUDIT LOGGING ---

export async function recordAudit(params: {
  projectId: string;
  context: AuditContext;
  action: AuditLog['action'];
  entity: string;
  entityId?: string;
  summary: string;
  changes?: AuditLog['changes'];
}): Promise<void> {
  try {
    const payload = JSON.parse(
      JSON.stringify({
        projectId: params.projectId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId,
        summary: params.summary,
        changes: params.changes,
        context: params.context,
        timestamp: new Date().toISOString(),
      }),
    );
    await addDoc(collection(db, 'audit_logs'), payload);
  } catch (error) {
    // Logging must never break the user's action.
    console.error('Failed to record audit log:', error);
  }
}

export function subscribeToAuditLogs(
  projectId: string,
  callback: (logs: AuditLog[]) => void,
  max = 100,
): () => void {
  const q = query(collection(db, 'audit_logs'), where('projectId', '==', projectId));
  return onSnapshot(
    q,
    (snapshot) => {
      const logs = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLog, 'id'>),
      }));
      logs.sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
      callback(logs.slice(0, max));
    },
    (error) => console.error('Failed to subscribe to audit logs:', error),
  );
}

export function appAuditContext(user: { id: string; name: string; email?: string }): AuditContext {
  return {
    source: 'app',
    actorId: user.id,
    actorName: user.name,
    actorEmail: user.email,
  };
}
