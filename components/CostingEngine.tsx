import React, { useState, useEffect } from 'react';
import { Project, MaterialItem, LaborCostItem, LaborLog, ExpenseRecord, Contractor, ProjectDeliverable } from '../types';
import { Plus, RefreshCw, X, ChevronDown, ChevronUp, Ruler, Box, Trash2, Pencil, Check, UserPlus } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, updateDoc } from 'firebase/firestore';

interface CostingEngineProps {
  project: Project;
  laborLogs: LaborLog[];
}

const UNIT_OPTIONS: Record<string, string[]> = {
  'Timber': ['ft', 'm', 'in', 'mm', 'bd ft'],
  'Sheet Goods': ['sheet', 'sq ft', 'sq m'],
  'Hardware': ['ea', 'pair', 'box', 'set'],
  'Finish': ['liter', 'ml', 'gal', 'can', 'oz', 'm', 'sq m']
};

export const CostingEngine: React.FC<CostingEngineProps> = ({ project, laborLogs }) => {
  const { formatMoney } = useCurrency();

  // --- STATE ---
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [laborCosts, setLaborCosts] = useState<LaborCostItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [deliverables, setDeliverables] = useState<ProjectDeliverable[]>([]);
  const [availableContractors, setAvailableContractors] = useState<Contractor[]>([]);
  
  // Real-time Listeners for Persistence
  useEffect(() => {
    // 0. Contractors Directory
    const unsubContractors = onSnapshot(collection(db, 'contractors'), (snap) => {
      setAvailableContractors(snap.docs.map(d => ({ id: d.id, ...d.data() })) as Contractor[]);
    });

    // 1. Materials
    const qMat = query(collection(db, 'project_materials'), where('projectId', '==', project.id));
    const unsubMat = onSnapshot(qMat, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MaterialItem[];
      setMaterials(data.sort((a,b) => new Date(b.date || '0').getTime() - new Date(a.date || '0').getTime()));
    });

    // 2. Contractor Costs
    const qLab = query(collection(db, 'project_labor_costs'), where('projectId', '==', project.id));
    const unsubLab = onSnapshot(qLab, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as LaborCostItem[];
      setLaborCosts(data);
    });

    // 3. Direct Expenses (from Ledger)
    const qExp = query(collection(db, 'project_expenses'), where('projectId', '==', project.id));
    const unsubExp = onSnapshot(qExp, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ExpenseRecord[];
      setExpenses(data);
    });

    // 4. Deliverables (from Quote)
    const qDel = query(collection(db, 'project_deliverables'), where('projectId', '==', project.id));
    const unsubDel = onSnapshot(qDel, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ProjectDeliverable[];
      setDeliverables(data);
    });

    return () => { unsubMat(); unsubLab(); unsubExp(); unsubDel(); unsubContractors(); };
  }, [project.id]);
  
  // Modals
  const [isMatModalOpen, setIsMatModalOpen] = useState(false);
  const [isLaborModalOpen, setIsLaborModalOpen] = useState(false);
  const [expandedLaborId, setExpandedLaborId] = useState<string | null>(null);

  // Forms
  // MatForm extended to hold dimensions and date
  interface MatFormState {
    category: string;
    name: string;
    date: string;
    count: number;
    length: number | string;
    unit: string;
    cost: number | string;
    waste: number;
  }

  const [matForm, setMatForm] = useState<MatFormState>({ 
    category: 'Timber',
    name: '', 
    date: new Date().toISOString().split('T')[0],
    count: 1,       // Number of pieces (e.g., 3 posts)
    length: '',      // Length per piece (e.g., 50 ft)
    unit: 'ft',     // Unit of measurement
    cost: '',        // Cost per unit
    waste: 0 
  });

  const [laborForm, setLaborForm] = useState({ contractorId: '', contractorName: '', task: '', agreedCost: 0 });
  const [isNewContractor, setIsNewContractor] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ amount: 0, date: new Date().toISOString().split('T')[0], note: '' });

  // Payment Editing State
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editPaymentForm, setEditPaymentForm] = useState({ amount: 0, date: '', note: '' });

  // Material Editing State
  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [editMatForm, setEditMatForm] = useState<MatFormState>({
    category: 'Timber', name: '', date: '', count: 1, length: '', unit: 'ft', cost: '', waste: 0
  });

  // Labor Editing State
  const [editingLaborId, setEditingLaborId] = useState<string | null>(null);
  const [editLabForm, setEditLabForm] = useState({ contractorId: '', contractorName: '', task: '', agreedCost: 0, isNewContractor: false });

  // Overhead Editing State
  const [isEditingOverhead, setIsEditingOverhead] = useState(false);
  const overheadRate = project.overheadPercentage !== undefined ? project.overheadPercentage : 15;
  const [overheadInput, setOverheadInput] = useState(overheadRate);

  // --- CALCULATIONS ---
  const calculateTotals = () => {
    // 1. Materials
    const matTotal = materials.reduce((sum, m) => sum + ((m.quantity * m.unitCost) * (1 + (m.wasteFactor || 0))), 0);
    
    // 2. Contractor Labor (Fixed)
    const contractorTotal = laborCosts.reduce((sum, l) => sum + l.totalAgreedCost, 0); 
    
    // 3. Internal Labor (Time Tracking)
    const internalLaborTotal = laborLogs.reduce((sum, log) => sum + (log.hours * log.hourlyRateSnapshot), 0);

    // 4. Direct Expenses (Misc)
    const directExpensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);

    // 5. Deliverables (Buy Price)
    const deliverablesCostTotal = deliverables.reduce((sum, d) => sum + ((d.costPrice || 0) * d.quantity), 0);

    const laborCombined = contractorTotal + internalLaborTotal;
    
    // 6. Overhead (Applied to Prime Cost)
    const primeCost = matTotal + laborCombined + directExpensesTotal + deliverablesCostTotal;
    const overhead = primeCost * (overheadRate / 100);
    
    const grandTotal = primeCost + overhead;
    
    return { matTotal, contractorTotal, internalLaborTotal, directExpensesTotal, deliverablesCostTotal, laborCombined, primeCost, overhead, grandTotal };
  };

  const totals = calculateTotals();
  const profitMargin = project.agreedValue - totals.grandTotal;

  const handleUpdateOverhead = async () => {
    try {
      await updateDoc(doc(db, 'projects', project.id), {
        overheadPercentage: Number(overheadInput)
      });
      setIsEditingOverhead(false);
    } catch (error) {
      console.error("Error updating overhead:", error);
    }
  };
  const profitPercent = project.agreedValue > 0 ? (profitMargin / project.agreedValue) * 100 : 0;

  // --- HANDLERS ---
  const handleCategoryChange = (cat: string) => {
    // Reset unit to first option of new category
    setMatForm(prev => ({
      ...prev,
      category: cat,
      unit: UNIT_OPTIONS[cat][0],
      length: '' // Reset length logic if switching away from timber
    }));
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const isLinear = matForm.category === 'Timber';
    const lengthVal = Number(matForm.length);
    const costVal = Number(matForm.cost);
    
    // Calculate Total Quantity (Billing Units)
    const totalQuantity = (isLinear && lengthVal > 0) 
      ? (matForm.count * lengthVal) 
      : matForm.count;

    try {
        await addDoc(collection(db, 'project_materials'), {
            projectId: project.id,
            category: matForm.category,
            name: matForm.name,
            date: matForm.date,
            quantity: totalQuantity,
            count: matForm.count,
            length: (isLinear && lengthVal > 0) ? lengthVal : null,
            unit: matForm.unit,
            unitCost: costVal,
            wasteFactor: Number(matForm.waste) / 100
        });

        setIsMatModalOpen(false);
        setMatForm({ 
          category: 'Timber', 
          name: '', 
          date: new Date().toISOString().split('T')[0],
          count: 1, 
          length: '', 
          unit: 'ft', 
          cost: '', 
          waste: 0 
        });
    } catch (error) {
        console.error("Error adding material:", error);
        alert("Failed to save material.");
    }
  };
  
  const handleDeleteMaterial = async (id: string) => {
      await deleteDoc(doc(db, 'project_materials', id));
  };

  const startEditingMaterial = (m: MaterialItem) => {
    setEditingMaterialId(m.id);
    setEditMatForm({
      category: m.category,
      name: m.name,
      date: m.date || new Date().toISOString().split('T')[0],
      count: m.count || 1,
      length: m.length || '',
      unit: m.unit,
      cost: m.unitCost,
      waste: (m.wasteFactor || 0) * 100
    });
  };

  const handleUpdateMaterial = async (id: string) => {
    if (!editingMaterialId) return;

    const isLinear = editMatForm.category === 'Timber';
    const lengthVal = Number(editMatForm.length);
    const costVal = Number(editMatForm.cost);
    
    const totalQuantity = (isLinear && lengthVal > 0) 
      ? (editMatForm.count * lengthVal) 
      : editMatForm.count;

    try {
        await updateDoc(doc(db, 'project_materials', id), {
            category: editMatForm.category,
            name: editMatForm.name,
            date: editMatForm.date,
            quantity: totalQuantity,
            count: editMatForm.count,
            length: (isLinear && lengthVal > 0) ? lengthVal : null,
            unit: editMatForm.unit,
            unitCost: costVal,
            wasteFactor: Number(editMatForm.waste) / 100
        });
        setEditingMaterialId(null);
    } catch (error) {
        console.error("Error updating material:", error);
        alert("Failed to update material.");
    }
  };

  const handleAddLabor = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
        let finalContractorId = laborForm.contractorId;
        let finalContractorName = laborForm.contractorName;

        // If it's a new contractor, add them to the directory first
        if (isNewContractor && finalContractorName) {
            const docRef = await addDoc(collection(db, 'contractors'), {
                name: finalContractorName,
                joinedAt: new Date().toISOString()
            });
            finalContractorId = docRef.id;
        } else if (!isNewContractor && finalContractorId) {
            const selected = availableContractors.find(c => c.id === finalContractorId);
            if (selected) finalContractorName = selected.name;
        }

        await addDoc(collection(db, 'project_labor_costs'), {
            projectId: project.id,
            contractorId: finalContractorId || null,
            contractorName: finalContractorName,
            taskDescription: laborForm.task,
            totalAgreedCost: Number(laborForm.agreedCost),
            payments: []
        });
        setIsLaborModalOpen(false);
        setLaborForm({ contractorId: '', contractorName: '', task: '', agreedCost: 0 });
        setIsNewContractor(false);
    } catch (error) {
        console.error("Error adding contractor cost:", error);
    }
  };

  const handleDeleteLabor = async (id: string) => {
      await deleteDoc(doc(db, 'project_labor_costs', id));
  };

  const startEditingLabor = (l: LaborCostItem) => {
    setEditingLaborId(l.id);
    setEditLabForm({
        contractorId: l.contractorId || '',
        contractorName: l.contractorName,
        task: l.taskDescription,
        agreedCost: l.totalAgreedCost,
        isNewContractor: false
    });
  };

  const handleUpdateLabor = async (id: string) => {
    if (!editingLaborId) return;

    try {
        let finalContractorId = editLabForm.contractorId;
        let finalContractorName = editLabForm.contractorName;

        if (editLabForm.isNewContractor && finalContractorName) {
            const docRef = await addDoc(collection(db, 'contractors'), {
                name: finalContractorName,
                joinedAt: new Date().toISOString()
            });
            finalContractorId = docRef.id;
        } else if (!editLabForm.isNewContractor && finalContractorId) {
            const selected = availableContractors.find(c => c.id === finalContractorId);
            if (selected) finalContractorName = selected.name;
        }

        await updateDoc(doc(db, 'project_labor_costs', id), {
            contractorId: finalContractorId || null,
            contractorName: finalContractorName,
            taskDescription: editLabForm.task,
            totalAgreedCost: Number(editLabForm.agreedCost)
        });

        setEditingLaborId(null);
    } catch (error) {
        console.error("Error updating contractor cost:", error);
    }
  };

  const handleAddPayment = async (laborCost: LaborCostItem) => {
    if (paymentForm.amount <= 0) return;
    
    try {
        const newPayment = {
            id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
            amount: Number(paymentForm.amount),
            date: paymentForm.date,
            note: paymentForm.note
        };
        
        const laborRef = doc(db, 'project_labor_costs', laborCost.id);
        await updateDoc(laborRef, {
            payments: [...laborCost.payments, newPayment]
        });

        setPaymentForm({ amount: 0, date: new Date().toISOString().split('T')[0], note: '' });
    } catch (error) {
        console.error("Error adding payment:", error);
        alert("Failed to record payment.");
    }
  };

  const startEditingPayment = (payment: { id: string; amount: number; date: string; note?: string }) => {
      setEditingPaymentId(payment.id);
      setEditPaymentForm({
          amount: payment.amount,
          date: payment.date,
          note: payment.note || ''
      });
  };

  const handleUpdatePayment = async (laborCost: LaborCostItem) => {
      if (!editingPaymentId) return;
      
      try {
          const updatedPayments = laborCost.payments.map(p => 
              p.id === editingPaymentId
                  ? { ...p, amount: Number(editPaymentForm.amount), date: editPaymentForm.date, note: editPaymentForm.note }
                  : p
          );
          
          await updateDoc(doc(db, 'project_labor_costs', laborCost.id), {
              payments: updatedPayments
          });
          
          setEditingPaymentId(null);
      } catch (error) {
          console.error("Error updating payment:", error);
          alert("Failed to update payment.");
      }
  };

  const handleDeletePaymentItem = async (laborCost: LaborCostItem, paymentId: string) => {
      try {
          const updatedPayments = laborCost.payments.filter(p => p.id !== paymentId);
          await updateDoc(doc(db, 'project_labor_costs', laborCost.id), {
              payments: updatedPayments
          });
      } catch (error) {
          console.error("Error deleting payment:", error);
      }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left Column: Inputs */}
      <div className="lg:col-span-2 space-y-8">
        
        {/* Materials Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
            <h3 className="font-bold text-slate-800">Materials</h3>
            <button 
              onClick={() => setIsMatModalOpen(true)}
              className="text-sm text-amber-600 font-medium hover:text-amber-700 flex items-center gap-1"
            >
              <Plus size={16} /> Add Material
            </button>
          </div>
          {materials.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-sm">No materials added yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2">Item</th>
                    <th className="px-4 py-2">Details</th>
                    <th className="px-4 py-2">Rate</th>
                    <th className="px-4 py-2">Waste</th>
                    <th className="px-4 py-2 text-right">Total</th>
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materials.map(m => {
                    const base = m.quantity * m.unitCost;
                    const total = base * (1 + (m.wasteFactor || 0));
                    
                    // Logic to display dimensions nicely
                    // If length exists, it means it was a linear calculation
                    const displayQty = m.length 
                      ? <span className="flex flex-col">
                          <span>{m.count} pcs @ {m.length} {m.unit}</span>
                          <span className="text-xs text-slate-400">Total: {m.quantity} {m.unit}</span>
                        </span>
                      : <span>{m.quantity} {m.unit}</span>;

                    return (
                      <React.Fragment key={m.id}>
                        {editingMaterialId === m.id ? (
                            <tr className="bg-amber-50/50">
                                <td className="px-4 py-3" colSpan={4}>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                        <div>
                                            <input 
                                                value={editMatForm.name} 
                                                onChange={e => setEditMatForm({...editMatForm, name: e.target.value})} 
                                                className="w-full text-sm border border-slate-300 rounded px-2 py-1" 
                                                placeholder="Part Name" 
                                            />
                                        </div>
                                        <div className="flex gap-2">
                                            <input 
                                                type="number" 
                                                value={editMatForm.count} 
                                                onChange={e => setEditMatForm({...editMatForm, count: Number(e.target.value)})} 
                                                className="w-full text-sm border border-slate-300 rounded px-2 py-1" 
                                                placeholder="Count" 
                                            />
                                            {m.length !== null && (
                                              <>
                                                <span className="self-center">x</span>
                                                <input 
                                                    type="number" 
                                                    value={editMatForm.length} 
                                                    onChange={e => setEditMatForm({...editMatForm, length: e.target.value})} 
                                                    className="w-full text-sm border border-slate-300 rounded px-2 py-1" 
                                                    placeholder="Length" 
                                                />
                                              </>
                                            )}
                                        </div>
                                        <div>
                                            <input 
                                                type="number" 
                                                value={editMatForm.cost} 
                                                onChange={e => setEditMatForm({...editMatForm, cost: e.target.value})} 
                                                className="w-full text-sm border border-slate-300 rounded px-2 py-1" 
                                                placeholder="Cost" 
                                            />
                                        </div>
                                        <div className="flex gap-2 items-center">
                                            <input 
                                                type="number" 
                                                value={editMatForm.waste} 
                                                onChange={e => setEditMatForm({...editMatForm, waste: Number(e.target.value)})} 
                                                className="w-16 text-sm border border-slate-300 rounded px-2 py-1" 
                                                placeholder="Waste %" 
                                            />
                                            <span className="text-xs text-slate-500">% w</span>
                                        </div>
                                    </div>
                                </td>
                                <td className="px-4 py-3 text-right" colSpan={2}>
                                    <div className="flex justify-end gap-2">
                                        <button onClick={() => setEditingMaterialId(null)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
                                        <button onClick={() => handleUpdateMaterial(m.id)} className="text-green-600 hover:text-green-700"><Check size={16} /></button>
                                    </div>
                                </td>
                            </tr>
                        ) : (
                          <tr>
                            <td className="px-4 py-3 font-medium text-slate-800">
                                <div className="flex flex-col">
                                    <div className="flex items-center gap-2">
                                        {m.category === 'Timber' ? <Ruler size={14} className="text-slate-400"/> : <Box size={14} className="text-slate-400"/>}
                                        {m.name}
                                    </div>
                                    <span className="text-xs text-slate-400 ml-6">{new Date(m.date || '').toLocaleDateString()}</span>
                                </div>
                            </td>
                            <td className="px-4 py-3">{displayQty}</td>
                            <td className="px-4 py-3 text-slate-600">{formatMoney(m.unitCost)} <span className="text-xs text-slate-400">/ {m.unit}</span></td>
                            <td className="px-4 py-3 text-slate-500">{((m.wasteFactor || 0) * 100).toFixed(0)}%</td>
                            <td className="px-4 py-3 text-right font-medium">{formatMoney(total)}</td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                                 <button onClick={() => startEditingMaterial(m)} className="text-slate-300 hover:text-amber-600 mr-2"><Pencil size={14}/></button>
                                 <button onClick={() => handleDeleteMaterial(m.id)} className="text-slate-300 hover:text-red-500"><Trash2 size={14}/></button>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Contractor Table */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                <h3 className="font-bold text-slate-800">Contractor & Fixed Labor</h3>
                <button 
                   onClick={() => setIsLaborModalOpen(true)}
                   className="text-sm text-amber-600 font-medium hover:text-amber-700 flex items-center gap-1"
                >
                  <Plus size={16} /> Add Cost
                </button>
            </div>
            {laborCosts.length === 0 ? (
                <div className="p-8 text-center text-slate-400 text-sm">No fixed costs added yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                 <div className="bg-slate-50 text-slate-500 font-medium text-xs uppercase px-4 py-2 flex gap-4">
                    <div className="flex-1">Provider & Task</div>
                    <div className="w-32 text-right">Total Agreed</div>
                    <div className="w-32 text-right">Paid</div>
                    <div className="w-32 text-right">Balance</div>
                    <div className="w-16"></div>
                 </div>
                 {laborCosts.map(item => {
                    const totalPaid = item.payments.reduce((sum, p) => sum + p.amount, 0);
                    const balance = item.totalAgreedCost - totalPaid;
                    const isExpanded = expandedLaborId === item.id;

                    return (
                      <div key={item.id} className="text-sm border-b border-slate-100 last:border-b-0">
                        {editingLaborId === item.id ? (
                            <div className="flex gap-4 px-4 py-3 items-center bg-amber-50/50">
                                <div className="flex-1 grid grid-cols-2 gap-3">
                                    <input 
                                        value={editLabForm.contractorName} 
                                        onChange={e => setEditLabForm({...editLabForm, contractorName: e.target.value})} 
                                        className="w-full text-sm border border-slate-300 rounded px-2 py-1 font-bold" 
                                        placeholder="Provider Name"
                                    />
                                    <input 
                                        value={editLabForm.task} 
                                        onChange={e => setEditLabForm({...editLabForm, task: e.target.value})} 
                                        className="w-full text-sm border border-slate-300 rounded px-2 py-1" 
                                        placeholder="Task Description"
                                    />
                                </div>
                                <div className="w-32 text-right">
                                    <input 
                                        type="number" 
                                        value={editLabForm.agreedCost} 
                                        onChange={e => setEditLabForm({...editLabForm, agreedCost: Number(e.target.value)})} 
                                        className="w-full text-sm border border-slate-300 rounded px-2 py-1 text-right font-medium" 
                                        placeholder="Agreed Cost"
                                    />
                                </div>
                                <div className="w-32 text-right text-green-600">{formatMoney(totalPaid)}</div>
                                <div className={`w-32 text-right font-bold ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                                  {formatMoney(balance)}
                                </div>
                                <div className="w-16 flex items-center justify-end gap-2">
                                    <button onClick={() => setEditingLaborId(null)} className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
                                    <button onClick={() => handleUpdateLabor(item.id)} className="text-green-600 hover:text-green-700"><Check size={16} /></button>
                                </div>
                            </div>
                        ) : (
                          <div 
                            className="flex gap-4 px-4 py-3 items-center hover:bg-slate-50 cursor-pointer transition-colors"
                            onClick={() => setExpandedLaborId(isExpanded ? null : item.id)}
                          >
                              <div className="flex-1">
                                  <div className="font-bold text-slate-800">{item.contractorName}</div>
                                  <div className="text-xs text-slate-500">{item.taskDescription}</div>
                              </div>
                              <div className="w-32 text-right font-medium">{formatMoney(item.totalAgreedCost)}</div>
                              <div className="w-32 text-right text-green-600">{formatMoney(totalPaid)}</div>
                              <div className={`w-32 text-right font-bold ${balance > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                                {formatMoney(balance)}
                              </div>
                              <div className="w-16 text-right flex items-center justify-end gap-2">
                                  <button onClick={(e) => { e.stopPropagation(); startEditingLabor(item); }} className="text-slate-300 hover:text-amber-600"><Pencil size={14}/></button>
                                  <button onClick={(e) => { e.stopPropagation(); handleDeleteLabor(item.id); }} className="text-slate-300 hover:text-red-500"><Trash2 size={14}/></button>
                                  <span className="text-slate-400">
                                      {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                  </span>
                              </div>
                          </div>
                        )}

                        {/* Payment Breakdown Drill-down */}
                        {isExpanded && (
                          <div className="bg-slate-50 border-y border-slate-200 p-4 pl-12">
                             <h4 className="text-xs font-bold text-slate-500 uppercase mb-2">Payment History</h4>
                             <ul className="space-y-2 mb-4">
                                {item.payments.length === 0 && <li className="text-slate-400 italic text-xs">No payments recorded.</li>}
                                {item.payments.map(pay => (
                                  <li key={pay.id} className="group flex justify-between items-center text-xs border-b border-slate-200 pb-1 min-h-[28px]">
                                    {editingPaymentId === pay.id ? (
                                      <div className="flex gap-2 w-full items-center">
                                          <input 
                                              type="date" 
                                              className="border border-slate-300 rounded px-1 py-0.5 w-24"
                                              value={editPaymentForm.date}
                                              onChange={e => setEditPaymentForm({...editPaymentForm, date: e.target.value})}
                                          />
                                          <input 
                                              type="text" 
                                              className="border border-slate-300 rounded px-1 py-0.5 flex-1"
                                              value={editPaymentForm.note}
                                              onChange={e => setEditPaymentForm({...editPaymentForm, note: e.target.value})}
                                              placeholder="Note"
                                          />
                                          <input 
                                              type="number" 
                                              step="any"
                                              className="border border-slate-300 rounded px-1 py-0.5 w-20 text-right"
                                              value={editPaymentForm.amount}
                                              onChange={e => setEditPaymentForm({...editPaymentForm, amount: parseFloat(e.target.value)})}
                                          />
                                          <button onClick={() => handleUpdatePayment(item)} className="text-green-600 hover:text-green-700">
                                              <Check size={14} />
                                          </button>
                                          <button onClick={() => setEditingPaymentId(null)} className="text-slate-400 hover:text-slate-600">
                                              <X size={14} />
                                          </button>
                                      </div>
                                    ) : (
                                      <>
                                          <div className="flex items-center gap-2">
                                              <span>{new Date(pay.date).toLocaleDateString()} - <span className="text-slate-600">{pay.note || 'Payment'}</span></span>
                                          </div>
                                          <div className="flex items-center gap-3">
                                              <span className="font-mono">{formatMoney(pay.amount)}</span>
                                              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                  <button onClick={() => startEditingPayment(pay)} className="text-slate-300 hover:text-blue-500">
                                                      <Pencil size={12} />
                                                  </button>
                                                  <button onClick={() => handleDeletePaymentItem(item, pay.id)} className="text-slate-300 hover:text-red-500">
                                                      <Trash2 size={12} />
                                                  </button>
                                              </div>
                                          </div>
                                      </>
                                    )}
                                  </li>
                                ))}
                             </ul>

                             {balance > 0 && (
                               <div className="flex gap-2 items-end mt-4 pt-2 border-t border-slate-200">
                                  <div>
                                    <label className="block text-xs font-medium text-slate-500 mb-1">Date</label>
                                    <input 
                                      type="date"
                                      className="border border-slate-300 rounded px-2 py-1 text-sm w-32"
                                      value={paymentForm.date}
                                      onChange={e => setPaymentForm({...paymentForm, date: e.target.value})}
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-xs font-medium text-slate-500 mb-1">Amount</label>
                                    <input 
                                      type="number" 
                                      step="any"
                                      className="border border-slate-300 rounded px-2 py-1 text-sm w-24"
                                      placeholder="0.00"
                                      value={paymentForm.amount || ''}
                                      onChange={e => setPaymentForm({...paymentForm, amount: parseFloat(e.target.value)})}
                                    />
                                  </div>
                                  <div className="flex-1">
                                    <label className="block text-xs font-medium text-slate-500 mb-1">Note</label>
                                    <input 
                                      type="text" 
                                      className="border border-slate-300 rounded px-2 py-1 text-sm w-full"
                                      placeholder="e.g. Deposit"
                                      value={paymentForm.note}
                                      onChange={e => setPaymentForm({...paymentForm, note: e.target.value})}
                                    />
                                  </div>
                                  <button 
                                    onClick={(e) => { e.stopPropagation(); handleAddPayment(item); }}
                                    className="bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded text-xs font-medium"
                                  >
                                    Pay
                                  </button>
                               </div>
                             )}
                          </div>
                        )}
                      </div>
                    );
                 })}
              </div>
            )}
        </div>

      </div>

      {/* Right Column: Cost Summary */}
      <div className="space-y-6">
        <div className="bg-slate-900 rounded-xl p-6 text-white shadow-lg sticky top-6">
          <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
            <RefreshCw size={18} className="text-amber-500" />
            Job Costing
          </h3>

          <div className="space-y-4 text-sm">
            <div className="flex justify-between items-center text-slate-300">
              <span>Materials (Inc. Waste)</span>
              <span>{formatMoney(totals.matTotal)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span>Contractor / Fixed</span>
              <span>{formatMoney(totals.contractorTotal)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span>Internal Labor ({laborLogs.reduce((acc, l) => acc + l.hours, 0)} hrs)</span>
              <span>{formatMoney(totals.internalLaborTotal)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span>Direct Expenses</span>
              <span>{formatMoney(totals.directExpensesTotal)}</span>
            </div>
            <div className="flex justify-between items-center text-slate-300">
              <span>Deliverables (Buy Price)</span>
              <span>{formatMoney(totals.deliverablesCostTotal)}</span>
            </div>
            
            <div className="border-t border-slate-700 pt-3 flex justify-between items-center text-slate-100 font-medium">
              <span>Prime Cost</span>
              <span>{formatMoney(totals.primeCost)}</span>
            </div>
            
            <div className="flex justify-between items-center text-amber-500">
              {isEditingOverhead ? (
                <div className="flex items-center gap-2">
                  <span>Overhead</span>
                  <input 
                    type="number" 
                    value={overheadInput} 
                    onChange={e => setOverheadInput(Number(e.target.value))} 
                    className="w-16 bg-slate-800 border border-slate-600 rounded px-2 py-1 text-white text-sm" 
                  />
                  <span>%)</span>
                  <div className="flex gap-1">
                    <button onClick={handleUpdateOverhead} className="text-green-400 hover:text-green-300"><Check size={14} /></button>
                    <button onClick={() => { setIsEditingOverhead(false); setOverheadInput(overheadRate); }} className="text-slate-400 hover:text-slate-300"><X size={14} /></button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 cursor-pointer hover:text-amber-400" onClick={() => setIsEditingOverhead(true)}>
                  <span>Overhead ({overheadRate}%)</span>
                  <Pencil size={12} className="opacity-50" />
                </div>
              )}
              <span>{formatMoney(totals.overhead)}</span>
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-700">
            <div className="flex justify-between items-end mb-2">
              <span className="text-slate-400 text-sm">Total Cost</span>
              <span className="text-xl font-bold">{formatMoney(totals.grandTotal)}</span>
            </div>
            <div className="flex justify-between items-end">
              <span className="text-slate-400 text-sm">Agreed Value</span>
              <span className="text-lg font-semibold text-green-400">{formatMoney(project.agreedValue)}</span>
            </div>
          </div>

          <div className={`mt-6 p-4 rounded-lg bg-opacity-20 ${profitMargin > 0 ? 'bg-green-500 border border-green-800' : 'bg-red-500 border border-red-800'}`}>
             <div className="flex justify-between items-center">
                <span className="font-semibold text-slate-200">Net Profit</span>
                <span className={`font-bold text-lg ${profitMargin > 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {formatMoney(profitMargin)}
                </span>
             </div>
             <div className="text-right text-xs text-slate-400 mt-1">
                {profitPercent.toFixed(1)}% Margin
             </div>
          </div>
        </div>
      </div>

      {/* Material Modal */}
      {isMatModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                 <h3 className="font-bold text-slate-800">Add Material</h3>
                 <button onClick={() => setIsMatModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
              </div>
              <form onSubmit={handleAddMaterial} className="p-6 space-y-4">
                 <div className="grid grid-cols-3 gap-4">
                     <div className="col-span-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Category</label>
                        <select 
                            className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-amber-500 outline-none" 
                            onChange={e => handleCategoryChange(e.target.value)} 
                            value={matForm.category}
                        >
                            {Object.keys(UNIT_OPTIONS).map(cat => <option key={cat}>{cat}</option>)}
                        </select>
                     </div>
                     <div className="col-span-2">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Item Name</label>
                        <input 
                            placeholder="e.g. 3x1 Timber, MDF Board" 
                            className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-amber-500 outline-none" 
                            required 
                            value={matForm.name} 
                            onChange={e => setMatForm({...matForm, name: e.target.value})} 
                        />
                     </div>
                 </div>

                 {/* Dynamic Dimension Inputs */}
                 <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 space-y-3">
                     <div className="flex items-end gap-3">
                        <div className="flex-1">
                            <label className="block text-xs font-bold text-slate-500 mb-1">
                                {matForm.category === 'Timber' ? 'Pieces (Count)' : 'Quantity (Count)'}
                            </label>
                            <input 
                                type="number" 
                                min="0"
                                step="any"
                                className="w-full border border-slate-300 rounded-lg p-2 text-sm" 
                                required 
                                value={matForm.count || ''} 
                                onChange={e => setMatForm({...matForm, count: parseFloat(e.target.value)})} 
                            />
                        </div>
                        
                        {matForm.category === 'Timber' && (
                            <>
                                <div className="flex items-center pb-2 text-slate-400 font-bold">x</div>
                                <div className="flex-1">
                                    <label className="block text-xs font-bold text-slate-500 mb-1">Length</label>
                                    <input 
                                        type="number" 
                                        min="0"
                                        step="any"
                                        className="w-full border border-slate-300 rounded-lg p-2 text-sm" 
                                        value={matForm.length || ''} 
                                        onChange={e => setMatForm({...matForm, length: e.target.value})} 
                                    />
                                </div>
                            </>
                        )}
                        
                        <div className="w-24">
                            <label className="block text-xs font-bold text-slate-500 mb-1">Unit</label>
                            <select 
                                className="w-full border border-slate-300 rounded-lg p-2 text-sm" 
                                value={matForm.unit} 
                                onChange={e => setMatForm({...matForm, unit: e.target.value})}
                            >
                                {UNIT_OPTIONS[matForm.category].map(u => <option key={u} value={u}>{u}</option>)}
                            </select>
                        </div>
                     </div>
                     
                     {matForm.category === 'Timber' && Number(matForm.length) > 0 && (
                         <div className="text-xs text-slate-500 text-right">
                             Total Billing Qty: <span className="font-bold text-slate-700">{matForm.count * Number(matForm.length)} {matForm.unit}</span>
                         </div>
                     )}
                 </div>

                 <div className="flex gap-4">
                    <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Cost Per Unit</label>
                        <div className="relative">
                            <span className="absolute left-3 top-2 text-slate-400 text-sm">$</span>
                            <input 
                                type="number" 
                                placeholder="0.00" 
                                step="any"
                                className="w-full border border-slate-300 rounded-lg p-2 pl-6 text-sm" 
                                required 
                                value={matForm.cost || ''} 
                                onChange={e => setMatForm({...matForm, cost: e.target.value})} 
                            />
                        </div>
                    </div>
                    <div className="w-24">
                        <label className="block text-xs font-bold text-slate-500 mb-1">Waste %</label>
                        <input 
                            type="number" 
                            step="any"
                            placeholder="0" 
                            className="w-full border border-slate-300 rounded-lg p-2 text-sm" 
                            value={matForm.waste || ''} 
                            onChange={e => setMatForm({...matForm, waste: parseFloat(e.target.value)})} 
                        />
                    </div>
                 </div>

                 <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Purchase Date</label>
                    <input 
                      type="date"
                      required
                      className="w-full border border-slate-300 rounded-lg p-2 text-sm" 
                      value={matForm.date} 
                      onChange={e => setMatForm({...matForm, date: e.target.value})} 
                    />
                 </div>

                 <div className="pt-2">
                    <div className="flex justify-between items-center mb-3 px-1">
                        <span className="text-sm font-medium text-slate-600">Total Item Cost:</span>
                        <span className="text-lg font-bold text-amber-600">
                             {formatMoney(
                                 ((matForm.category === 'Timber' && Number(matForm.length) > 0 ? (matForm.count * Number(matForm.length)) : matForm.count) * Number(matForm.cost)) * (1 + (matForm.waste/100))
                             )}
                        </span>
                    </div>
                    <button className="w-full bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-lg font-medium transition-colors">
                        Add Material
                    </button>
                 </div>
              </form>
           </div>
        </div>
      )}

      {/* Labor Modal */}
      {isLaborModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center">
                 <h3 className="font-bold text-slate-800">Add Contractor Cost</h3>
                 <button onClick={() => setIsLaborModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20}/></button>
              </div>
              <form onSubmit={handleAddLabor} className="p-4 space-y-4">
                 <div>
                    <div className="flex justify-between items-center mb-1">
                        <label className="block text-xs font-bold text-slate-500">Contractor / Provider</label>
                        <button 
                            type="button"
                            onClick={() => setIsNewContractor(!isNewContractor)}
                            className="text-[10px] text-amber-600 font-bold uppercase hover:underline"
                        >
                            {isNewContractor ? 'Select Existing' : 'Add New Profile'}
                        </button>
                    </div>
                    {isNewContractor ? (
                        <div className="relative">
                            <UserPlus size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input 
                                placeholder="New Contractor Name" 
                                className="w-full border border-slate-300 rounded-lg p-2 pl-9 text-sm focus:ring-2 focus:ring-amber-500 outline-none" 
                                required 
                                value={laborForm.contractorName} 
                                onChange={e => setLaborForm({...laborForm, contractorName: e.target.value})} 
                            />
                        </div>
                    ) : (
                        <select 
                            className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-amber-500 outline-none bg-white"
                            required
                            value={laborForm.contractorId}
                            onChange={e => setLaborForm({...laborForm, contractorId: e.target.value})}
                        >
                            <option value="">Select Contractor</option>
                            {availableContractors.map(c => <option key={c.id} value={c.id}>{c.name} ({c.specialty || 'General'})</option>)}
                        </select>
                    )}
                 </div>

                 <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Task Description</label>
                    <input 
                        placeholder="e.g. Frame Assembly, Finishing" 
                        className="w-full border border-slate-300 rounded-lg p-2 text-sm focus:ring-2 focus:ring-amber-500 outline-none" 
                        required 
                        value={laborForm.task} 
                        onChange={e => setLaborForm({...laborForm, task: e.target.value})} 
                    />
                 </div>

                 <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">Total Agreed Cost</label>
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">$</span>
                        <input 
                            type="number" 
                            step="any"
                            placeholder="0.00" 
                            className="w-full border border-slate-300 rounded-lg p-2 pl-7 text-sm focus:ring-2 focus:ring-amber-500 outline-none" 
                            required 
                            value={laborForm.agreedCost || ''} 
                            onChange={e => setLaborForm({...laborForm, agreedCost: parseFloat(e.target.value)})} 
                        />
                    </div>
                 </div>

                 <button className="w-full bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl font-bold mt-2 shadow-lg shadow-amber-600/20 transition-all">
                    Add Contractor Cost
                 </button>
              </form>
           </div>
        </div>
      )}

    </div>
  );
};