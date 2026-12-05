import React, { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import {
  Calendar,
  CheckCircle,
  Edit2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import { auth, db } from '../firebase';
import {
  AuditContext,
  Project,
  ProjectShare,
  ProjectStatus,
  User,
  UserRole,
} from '../types';
import { ProjectGallery } from '../components/ProjectGallery';
import {
  canViewBriefing,
  canViewMedia,
  getProjectShare,
  isShareActive,
  recordAudit,
  registerShareAccess,
  scopeLabel,
} from '../services/shareService';

interface SharedProjectPageProps {
  token: string;
}

type AuthState = 'checking' | 'ready' | 'login';
type Tab = 'BRIEFING' | 'MEDIA';

export const SharedProjectPage: React.FC<SharedProjectPageProps> = ({ token }) => {
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [share, setShare] = useState<ProjectShare | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<Tab>('BRIEFING');
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<Partial<Project>>({});
  const [isSaving, setIsSaving] = useState(false);

  // 1. Ensure we have an authenticated session (share links use anonymous auth).
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (cancelled) return;
      if (user) {
        setAuthState('ready');
        return;
      }
      signInAnonymously(auth).catch((err) => {
        if (cancelled) return;
        console.warn('Anonymous sign-in is not available:', err);
        setAuthState('login');
      });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // 2. Load the share record.
  useEffect(() => {
    if (authState !== 'ready') return;
    let active = true;

    getProjectShare(token)
      .then((loaded) => {
        if (!active) return;
        if (!loaded || !isShareActive(loaded)) {
          setError('This share link is invalid, has been revoked, or has expired.');
          setLoading(false);
          return;
        }
        setShare(loaded);
        void registerShareAccess(loaded);
        void recordAudit({
          projectId: loaded.projectId,
          context: {
            source: 'share',
            actorId: auth.currentUser?.uid || 'anonymous',
            actorName: loaded.label ? `${loaded.label} (shared link)` : 'Shared link visitor',
            shareToken: loaded.id,
            shareScope: loaded.scope,
          },
          action: 'view',
          entity: 'project',
          summary: `Opened shared project via ${scopeLabel(loaded.scope)} link`,
        });
      })
      .catch((err) => {
        if (!active) return;
        console.error('Failed to load share:', err);
        setError('We could not open this shared project. Please try again later.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authState, token]);

  // 3. Subscribe to the shared project document.
  useEffect(() => {
    if (!share) return;
    const unsubscribe = onSnapshot(
      doc(db, 'projects', share.projectId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setError('This project no longer exists.');
          setLoading(false);
          return;
        }
        const data = { id: snapshot.id, ...(snapshot.data() as Omit<Project, 'id'>) };
        setProject(data);
        setFormData(data);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to load shared project:', err);
        setError('Unable to load the project. Missing read permission.');
        setLoading(false);
      },
    );
    return () => unsubscribe();
  }, [share]);

  // 4. Pick a sensible starting tab once the scope is known.
  useEffect(() => {
    if (!share) return;
    setActiveTab(canViewBriefing(share.scope) ? 'BRIEFING' : 'MEDIA');
  }, [share]);

  const actor = useMemo<AuditContext>(() => {
    const currentUser = auth.currentUser;
    return {
      source: 'share',
      actorId: currentUser?.uid || 'anonymous',
      actorName: share?.label ? `${share.label} (shared link)` : 'Shared link visitor',
      actorEmail: currentUser?.email || undefined,
      shareToken: share?.id,
      shareScope: share?.scope,
    };
  }, [share]);

  const sharedUser = useMemo<User>(
    () => ({
      id: actor.actorId,
      name: actor.actorName,
      role: UserRole.CONTRACTOR,
      avatar: '',
    }),
    [actor],
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed.';
      setLoginError(
        message.includes('invalid-credential') || message.includes('wrong-password')
          ? 'Invalid email or password.'
          : message,
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSaveBriefing = async () => {
    if (!project || !share) return;
    setIsSaving(true);
    try {
      const before = project as unknown as Record<string, unknown>;
      const patch: Partial<Project> = {
        name: formData.name ?? project.name,
        clientName: formData.clientName ?? project.clientName,
        description: formData.description ?? project.description,
        notes: formData.notes ?? project.notes,
        startDate: formData.startDate ?? project.startDate,
        dueDate: formData.dueDate ?? project.dueDate,
        status: (formData.status ?? project.status) as ProjectStatus,
      };
      const changes = Object.keys(patch)
        .filter((key) => before[key] !== (patch as Record<string, unknown>)[key])
        .map((key) => ({
          field: key,
          from: before[key],
          to: (patch as Record<string, unknown>)[key],
        }));

      await updateDoc(doc(db, 'projects', project.id), patch);
      await recordAudit({
        projectId: project.id,
        context: actor,
        action: 'update',
        entity: 'briefing',
        summary: 'Edited project briefing through a shared link',
        changes,
      });
      setIsEditing(false);
    } catch (err) {
      console.error('Failed to save shared briefing:', err);
      alert('Could not save your changes. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancelEdit = () => {
    if (project) setFormData(project);
    setIsEditing(false);
  };

  if (error) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-xl text-center">
          <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center mx-auto mb-4">
            <Lock className="text-red-600" size={24} />
          </div>
          <h1 className="text-xl font-bold text-slate-800 mb-2">Link unavailable</h1>
          <p className="text-slate-500 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  if (authState === 'login') {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-xl">
          <div className="flex justify-center mb-4">
            <div className="w-12 h-12 bg-amber-600 rounded-xl flex items-center justify-center">
              <ShieldCheck className="text-white" size={24} />
            </div>
          </div>
          <h1 className="text-xl font-bold text-slate-800 text-center mb-1">Sign in to continue</h1>
          <p className="text-slate-500 text-sm text-center mb-6">
            This shared link needs a signed-in session to load the project.
          </p>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
            />
            {loginError && <p className="text-red-500 text-sm">{loginError}</p>}
            <button
              type="submit"
              disabled={isSigningIn}
              className="w-full py-3 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-xl font-bold transition-colors flex items-center justify-center gap-2"
            >
              {isSigningIn && <Loader2 size={18} className="animate-spin" />}
              Sign In
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (loading || authState !== 'ready' || !share || !project) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="text-white flex items-center gap-3">
          <Loader2 className="animate-spin" size={20} />
          <span>Loading shared project…</span>
        </div>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: React.ElementType }[] = [];
  if (canViewBriefing(share.scope)) tabs.push({ id: 'BRIEFING', label: 'Briefing', icon: FileText });
  if (canViewMedia(share.scope)) tabs.push({ id: 'MEDIA', label: 'Media & Photos', icon: ImageIcon });

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="max-w-5xl mx-auto p-4 md:p-8">
        {/* Shared banner */}
        <div className="mb-4 flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-xl text-sm">
          <ShieldCheck size={18} />
          <span className="font-medium">Shared project</span>
          <span className="text-amber-700">• {scopeLabel(share.scope)}</span>
          <span className="text-amber-700">• {share.canEdit ? 'Editing enabled' : 'View only'}</span>
          {share.label && <span className="text-amber-600">• For: {share.label}</span>}
        </div>

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
          <div className="flex-1">
            {isEditing ? (
              <div className="space-y-3 bg-white p-4 rounded-xl border border-amber-200 shadow-sm">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Project Name</label>
                  <input
                    className="w-full text-xl font-bold text-slate-900 border-b border-slate-300 focus:border-amber-500 outline-none pb-1"
                    value={formData.name ?? ''}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Client Name</label>
                    <input
                      className="w-full text-sm text-slate-700 border border-slate-300 rounded px-2 py-1"
                      value={formData.clientName ?? ''}
                      onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                    <select
                      className="w-full text-sm text-slate-700 border border-slate-300 rounded px-2 py-1 bg-white"
                      value={formData.status ?? project.status}
                      onChange={(e) =>
                        setFormData({ ...formData, status: e.target.value as ProjectStatus })
                      }
                    >
                      {Object.values(ProjectStatus).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
                <p className="text-slate-500 text-sm mt-1">
                  {project.clientName} •{' '}
                  <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-xs">
                    {project.status}
                  </span>
                </p>
              </div>
            )}
          </div>

          {canViewBriefing(share.scope) && (
            <div className="flex items-center gap-2">
              {isEditing ? (
                <>
                  <button
                    onClick={handleCancelEdit}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 hover:bg-slate-200 rounded-lg text-sm font-medium transition-colors"
                  >
                    <X size={16} /> Cancel
                  </button>
                  <button
                    onClick={handleSaveBriefing}
                    disabled={isSaving}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white hover:bg-green-700 disabled:bg-slate-300 rounded-lg text-sm font-medium transition-colors"
                  >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    Save
                  </button>
                </>
              ) : (
                share.canEdit && (
                  <button
                    onClick={() => setIsEditing(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-600 hover:border-amber-400 hover:text-amber-600 rounded-lg text-sm font-medium transition-colors shadow-sm"
                  >
                    <Edit2 size={16} /> Edit Briefing
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* Tabs */}
        {tabs.length > 1 && (
          <div className="border-b border-slate-200 mb-6 overflow-x-auto">
            <div className="flex space-x-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                      isActive
                        ? 'border-amber-600 text-amber-600'
                        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Icon size={16} />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Content */}
        {activeTab === 'BRIEFING' && canViewBriefing(share.scope) && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold text-slate-800 mb-4">Project Brief &amp; Scope</h3>
              {isEditing ? (
                <div className="space-y-4">
                  <textarea
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none h-32 resize-none"
                    value={formData.description ?? ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Detailed project scope..."
                  />
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                      <input
                        type="date"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                        value={(formData.startDate ?? '').slice(0, 10)}
                        onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-700 mb-1">Due Date</label>
                      <input
                        type="date"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                        value={(formData.dueDate ?? '').slice(0, 10)}
                        onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {project.description}
                  </p>
                  <div className="mt-6 flex flex-wrap gap-8 text-sm pt-4 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <Calendar size={16} className="text-slate-400" />
                      <div>
                        <span className="block text-xs text-slate-500 uppercase tracking-wide">Start Date</span>
                        <span className="font-medium">
                          {project.startDate ? new Date(project.startDate).toLocaleDateString() : '—'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar size={16} className="text-amber-500" />
                      <div>
                        <span className="block text-xs text-slate-500 uppercase tracking-wide">Due Date</span>
                        <span className="font-medium">
                          {project.dueDate ? new Date(project.dueDate).toLocaleDateString() : '—'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-green-600" />
                      <div>
                        <span className="block text-xs text-slate-500 uppercase tracking-wide">Status</span>
                        <span className="font-medium">{project.status}</span>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-lg font-bold text-slate-800 mb-4">Notes</h3>
              {isEditing ? (
                <textarea
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none h-28 resize-none bg-yellow-50/50"
                  value={formData.notes ?? ''}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Add notes..."
                />
              ) : (
                <div className="bg-yellow-50 border border-yellow-100 rounded-lg p-4">
                  {project.notes ? (
                    <p className="text-slate-700 whitespace-pre-wrap">{project.notes}</p>
                  ) : (
                    <p className="text-slate-400 italic text-sm">No notes.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'MEDIA' && canViewMedia(share.scope) && (
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <ProjectGallery
              projectId={project.id}
              user={sharedUser}
              canEdit={share.canEdit}
              auditContext={actor}
            />
          </div>
        )}

        <p className="text-center text-xs text-slate-400 mt-8">
          Changes made through this shared link are recorded in the project activity log.
        </p>
      </div>
    </div>
  );
};

export default SharedProjectPage;
