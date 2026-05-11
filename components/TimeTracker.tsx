import React, { useState, useEffect } from 'react';
import { LaborLog, Project, User, ProjectTask, DailyActivity } from '../types';
import { Plus, ChevronLeft, ChevronRight, Calendar as CalendarIcon, Clock, Check, Info, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';

interface TimeTrackerProps {
  project: Project;
  user: User;
  logs: LaborLog[];
  onAddLog: (log: LaborLog) => void;
}

// Predefined Phases/Tasks with Colors as requested
const PRESET_TASKS = [
  { label: 'Wood Milling', color: 'bg-red-500' },
  { label: 'Frame Building', color: 'bg-green-500' },
  { label: 'Joinery', color: 'bg-amber-500' },
  { label: 'Sanding & Prep', color: 'bg-yellow-500' },
  { label: 'Finishing', color: 'bg-blue-500' },
  { label: 'Painting', color: 'bg-purple-500' },
  { label: 'Transport', color: 'bg-orange-500' },
  { label: 'Installation', color: 'bg-teal-500' },
];

export const TimeTracker: React.FC<TimeTrackerProps> = ({ project, user, logs, onAddLog }) => {
  
  // --- CALENDAR STATE ---
  const [currentDate, setCurrentDate] = useState(new Date());
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [activities, setActivities] = useState<DailyActivity[]>([]);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>('');
  
  // --- LABOR LOGGING STATE (Legacy) ---
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [manualLog, setManualLog] = useState({ 
    date: new Date().toISOString().split('T')[0], 
    hours: 0, 
    description: '' 
  });

  // --- TASK FORM STATE ---
  const [newTask, setNewTask] = useState<{id?: string, title: string, startDate: string, endDate: string, color: string}>(() => ({
    title: PRESET_TASKS[0].label,
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(new Date().getTime() + 86400000 * 2).toISOString().split('T')[0], // +2 days default
    color: PRESET_TASKS[0].color
  }));

  // --- ACTIVITY FORM STATE ---
  const [newActivity, setNewActivity] = useState<{id?: string, type: 'Planned' | 'Actual', description: string}>({
    type: 'Planned',
    description: ''
  });

  // Fetch Tasks and Activities from Firestore
  useEffect(() => {
    const qTasks = query(
      collection(db, 'project_tasks'),
      where('projectId', '==', project.id)
    );
    const unsubscribeTasks = onSnapshot(qTasks, (snapshot) => {
      const fetchedTasks = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ProjectTask[];
      setTasks(fetchedTasks);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'project_tasks');
    });

    const qActivities = query(
      collection(db, 'daily_activities'),
      where('projectId', '==', project.id)
    );
    const unsubscribeActivities = onSnapshot(qActivities, (snapshot) => {
      const fetchedActivities = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as DailyActivity[];
      setActivities(fetchedActivities);
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'daily_activities');
    });

    return () => {
      unsubscribeTasks();
      unsubscribeActivities();
    };
  }, [project.id]);

  // --- CALENDAR HELPERS ---
  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate();
  };

  const getFirstDayOfMonth = (year: number, month: number) => {
    return new Date(year, month, 1).getDay(); // 0 = Sun, 1 = Mon...
  };

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (newTask.id) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, ...updateData } = newTask;
        await updateDoc(doc(db, 'project_tasks', newTask.id), {
          ...updateData
        });
      } else {
        await addDoc(collection(db, 'project_tasks'), {
          projectId: project.id,
          ...newTask,
          status: 'Planned'
        });
      }
      setIsTaskModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, newTask.id ? OperationType.UPDATE : OperationType.CREATE, 'project_tasks');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if(confirm("Remove this scheduled task?")) {
      try {
        await deleteDoc(doc(db, 'project_tasks', taskId));
        setIsTaskModalOpen(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `project_tasks/${taskId}`);
      }
    }
  };

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddLog({
      id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
      projectId: project.id,
      userId: user.id,
      userName: user.name,
      hours: Number(manualLog.hours),
      hourlyRateSnapshot: user.hourlyRate || 0,
      date: manualLog.date,
      taskDescription: manualLog.description
    });
    setIsLogModalOpen(false);
    setManualLog({ date: new Date().toISOString().split('T')[0], hours: 0, description: '' });
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    
    try {
      if (newActivity.id) {
        await updateDoc(doc(db, 'daily_activities', newActivity.id), {
          type: newActivity.type,
          description: newActivity.description,
        });
      } else {
        await addDoc(collection(db, 'daily_activities'), {
          projectId: project.id,
          date: selectedDate,
          type: newActivity.type,
          description: newActivity.description,
          userId: user.id,
          userName: user.name
        });
      }
      setNewActivity({ type: 'Planned', description: '' });
      setIsActivityModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, newActivity.id ? OperationType.UPDATE : OperationType.CREATE, 'daily_activities');
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if(confirm("Remove this activity?")) {
      try {
        await deleteDoc(doc(db, 'daily_activities', activityId));
        setIsActivityModalOpen(false);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `daily_activities/${activityId}`);
      }
    }
  };

  // --- RENDER CALENDAR GRID ---
  const renderCalendar = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const days = [];

    // Empty cells for padding before the 1st
    // Adjusting for Monday start if preferred, but Standard US is Sunday (0)
    for (let i = 0; i < firstDay; i++) {
      days.push(<div key={`pad-${i}`} className="h-32 bg-slate-50 border border-slate-100"></div>);
    }

    // Days 1...31
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayTasks = tasks.filter(t => {
        return dateStr >= t.startDate && dateStr <= t.endDate;
      });
      const dayActivities = activities.filter(a => a.date === dateStr);

      // Sort tasks by start date to keep visual stacking consistent
      dayTasks.sort((a, b) => a.id.localeCompare(b.id));

      const isToday = dateStr === new Date().toISOString().split('T')[0];

      days.push(
        <div 
          key={d} 
          className={`h-32 border border-slate-100 p-1 relative group hover:bg-slate-50 transition-colors cursor-pointer ${isToday ? 'bg-amber-50/50' : 'bg-white'}`}
          onClick={() => {
            setSelectedDate(dateStr);
            setNewActivity({ type: 'Planned', description: '' });
            setIsActivityModalOpen(true);
          }}
        >
          <div className="flex justify-between items-start mb-1">
            <div className={`text-xs font-semibold w-6 h-6 flex items-center justify-center rounded-full shrink-0 ${isToday ? 'bg-amber-600 text-white' : 'text-slate-500'}`}>
              {d}
            </div>
          </div>
          
          <div className="space-y-1 overflow-y-auto h-[calc(100%-28px)] custom-scrollbar">
            {dayActivities.map(act => (
              <div 
                key={act.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDate(dateStr);
                  setNewActivity({ id: act.id, type: act.type as 'Planned' | 'Actual', description: act.description });
                  setIsActivityModalOpen(true);
                }}
                className={`text-[10px] px-1.5 py-0.5 rounded shadow-sm cursor-pointer hover:brightness-95 flex items-start gap-1
                  ${act.type === 'Planned' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-green-50 text-green-700 border border-green-200'}`}
                title={`${act.type}: ${act.description} (${act.userName}) - Click to edit`}
              >
                <span className="font-bold shrink-0">{act.type === 'Planned' ? 'P:' : 'A:'}</span>
                <span className="truncate">{act.description}</span>
              </div>
            ))}
            {dayTasks.map(task => {
              const isStart = task.startDate === dateStr;
              const isEnd = task.endDate === dateStr;
              
              return (
                <div 
                  key={task.id}
                  className={`
                    text-[10px] px-1.5 py-0.5 truncate text-white shadow-sm cursor-pointer hover:brightness-110 relative
                    ${task.color} 
                    ${isStart ? 'rounded-l-md ml-0.5' : ''} 
                    ${isEnd ? 'rounded-r-md mr-0.5' : ''}
                    ${!isStart && !isEnd ? '' : ''}
                  `}
                  title={`${task.title} (${task.startDate} - ${task.endDate}) - Click to edit`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setNewTask({
                      id: task.id,
                      title: task.title,
                      startDate: task.startDate,
                      endDate: task.endDate,
                      color: task.color || PRESET_TASKS[0].color
                    });
                    setIsTaskModalOpen(true);
                  }}
                >
                  {isStart && <span className="font-bold mr-1">•</span>}
                  {task.title}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return days;
  };

  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  return (
    <div className="space-y-6">
      
      {/* Header Toolbar */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-slate-100 rounded-lg p-1">
             <button onClick={handlePrevMonth} className="p-1 hover:bg-white rounded shadow-sm transition-all"><ChevronLeft size={20}/></button>
             <div className="px-4 font-bold text-slate-700 min-w-[140px] text-center">
               {MONTH_NAMES[currentDate.getMonth()]} {currentDate.getFullYear()}
             </div>
             <button onClick={handleNextMonth} className="p-1 hover:bg-white rounded shadow-sm transition-all"><ChevronRight size={20}/></button>
          </div>
          <div className="hidden md:flex items-center gap-2 text-sm text-slate-500">
             <Info size={16} />
             <span>Plan your phases here.</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-400 hidden lg:block mr-2">
            {activities.length} activities loaded
          </div>
          <button 
            onClick={() => setIsLogModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Clock size={18} />
            <span>Log Hours</span>
          </button>
          <button 
            onClick={() => {
              setNewTask({
                title: PRESET_TASKS[0].label,
                startDate: new Date().toISOString().split('T')[0],
                endDate: new Date(new Date().getTime() + 86400000 * 2).toISOString().split('T')[0],
                color: PRESET_TASKS[0].color
              });
              setIsTaskModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 transition-colors shadow-sm"
          >
            <Plus size={18} />
            <span>Add Milestone</span>
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Days Header */}
        <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
            <div key={day} className="py-2 text-center text-xs font-bold text-slate-500 uppercase tracking-wider">
              {day}
            </div>
          ))}
        </div>
        
        {/* Days Grid */}
        <div className="grid grid-cols-7">
          {renderCalendar()}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 px-2">
         {PRESET_TASKS.map(pt => (
           <div key={pt.label} className="flex items-center gap-1.5">
              <div className={`w-3 h-3 rounded-full ${pt.color}`}></div>
              <span className="text-xs text-slate-600">{pt.label}</span>
           </div>
         ))}
      </div>

      {/* MODAL: Add Scheduled Task */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
             <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
               <h3 className="font-bold text-slate-800 flex items-center gap-2">
                 <CalendarIcon size={18} /> Add Schedule Milestone
               </h3>
               <button onClick={() => setIsTaskModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
             </div>
             <form onSubmit={handleAddTask} className="p-6 space-y-4">
               <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Phase / Task Name</label>
                  <div className="relative">
                    <input 
                      list="task-presets"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none" 
                      value={newTask.title}
                      onChange={e => {
                        const val = e.target.value;
                        const preset = PRESET_TASKS.find(p => p.label === val);
                        if (preset) {
                           setNewTask({...newTask, title: val, color: preset.color});
                        } else {
                           setNewTask({...newTask, title: val});
                        }
                      }}
                      required
                    />
                    <datalist id="task-presets">
                       {PRESET_TASKS.map(t => <option key={t.label} value={t.label} />)}
                    </datalist>
                  </div>
               </div>
               
               <div className="grid grid-cols-2 gap-4">
                 <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Start Date</label>
                    <input 
                      type="date"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none" 
                      value={newTask.startDate}
                      onChange={e => setNewTask({...newTask, startDate: e.target.value})}
                      required
                    />
                 </div>
                 <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">End Date</label>
                    <input 
                      type="date"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none" 
                      value={newTask.endDate}
                      min={newTask.startDate}
                      onChange={e => setNewTask({...newTask, endDate: e.target.value})}
                      required
                    />
                 </div>
               </div>

               <div>
                 <label className="block text-sm font-medium text-slate-700 mb-2">Color Code</label>
                 <div className="flex flex-wrap gap-2">
                    {PRESET_TASKS.map(t => (
                      <button
                        key={t.color}
                        type="button"
                        onClick={() => setNewTask({...newTask, color: t.color})}
                        className={`w-8 h-8 rounded-full ${t.color} flex items-center justify-center transition-transform hover:scale-110 ${newTask.color === t.color ? 'ring-2 ring-offset-2 ring-slate-400 scale-110' : ''}`}
                        title={t.label}
                      >
                         {newTask.color === t.color && <Check size={14} className="text-white"/>}
                      </button>
                    ))}
                 </div>
               </div>

               <div className="pt-2 flex gap-2">
                 {newTask.id && (
                   <button 
                     type="button" 
                     onClick={() => newTask.id && handleDeleteTask(newTask.id)}
                     className="bg-red-50 hover:bg-red-100 text-red-600 px-4 rounded-lg font-medium transition-colors"
                   >
                     Delete
                   </button>
                 )}
                 <button type="submit" className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded-lg font-medium transition-colors">
                   Save Schedule
                 </button>
               </div>
             </form>
           </div>
        </div>
      )}

      {/* MODAL: Log Hours (Legacy Support) */}
      {isLogModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
             <div className="p-4 border-b border-slate-100 flex justify-between items-center">
               <h3 className="font-bold text-slate-800">Log Labor Hours</h3>
               <button onClick={() => setIsLogModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
             </div>
             <form onSubmit={handleLogSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                  <input 
                    type="date" 
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    value={manualLog.date}
                    onChange={e => setManualLog({...manualLog, date: e.target.value})}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Hours Spent</label>
                  <input 
                    type="number" 
                    step="0.25"
                    min="0.25"
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    value={manualLog.hours || ''}
                    onChange={e => setManualLog({...manualLog, hours: parseFloat(e.target.value)})}
                  />
                </div>
                <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Task Description</label>
                 <input 
                    type="text" 
                    required
                    placeholder="e.g. Milling legs"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    value={manualLog.description}
                    onChange={e => setManualLog({...manualLog, description: e.target.value})}
                  />
                </div>
                <button type="submit" className="w-full bg-amber-600 hover:bg-amber-700 text-white py-2 rounded-lg font-medium">
                  Log Time
                </button>
             </form>
             
             <div className="bg-slate-50 p-4 border-t border-slate-200">
               <h4 className="text-xs font-bold text-slate-500 uppercase mb-2">Recent Logs</h4>
               <div className="space-y-2 text-xs">
                 {logs.slice(0, 3).map(log => (
                   <div key={log.id} className="flex justify-between text-slate-600">
                      <span>{log.taskDescription}</span>
                      <span className="font-mono font-medium">{log.hours}h</span>
                   </div>
                 ))}
                 {logs.length === 0 && <div className="text-slate-400 italic">No logs yet.</div>}
               </div>
             </div>
           </div>
        </div>
      )}

      {/* MODAL: Daily Activity */}
      {isActivityModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
             <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
               <h3 className="font-bold text-slate-800 flex items-center gap-2">
                 <CalendarIcon size={18} /> Log Activity for {selectedDate}
               </h3>
               <button onClick={() => setIsActivityModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
             </div>
             <form onSubmit={handleAddActivity} className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Activity Type</label>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="radio" 
                        name="activityType" 
                        value="Planned" 
                        checked={newActivity.type === 'Planned'}
                        onChange={() => setNewActivity({...newActivity, type: 'Planned'})}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm text-slate-700">Planned (P)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input 
                        type="radio" 
                        name="activityType" 
                        value="Actual" 
                        checked={newActivity.type === 'Actual'}
                        onChange={() => setNewActivity({...newActivity, type: 'Actual'})}
                        className="text-green-600 focus:ring-green-500"
                      />
                      <span className="text-sm text-slate-700">Actual/Done (A)</span>
                    </label>
                  </div>
                </div>
                <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                 <textarea 
                    required
                    rows={3}
                    placeholder="What is planned or what was done?"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none resize-none"
                    value={newActivity.description}
                    onChange={e => setNewActivity({...newActivity, description: e.target.value})}
                  />
                </div>
                <div className="pt-2 flex gap-2">
                  {newActivity.id && (
                    <button 
                       type="button" 
                       onClick={() => newActivity.id && handleDeleteActivity(newActivity.id)}
                       className="bg-red-50 hover:bg-red-100 text-red-600 px-4 rounded-lg font-medium transition-colors"
                    >
                      Delete
                    </button>
                  )}
                  <button type="submit" className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded-lg font-medium transition-colors">
                    Save Activity
                  </button>
                </div>
             </form>
           </div>
        </div>
      )}

    </div>
  );
};