import React, { useState, useEffect } from 'react';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc } from 'firebase/firestore';
import { Check, Trash2, Plus, GripVertical } from 'lucide-react';

export interface ProjectChecklistItem {
  id: string;
  projectId: string;
  text: string;
  isCompleted: boolean;
  createdAt: string;
}

interface ProjectChecklistProps {
  projectId: string;
}

export const ProjectChecklist: React.FC<ProjectChecklistProps> = ({ projectId }) => {
  const [items, setItems] = useState<ProjectChecklistItem[]>([]);
  const [newItemText, setNewItemText] = useState('');

  useEffect(() => {
    const q = query(collection(db, 'project_checklist'), where('projectId', '==', projectId));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ProjectChecklistItem[];
      setItems(docs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()));
    });
    return () => unsubscribe();
  }, [projectId]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemText.trim()) return;

    try {
      await addDoc(collection(db, 'project_checklist'), {
        projectId,
        text: newItemText.trim(),
        isCompleted: false,
        createdAt: new Date().toISOString()
      });
      setNewItemText('');
    } catch (error) {
      console.error("Error adding item:", error);
    }
  };

  const toggleItem = async (item: ProjectChecklistItem) => {
    try {
      await updateDoc(doc(db, 'project_checklist', item.id), {
        isCompleted: !item.isCompleted
      });
    } catch (error) {
       console.error("Error updating item:", error);
    }
  };

  const deleteItem = async (id: string) => {
    if (confirm("Are you sure you want to delete this item?")) {
      try {
        await deleteDoc(doc(db, 'project_checklist', id));
      } catch (error) {
        console.error("Error deleting item:", error);
      }
    }
  }

  const completedCount = items.filter(i => i.isCompleted).length;
  const progress = items.length > 0 ? (completedCount / items.length) * 100 : 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden mt-6">
      <div className="p-6 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
        <div>
            <h3 className="text-lg font-bold text-slate-800">Project Checklist</h3>
            <p className="text-sm text-slate-500 mt-1">Track tasks and deliverables</p>
        </div>
        <div className="text-right">
            <div className="text-2xl font-bold text-amber-600">{completedCount}/{items.length}</div>
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Completed</div>
        </div>
      </div>
      
      {/* Progress Bar */}
      <div className="h-1.5 w-full bg-slate-100">
          <div 
              className="h-full bg-amber-500 transition-all duration-500 ease-out" 
              style={{ width: `${progress}%` }}
          />
      </div>

      <div className="p-6">
        <form onSubmit={handleAddItem} className="flex gap-2 mb-6">
          <input
            type="text"
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="Add a new task or deliverable..."
            className="flex-1 px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
          />
          <button
            type="submit"
            disabled={!newItemText.trim()}
            className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transition-colors font-medium"
          >
            <Plus size={18} /> Add Item
          </button>
        </form>

        <div className="space-y-3 mt-4">
          {items.map((item) => (
            <div 
                key={item.id} 
                className={`flex items-center justify-between p-3 rounded-lg border group transition-all duration-200 ${item.isCompleted ? 'bg-slate-50 border-slate-200' : 'bg-white border-slate-200 hover:border-amber-300 shadow-sm'}`}
            >
              <div className="flex items-center gap-3 flex-1 cursor-pointer" onClick={() => toggleItem(item)}>
                <button 
                  className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-colors ${item.isCompleted ? 'bg-amber-500 border-amber-500 text-white' : 'bg-white border-slate-300 text-transparent group-hover:border-amber-400'}`}
                >
                  <Check size={14} className="stroke-[3]" />
                </button>
                <span className={`text-slate-700 font-medium transition-all ${item.isCompleted ? 'line-through text-slate-400 opacity-80' : ''}`}>
                  {item.text}
                </span>
              </div>
              <button 
                onClick={(e) => { e.stopPropagation(); deleteItem(item.id); }}
                className="opacity-0 group-hover:opacity-100 p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-all"
                title="Delete item"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          
          {items.length === 0 && (
              <div className="text-center py-10 px-4 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50">
                  <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3 shadow-sm border border-slate-100">
                      <Check className="text-slate-300" size={24} />
                  </div>
                  <h4 className="text-slate-700 font-medium mb-1">No items yet</h4>
                  <p className="text-slate-500 text-sm">Add tasks and deliverables to keep your project organized.</p>
              </div>
          )}
        </div>
      </div>
    </div>
  );
};
