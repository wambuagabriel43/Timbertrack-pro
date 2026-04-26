import React, { useState, useEffect } from 'react';
import { User, Contractor, LaborCostItem, ContractorReport, Project } from '../types';
import { 
  Users, 
  Plus, 
  Search, 
  Phone, 
  Mail, 
  Briefcase, 
  Star, 
  MessageSquare, 
  ChevronRight, 
  TrendingUp,
  Award,
  Calendar,
  Trash2,
  X
} from 'lucide-react';
import { db } from '../firebase';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, orderBy } from 'firebase/firestore';
import { useCurrency } from '../contexts/CurrencyContext';

interface TeamProps {
  user: User;
}

export const Team: React.FC<TeamProps> = () => {
  const { formatMoney } = useCurrency();
  const [contractors, setContractors] = useState<Contractor[]>([]);
  const [allLaborCosts, setAllLaborCosts] = useState<LaborCostItem[]>([]);
  const [reports, setReports] = useState<ContractorReport[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedContractorId, setSelectedContractorId] = useState<string | null>(null);
  
  // Modal States
  const [isAddContractorOpen, setIsAddContractorOpen] = useState(false);
  const [isAddReportOpen, setIsAddReportOpen] = useState(false);
  
  // Form States
  const [newContractor, setNewContractor] = useState({ name: '', email: '', phone: '', specialty: '' });
  const [newReport, setNewReport] = useState({ 
    projectId: '', 
    rating: 5, 
    conduct: '', 
    abilities: '', 
    comment: '' 
  });

  // 1. Fetch Data
  useEffect(() => {
    const unsubContractors = onSnapshot(collection(db, 'contractors'), (snap) => {
      setContractors(snap.docs.map(d => ({ id: d.id, ...d.data() })) as Contractor[]);
    });

    const unsubLabor = onSnapshot(collection(db, 'project_labor_costs'), (snap) => {
      setAllLaborCosts(snap.docs.map(d => ({ id: d.id, ...d.data() })) as LaborCostItem[]);
    });

    const unsubReports = onSnapshot(query(collection(db, 'contractor_reports'), orderBy('date', 'desc')), (snap) => {
      setReports(snap.docs.map(d => ({ id: d.id, ...d.data() })) as ContractorReport[]);
    });

    const unsubProjects = onSnapshot(collection(db, 'projects'), (snap) => {
      setProjects(snap.docs.map(d => ({ id: d.id, ...d.data() })) as Project[]);
    });

    return () => {
      unsubContractors();
      unsubLabor();
      unsubReports();
      unsubProjects();
    };
  }, []);

  // 2. Automatic Discovery: Ensure every unique contractor name in labor costs has a profile
  useEffect(() => {
    const discoverContractors = async () => {
      if (contractors.length === 0 && allLaborCosts.length === 0) return;

      const existingNames = new Set(contractors.map(c => c.name.toLowerCase()));
      const namesInLabor = new Set(allLaborCosts.map(l => l.contractorName?.trim()).filter(Boolean));

      for (const name of namesInLabor) {
        if (!existingNames.has(name.toLowerCase())) {
          try {
            await addDoc(collection(db, 'contractors'), {
              name: name,
              joinedAt: new Date().toISOString(),
              specialty: 'Discovered from Projects'
            });
            // We don't need to manually update state as the onSnapshot will pick it up
          } catch (error) {
            console.error("Error auto-creating contractor profile:", error);
          }
        }
      }
    };

    discoverContractors();
  }, [allLaborCosts, contractors]);

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'contractors'), {
        ...newContractor,
        joinedAt: new Date().toISOString()
      });
      setIsAddContractorOpen(false);
      setNewContractor({ name: '', email: '', phone: '', specialty: '' });
    } catch (error) {
      console.error("Error adding contractor:", error);
    }
  };

  const handleAddReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContractorId || !newReport.projectId) return;

    const project = projects.find(p => p.id === newReport.projectId);
    
    try {
      await addDoc(collection(db, 'contractor_reports'), {
        contractorId: selectedContractorId,
        projectId: newReport.projectId,
        projectName: project?.name || 'Unknown Project',
        date: new Date().toISOString(),
        rating: newReport.rating,
        conduct: newReport.conduct,
        abilities: newReport.abilities,
        comment: newReport.comment
      });
      setIsAddReportOpen(false);
      setNewReport({ projectId: '', rating: 5, conduct: '', abilities: '', comment: '' });
    } catch (error) {
      console.error("Error adding report:", error);
    }
  };

  const handleDeleteContractor = async (id: string) => {
      await deleteDoc(doc(db, 'contractors', id));
      if (selectedContractorId === id) setSelectedContractorId(null);
  };

  const filteredContractors = contractors.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.specialty?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const selectedContractor = contractors.find(c => c.id === selectedContractorId);
  const contractorWorkHistory = allLaborCosts.filter(l => 
    l.contractorId === selectedContractorId || 
    (l.contractorName?.trim().toLowerCase() === selectedContractor?.name?.trim().toLowerCase())
  );
  const contractorReports = reports.filter(r => r.contractorId === selectedContractorId);

  const totalPaidToSelected = contractorWorkHistory.reduce((sum, job) => 
    sum + job.payments.reduce((pSum, p) => pSum + p.amount, 0), 0
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Team & Contractors</h1>
          <p className="text-slate-500">Manage your workforce, track payments, and review performance.</p>
        </div>
        <button 
          onClick={() => setIsAddContractorOpen(true)}
          className="flex items-center justify-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg shadow-amber-600/20 transition-all"
        >
          <Plus size={20} /> Add New Contractor
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar: Contractor List */}
        <div className="lg:col-span-4 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="Search by name or specialty..."
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none transition-all"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/50">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Users size={18} className="text-amber-600" />
                Directory ({filteredContractors.length})
              </h3>
            </div>
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {filteredContractors.length === 0 ? (
                <div className="p-8 text-center text-slate-400">
                  <Users size={40} className="mx-auto mb-2 opacity-20" />
                  <p>No contractors found.</p>
                </div>
              ) : (
                filteredContractors.map(contractor => (
                  <button
                    key={contractor.id}
                    onClick={() => setSelectedContractorId(contractor.id)}
                    className={`w-full p-4 text-left hover:bg-slate-50 transition-colors flex items-center justify-between group ${selectedContractorId === contractor.id ? 'bg-amber-50' : ''}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 font-bold group-hover:bg-amber-100 group-hover:text-amber-600 transition-colors">
                        {contractor.name.charAt(0)}
                      </div>
                      <div>
                        <h4 className={`font-bold ${selectedContractorId === contractor.id ? 'text-amber-900' : 'text-slate-800'}`}>
                          {contractor.name}
                        </h4>
                        <p className="text-xs text-slate-500">{contractor.specialty || 'General Contractor'}</p>
                      </div>
                    </div>
                    <ChevronRight size={18} className={`transition-transform ${selectedContractorId === contractor.id ? 'text-amber-600 translate-x-1' : 'text-slate-300'}`} />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Main Content: Contractor Details */}
        <div className="lg:col-span-8">
          {selectedContractor ? (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
              {/* Profile Card */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                <div className="flex flex-col md:flex-row justify-between gap-6">
                  <div className="flex gap-4">
                    <div className="w-20 h-20 bg-amber-100 rounded-2xl flex items-center justify-center text-amber-600 text-3xl font-bold">
                      {selectedContractor.name.charAt(0)}
                    </div>
                    <div>
                      <h2 className="text-2xl font-bold text-slate-900">{selectedContractor.name}</h2>
                      <p className="text-slate-500 font-medium">{selectedContractor.specialty || 'General Contractor'}</p>
                      <div className="flex flex-wrap gap-4 mt-3">
                        {selectedContractor.phone && (
                          <div className="flex items-center gap-1.5 text-sm text-slate-600">
                            <Phone size={14} className="text-slate-400" />
                            {selectedContractor.phone}
                          </div>
                        )}
                        {selectedContractor.email && (
                          <div className="flex items-center gap-1.5 text-sm text-slate-600">
                            <Mail size={14} className="text-slate-400" />
                            {selectedContractor.email}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 text-sm text-slate-600">
                          <Calendar size={14} className="text-slate-400" />
                          Joined {new Date(selectedContractor.joinedAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Earnings</p>
                      <p className="text-2xl font-bold text-slate-900">{formatMoney(totalPaidToSelected)}</p>
                    </div>
                    <button 
                      onClick={() => handleDeleteContractor(selectedContractor.id)}
                      className="text-xs text-slate-400 hover:text-red-600 flex items-center gap-1 transition-colors"
                    >
                      <Trash2 size={12} /> Remove from Directory
                    </button>
                  </div>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="p-3 bg-blue-50 text-blue-600 rounded-lg">
                    <Briefcase size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-400 uppercase">Projects</p>
                    <p className="text-lg font-bold text-slate-800">{contractorWorkHistory.length}</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="p-3 bg-green-50 text-green-600 rounded-lg">
                    <Star size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-400 uppercase">Avg. Rating</p>
                    <p className="text-lg font-bold text-slate-800">
                      {contractorReports.length > 0 
                        ? (contractorReports.reduce((acc, r) => acc + r.rating, 0) / contractorReports.length).toFixed(1)
                        : 'N/A'}
                    </p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
                  <div className="p-3 bg-purple-50 text-purple-600 rounded-lg">
                    <TrendingUp size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-400 uppercase">Reliability</p>
                    <p className="text-lg font-bold text-slate-800">High</p>
                  </div>
                </div>
              </div>

              {/* Tabs for History and Reports */}
              <div className="space-y-6">
                {/* Project History */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2">
                      <Briefcase size={18} className="text-blue-600" />
                      Project History
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-500 font-medium">
                        <tr>
                          <th className="px-6 py-3">Project & Task</th>
                          <th className="px-6 py-3 text-right">Agreed Cost</th>
                          <th className="px-6 py-3 text-right">Paid</th>
                          <th className="px-6 py-3 text-right">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {contractorWorkHistory.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-6 py-8 text-center text-slate-400">No project history found.</td>
                          </tr>
                        ) : (
                          contractorWorkHistory.map((job, idx) => {
                            const project = projects.find(p => p.id === job.projectId);
                            const paid = job.payments.reduce((sum, p) => sum + p.amount, 0);
                            const balance = job.totalAgreedCost - paid;
                            return (
                              <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                                <td className="px-6 py-4">
                                  <div className="font-bold text-slate-800">{project?.name || 'Deleted Project'}</div>
                                  <div className="text-xs text-slate-500">{job.taskDescription}</div>
                                </td>
                                <td className="px-6 py-4 text-right font-medium">{formatMoney(job.totalAgreedCost)}</td>
                                <td className="px-6 py-4 text-right text-green-600 font-medium">{formatMoney(paid)}</td>
                                <td className={`px-6 py-4 text-right font-bold ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                                  {formatMoney(balance)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Performance Reports */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
                    <h3 className="font-bold text-slate-800 flex items-center gap-2">
                      <Award size={18} className="text-amber-600" />
                      Performance Reviews
                    </h3>
                    <button 
                      onClick={() => setIsAddReportOpen(true)}
                      className="text-sm text-amber-600 font-bold hover:text-amber-700 flex items-center gap-1"
                    >
                      <Plus size={16} /> Add Review
                    </button>
                  </div>
                  <div className="p-6 space-y-6">
                    {contractorReports.length === 0 ? (
                      <div className="text-center py-8 text-slate-400">
                        <MessageSquare size={40} className="mx-auto mb-2 opacity-20" />
                        <p>No reviews yet for this contractor.</p>
                      </div>
                    ) : (
                      contractorReports.map(report => (
                        <div key={report.id} className="bg-slate-50 rounded-xl p-5 border border-slate-100 space-y-3 relative group">
                          <button 
                            onClick={async () => { await deleteDoc(doc(db, 'contractor_reports', report.id)); }}
                            className="absolute top-4 right-4 text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 size={14} />
                          </button>
                          <div className="flex justify-between items-start">
                            <div>
                              <h4 className="font-bold text-slate-800">{report.projectName}</h4>
                              <p className="text-xs text-slate-500">{new Date(report.date).toLocaleDateString()}</p>
                            </div>
                            <div className="flex gap-0.5">
                              {[...Array(5)].map((_, i) => (
                                <Star key={i} size={14} className={i < report.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
                              ))}
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                            <div className="bg-white p-3 rounded-lg border border-slate-200">
                              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Conduct</p>
                              <p className="text-slate-700">{report.conduct}</p>
                            </div>
                            <div className="bg-white p-3 rounded-lg border border-slate-200">
                              <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Abilities</p>
                              <p className="text-slate-700">{report.abilities}</p>
                            </div>
                          </div>
                          <div className="text-sm text-slate-600 italic border-t border-slate-200 pt-3">
                            "{report.comment}"
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center bg-white rounded-2xl border border-slate-200 border-dashed p-12 text-center">
              <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center text-slate-300 mb-4">
                <Users size={40} />
              </div>
              <h2 className="text-xl font-bold text-slate-800">Select a Contractor</h2>
              <p className="text-slate-500 max-w-xs mx-auto mt-2">
                Choose a contractor from the directory to view their full history, payments, and performance reviews.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Add Contractor */}
      {isAddContractorOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800 text-lg">Add New Contractor</h3>
              <button onClick={() => setIsAddContractorOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleAddContractor} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Full Name</label>
                <input 
                  type="text" 
                  required
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                  placeholder="e.g. John Doe"
                  value={newContractor.name}
                  onChange={e => setNewContractor({...newContractor, name: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Specialty</label>
                <input 
                  type="text" 
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                  placeholder="e.g. Carpentry, Electrical, Plumbing"
                  value={newContractor.specialty}
                  onChange={e => setNewContractor({...newContractor, specialty: e.target.value})}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Phone</label>
                  <input 
                    type="tel" 
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="+254..."
                    value={newContractor.phone}
                    onChange={e => setNewContractor({...newContractor, phone: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Email</label>
                  <input 
                    type="email" 
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="john@example.com"
                    value={newContractor.email}
                    onChange={e => setNewContractor({...newContractor, email: e.target.value})}
                  />
                </div>
              </div>
              <button 
                type="submit"
                className="w-full bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl font-bold mt-4 shadow-lg transition-all"
              >
                Create Contractor Profile
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Report */}
      {isAddReportOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800 text-lg">Performance Review</h3>
              <button onClick={() => setIsAddReportOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                <X size={24} />
              </button>
            </div>
            <form onSubmit={handleAddReport} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Project</label>
                  <select 
                    required
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none bg-white"
                    value={newReport.projectId}
                    onChange={e => setNewReport({...newReport, projectId: e.target.value})}
                  >
                    <option value="">Select Project</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Rating</label>
                  <div className="flex gap-2 py-2">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button 
                        key={star}
                        type="button"
                        onClick={() => setNewReport({...newReport, rating: star})}
                        className="transition-transform hover:scale-110"
                      >
                        <Star 
                          size={24} 
                          className={star <= newReport.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} 
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Conduct & Reliability</label>
                  <input 
                    type="text" 
                    required
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="e.g. Punctual, professional"
                    value={newReport.conduct}
                    onChange={e => setNewReport({...newReport, conduct: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1">Technical Abilities</label>
                  <input 
                    type="text" 
                    required
                    className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="e.g. Excellent joinery skills"
                    value={newReport.abilities}
                    onChange={e => setNewReport({...newReport, abilities: e.target.value})}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">General Comments</label>
                <textarea 
                  required
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none h-24 resize-none"
                  placeholder="Provide more details about their performance on this project..."
                  value={newReport.comment}
                  onChange={e => setNewReport({...newReport, comment: e.target.value})}
                />
              </div>

              <button 
                type="submit"
                className="w-full bg-amber-600 hover:bg-amber-700 text-white py-3 rounded-xl font-bold mt-4 shadow-lg shadow-amber-600/20 transition-all"
              >
                Submit Review
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
