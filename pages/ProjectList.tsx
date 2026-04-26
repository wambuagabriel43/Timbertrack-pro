import React, { useState, useEffect } from 'react';
import { Project, ProjectStatus } from '../types';
import { Calendar, DollarSign, ArrowRight, X, Users, Image as ImageIcon, TrendingUp, TrendingDown } from 'lucide-react';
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
  const [filter, setFilter] = useState<'ACTIVE' | 'COMPLETED'>('ACTIVE');
  const { currency, formatMoney } = useCurrency();
  const [projectProfits, setProjectProfits] = useState<Record<string, number>>({});

  const handleProfitCalculated = React.useCallback((projectId: string, profit: number) => {
    setProjectProfits(prev => {
      if (prev[projectId] === profit) return prev;
      return { ...prev, [projectId]: profit };
    });
  }, []);
  
  const filteredProjects = projects.filter(p => {
    if (filter === 'ACTIVE') return p.status !== ProjectStatus.COMPLETED;
    if (filter === 'COMPLETED') return p.status === ProjectStatus.COMPLETED;
    return true;
  });

  const groupedCompletedProjects = React.useMemo(() => {
    if (filter !== 'COMPLETED') return {};
    
    const groups: Record<string, { projects: Project[], totalProfit: number }> = {};
    
    filteredProjects.forEach(p => {
      const dateStr = p.completedAt || p.dueDate || p.startDate;
      const date = new Date(dateStr);
      const monthYear = date.toLocaleString('default', { month: 'long', year: 'numeric' });
      
      if (!groups[monthYear]) {
        groups[monthYear] = { projects: [], totalProfit: 0 };
      }
      groups[monthYear].projects.push(p);
      
      if (projectProfits[p.id] !== undefined) {
        groups[monthYear].totalProfit += projectProfits[p.id];
      }
    });
    
    const sortedKeys = Object.keys(groups).sort((a, b) => {
      return new Date(b).getTime() - new Date(a).getTime();
    });
    
    const sortedGroups: Record<string, { projects: Project[], totalProfit: number }> = {};
    sortedKeys.forEach(k => sortedGroups[k] = groups[k]);
    
    return sortedGroups;
  }, [filteredProjects, filter, projectProfits]);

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
    const newProject: Project = {
      id: crypto.randomUUID(),
      name: formData.name,
      clientName: formData.clientName,
      description: formData.description,
      agreedValue: Number(formData.agreedValue),
      dueDate: formData.dueDate,
      startDate: new Date().toISOString().split('T')[0],
      status: ProjectStatus.ACTIVE, // Default to Active
      budget: Number(formData.agreedValue) * 0.7, // Auto-est budget
      thumbnail: `https://picsum.photos/seed/${Math.random()}/400/300` // Random placeholder
    };
    onCreateProject(newProject);
    setIsModalOpen(false);
    setFormData({ name: '', clientName: '', description: '', agreedValue: 0, dueDate: '' });
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-slate-800">Projects</h2>
        <div className="flex items-center gap-4">
            <div className="bg-slate-100 p-1 rounded-lg flex text-sm font-medium">
                <button 
                    onClick={() => setFilter('ACTIVE')}
                    className={`px-3 py-1.5 rounded-md transition-all ${filter === 'ACTIVE' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                    Active
                </button>
                <button 
                    onClick={() => setFilter('COMPLETED')}
                    className={`px-3 py-1.5 rounded-md transition-all ${filter === 'COMPLETED' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                    Completed
                </button>
            </div>
            <button 
              onClick={() => setIsModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
            >
              + New Job
            </button>
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-xl border border-dashed border-slate-300">
          <h3 className="text-lg font-medium text-slate-900">No {filter.toLowerCase()} projects</h3>
          <p className="text-slate-500 mt-1">
              {filter === 'ACTIVE' ? "Get started by creating a new job." : "Completed projects will appear here."}
          </p>
          {filter === 'ACTIVE' && (
              <button 
                onClick={() => setIsModalOpen(true)}
                className="mt-4 text-amber-600 font-medium hover:text-amber-700 underline"
              >
                Create your first project
              </button>
          )}
        </div>
      ) : filter === 'ACTIVE' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map(project => (
            <ProjectCard 
              key={project.id} 
              project={project} 
              onClick={onSelectProject} 
            />
          ))}
        </div>
      ) : (
        <div className="space-y-10">
          {/* Total Reconciliation at the Top */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-slate-800">Total Completed Profit</h3>
              <p className="text-sm text-slate-500">Across all completed projects</p>
            </div>
            <div className={`text-3xl font-black ${Object.values(groupedCompletedProjects).reduce((sum, group) => sum + group.totalProfit, 0) >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {formatMoney(Object.values(groupedCompletedProjects).reduce((sum, group) => sum + group.totalProfit, 0))}
            </div>
          </div>

          {Object.entries(groupedCompletedProjects).map(([monthYear, group]) => (
            <div key={monthYear} className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="text-xl font-bold text-slate-800">{monthYear} Projects</h3>
                <div className="flex items-center gap-2 bg-slate-50 px-4 py-2 rounded-lg border border-slate-200">
                  <span className="text-sm text-slate-500 font-medium uppercase tracking-wider">Net Profit:</span>
                  <span className={`font-bold ${group.totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {formatMoney(group.totalProfit)}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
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
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Project Name</label>
                <input 
                  required name="name" value={formData.name} onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  placeholder="e.g. Smith Kitchen Reno"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Client Name</label>
                <input 
                  required name="clientName" value={formData.clientName} onChange={handleInputChange}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                  placeholder="e.g. John Smith"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Contract Value ({currency.symbol})</label>
                  <input 
                    required type="number" name="agreedValue" value={formData.agreedValue} onChange={handleInputChange}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none" 
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Due Date</label>
                  <input 
                    required type="date" name="dueDate" value={formData.dueDate} onChange={handleInputChange}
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
                <button type="submit" className="w-full bg-amber-600 hover:bg-amber-700 text-white font-medium py-2.5 rounded-lg transition-colors">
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