import React, { useState, useEffect, useMemo } from 'react';
import { BarChart, Bar, LineChart, Line, Legend, ComposedChart, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { DollarSign, Clock, CheckCircle, Sparkles, Plus, Check, BrainCircuit, X, Calendar as CalendarIcon, ChevronLeft, ChevronRight, RotateCw, PieChart, CreditCard, LucideIcon, Database, Users, Package, FileText, HardDrive, Cpu } from 'lucide-react';
import { User, Project, ToDoItem, ProjectStatus, ToDoSubTask, ClientPayment } from '../types';
import { useCurrency } from '../contexts/CurrencyContext';
import { db, storage, handleFirestoreError, OperationType } from '../firebase';
import { collection, query, onSnapshot, getCountFromServer, doc } from 'firebase/firestore';
import { ref, listAll, getMetadata } from 'firebase/storage';

interface DashboardProps {
  user: User;
  projects?: Project[]; // Passed from App.tsx
}

const chartData = [
  { name: 'Mon', hours: 24 },
  { name: 'Tue', hours: 32 },
  { name: 'Wed', hours: 28 },
  { name: 'Thu', hours: 35 },
  { name: 'Fri', hours: 20 },
];

const StatCard = ({ title, value, icon: Icon, color, trend }: { title: string; value: string | number; icon: LucideIcon; color: string; trend?: string }) => (
  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-start justify-between">
    <div>
      <p className="text-sm font-medium text-slate-500 mb-1">{title}</p>
      <h3 className="text-2xl font-bold text-slate-800">{value}</h3>
      {trend && <p className="text-xs text-green-600 mt-2 font-medium">{trend}</p>}
    </div>
    <div className={`p-3 rounded-lg ${color}`}>
      <Icon size={24} className="text-white" />
    </div>
  </div>
);

export const Dashboard: React.FC<DashboardProps> = ({ user, projects = [] }) => {
  const { formatMoney } = useCurrency();
  const todayStr = new Date().toISOString().split('T')[0];
  
  // --- FINANCIAL STATE ---
  const [allPayments, setAllPayments] = useState<ClientPayment[]>([]);

  // --- SYSTEM METRICS STATE ---
  const [systemMetrics, setSystemMetrics] = useState({
    users: 0,
    projects: 0,
    inventory: 0,
    discoveredPlans: 0,
    loading: true
  });

  const [usageMetrics, setUsageMetrics] = useState({
    storageBytes: 0,
    tokensUsed: 0,
    loading: true
  });

  // Fetch all payments to calculate dashboards totals
  useEffect(() => {
    const q = query(collection(db, 'client_payments'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
        const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ClientPayment[];
        setAllPayments(data);
    }, (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, 'client_payments');
        } catch (e) {
          console.error(e);
        }
    });
    return () => unsubscribe();
  }, [user.id]);

  // Fetch System Metrics
  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const [usersSnap, projectsSnap, inventorySnap, plansSnap] = await Promise.all([
          getCountFromServer(collection(db, 'users')),
          getCountFromServer(collection(db, 'projects')),
          getCountFromServer(collection(db, 'inventory')),
          getCountFromServer(collection(db, 'discovered_plans'))
        ]);
        
        setSystemMetrics({
          users: usersSnap.data().count,
          projects: projectsSnap.data().count,
          inventory: inventorySnap.data().count,
          discoveredPlans: plansSnap.data().count,
          loading: false
        });
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.GET, 'system_metrics');
        } catch (e) {
          console.error(e);
        }
        setSystemMetrics(prev => ({ ...prev, loading: false }));
      }
    };
    
    fetchMetrics();
  }, [user.id]);

  // Fetch Usage Metrics
  useEffect(() => {
    const calculateStorageSize = async (folderRef: ReturnType<typeof ref>): Promise<number> => {
      let size = 0;
      try {
        const res = await listAll(folderRef);
        for (const item of res.items) {
          const meta = await getMetadata(item);
          size += meta.size;
        }
        for (const folder of res.prefixes) {
          size += await calculateStorageSize(folder);
        }
      } catch (e) {
        try {
          handleFirestoreError(e, OperationType.LIST, folderRef.fullPath);
        } catch (err) {
          console.error(err);
        }
      }
      return size;
    };

    const fetchStorage = async () => {
      try {
        const rootRef = ref(storage, '');
        const size = await calculateStorageSize(rootRef);
        setUsageMetrics(prev => ({ ...prev, storageBytes: size }));
      } catch (e) {
        try {
          handleFirestoreError(e, OperationType.LIST, 'storage_root');
        } catch (err) {
          console.error(err);
        }
      }
    };
    
    fetchStorage();

    const unsub = onSnapshot(doc(db, 'system_status', 'usage_metrics'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setUsageMetrics(prev => ({
          ...prev,
          tokensUsed: data.totalTokensUsed || 0,
          loading: false
        }));
      } else {
        setUsageMetrics(prev => ({ ...prev, loading: false }));
      }
    }, (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, 'usage_metrics');
        } catch (e) {
          console.error(e);
        }
        setUsageMetrics(prev => ({ ...prev, loading: false }));
    });

    return () => unsub();
  }, [user.id]);

  // --- COMPREHENSIVE YEARLY REPORT DATA ---
  const [allMaterials, setAllMaterials] = useState<any[]>([]);
  const [allLaborCosts, setAllLaborCosts] = useState<any[]>([]);
  const [allDirectCosts, setAllDirectCosts] = useState<any[]>([]);
  const [allDeliverables, setAllDeliverables] = useState<any[]>([]);
  const [allTimeLogs, setAllTimeLogs] = useState<any[]>([]);

  useEffect(() => {
    const unsubMaterials = onSnapshot(collection(db, 'project_materials'), snap => setAllMaterials(snap.docs.map(d => ({id: d.id, ...d.data()}))));
    const unsubLabor = onSnapshot(collection(db, 'project_labor_costs'), snap => setAllLaborCosts(snap.docs.map(d => ({id: d.id, ...d.data()}))));
    const unsubExp = onSnapshot(collection(db, 'project_expenses'), snap => setAllDirectCosts(snap.docs.map(d => ({id: d.id, ...d.data()}))));
    const unsubDeliv = onSnapshot(collection(db, 'project_deliverables'), snap => setAllDeliverables(snap.docs.map(d => ({id: d.id, ...d.data()}))));
    const unsubLogs = onSnapshot(collection(db, 'labor_logs'), snap => setAllTimeLogs(snap.docs.map(d => ({id: d.id, ...d.data()}))));

    return () => {
      unsubMaterials(); unsubLabor(); unsubExp(); unsubDeliv(); unsubLogs();
    };
  }, []);

  const yearlyChartData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const currentYear = new Date().getFullYear();
    const data = months.map((m) => ({ name: m, jobsDone: 0, revenue: 0, profit: 0, rawRevenue: 0, rawProfit: 0 }));

    const costMap: Record<string, number> = {};
    projects.forEach(p => {
       const matTotal = allMaterials.filter(m => m.projectId === p.id).reduce((s, m) => s + ((m.quantity || 0) * (m.unitCost || 0) * (1 + (m.wasteFactor || 0))), 0);
       const labTotal = allLaborCosts.filter(l => l.projectId === p.id).reduce((s, l) => s + (l.totalAgreedCost || 0), 0);
       const expTotal = allDirectCosts.filter(e => e.projectId === p.id).reduce((s, e) => s + (e.amount || 0), 0);
       const delTotal = allDeliverables.filter(d => d.projectId === p.id).reduce((s, d) => s + ((d.costPrice || 0) * (d.quantity || 1)), 0);
       const logsTotal = allTimeLogs.filter(l => l.projectId === p.id).reduce((s, l) => s + ((l.hours || 0) * (l.hourlyRateSnapshot || 0)), 0);

       const primeCost = matTotal + labTotal + expTotal + delTotal + logsTotal;
       const overheadRate = p.overheadPercentage !== undefined ? p.overheadPercentage : 15;
       const overhead = primeCost * (overheadRate / 100);
       costMap[p.id] = primeCost + overhead;
    });

    projects.forEach(p => {
       if (!p.startDate) return;
       const dStart = new Date(p.startDate);
       if (dStart.getFullYear() === currentYear) {
           const midx = dStart.getMonth();
           data[midx].revenue += p.agreedValue || 0;
           const cost = costMap[p.id] || 0;
           data[midx].profit += Math.max(0, (p.agreedValue || 0) - cost);
       }
       
       const dEnd = p.completedAt ? new Date(p.completedAt) : null;
       if (p.status === ProjectStatus.COMPLETED) {
           if (dEnd && dEnd.getFullYear() === currentYear) {
               data[dEnd.getMonth()].jobsDone += 1;
           } else if (!dEnd && dStart.getFullYear() === currentYear) {
               data[dStart.getMonth()].jobsDone += 1;
           }
       }
    });

    data.forEach(d => {
       // Only format or keep raw if we need it for tooltip
       d.rawRevenue = d.revenue;
       d.rawProfit = d.profit;
    });

    return data;
  }, [projects, allMaterials, allLaborCosts, allDirectCosts, allDeliverables, allTimeLogs]);

  // --- CALCULATED METRICS ---
  const activeProjects = useMemo(() => projects.filter(p => p.status === ProjectStatus.ACTIVE), [projects]);
  
  // Chart Data: Revenue over time (Last 6 months)
  const revenueChartData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const last6Months: { month: string; year: number; monthIdx: number; amount: number }[] = [];
    const now = new Date();
    
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      last6Months.push({
        month: months[d.getMonth()],
        year: d.getFullYear(),
        monthIdx: d.getMonth(),
        amount: 0
      });
    }

    allPayments.forEach(payment => {
      const pDate = new Date(payment.date);
      const mIdx = pDate.getMonth();
      const yIdx = pDate.getFullYear();
      
      const chartPoint = last6Months.find(p => p.monthIdx === mIdx && p.year === yIdx);
      if (chartPoint) {
        chartPoint.amount += payment.amount;
      }
    });

    return last6Months.map(p => ({ name: p.month, amount: p.amount }));
  }, [allPayments]);

  // Chart Data: Project Status
  const projectStatusData = useMemo(() => {
    const completed = projects.filter(p => p.status === ProjectStatus.COMPLETED).length;
    const active = projects.filter(p => p.status === ProjectStatus.ACTIVE).length;
    const onHold = projects.filter(p => p.status === ProjectStatus.ON_HOLD).length;
    const estimating = projects.filter(p => p.status === ProjectStatus.ESTIMATING).length;
    
    return [
      { name: 'Completed', value: completed, color: '#10b981' },
      { name: 'Active', value: active, color: '#3b82f6' },
      { name: 'On Hold', value: onHold, color: '#f59e0b' },
      { name: 'Estimating', value: estimating, color: '#94a3b8' },
    ].filter(d => d.value > 0);
  }, [projects]);
  
  // 1. Total Order Value (Month) - Projects created this month
  const currentMonthOrderValue = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    
    return projects
      .filter(p => {
         const pDate = new Date(p.startDate);
         return pDate.getMonth() === currentMonth && pDate.getFullYear() === currentYear;
      })
      .reduce((sum, p) => sum + p.agreedValue, 0);
  }, [projects]);

  // 2. Deposits/Paid (Total across active projects)
  const totalDepositsPaid = useMemo(() => {
     // Filter payments related to ACTIVE projects only? Or all time? 
     // Let's do All Time for "Cash Collected" or "Active Project Cash"
     // Requirement says: "For the projects... account to figures shown". Implies Active.
     const activeProjectIds = activeProjects.map(p => p.id);
     return allPayments
        .filter(pay => activeProjectIds.includes(pay.projectId))
        .reduce((sum, pay) => sum + pay.amount, 0);
  }, [allPayments, activeProjects]);

  // 3. Outstanding Balance (Active Projects Value - Active Projects Paid)
  const outstandingBalance = useMemo(() => {
      const totalActiveValue = activeProjects.reduce((sum, p) => sum + p.agreedValue, 0);
      return totalActiveValue - totalDepositsPaid;
  }, [activeProjects, totalDepositsPaid]);


  // --- TO DO STATE ---
  const [todos, setTodos] = useState<ToDoItem[]>([
    { id: '1', text: 'Call supplier regarding Walnut stock', completed: false, priority: 'Medium', source: 'Manual', dateFor: todayStr, subTasks: [] },
    { id: '2', text: 'Check inventory for glue', completed: true, priority: 'Low', source: 'Manual', dateFor: todayStr, subTasks: [] },
  ]);
  
  const [viewDate, setViewDate] = useState<string>(todayStr); 
  const [newTaskText, setNewTaskText] = useState('');
  const [addingToDate, setAddingToDate] = useState<string | null>(null); // Track which date we are adding to
  const [deferredAiTasks, setDeferredAiTasks] = useState<string[]>([]);
  const [editingTask, setEditingTask] = useState<ToDoItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // const isViewToday = viewDate === todayStr;
  
  // Helper to get week days
  const getWeekDays = (anchorDate: string) => {
    const current = new Date(anchorDate);
    const day = current.getDay();
    const diff = current.getDate() - day + (day === 0 ? -6 : 1); // Adjust when day is Sunday
    const monday = new Date(current);
    monday.setDate(diff);
    
    const week = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(monday);
        d.setDate(monday.getDate() + i);
        week.push(d.toISOString().split('T')[0]);
    }
    return week;
  };

  const weekDays = useMemo(() => getWeekDays(viewDate), [viewDate]);

  const overdueTasks = useMemo(() => {
    return todos.filter(t => t.dateFor < todayStr && !t.completed);
  }, [todos, todayStr]);

  // --- AI RECOMMENDATION ENGINE ---
  const aiSuggestions = useMemo(() => {
    const suggestions: { id: string, text: string, reason: string, priority: 'High' | 'Medium', projectId: string }[] = [];
    
    // Sort projects by urgency and value
    const aiActiveProjects = projects.filter(p => p.status === ProjectStatus.ACTIVE || p.status === ProjectStatus.ESTIMATING);
    
    aiActiveProjects.forEach(p => {
        const dueDate = new Date(p.dueDate);
        const today = new Date();
        const daysLeft = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
        
        // Logic 1: High Value & Active
        if (p.agreedValue > 20000 && p.status === ProjectStatus.ACTIVE) {
            suggestions.push({
                id: `ai-${p.id}-val`,
                projectId: p.id,
                text: `Prioritize ${p.name} (High Value)`,
                reason: `Project value is ${formatMoney(p.agreedValue)}. Ensure milestones are met.`,
                priority: 'High'
            });
        }

        // Logic 2: Due Date Approaching
        if (daysLeft < 7 && daysLeft >= 0 && p.status === ProjectStatus.ACTIVE) {
             suggestions.push({
                id: `ai-${p.id}-due`,
                projectId: p.id,
                text: `Finalize ${p.name} for delivery`,
                reason: `Due in ${daysLeft} days.`,
                priority: 'High'
            });
        }
    });

    return suggestions.filter(s => 
        !todos.some(t => t.text === s.text) && !deferredAiTasks.includes(s.id)
    ).slice(0, 3);
  }, [todos, deferredAiTasks, formatMoney, projects]);


  // --- HANDLERS ---
  const addTodo = (text: string, date: string, priority: 'High' | 'Medium' | 'Low' = 'Medium', source: 'Manual' | 'AI' = 'Manual') => {
    if (!text.trim()) return;
    const newItem: ToDoItem = {
        id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
        text,
        completed: false,
        priority,
        source,
        dateFor: date,
        subTasks: []
    };
    setTodos([newItem, ...todos]);
    setNewTaskText('');
    setAddingToDate(null);
  };

  const toggleTodo = (id: string) => {
    setTodos(todos.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const deleteTodo = (id: string) => {
    setTodos(todos.filter(t => t.id !== id));
  };

  const adoptAiTask = (suggestion: typeof aiSuggestions[0]) => {
      addTodo(suggestion.text, todayStr, suggestion.priority, 'AI');
  };

  const handleRollover = () => {
        setTodos(prev => prev.map(t => {
            if (t.dateFor < todayStr && !t.completed) {
                return { ...t, dateFor: todayStr };
            }
            return t;
        }));
  };

  // --- EDIT MODAL HANDLERS ---
  const openEditModal = (task: ToDoItem) => {
      setEditingTask({...task});
      setIsEditModalOpen(true);
  };

  const saveEditedTask = (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingTask) return;
      setTodos(prev => prev.map(t => t.id === editingTask.id ? editingTask : t));
      setIsEditModalOpen(false);
      setEditingTask(null);
  };

  const addSubTask = () => {
      if (!editingTask) return;
      const newSub: ToDoSubTask = { id: Date.now().toString() + Math.random().toString(36).substring(2, 9), text: '', completed: false };
      setEditingTask({
          ...editingTask,
          subTasks: [...(editingTask.subTasks || []), newSub]
      });
  };

  const updateSubTask = (subId: string, text: string) => {
      if (!editingTask || !editingTask.subTasks) return;
      const updatedSubs = editingTask.subTasks.map(s => s.id === subId ? { ...s, text } : s);
      setEditingTask({ ...editingTask, subTasks: updatedSubs });
  };

  const toggleSubTask = (subId: string) => {
      if (!editingTask || !editingTask.subTasks) return;
      const updatedSubs = editingTask.subTasks.map(s => s.id === subId ? { ...s, completed: !s.completed } : s);
      setEditingTask({ ...editingTask, subTasks: updatedSubs });
  };

  const deleteSubTask = (subId: string) => {
      if (!editingTask || !editingTask.subTasks) return;
      const updatedSubs = editingTask.subTasks.filter(s => s.id !== subId);
      setEditingTask({ ...editingTask, subTasks: updatedSubs });
  };

  const changeWeek = (direction: number) => {
      const date = new Date(viewDate);
      date.setDate(date.getDate() + (direction * 7));
      setViewDate(date.toISOString().split('T')[0]);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Welcome back, {user.name.split(' ')[0]}</h2>
        <p className="text-slate-500">Here's your workshop command center.</p>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* 1. Active Projects */}
        <StatCard 
          title="Active Projects" 
          value={activeProjects.length} 
          icon={Clock} 
          color="bg-blue-500" 
        />
        
        {/* 2. Total Order Value (Month) */}
        <StatCard 
            title="New Orders (Month)" 
            value={formatMoney(currentMonthOrderValue)} 
            icon={DollarSign} 
            color="bg-indigo-500" 
        />

        {/* 3. Deposits Paid */}
        <StatCard 
          title="Deposits Received" 
          value={formatMoney(totalDepositsPaid)} 
          icon={CreditCard} 
          color="bg-green-600" 
          trend="Active Projects Only"
        />

        {/* 4. Outstanding Balance */}
        <StatCard 
          title="Outstanding Balance" 
          value={formatMoney(outstandingBalance)} 
          icon={PieChart} 
          color="bg-amber-500" 
        />
      </div>

      {/* Weekly Calendar Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Calendar Header */}
        <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
             <div className="flex items-center gap-4">
                 <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                    <CalendarIcon size={20} className="text-amber-600" />
                    Weekly Focus
                 </h3>
                 <div className="flex items-center bg-white rounded-lg border border-slate-200 p-1">
                     <button onClick={() => changeWeek(-1)} className="p-1 hover:bg-slate-100 rounded text-slate-500 transition-colors">
                        <ChevronLeft size={18} />
                     </button>
                     <span className="px-3 text-sm font-medium text-slate-600">
                        {new Date(weekDays[0]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} - {new Date(weekDays[6]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                     </span>
                     <button onClick={() => changeWeek(1)} className="p-1 hover:bg-slate-100 rounded text-slate-500 transition-colors">
                        <ChevronRight size={18} />
                     </button>
                 </div>
             </div>
             
             {overdueTasks.length > 0 && (
                <button 
                    onClick={handleRollover}
                    className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 px-3 py-1.5 rounded-lg flex items-center gap-2 transition-colors font-medium"
                >
                    <RotateCw size={14} /> 
                    Rollover {overdueTasks.length} Overdue Tasks
                </button>
             )}
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {weekDays.map((dayStr) => {
                const date = new Date(dayStr);
                const isToday = dayStr === todayStr;
                const dayTasks = todos.filter(t => t.dateFor === dayStr);
                
                return (
                    <div key={dayStr} className={`min-h-[200px] flex flex-col ${isToday ? 'bg-amber-50/30' : 'bg-white'}`}>
                        {/* Day Header */}
                        <div className={`p-3 border-b border-slate-100 flex items-center justify-between ${isToday ? 'bg-amber-100/50' : ''}`}>
                            <div className="flex-1 text-center">
                                <div className={`text-xs font-bold uppercase mb-1 ${isToday ? 'text-amber-700' : 'text-slate-500'}`}>
                                    {date.toLocaleDateString(undefined, { weekday: 'short' })}
                                </div>
                                <div className={`text-lg font-bold ${isToday ? 'text-amber-900' : 'text-slate-800'}`}>
                                    {date.getDate()}
                                </div>
                            </div>
                            {/* Mobile-friendly quick add icon in header */}
                            <button 
                                onClick={() => {
                                    setAddingToDate(dayStr);
                                    setNewTaskText('');
                                }}
                                className="p-2 text-slate-400 hover:text-amber-600 md:hidden"
                                title="Add task to this day"
                            >
                                <Plus size={18} />
                            </button>
                        </div>

                        {/* Tasks List */}
                        <div className="flex-1 p-2 space-y-2">
                            {dayTasks.map(task => (
                                <div 
                                    key={task.id}
                                    onClick={() => openEditModal(task)}
                                    className={`p-2 rounded border text-xs cursor-pointer hover:shadow-sm transition-all group relative ${
                                        task.completed 
                                            ? 'bg-slate-50 border-slate-100 text-slate-400' 
                                            : 'bg-white border-slate-200 text-slate-700 hover:border-amber-300'
                                    }`}
                                >
                                    <div className="flex items-start gap-2">
                                        <button 
                                            onClick={(e) => { e.stopPropagation(); toggleTodo(task.id); }}
                                            className={`mt-0.5 w-3 h-3 rounded-full border flex items-center justify-center shrink-0 ${
                                                task.completed ? 'bg-green-500 border-green-500' : 'border-slate-300 hover:border-amber-500'
                                            }`}
                                        >
                                            {task.completed && <Check size={8} className="text-white" />}
                                        </button>
                                        <span className={`line-clamp-3 ${task.completed ? 'line-through' : ''}`}>
                                            {task.text}
                                        </span>
                                    </div>
                                    {task.priority === 'High' && !task.completed && (
                                        <div className="mt-1 flex justify-end">
                                            <span className="text-[9px] font-bold text-red-600 bg-red-50 px-1 rounded">High</span>
                                        </div>
                                    )}
                                </div>
                            ))}

                            {/* Add Task Input */}
                            {addingToDate === dayStr ? (
                                <div className="p-2 bg-white border border-amber-300 rounded shadow-sm">
                                    <textarea
                                        autoFocus
                                        className="w-full text-xs border-none focus:ring-0 p-0 resize-none bg-transparent mb-1"
                                        placeholder="What needs to be done?"
                                        rows={2}
                                        value={newTaskText}
                                        onChange={e => setNewTaskText(e.target.value)}
                                        onKeyDown={e => {
                                            if (e.key === 'Enter' && !e.shiftKey) {
                                                e.preventDefault();
                                                addTodo(newTaskText, dayStr);
                                            }
                                        }}
                                    />
                                    <div className="flex justify-between items-center bg-slate-50 -m-2 mt-1 p-1 rounded-b">
                                        <button 
                                            onClick={() => setAddingToDate(null)}
                                            className="p-1 text-slate-400 hover:text-slate-600 rounded"
                                        >
                                            <X size={14} />
                                        </button>
                                        <button 
                                            onMouseDown={(e) => { e.preventDefault(); addTodo(newTaskText, dayStr); }}
                                            className="bg-amber-600 text-white p-1 rounded hover:bg-amber-700 shadow-sm"
                                        >
                                            <Check size={14} />
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button 
                                    onClick={() => {
                                        setAddingToDate(dayStr);
                                        setNewTaskText('');
                                    }}
                                    className="w-full py-2.5 text-xs text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded border border-dashed border-slate-300 hover:border-amber-200 transition-colors flex items-center justify-center gap-1.5 font-medium"
                                >
                                    <Plus size={14} /> Add Task
                                </button>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
      </div>

      {/* Charts Section (Moved below calendar) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-slate-800">Financials & Production</h3>
            <div className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded">Year-to-Date</div>
          </div>
          <div className="flex-1 min-h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={yearlyChartData} margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#64748b'}} />
                <YAxis 
                  yAxisId="left"
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: '#64748b'}} 
                  tickFormatter={(value) => `$${value >= 1000 ? (value/1000).toFixed(0) + 'k' : value}`}
                />
                <YAxis 
                  yAxisId="right" 
                  orientation="right" 
                  axisLine={false} 
                  tickLine={false}
                  tick={{fill: '#3b82f6'}}
                  tickCount={5}
                  allowDecimals={false}
                />
                <Tooltip 
                  cursor={{fill: '#f1f5f9'}} 
                  contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}}
                  formatter={(value: number, name: string) => {
                    if (name === 'Booked Revenue' || name === 'Calculated Profit') return [formatMoney(value), name];
                    return [value, name];
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ paddingTop: '20px' }} />
                <Bar yAxisId="left" dataKey="revenue" name="Booked Revenue" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="profit" name="Calculated Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="jobsDone" name="Jobs Done" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} activeDot={{ r: 6 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Project Status Distribution */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col">
            <h3 className="text-lg font-bold text-slate-800 mb-6">Project Status</h3>
            <div className="flex-1 flex flex-col items-center justify-center">
                {projectStatusData.length > 0 ? (
                    <>
                        <div className="w-full h-48">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={projectStatusData} layout="vertical">
                                    <XAxis type="number" hide />
                                    <YAxis dataKey="name" type="category" hide />
                                    <Tooltip 
                                        cursor={{fill: 'transparent'}}
                                        contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'}}
                                    />
                                    <Bar dataKey="value" radius={[0, 4, 4, 0]} barSize={30}>
                                        {projectStatusData.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.color} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                        <div className="w-full mt-4 space-y-2">
                            {projectStatusData.map((item) => (
                                <div key={item.name} className="flex items-center justify-between text-sm">
                                    <div className="flex items-center gap-2">
                                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }}></div>
                                        <span className="text-slate-600">{item.name}</span>
                                    </div>
                                    <span className="font-bold text-slate-800">{item.value}</span>
                                </div>
                            ))}
                        </div>
                    </>
                ) : (
                    <div className="text-center py-8 text-slate-400">
                        <Package className="mx-auto mb-2 opacity-20" size={48} />
                        <p>No projects to display.</p>
                    </div>
                )}
            </div>
        </div>
      </div>

      {/* System Health & Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Database className="text-slate-400" size={20} />
            <h3 className="text-lg font-bold text-slate-800">Database Metrics</h3>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-4">
              <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
                <Users size={20} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Users</p>
                <p className="text-xl font-bold text-slate-800">
                  {systemMetrics.loading ? '...' : systemMetrics.users}
                </p>
              </div>
            </div>
            
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-4">
              <div className="p-2 bg-indigo-100 text-indigo-600 rounded-lg">
                <FileText size={20} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Projects</p>
                <p className="text-xl font-bold text-slate-800">
                  {systemMetrics.loading ? '...' : systemMetrics.projects}
                </p>
              </div>
            </div>
            
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-4">
              <div className="p-2 bg-amber-100 text-amber-600 rounded-lg">
                <Package size={20} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Inventory Items</p>
                <p className="text-xl font-bold text-slate-800">
                  {systemMetrics.loading ? '...' : systemMetrics.inventory}
                </p>
              </div>
            </div>
            
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 flex items-center gap-4">
              <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg">
                <Sparkles size={20} />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Discovered Plans</p>
                <p className="text-xl font-bold text-slate-800">
                  {systemMetrics.loading ? '...' : systemMetrics.discoveredPlans}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <HardDrive className="text-slate-400" size={20} />
            <h3 className="text-lg font-bold text-slate-800">Usage & Quotas</h3>
          </div>
          
          <div className="space-y-6">
            {/* Storage Usage */}
            <div>
              <div className="flex justify-between items-end mb-2">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Firebase Storage</p>
                  <p className="text-sm text-slate-600">
                    <span className="text-xl font-bold text-slate-800">
                      {(usageMetrics.storageBytes / 1024 / 1024).toFixed(2)} MB
                    </span> / 5 GB
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-400">
                  {((usageMetrics.storageBytes / (5 * 1024 * 1024 * 1024)) * 100).toFixed(1)}% Used
                </span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div 
                  className="bg-blue-500 h-2.5 rounded-full transition-all duration-1000" 
                  style={{ width: `${Math.min(((usageMetrics.storageBytes / (5 * 1024 * 1024 * 1024)) * 100), 100)}%` }}
                ></div>
              </div>
            </div>

            {/* Token Usage */}
            <div>
              <div className="flex justify-between items-end mb-2">
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Gemini AI Tokens</p>
                  <p className="text-sm text-slate-600">
                    <span className="text-xl font-bold text-slate-800">
                      {usageMetrics.tokensUsed.toLocaleString()}
                    </span> tokens used
                  </p>
                </div>
                <Cpu size={24} className="text-indigo-200" />
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div 
                  className="bg-indigo-500 h-2.5 rounded-full transition-all duration-1000" 
                  style={{ width: '100%' }}
                ></div>
              </div>
              <p className="text-xs text-slate-400 mt-2">Tokens are tracked for all AI features (Scraping, Generation, Agents).</p>
            </div>
          </div>
        </div>
      </div>

      {/* Task Edit Modal */}
      {isEditModalOpen && editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                    <h3 className="font-bold text-slate-800">Edit Task</h3>
                    <button onClick={() => setIsEditModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                        <X size={20} />
                    </button>
                </div>
                
                <form onSubmit={saveEditedTask} className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* Main Task Info */}
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">Task Name</label>
                            <input 
                                className="w-full text-lg font-medium border-b border-slate-200 focus:border-amber-500 outline-none py-1"
                                value={editingTask.text}
                                onChange={(e) => setEditingTask({...editingTask, text: e.target.value})}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Due Date</label>
                                <input 
                                    type="date"
                                    className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm"
                                    value={editingTask.dueDate || ''}
                                    onChange={(e) => setEditingTask({...editingTask, dueDate: e.target.value})}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 mb-1">Priority</label>
                                <select 
                                    className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm bg-white"
                                    value={editingTask.priority}
                                    onChange={(e) => setEditingTask({...editingTask, priority: e.target.value as 'High' | 'Medium' | 'Low'})}
                                >
                                    <option value="Low">Low</option>
                                    <option value="Medium">Medium</option>
                                    <option value="High">High</option>
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Subtasks Section */}
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                        <div className="flex justify-between items-center mb-3">
                            <h4 className="text-xs font-bold text-slate-500 uppercase">Sub-Tasks</h4>
                            <button 
                                type="button"
                                onClick={addSubTask}
                                className="text-xs flex items-center gap-1 text-amber-600 hover:text-amber-700 font-medium"
                            >
                                <Plus size={12} /> Add Item
                            </button>
                        </div>
                        
                        <div className="space-y-2">
                            {(!editingTask.subTasks || editingTask.subTasks.length === 0) && (
                                <p className="text-xs text-slate-400 italic">No sub-tasks yet.</p>
                            )}
                            {editingTask.subTasks?.map(sub => (
                                <div key={sub.id} className="flex items-center gap-2 group">
                                    <button
                                        type="button"
                                        onClick={() => toggleSubTask(sub.id)}
                                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                                            sub.completed ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-300'
                                        }`}
                                    >
                                        {sub.completed && <Check size={10} />}
                                    </button>
                                    <input 
                                        className={`flex-1 bg-transparent border-none text-sm focus:ring-0 p-0 ${sub.completed ? 'text-slate-400 line-through' : 'text-slate-700'}`}
                                        value={sub.text}
                                        placeholder="Sub-task details..."
                                        onChange={(e) => updateSubTask(sub.id, e.target.value)}
                                    />
                                    <button 
                                        type="button"
                                        onClick={() => deleteSubTask(sub.id)}
                                        className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                </form>
                
                <div className="p-4 border-t border-slate-100 flex justify-between gap-3 bg-white">
                     <button 
                        type="button"
                        onClick={() => {
                                deleteTodo(editingTask.id);
                                setIsEditModalOpen(false);
                        }}
                        className="px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg text-sm font-medium transition-colors"
                     >
                        Delete
                     </button>
                     <div className="flex gap-2">
                        <button 
                            onClick={() => setIsEditModalOpen(false)}
                            className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg text-sm font-medium transition-colors"
                        >
                            Cancel
                        </button>
                        <button 
                            onClick={saveEditedTask}
                            className="px-6 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-lg text-sm font-medium transition-colors"
                        >
                            Save Changes
                        </button>
                     </div>
                </div>
            </div>
        </div>
      )}
    </div>
  );
};