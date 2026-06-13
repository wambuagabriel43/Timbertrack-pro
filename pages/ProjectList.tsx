import React, { useState, useEffect } from 'react';
import { Project, ProjectStatus } from '../types';
import { Calendar, DollarSign, ArrowRight, X, Users, Image as ImageIcon, TrendingUp, TrendingDown, Plus } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, limit } from 'firebase/firestore';

// --- Project Card Component with Slideshow ---
interface ProjectCardProps {
  project: Project;
  onClick: (id: string) => void;
  onProfitCalculated?: (projectId: string, profit: number) => void;
}

const ProjectCard: React.FC<ProjectCardProps> = ({ project, onClick, onProfitCalculated }) => {
  const { formatMoney } = useCurrency();
  const [images, setImages] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  
  // Financial State (only fetched if COMPLETED)
  const [profitData, setProfitData] = useState<{ profit: number; margin: number } | null>(null);

  useEffect(() => {
    // 1. Listen for images associated with this project
    // We limit to 5 to save bandwidth for the preview card
    const q = query(
      collection(db, 'project_images'),
      where('projectId', '==', project.id),
      where('type', '==', 'image'),
      limit(5)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const urls = snapshot.docs.map(doc => doc.data().url);
      if (urls.length > 0) {
        setImages(urls);
      } else {
        setImages([]);
      }
    });

    return () => unsubscribe();
  }, [project.id]);

  // 2. Cycle through images if we have more than one
  useEffect(() => {
    if (images.length <= 1) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % images.length);
    }, 3000); // 3 seconds per slide

    return () => clearInterval(interval);
  }, [images.length]);

  // 3. Fetch Financials if Completed
  useEffect(() => {
    if (project.status !== ProjectStatus.COMPLETED) return;

    let expensesTotal = 0;
    let materialsTotal = 0;
    let laborCostsTotal = 0;
    let laborLogsTotal = 0;
    let deliverablesTotal = 0;
    let paymentsTotal = 0;

    const calculateProfit = () => {
      const primeCost = expensesTotal + materialsTotal + laborCostsTotal + laborLogsTotal + deliverablesTotal;
      const overhead = primeCost * 0.15;
      const totalExpenses = primeCost + overhead;
      
      const profit = paymentsTotal - totalExpenses;
      const margin = paymentsTotal > 0 ? (profit / paymentsTotal) * 100 : 0;
      setProfitData({ profit, margin });
      if (onProfitCalculated) onProfitCalculated(project.id, profit);
    };

    const unsubscribePayments = onSnapshot(query(collection(db, 'client_payments'), where('projectId', '==', project.id)), (snapshot) => {
      paymentsTotal = snapshot.docs.reduce((sum, doc) => sum + (doc.data().amount || 0), 0);
      calculateProfit();
    });

    const unsubscribeExpenses = onSnapshot(query(collection(db, 'project_expenses'), where('projectId', '==', project.id)), (snapshot) => {
      expensesTotal = snapshot.docs.reduce((sum, doc) => sum + (doc.data().amount || 0), 0);
      calculateProfit();
    });

    const unsubscribeMaterials = onSnapshot(query(collection(db, 'project_materials'), where('projectId', '==', project.id)), (snapshot) => {
      materialsTotal = snapshot.docs.reduce((sum, doc) => {
        const data = doc.data();
        return sum + ((data.quantity || 0) * (data.unitCost || 0) * (1 + (data.wasteFactor || 0)));
      }, 0);
      calculateProfit();
    });

    const unsubscribeLaborCosts = onSnapshot(query(collection(db, 'project_labor_costs'), where('projectId', '==', project.id)), (snapshot) => {
      laborCostsTotal = snapshot.docs.reduce((sum, doc) => sum + (doc.data().totalAgreedCost || 0), 0);
      calculateProfit();
    });

    const unsubscribeLaborLogs = onSnapshot(query(collection(db, 'labor_logs'), where('projectId', '==', project.id)), (snapshot) => {
      laborLogsTotal = snapshot.docs.reduce((sum, doc) => {
        const data = doc.data();
        return sum + ((data.hours || 0) * (data.hourlyRateSnapshot || 0));
      }, 0);
      calculateProfit();
    });

    const unsubscribeDeliverables = onSnapshot(query(collection(db, 'project_deliverables'), where('projectId', '==', project.id)), (snapshot) => {
      deliverablesTotal = snapshot.docs.reduce((sum, doc) => {
        const data = doc.data();
        return sum + ((data.costPrice || 0) * (data.quantity || 0));
      }, 0);
      calculateProfit();
    });

    return () => {
      unsubscribePayments();
      unsubscribeExpenses();
      unsubscribeMaterials();
      unsubscribeLaborCosts();
      unsubscribeLaborLogs();
      unsubscribeDeliverables();
    };
  }, [project.id, project.status, project.agreedValue, onProfitCalculated]);

  const displayImage = images.length > 0 ? images[currentIndex] : project.thumbnail;

  const getStatusColor = (status: ProjectStatus) => {
    switch(status) {
      case ProjectStatus.ACTIVE: return 'bg-green-100 text-green-700 border-green-200';
      case ProjectStatus.ESTIMATING: return 'bg-blue-100 text-blue-700 border-blue-200';
      case ProjectStatus.COMPLETED: return 'bg-slate-100 text-slate-700 border-slate-200';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div 
      className="group bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition-all cursor-pointer overflow-hidden flex flex-col"
      onClick={() => onClick(project.id)}
    >
      <div className="h-48 overflow-hidden relative bg-slate-100">
        <img 
          src={displayImage} 
          alt={project.name} 
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-opacity duration-500"
        />
        <span className={`absolute top-4 right-4 px-3 py-1 rounded-full text-xs font-semibold border z-10 ${getStatusColor(project.status)}`}>
          {project.status}
        </span>
        
        {/* Slideshow Indicator */}
        {images.length > 1 && (
          <div className="absolute bottom-2 right-2 bg-black/50 backdrop-blur-sm text-white text-[10px] px-2 py-1 rounded-full z-10 flex items-center gap-1 font-medium">
             <ImageIcon size={10} />
             <span>{currentIndex + 1} / {images.length}</span>
          </div>
        )}
      </div>
      
      <div className="p-5 flex-1 flex flex-col">
        <h3 className="text-lg font-bold text-slate-800 mb-1">{project.name}</h3>
        <p className="text-slate-500 text-sm mb-4 line-clamp-2">{project.description}</p>
        
        <div className="mt-auto space-y-3">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Users className="w-4 h-4 text-slate-400" />
            <span>{project.clientName}</span>
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span>Due: {new Date(project.dueDate).toLocaleDateString()}</span>
          </div>
          
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-1 text-slate-800 font-semibold">
              <DollarSign className="w-4 h-4 text-slate-400" />
              {formatMoney(project.agreedValue)}
            </div>
            <span className="text-amber-600 group-hover:translate-x-1 transition-transform">
              <ArrowRight size={20} />
            </span>
          </div>

          {/* Profit Breakdown for Completed Projects */}
          {project.status === ProjectStatus.COMPLETED && profitData !== null && (
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between bg-slate-50 -mx-5 -mb-5 px-5 py-3 rounded-b-xl">
              <div className="flex flex-col">
                <span className="text-xs text-slate-500 font-medium uppercase tracking-wider">Net Profit</span>
                <span className={`font-bold ${profitData.profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {formatMoney(profitData.profit)}
                </span>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-xs text-slate-500 font-medium uppercase tracking-wider">Margin</span>
                <div className={`flex items-center gap-1 font-bold ${profitData.margin >= 20 ? 'text-green-600' : profitData.margin >= 10 ? 'text-amber-600' : 'text-red-600'}`}>
                  {profitData.margin >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                  {profitData.margin.toFixed(1)}%
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};


// --- Main List Component ---
interface ProjectListProps {
  projects: Project[];
  onSelectProject: (id: string) => void;
  onCreateProject: (project: Project) => void;
}

export const ProjectList: React.FC<ProjectListProps> = ({ projects, onSelectProject, onCreateProject }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'current' | 'past'>('current');
  const { currency, formatMoney } = useCurrency();
  const [projectProfits, setProjectProfits] = useState<Record<string, number>>({});

  const handleProfitCalculated = React.useCallback((projectId: string, profit: number) => {
    setProjectProfits(prev => {
      if (prev[projectId] === profit) return prev;
      return { ...prev, [projectId]: profit };
    });
  }, []);
  
  const currentProjects = projects.filter(p => p.status !== ProjectStatus.COMPLETED);
  const pastProjects = projects.filter(p => p.status === ProjectStatus.COMPLETED);

  const groupProjectsByMonth = (projectList: Project[], isPast: boolean) => {
    const groups: Record<string, { projects: Project[], totalProfit: number, totalValue: number }> = {};
    
    projectList.forEach(p => {
      const dateStr = isPast ? p.completedAt || p.dueDate : p.dueDate || p.startDate;
      const date = new Date(dateStr);
      const monthYear = date.toLocaleString('default', { month: 'long', year: 'numeric' });
      
      if (!groups[monthYear]) {
        groups[monthYear] = { projects: [], totalProfit: 0, totalValue: 0 };
      }
      groups[monthYear].projects.push(p);
      groups[monthYear].totalValue += p.agreedValue;
      
      if (projectProfits[p.id] !== undefined) {
        groups[monthYear].totalProfit += projectProfits[p.id];
      }
    });
    
    const sortedKeys = Object.keys(groups).sort((a, b) => {
      return isPast ? new Date(b).getTime() - new Date(a).getTime() : new Date(a).getTime() - new Date(b).getTime();
    });
    
    const sortedGroups: Record<string, { projects: Project[], totalProfit: number, totalValue: number }> = {};
    sortedKeys.forEach(k => sortedGroups[k] = groups[k]);
    
    return sortedGroups;
  };

  const displayedGroups = groupProjectsByMonth(activeTab === 'current' ? currentProjects : pastProjects, activeTab === 'past');

  // Form State
  const [formData, setFormData] = useState({
    name: '',
    clientName: '',
    description: '',
    agreedValue: 0,
    dueDate: ''
  });

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name) return alert("Please enter a Project Name");
    if (!formData.clientName) return alert("Please enter a Client Name");
    if (!formData.dueDate) return alert("Please select a Due Date");
    
    const agreedValue = Number(formData.agreedValue);
    if (isNaN(agreedValue)) return alert("Please enter a valid Contract Value");

    const newProject: Project = {
      id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
      name: formData.name,
      clientName: formData.clientName,
      description: formData.description,
      agreedValue: agreedValue,
      dueDate: formData.dueDate,
      startDate: new Date().toISOString().split('T')[0],
      status: ProjectStatus.ACTIVE, // Default to Active
      budget: agreedValue * 0.7, // Auto-est budget
      thumbnail: `https://picsum.photos/seed/${Math.random()}/400/300` // Random placeholder
    };
    onCreateProject(newProject);
    setIsModalOpen(false);
    setFormData({ name: '', clientName: '', description: '', agreedValue: 0, dueDate: '' });
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight">Portfolio</h2>
            <p className="text-sm text-slate-500">Categorized monthly overview of your projects</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white px-6 py-3 rounded-xl font-bold shadow-lg shadow-amber-600/20 active:scale-95 transition-all flex items-center justify-center gap-2"
        >
          <Plus size={20} />
          <span>New Project</span>
        </button>
      </div>

      {/* Tab Switcher - Mobile Optimized */}
      <div className="sticky top-0 z-30 bg-slate-50/90 backdrop-blur-md pt-2 pb-4 -mx-4 px-4 lg:mx-0 lg:px-0 border-b border-slate-200 mb-6 font-sans">
          <div className="bg-slate-200/50 p-1 rounded-xl sm:w-fit flex text-sm font-bold">
              <button 
                  onClick={() => setActiveTab('current')}
                  className={`flex-1 sm:flex-none px-6 py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 ${activeTab === 'current' ? 'bg-white text-slate-900 shadow-md' : 'text-slate-500 hover:text-slate-700'}`}
              >
                  <span>Active</span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] ${activeTab === 'current' ? 'bg-amber-100 text-amber-700' : 'bg-slate-300 text-slate-600'}`}>
                    {currentProjects.length}
                  </span>
              </button>
              <button 
                  onClick={() => setActiveTab('past')}
                  className={`flex-1 sm:flex-none px-6 py-2.5 rounded-lg transition-all flex items-center justify-center gap-2 ${activeTab === 'past' ? 'bg-white text-slate-900 shadow-md' : 'text-slate-500 hover:text-slate-700'}`}
              >
                  <span>Completed</span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] ${activeTab === 'past' ? 'bg-green-100 text-green-700' : 'bg-slate-300 text-slate-600'}`}>
                    {pastProjects.length}
                  </span>
              </button>
          </div>
      </div>

      {Object.keys(displayedGroups).length === 0 ? (
        <div className="text-center py-24 bg-white rounded-3xl border-2 border-dashed border-slate-200 px-6">
          <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-slate-100 text-slate-400">
             <Calendar size={32} />
          </div>
          <h3 className="text-xl font-bold text-slate-900">No {activeTab} projects</h3>
          <p className="text-slate-500 mt-2 max-w-xs mx-auto">
              Your categorized projects will appear here organized by month with full P&L tracking.
          </p>
          {activeTab === 'current' && (
              <button 
                onClick={() => setIsModalOpen(true)}
                className="mt-6 bg-slate-900 text-white px-8 py-3 rounded-xl font-bold hover:bg-slate-800 transition-all shadow-xl shadow-slate-900/10"
              >
                Start First Project
              </button>
          )}
        </div>
      ) : (
        <div className="space-y-16">
          {Object.entries(displayedGroups).map(([monthYear, group]) => (
            <div key={monthYear} className="space-y-6">
              {/* Monthly Header with Reconciliation */}
              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 pb-4 border-b border-slate-200">
                <div className="space-y-1">
                   <h3 className="text-2xl font-black text-slate-900">{monthYear}</h3>
                   <p className="text-xs text-slate-500 font-bold uppercase tracking-widest flex items-center gap-2">
                     <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                     {group.projects.length} {group.projects.length === 1 ? 'Job' : 'Jobs'} this month
                   </p>
                </div>

                <div className="grid grid-cols-2 gap-px bg-slate-200 rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
                   <div className="bg-white p-4">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Booked Value</span>
                      <span className="text-lg font-bold text-slate-800">{formatMoney(group.totalValue)}</span>
                   </div>
                   <div className="bg-white p-4">
                      <span className="block text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Total P&L</span>
                      <div className="flex items-center gap-1.5">
                         {group.totalProfit >= 0 ? <TrendingUp size={16} className="text-green-500" /> : <TrendingDown size={16} className="text-red-500" />}
                         <span className={`text-lg font-black ${group.totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {formatMoney(group.totalProfit)}
                         </span>
                      </div>
                   </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {group.projects.map(project => (
                  <ProjectCard 
                    key={project.id} 
                    project={project} 
                    onClick={onSelectProject}
                    onProfitCalculated={handleProfitCalculated}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* New Project Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800">Start New Job</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <form className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Name</label>
                <input 
                  name="name" value={formData.name} onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  placeholder="e.g. Smith Kitchen Reno"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Client Name</label>
                <input 
                  name="clientName" value={formData.clientName} onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  placeholder="e.g. John Smith"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Contract Value ({currency.symbol})</label>
                  <input 
                    type="number" name="agreedValue" value={formData.agreedValue} onChange={handleInputChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
                  <input 
                    type="date" name="dueDate" value={formData.dueDate} onChange={handleInputChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <textarea 
                  name="description" value={formData.description} onChange={handleInputChange}
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none resize-none" 
                  placeholder="Brief details about the job..."
                />
              </div>
              <div className="pt-2">
                <button type="button" onClick={handleSubmit as any} className="w-full bg-amber-600 hover:bg-amber-700 text-white font-medium py-2.5 rounded-lg transition-colors">
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};