import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Loader2,
  MessageCircle,
  PencilLine,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Project, ProjectShare, ShareScope, User, AuditContext, AuditLog } from '../types';
import {
  SHARE_SCOPE_OPTIONS,
  appAuditContext,
  buildShareUrl,
  buildWhatsAppShareUrl,
  copyToClipboard,
  createProjectShare,
  deleteProjectShare,
  recordAudit,
  scopeLabel,
  subscribeToAuditLogs,
  subscribeToProjectShares,
  updateProjectShare,
} from '../services/shareService';

interface ShareProjectModalProps {
  project: Project;
  user: User;
  onClose: () => void;
}

const scopeBadge: Record<ShareScope, string> = {
  full: 'bg-emerald-100 text-emerald-700',
  briefing: 'bg-blue-100 text-blue-700',
  media: 'bg-purple-100 text-purple-700',
};

const actionBadge: Record<AuditLog['action'], string> = {
  create: 'bg-emerald-100 text-emerald-700',
  update: 'bg-amber-100 text-amber-700',
  delete: 'bg-red-100 text-red-700',
  view: 'bg-slate-100 text-slate-600',
};

export const ShareProjectModal: React.FC<ShareProjectModalProps> = ({ project, user, onClose }) => {
  const auditContext = useMemo<AuditContext>(() => appAuditContext(user), [user]);

  const [scope, setScope] = useState<ShareScope>('full');
  const [canEdit, setCanEdit] = useState(true);
  const [label, setLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [shareError, setShareError] = useState('');

  const [shares, setShares] = useState<ProjectShare[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [lastCreated, setLastCreated] = useState<ProjectShare | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeToProjectShares(project.id, setShares);
    return () => unsubscribe();
  }, [project.id]);

  useEffect(() => {
    const unsubscribe = subscribeToAuditLogs(project.id, setLogs);
    return () => unsubscribe();
  }, [project.id]);

  const flashCopied = (token: string) => {
    setCopiedToken(token);
    window.setTimeout(() => setCopiedToken((current) => (current === token ? null : current)), 1500);
  };

  const handleCopy = async (token: string) => {
    const ok = await copyToClipboard(buildShareUrl(token));
    if (ok) {
      flashCopied(token);
    } else {
      alert('Automatic copy is blocked on this connection. Select the link and copy it manually.');
    }
  };

  const handleCreate = async () => {
    setShareError('');
    setCreating(true);
    try {
      const share = await createProjectShare({
        projectId: project.id,
        projectName: project.name,
        scope,
        canEdit,
        label,
        createdBy: user.name,
      });
      setLastCreated(share);
      setLabel('');
      await recordAudit({
        projectId: project.id,
        context: auditContext,
        action: 'create',
        entity: 'share',
        entityId: share.id,
        summary: `Created a ${scopeLabel(scope)} share link${canEdit ? ' (editable)' : ' (view only)'}`,
      });
    } catch (err) {
      console.error('Failed to create share:', err);
      setShareError('Could not create the share link. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateScope = async (share: ProjectShare, nextScope: ShareScope) => {
    try {
      await updateProjectShare(share.id, { scope: nextScope });
      await recordAudit({
        projectId: project.id,
        context: auditContext,
        action: 'update',
        entity: 'share',
        entityId: share.id,
        summary: `Changed share permissions to ${scopeLabel(nextScope)}`,
        changes: [{ field: 'scope', from: share.scope, to: nextScope }],
      });
    } catch (err) {
      console.error('Failed to update share scope:', err);
    }
  };

  const handleToggleEdit = async (share: ProjectShare) => {
    try {
      await updateProjectShare(share.id, { canEdit: !share.canEdit });
      await recordAudit({
        projectId: project.id,
        context: auditContext,
        action: 'update',
        entity: 'share',
        entityId: share.id,
        summary: share.canEdit
          ? 'Turned OFF editing for a share link'
          : 'Turned ON editing for a share link',
        changes: [{ field: 'canEdit', from: share.canEdit, to: !share.canEdit }],
      });
    } catch (err) {
      console.error('Failed to toggle share edit:', err);
    }
  };

  const handleToggleRevoke = async (share: ProjectShare) => {
    try {
      await updateProjectShare(share.id, { revoked: !share.revoked });
      await recordAudit({
        projectId: project.id,
        context: auditContext,
        action: 'update',
        entity: 'share',
        entityId: share.id,
        summary: share.revoked ? 'Reactivated a share link' : 'Revoked a share link',
        changes: [{ field: 'revoked', from: !!share.revoked, to: !share.revoked }],
      });
    } catch (err) {
      console.error('Failed to revoke share:', err);
    }
  };

  const handleDelete = async (share: ProjectShare) => {
    if (!confirm('Delete this share link permanently? Anyone using it will lose access.')) return;
    try {
      await deleteProjectShare(share.id);
      await recordAudit({
        projectId: project.id,
        context: auditContext,
        action: 'delete',
        entity: 'share',
        entityId: share.id,
        summary: 'Deleted a share link',
      });
      if (lastCreated?.id === share.id) setLastCreated(null);
    } catch (err) {
      console.error('Failed to delete share:', err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center text-amber-600">
              <Share2 size={20} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Share this project</h3>
              <p className="text-xs text-slate-500">Send a WhatsApp link with the access you choose</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:bg-slate-200 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {/* Create */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">What can they access?</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {SHARE_SCOPE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setScope(option.value)}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      scope === option.value
                        ? 'border-amber-500 bg-amber-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-sm font-semibold text-slate-800">{option.label}</span>
                    <span className="block text-xs text-slate-500 mt-0.5">{option.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <label className="block text-sm font-bold text-slate-700 mb-1">
                  Recipient name / note <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. John — client, Sarah — supplier"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
              <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={canEdit}
                  onChange={(e) => setCanEdit(e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                <PencilLine size={16} className="text-slate-500" />
                <span className="text-sm text-slate-700">Allow editing</span>
              </label>
            </div>

            {shareError && <p className="text-red-500 text-sm">{shareError}</p>}

            <button
              onClick={handleCreate}
              disabled={creating}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white px-5 py-2.5 rounded-lg font-medium transition-colors"
            >
              {creating ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}
              Create share link
            </button>

            {lastCreated && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
                <p className="text-sm font-semibold text-emerald-800 flex items-center gap-2">
                  <Check size={16} /> Link ready — send it via WhatsApp
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    readOnly
                    value={buildShareUrl(lastCreated.id)}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs text-slate-600"
                  />
                  <button
                    onClick={() => handleCopy(lastCreated.id)}
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium hover:bg-emerald-100"
                  >
                    {copiedToken === lastCreated.id ? <Check size={16} /> : <Copy size={16} />}
                    {copiedToken === lastCreated.id ? 'Copied' : 'Copy'}
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(lastCreated.id, project.name)}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 px-3 py-2 bg-[#25D366] text-white rounded-lg text-sm font-semibold hover:brightness-95"
                  >
                    <MessageCircle size={16} /> WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Existing shares */}
          <div>
            <h4 className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-2">
              <Users size={16} /> Active & past links ({shares.length})
            </h4>
            {shares.length === 0 ? (
              <p className="text-sm text-slate-400 py-3">No share links created yet.</p>
            ) : (
              <div className="space-y-2">
                {shares.map((share) => (
                  <div
                    key={share.id}
                    className={`border rounded-lg p-3 ${
                      share.revoked ? 'bg-slate-50 border-slate-200 opacity-70' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2 justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${scopeBadge[share.scope]}`}>
                          {scopeLabel(share.scope)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                            share.canEdit ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {share.canEdit ? 'Can edit' : 'View only'}
                        </span>
                        {share.revoked && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-red-100 text-red-700">
                            Revoked
                          </span>
                        )}
                        <span className="text-sm text-slate-600 truncate">
                          {share.label || 'Untitled link'}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(share.createdAt).toLocaleDateString()}
                        {share.viewCount ? ` • ${share.viewCount} view${share.viewCount === 1 ? '' : 's'}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <select
                        value={share.scope}
                        onChange={(e) => handleUpdateScope(share, e.target.value as ShareScope)}
                        className="text-xs border border-slate-300 rounded px-2 py-1 bg-white text-slate-700"
                      >
                        {SHARE_SCOPE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => handleToggleEdit(share)}
                        className="text-xs px-2 py-1 rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
                      >
                        {share.canEdit ? 'Disable editing' : 'Enable editing'}
                      </button>

                      <button
                        onClick={() => handleCopy(share.id)}
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
                      >
                        {copiedToken === share.id ? <Check size={13} /> : <Copy size={13} />}
                        {copiedToken === share.id ? 'Copied' : 'Copy'}
                      </button>

                      <a
                        href={buildWhatsAppShareUrl(share.id, project.name)}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-[#25D366] text-[#128C7E] hover:bg-emerald-50"
                      >
                        <MessageCircle size={13} /> WhatsApp
                      </a>

                      <button
                        onClick={() => handleToggleRevoke(share)}
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
                      >
                        <RotateCcw size={13} /> {share.revoked ? 'Reactivate' : 'Revoke'}
                      </button>

                      <button
                        onClick={() => handleDelete(share)}
                        className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Activity log */}
          <div>
            <h4 className="text-sm font-bold text-slate-700 mb-2 flex items-center gap-2">
              <ShieldCheck size={16} /> Edit activity log
            </h4>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {logs.length === 0 ? (
                <p className="text-sm text-slate-400 p-3">No activity recorded yet.</p>
              ) : (
                logs.map((log) => (
                  <div key={log.id} className="p-3 flex items-start gap-3">
                    <span className={`mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${actionBadge[log.action]}`}>
                      {log.action}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-700">{log.summary}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                        <Clock size={11} />
                        {new Date(log.timestamp).toLocaleString()} • {log.context?.actorName || 'Unknown'}
                        {log.context?.source === 'share' && ' • via shared link'}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-medium hover:bg-slate-100 transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShareProjectModal;
