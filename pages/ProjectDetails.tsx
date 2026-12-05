import React, { useState, useEffect } from 'react';
import { Project, User, UserRole, LaborLog, ProjectStatus, AuditContext } from '../types';
import { ArrowLeft, Image as ImageIcon, Receipt, CheckSquare, Clock, Megaphone, Edit2, Save, X, Calendar, DollarSign, CheckCircle, RotateCw, Bot, Wand2, Loader2, Share2 } from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { ProjectGallery } from '../components/ProjectGallery';
import { ShareProjectModal } from '../components/ShareProjectModal';
import { recordAudit } from '../services/shareService';
import { TimeTracker } from '../components/TimeTracker';
import { ProjectFinancials } from '../components/ProjectFinancials';
import { ProjectMarketing } from '../components/ProjectMarketing';
import { ProjectChecklist } from '../components/ProjectChecklist';
import { db } from '../firebase';
import { doc, updateDoc, collection, query, where, onSnapshot, addDoc } from 'firebase/firestore';
import { useCurrency } from '../contexts/CurrencyContext';

interface ProjectDetailsProps {
  project: Project;
  user: User;
  onBack: () => void;
}

type Tab = 'OVERVIEW' | 'VISUALS' | 'COSTING' | 'TIME' | 'FINANCIALS' | 'MARKETING';

export const ProjectDetails: React.FC<ProjectDetailsProps> = ({ project, user, onBack }) => {
  const { formatMoney } = useCurrency();
  const [activeTab, setActiveTab] = useState<Tab>('OVERVIEW');
  const [isEditing, setIsEditing] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const auditContext: AuditContext = {
    source: 'app',
    actorId: user.id,
    actorName: user.name,
  };
  
  // Local state for editing form
  const [formData, setFormData] = useState<Partial<Project>>({ ...project });
  
  // State for Labor Logs - Persisted via Firestore
  const [laborLogs, setLaborLogs] = useState<LaborLog[]>([]);

  const [isAIAnalyzing, setIsAIAnalyzing] = useState(false);
  const [showAIQuotationModal, setShowAIQuotationModal] = useState(false);
  const [quotationText, setQuotationText] = useState("");

  const handleProcessQuotation = async () => {
    if (!quotationText.trim()) return;
    setIsAIAnalyzing(true);
    try {
//       if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing");
      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      const prompt = `You are a project manager assistant. I will provide a project quotation/brief below.
Please analyze it and extract:
1. "internalNotes": Any important constraints, client preferences, access codes, specific material requests, or context that should be kept as internal notes. If none, summarize the key technical/delivery aspects.
2. "checklistItems": A list of actionable tasks or deliverables (strings) to be completed for the project lifecycle. Keep them concise.

Quotation Details:
${quotationText}
`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-pro-preview',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              internalNotes: { type: 'STRING' },
              checklistItems: {
                type: 'ARRAY',
                items: { type: 'STRING' }
              }
            },
            required: ['internalNotes', 'checklistItems']
          } as any
        }
      });
      
      const text = response.text;
      if (text) {
        const parsed = JSON.parse(text);
        
        // Update project internal notes
        const projectRef = doc(db, 'projects', project.id);
        const newNotes = project.notes ? `${project.notes}\n\n--- AI Extracted Notes ---\n${parsed.internalNotes}` : parsed.internalNotes;
        await updateDoc(projectRef, { notes: newNotes });
        
        // Add checklist items
        if (parsed.checklistItems && Array.isArray(parsed.checklistItems)) {
            for (const itemText of parsed.checklistItems) {
                await addDoc(collection(db, 'project_checklist'), {
                    projectId: project.id,
                    text: itemText,
                    isCompleted: false,
                    createdAt: new Date().toISOString()
                });
            }
        }
        
        setShowAIQuotationModal(false);
        setQuotationText("");
      }
    } catch (err: any) {
      console.error(err);
      alert("Error analyzing quotation: " + err.message);
    } finally {
      setIsAIAnalyzing(false);
    }
  };

  useEffect(() => {
    // Real-time subscription to Labor Logs for this project
    const q = query(
      collection(db, 'labor_logs'),
      where('projectId', '==', project.id)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const logs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as LaborLog[];
      // Sort logs by date desc
      setLaborLogs(logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    }, (error) => {
      console.error("Error fetching labor logs:", error);
    });

    return () => unsubscribe();
  }, [project.id]);

  const handleAddLog = async (newLog: LaborLog) => {
    try {
        // Remove ID so Firestore generates it (or use custom ID if passed, but typically we let FS handle it)
        // Here newLog might have a temp ID, we can destructure it out if we want clean addDoc
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id: _ignoredId, ...logData } = newLog;
        await addDoc(collection(db, 'labor_logs'), logData);
    } catch (error) {
        console.error("Error adding labor log:", error);
        alert("Failed to save time log.");
    }
  };

  const handleSaveChanges = async () => {
      try {
          const projectRef = doc(db, 'projects', project.id);
          const before = project as unknown as Record<string, unknown>;
          const after = formData as Record<string, unknown>;
          const changes = Object.keys(after)
              .filter(key => before[key] !== after[key])
              .map(key => ({ field: key, from: before[key], to: after[key] }));

          await updateDoc(projectRef, {
              ...formData,
              agreedValue: Number(formData.agreedValue),
              budget: Number(formData.budget)
          });
          await recordAudit({
              projectId: project.id,
              context: auditContext,
              action: 'update',
              entity: 'briefing',
              summary: 'Updated project briefing details',
              changes
          });
          setIsEditing(false);
      } catch (error) {
          console.error("Error updating project:", error);
          alert("Failed to save changes.");
      }
  };

  const [showStatusModal, setShowStatusModal] = useState(false);

  const handleToggleStatusClick = () => {
      setShowStatusModal(true);
  };

  const confirmStatusChange = async () => {
      const newStatus = project.status === ProjectStatus.COMPLETED ? ProjectStatus.ACTIVE : ProjectStatus.COMPLETED;
      
      try {
          const projectRef = doc(db, 'projects', project.id);
          const updateData: Partial<Project> = { status: newStatus };
          if (newStatus === ProjectStatus.COMPLETED) {
              updateData.completedAt = new Date().toISOString();
          }
          await updateDoc(projectRef, updateData);
          await recordAudit({
              projectId: project.id,
              context: auditContext,
              action: 'update',
              entity: 'project',
              summary: `Changed project status from "${project.status}" to "${newStatus}"`,
              changes: [{ field: 'status', from: project.status, to: newStatus }]
          });
          setShowStatusModal(false);
      } catch (error) {
          console.error("Error updating status:", error);
          alert("Failed to update project status.");
      }
  };

  const handleCancelEdit = () => {
      setFormData({ ...project });
      setIsEditing(false);
  };

  const tabs = [
    { id: 'OVERVIEW', label: 'Overview', icon: CheckSquare },
    { id: 'VISUALS', label: 'Visual Gallery', icon: ImageIcon },
    { id: 'TIME', label: 'Time Tracking', icon: Clock }, // Available to all staff
  ];

  // Restrict Costing/Financials to Admin/PM
  if (user.role === UserRole.ADMIN || user.role === UserRole.PROJECT_MANAGER) {
    tabs.push({ id: 'FINANCIALS', label: 'Financials & Costing', icon: Receipt });
    tabs.push({ id: 'MARKETING', label: 'Marketing Studio', icon: Megaphone });
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
        <div className="flex items-start gap-4 flex-1">
          <button onClick={onBack} className="p-2 hover:bg-slate-200 rounded-full transition-colors mt-1">
            <ArrowLeft className="text-slate-600" />
          </button>
          
          <div className="flex-1 w-full max-w-2xl">
            {isEditing ? (
                <div className="space-y-3 bg-white p-4 rounded-xl border border-amber-200 shadow-sm">
                    <div>
                        <label className="block text-xs font-bold text-slate-500 mb-1">Project Name</label>
                        <input 
                            className="w-full text-xl font-bold text-slate-900 border-b border-slate-300 focus:border-amber-500 outline-none pb-1"
                            value={formData.name}
                            onChange={e => setFormData({...formData, name: e.target.value})}
                        />
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-slate-500 mb-1">Client Name</label>
                            <input 
                                className="w-full text-sm text-slate-700 border border-slate-300 rounded px-2 py-1"
                                value={formData.clientName}
                                onChange={e => setFormData({...formData, clientName: e.target.value})}
                            />
                        </div>
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-slate-500 mb-1">Status</label>
                            <select 
                                className="w-full text-sm text-slate-700 border border-slate-300 rounded px-2 py-1 bg-white"
                                value={formData.status}
                                onChange={e => setFormData({...formData, status: e.target.value as ProjectStatus})}
                            >
                                {Object.values(ProjectStatus).map(s => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </div>
                    </div>
                </div>
            ) : (
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
                    <p className="text-slate-500 text-sm mt-1">{project.clientName} • <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-xs">{project.status}</span></p>
                </div>
            )}
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2">
            {!isEditing && (
                <button
                    onClick={() => setShowShareModal(true)}
                    className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white hover:bg-amber-700 rounded-lg text-sm font-medium transition-colors shadow-sm"
                >
                    <Share2 size={16} /> Share
                </button>
            )}
            {isEditing ? (
                <>
                    <button 
                        onClick={handleCancelEdit}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 hover:bg-slate-200 rounded-lg text-sm font-medium transition-colors"
                    >
                        <X size={16} /> Cancel
                    </button>
                    <button 
                        onClick={handleSaveChanges}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white hover:bg-green-700 rounded-lg text-sm font-medium transition-colors"
                    >
                        <Save size={16} /> Save Changes
                    </button>
                </>
            ) : (
                <button 
                    onClick={() => {
                        setIsEditing(true);
                        setActiveTab('OVERVIEW'); // Force overview tab when editing details
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-600 hover:border-amber-400 hover:text-amber-600 rounded-lg text-sm font-medium transition-colors shadow-sm"
                >
                    <Edit2 size={16} /> Edit Details
                </button>
            )}
            
            {!isEditing && (
                project.status === ProjectStatus.COMPLETED ? (
                    <button 
                        onClick={handleToggleStatusClick}
                        className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 hover:bg-green-50 hover:text-green-600 rounded-lg text-sm font-medium transition-colors border border-slate-200"
                    >
                        <RotateCw size={16} /> Reactivate Project
                    </button>
                ) : (
                    <button 
                        onClick={handleToggleStatusClick}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white hover:bg-green-700 rounded-lg text-sm font-medium transition-colors shadow-sm"
                    >
                        <CheckCircle size={16} /> Mark as Completed
                    </button>
                )
            )}
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200 mb-6 overflow-x-auto">
        <div className="flex space-x-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as Tab)}
                className={`
                  flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap
                  ${isActive 
                    ? 'border-amber-600 text-amber-600' 
                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                  }
                `}
              >
                <Icon size={16} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'VISUALS' && <ProjectGallery projectId={project.id} user={user} />}
        
        {activeTab === 'TIME' && (
          <TimeTracker 
            project={project} 
            user={user} 
            logs={laborLogs} 
            onAddLog={handleAddLog} 
          />
        )}

        {activeTab === 'OVERVIEW' && (
          <div className="space-y-6">
            
            {/* Project Details Card */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-4">
                     <div className="flex items-center gap-3">
                         <h3 className="text-lg font-bold text-slate-800">Project Brief & Scope</h3>
                         {isEditing && <span className="text-xs text-amber-600 font-medium animate-pulse">Editing...</span>}
                     </div>
                     <button 
                         onClick={() => setShowAIQuotationModal(true)}
                         className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border border-indigo-200"
                     >
                         <Wand2 size={16} />
                         AI Process Quotation
                     </button>
                </div>
                
                {isEditing ? (
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-bold text-slate-700 mb-1">Description</label>
                            <textarea 
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none h-32 resize-none"
                                value={formData.description}
                                onChange={e => setFormData({...formData, description: e.target.value})}
                                placeholder="Detailed project scope..."
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">Start Date</label>
                                <input 
                                    type="date"
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                                    value={formData.startDate}
                                    onChange={e => setFormData({...formData, startDate: e.target.value})}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">Due Date</label>
                                <input 
                                    type="date"
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                                    value={formData.dueDate}
                                    onChange={e => setFormData({...formData, dueDate: e.target.value})}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-700 mb-1">Contract Value</label>
                                <div className="relative">
                                    <DollarSign className="absolute left-2 top-2.5 text-slate-400" size={16} />
                                    <input 
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 font-medium text-slate-900"
                                        value={formData.agreedValue}
                                        onChange={e => setFormData({...formData, agreedValue: Number(e.target.value)})}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    <>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{project.description}</p>
                        <div className="mt-6 flex flex-wrap gap-8 text-sm pt-4 border-t border-slate-100">
                            <div className="flex items-center gap-2">
                                <Calendar size={16} className="text-slate-400" />
                                <div>
                                    <span className="block text-xs text-slate-500 uppercase tracking-wide">Start Date</span>
                                    <span className="font-medium">{new Date(project.startDate).toLocaleDateString()}</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <Calendar size={16} className="text-amber-500" />
                                <div>
                                    <span className="block text-xs text-slate-500 uppercase tracking-wide">Due Date</span>
                                    <span className="font-medium">{new Date(project.dueDate).toLocaleDateString()}</span>
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                <DollarSign size={16} className="text-green-600" />
                                <div>
                                    <span className="block text-xs text-slate-500 uppercase tracking-wide">Contract Value</span>
                                    <span className="font-medium text-green-700">{formatMoney(project.agreedValue)}</span>
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </div>

            {/* Notes Section */}
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                <h3 className="text-lg font-bold text-slate-800 mb-4">Internal Notes</h3>
                {isEditing ? (
                    <textarea 
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none h-32 resize-none bg-yellow-50/50"
                        value={formData.notes || ''}
                        onChange={e => setFormData({...formData, notes: e.target.value})}
                        placeholder="Add internal notes, access codes, or specific client preferences here..."
                    />
                ) : (
                    <div className="bg-yellow-50 border border-yellow-100 rounded-lg p-4">
                        {project.notes ? (
                            <p className="text-slate-700 whitespace-pre-wrap">{project.notes}</p>
                        ) : (
                            <p className="text-slate-400 italic text-sm">No additional notes.</p>
                        )}
                    </div>
                )}
            </div>

            <ProjectChecklist projectId={project.id} />

          </div>
        )}
        
        {activeTab === 'FINANCIALS' && (
             <ProjectFinancials project={project} laborLogs={laborLogs} />
        )}

        {activeTab === 'MARKETING' && (
            <ProjectMarketing project={project} />
        )}
      </div>
      {/* AI Quotation Modal */}
      {showAIQuotationModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
                  <div className="flex justify-between items-center p-6 border-b border-slate-100 text-indigo-900 bg-indigo-50/50">
                      <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
                              <Bot size={20} />
                          </div>
                          <div>
                              <h3 className="text-lg font-bold text-slate-900">Process Quotation</h3>
                              <p className="text-sm text-slate-500">Paste quote details to auto-fill notes & checklist</p>
                          </div>
                      </div>
                      <button onClick={() => setShowAIQuotationModal(false)} className="p-2 text-slate-400 hover:bg-slate-200 rounded-full transition-colors">
                          <X size={20} />
                      </button>
                  </div>
                  <div className="p-6 flex-1 overflow-y-auto w-full">
                      <textarea
                          placeholder="Paste the quotation, email, or client brief here..."
                          className="w-full h-64 p-4 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none font-sans text-sm"
                          value={quotationText}
                          onChange={e => setQuotationText(e.target.value)}
                          disabled={isAIAnalyzing}
                      ></textarea>
                  </div>
                  <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
                      <button 
                          onClick={() => setShowAIQuotationModal(false)}
                          className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-medium hover:bg-slate-100 transition-colors"
                          disabled={isAIAnalyzing}
                      >
                          Cancel
                      </button>
                      <button 
                          onClick={handleProcessQuotation}
                          disabled={!quotationText.trim() || isAIAnalyzing}
                          className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-medium transition-colors flex items-center gap-2 disabled:opacity-50"
                      >
                          {isAIAnalyzing ? (
                              <>
                                  <Loader2 className="animate-spin" size={18} />
                                  Analyzing...
                              </>
                          ) : (
                              <>
                                  <Wand2 size={18} />
                                  Extract Notes & Tasks
                              </>
                          )}
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Status Confirmation Modal */}
      {showStatusModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
                  <div className="p-6 text-center">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${project.status === ProjectStatus.COMPLETED ? 'bg-amber-100' : 'bg-green-100'}`}>
                          {project.status === ProjectStatus.COMPLETED ? (
                              <RotateCw className="text-amber-600" size={24} />
                          ) : (
                              <CheckCircle className="text-green-600" size={24} />
                          )}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mb-2">
                          {project.status === ProjectStatus.COMPLETED ? 'Reactivate Project?' : 'Complete Project?'}
                      </h3>
                      <p className="text-slate-500 text-sm mb-6">
                          {project.status === ProjectStatus.COMPLETED 
                              ? "This will move the project back to the active list."
                              : "This will mark the project as completed and remove it from AI priority insights."}
                      </p>
                      <div className="flex gap-3 justify-center">
                          <button 
                              onClick={() => setShowStatusModal(false)}
                              className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                          >
                              Cancel
                          </button>
                          <button 
                              onClick={confirmStatusChange}
                              className={`px-4 py-2 text-white rounded-lg font-medium transition-colors ${project.status === ProjectStatus.COMPLETED ? 'bg-amber-600 hover:bg-amber-700' : 'bg-green-600 hover:bg-green-700'}`}
                          >
                              {project.status === ProjectStatus.COMPLETED ? 'Reactivate' : 'Complete Project'}
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Share Project Modal */}
      {showShareModal && (
        <ShareProjectModal
          project={project}
          user={user}
          onClose={() => setShowShareModal(false)}
        />
      )}
    </div>
  );
};