import React, { useState, useEffect } from 'react';
import { Project, ExpenseRecord, ClientPayment, MaterialItem, LaborCostItem, LaborLog, ProjectDeliverable } from '../types';
import { useCurrency } from '../contexts/CurrencyContext';
import { CostingEngine } from './CostingEngine';
import { 
  TrendingDown, 
  FileText, 
  BrainCircuit, 
  Loader2, 
  Trash2,
  X,
  Upload,
  CreditCard,
  PieChart,
  Box,
  HardHat,
  Package,
  Plus,
  CheckCircle,
} from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { GoogleGenAI } from '@google/genai';

interface ProjectFinancialsProps {
  project: Project;
  laborLogs: LaborLog[];
}

export const ProjectFinancials: React.FC<ProjectFinancialsProps> = ({ project, laborLogs }) => {
  const { formatMoney } = useCurrency();
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [payments, setPayments] = useState<ClientPayment[]>([]);
  
  // New State for Costing Data
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [laborCosts, setLaborCosts] = useState<LaborCostItem[]>([]);
  const [deliverables, setDeliverables] = useState<ProjectDeliverable[]>([]);
  
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'COSTING' | 'AI_REPORT' | 'DELIVERABLES'>('LEDGER');

  // Modal States
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  // Expense Form State
  const [newExpense, setNewExpense] = useState<Partial<ExpenseRecord>>({
    category: 'Materials',
    date: new Date().toISOString().split('T')[0],
    amount: 0,
    description: ''
  });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  
  // Payment Form State
  const [newPayment, setNewPayment] = useState<Partial<ClientPayment>>({
    type: 'Deposit',
    date: new Date().toISOString().split('T')[0],
    amount: 0,
    reference: ''
  });

  const [isUploading, setIsUploading] = useState(false);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);

  // AI State
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiReport, setAiReport] = useState<{
    summary: string;
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
    recommendations: string[];
  } | null>(null);

  // 1. Fetch Expenses
  useEffect(() => {
    const q = query(collection(db, 'project_expenses'), where('projectId', '==', project.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ExpenseRecord[];
      setExpenses(data.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    });
    return () => unsubscribe();
  }, [project.id]);

  // 2. Fetch Client Payments
  useEffect(() => {
    const q = query(collection(db, 'client_payments'), where('projectId', '==', project.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ClientPayment[];
      setPayments(data.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()));
    });
    return () => unsubscribe();
  }, [project.id]);

  // 3. Fetch Materials (from Costing Engine)
  useEffect(() => {
    const q = query(collection(db, 'project_materials'), where('projectId', '==', project.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as MaterialItem[];
      setMaterials(data);
    });
    return () => unsubscribe();
  }, [project.id]);

  // 4. Fetch Labor Costs (from Costing Engine)
  useEffect(() => {
    const q = query(collection(db, 'project_labor_costs'), where('projectId', '==', project.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as LaborCostItem[];
      setLaborCosts(data);
    });
    return () => unsubscribe();
  }, [project.id]);

  // 5. Fetch Deliverables (Quote Items)
  useEffect(() => {
    const q = query(collection(db, 'project_deliverables'), where('projectId', '==', project.id));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as ProjectDeliverable[];
      setDeliverables(data);
    });
    return () => unsubscribe();
  }, [project.id]);

  // 6. Calculations
  const directExpensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
  
  // Calculate Material Costs (Quantity * UnitCost * Waste)
  const materialsTotal = materials.reduce((sum, m) => sum + ((m.quantity * m.unitCost) * (1 + (m.wasteFactor || 0))), 0);
  
  // Calculate Labor Costs (Total Agreed Cost)
  const laborTotal = laborCosts.reduce((sum, l) => sum + l.totalAgreedCost, 0);

  // Calculate Internal Labor (Time Tracking)
  const internalLaborTotal = laborLogs.reduce((sum, log) => sum + (log.hours * log.hourlyRateSnapshot), 0);

  // Calculate Deliverables Cost (Items bought from suppliers)
  // costPrice is UNIT COST
  const deliverablesCostTotal = deliverables.reduce((sum, d) => sum + ((d.costPrice || 0) * d.quantity), 0);

  // Calculate Overhead (dynamic % of Prime Cost)
  const primeCost = directExpensesTotal + materialsTotal + laborTotal + internalLaborTotal + deliverablesCostTotal;
  const overheadRate = project.overheadPercentage !== undefined ? project.overheadPercentage : 15;
  const overhead = primeCost * (overheadRate / 100);

  // Grand Total Expenses
  const totalExpenses = primeCost + overhead;

  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const balanceDue = project.agreedValue - totalPaid;
  // Projected Profit = Agreed Value - Total Expenses (better for estimation check)
  const projectedProfit = project.agreedValue - totalExpenses;
  const profitMargin = project.agreedValue > 0 ? (projectedProfit / project.agreedValue) * 100 : 0;
  
  // 7. Handlers
  const handleQuoteUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      setIsUploading(true);
      try {
          // 1. Upload to Storage
          const storageRef = ref(storage, `quotes/${project.id}/${Date.now()}_${file.name}`);
          const uploadTask = await uploadBytesResumable(storageRef, file);
          const downloadUrl = await getDownloadURL(uploadTask.ref);

          // 2. Process with Gemini
          const reader = new FileReader();
          reader.readAsDataURL(file);
          reader.onloadend = async () => {
              const base64Data = reader.result?.toString().split(',')[1];
              if (!base64Data) return;

              try {
                  const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
                  
                  const prompt = `
                    Extract the line items from this quote PDF. 
                    Return a JSON array where each object has:
                    - name: string (Item Description)
                    - quantity: number
                    - unitPrice: number (Price per unit)
                    - totalPrice: number (Total price for the line)
                    
                    Ignore headers, footers, and totals.
                    Ensure the output is valid JSON.
                  `;

                  const response = await ai.models.generateContent({
                      model: 'gemini-3-flash-preview',
                      contents: {
                          parts: [
                              { text: prompt },
                              { inlineData: { mimeType: file.type, data: base64Data } }
                          ]
                      }
                  });

                  const responseText = response.text || '';
                  console.log("Quote AI Response:", responseText);

                  const jsonMatch = responseText.match(/\[.*\]/s);
                  
                  if (jsonMatch) {
                      const items = JSON.parse(jsonMatch[0]);
                      
                      // 3. Save to Firestore
                      const batchPromises = items.map((item: { name: string; quantity: number; unitPrice: number; totalPrice: number }) => {
                          return addDoc(collection(db, 'project_deliverables'), {
                              projectId: project.id,
                              name: item.name,
                              quantity: item.quantity || 1,
                              unitPrice: item.unitPrice || 0,
                              totalPrice: item.totalPrice || 0,
                              status: 'Pending',
                              sourceQuoteId: downloadUrl // Using URL as ID reference for now
                          });
                      });
                      
                      await Promise.all(batchPromises);
                      alert(`Successfully imported ${items.length} items from quote.`);
                  } else {
                      throw new Error("Could not parse AI response");
                  }
              } catch (aiError) {
                  console.error("AI Processing Error:", aiError);
                  alert("Failed to extract data from quote.");
              }
              setIsUploading(false);
          };

      } catch (error) {
          console.error("Error processing quote:", error);
          alert("Failed to process quote. Please try again.");
          setIsUploading(false);
      }
  };

  const handleUpdateDeliverableCost = async (id: string, cost: number) => {
      try {
          const docRef = doc(db, 'project_deliverables', id);
          await updateDoc(docRef, { costPrice: cost });
      } catch (error) {
          console.error("Error updating cost:", error);
      }
  };

  const handleScanReceipt = async () => {
    if (!receiptFile || !receiptFile.type.startsWith('image/')) {
        alert("Please attach an image receipt first.");
        return;
    }
    setIsScanningReceipt(true);
    try {
        const reader = new FileReader();
        reader.readAsDataURL(receiptFile);
        reader.onload = async () => {
            const base64Data = reader.result?.toString().split(',')[1];
            if (!base64Data) return;
            
            try {
                const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
                
                const prompt = `
                Extract the following details from this receipt and return them in a JSON object:
                - description: A brief summary of the items purchased (string)
                - amount: The total amount paid (number)
                - date: The date of the receipt in YYYY-MM-DD format (string, if not found use empty string)
                - category: Choose one of ["Materials", "Logistics", "Subcontractor", "Overhead", "Other"] based on the items. Use "Materials" by default.
                
                Ensure the output is valid JSON. ONLY output the JSON object.
                `;

                const response = await ai.models.generateContent({
                    model: 'gemini-3-flash-preview',
                    contents: {
                        parts: [
                            { text: prompt },
                            { inlineData: { mimeType: receiptFile.type, data: base64Data } }
                        ]
                    }
                });

                const responseText = response.text || '';
                const jsonMatch = responseText.match(/\{[\s\S]*\}/);
                
                if (jsonMatch) {
                    const data = JSON.parse(jsonMatch[0]);
                    setNewExpense(prev => ({
                        ...prev,
                        description: data.description || prev.description,
                        amount: data.amount || prev.amount,
                        date: data.date || prev.date,
                        category: data.category || prev.category
                    }));
                } else {
                    throw new Error("Could not parse AI response");
                }
            } catch (aiError) {
                console.error("AI Scanning Error:", aiError);
                alert("Failed to extract data from receipt.");
            } finally {
                setIsScanningReceipt(false);
            }
        };
    } catch (err) {
        console.error("File reading error:", err);
        setIsScanningReceipt(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUploading(true);
    try {
      let receiptUrl = '';
      if (receiptFile) {
        const fileName = `receipts/${project.id}/${Date.now()}_${receiptFile.name}`;
        const storageRef = ref(storage, fileName);
        const uploadTask = await uploadBytesResumable(storageRef, receiptFile);
        receiptUrl = await getDownloadURL(uploadTask.ref);
      }
      await addDoc(collection(db, 'project_expenses'), {
        projectId: project.id,
        ...newExpense,
        amount: Number(newExpense.amount),
        receiptUrl,
        enteredBy: 'Current User'
      });
      setIsExpenseModalOpen(false);
      setNewExpense({ category: 'Materials', date: new Date().toISOString().split('T')[0], amount: 0, description: '' });
      setReceiptFile(null);
    } catch (error) {
      console.error("Error saving expense:", error);
      alert("Failed to save expense.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
      e.preventDefault();
      setIsUploading(true);
      try {
          await addDoc(collection(db, 'client_payments'), {
              projectId: project.id,
              ...newPayment,
              amount: Number(newPayment.amount)
          });
          setIsPaymentModalOpen(false);
          setNewPayment({ type: 'Progress', date: new Date().toISOString().split('T')[0], amount: 0, reference: '' });
      } catch (error) {
          console.error("Error saving payment:", error);
          alert("Failed to save payment.");
      } finally {
          setIsUploading(false);
      }
  };

  const handleDeleteExpense = async (id: string) => {
    if (confirm("Delete this expense record?")) {
      await deleteDoc(doc(db, 'project_expenses', id));
    }
  };

  const handleDeletePayment = async (id: string) => {
      await deleteDoc(doc(db, 'client_payments', id));
  };

  const generateAIAnalysis = () => {
    setIsGenerating(true);
    setTimeout(() => {
      // Use the aggregated totals for analysis
      let risk: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
      const recs = [];
      let summary = "";

      // 1. Profit Margin Analysis
      if (profitMargin < 15) {
        risk = 'HIGH';
        summary = `CRITICAL ALERT: Current profit margin is ${profitMargin.toFixed(1)}%, which is below the recommended 20% threshold.`;
        recs.push("Audit material waste immediately.");
      } else if (profitMargin < 25) {
        risk = 'MEDIUM';
        summary = `Project healthy but tightening. Margin: ${profitMargin.toFixed(1)}%.`;
        recs.push("Watch labor hours closely in final phase.");
      } else {
        summary = `EXCELLENT PERFORMANCE. Strong ${profitMargin.toFixed(1)}% margin.`;
        recs.push("Benchmark this project for future estimates.");
      }

      // 2. Cost Efficiency Recommendations
      // Check Material Waste
      const highWasteItems = materials.filter(m => m.wasteFactor > 0.15);
      if (highWasteItems.length > 0) {
          recs.push(`Reduce waste on ${highWasteItems.length} material items (currently >15%). Consider bulk ordering or better cutting plans.`);
      }

      // Check Labor Ratio
      const laborRatio = laborTotal / (totalExpenses || 1);
      if (laborRatio > 0.6) {
          recs.push(`Labor costs are ${Math.round(laborRatio * 100)}% of total expenses. Review contractor rates or efficiency.`);
      }

      // Check Balance Due
      if (balanceDue > project.agreedValue * 0.5) {
          recs.push(`Significant balance (${formatMoney(balanceDue)}) outstanding. Ensure milestone invoices are sent.`);
      }

      setAiReport({ summary, riskLevel: risk, recommendations: recs });
      setIsGenerating(false);
      setActiveTab('AI_REPORT');
    }, 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        
        {/* Contract Value */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Contract Value</p>
              <h3 className="text-xl font-bold text-slate-800 mt-1">{formatMoney(project.agreedValue)}</h3>
            </div>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <FileText size={18} />
            </div>
          </div>
        </div>

        {/* Paid / Deposit */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Paid (Deposits)</p>
              <h3 className="text-xl font-bold text-green-600 mt-1">{formatMoney(totalPaid)}</h3>
              <p className="text-[10px] text-slate-400 mt-1">{((totalPaid/project.agreedValue)*100).toFixed(0)}% Collected</p>
            </div>
            <div className="p-2 bg-green-50 text-green-600 rounded-lg">
              <CreditCard size={18} />
            </div>
          </div>
        </div>

        {/* Balance Due */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Balance Due</p>
              <h3 className={`text-xl font-bold mt-1 ${balanceDue > 0 ? 'text-amber-600' : 'text-slate-400'}`}>{formatMoney(balanceDue)}</h3>
            </div>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <PieChart size={18} />
            </div>
          </div>
        </div>

        {/* Expenses */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Total Expenses</p>
              <h3 className="text-xl font-bold text-red-600 mt-1">{formatMoney(totalExpenses)}</h3>
            </div>
            <div className="p-2 bg-red-50 text-red-600 rounded-lg">
              <TrendingDown size={18} />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs / Toolbar */}
      <div className="flex items-center justify-between flex-wrap gap-4">
         <div className="flex gap-2">
            <button 
              onClick={() => setActiveTab('LEDGER')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'LEDGER' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              Financial Ledger
            </button>
            <button 
              onClick={() => setActiveTab('COSTING')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'COSTING' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              Costing & Labor
            </button>
            <button 
              onClick={() => setActiveTab('DELIVERABLES')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'DELIVERABLES' ? 'bg-slate-800 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
            >
              Deliverables & Profit
            </button>
            <button 
              onClick={() => setActiveTab('AI_REPORT')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === 'AI_REPORT' ? 'bg-purple-600 text-white' : 'bg-white border border-slate-200 text-purple-600 hover:bg-purple-50'}`}
            >
              <BrainCircuit size={16} />
              AI Analysis
            </button>
         </div>

         {activeTab === 'LEDGER' && (
           <div className="flex gap-2">
               <button 
                onClick={() => setIsPaymentModalOpen(true)}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors text-sm"
               >
                 <Plus size={16} /> Record Payment
               </button>
               <button 
                onClick={() => setIsExpenseModalOpen(true)}
                className="flex items-center gap-2 bg-white border border-red-200 text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg font-medium shadow-sm transition-colors text-sm"
               >
                 <TrendingDown size={16} /> Add Expense
               </button>
           </div>
         )}
         
         {activeTab === 'DELIVERABLES' && (
            <div className="flex gap-2">
                <label className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors text-sm cursor-pointer">
                    {isUploading ? <Loader2 className="animate-spin" size={16} /> : <Upload size={16} />}
                    <span>Upload Quote PDF</span>
                    <input 
                        type="file" 
                        accept="application/pdf" 
                        className="hidden" 
                        onChange={handleQuoteUpload} 
                        disabled={isUploading}
                    />
                </label>
            </div>
         )}
      </div>

      {/* Content Area */}
      {activeTab === 'COSTING' && (
          <CostingEngine project={project} laborLogs={laborLogs} />
      )}

      {activeTab === 'DELIVERABLES' && (
          <div className="space-y-6">
              {/* Summary Cards for Deliverables */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                      <p className="text-xs font-bold text-slate-500 uppercase">Total Deliverable Revenue</p>
                      <h3 className="text-lg font-bold text-green-600 mt-1">
                          {formatMoney(deliverables.reduce((sum, d) => sum + d.totalPrice, 0))}
                      </h3>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                      <p className="text-xs font-bold text-slate-500 uppercase">Total Cost (Buy Price)</p>
                      <h3 className="text-lg font-bold text-red-600 mt-1">
                          {formatMoney(deliverables.reduce((sum, d) => sum + ((d.costPrice || 0) * d.quantity), 0))}
                      </h3>
                  </div>
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                      <p className="text-xs font-bold text-slate-500 uppercase">Net Profit</p>
                      <h3 className="text-lg font-bold text-slate-800 mt-1">
                          {formatMoney(deliverables.reduce((sum, d) => sum + (d.totalPrice - ((d.costPrice || 0) * d.quantity)), 0))}
                      </h3>
                  </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="p-4 bg-slate-50 border-b border-slate-100 flex justify-between items-center">
                      <h3 className="font-bold text-slate-800 flex items-center gap-2">
                          <Package size={18} /> Project Deliverables
                      </h3>
                  </div>
                  <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                          <thead className="bg-slate-50 text-slate-500 font-medium">
                              <tr>
                                  <th className="px-4 py-2">Item Description</th>
                                  <th className="px-4 py-2 text-center">Qty</th>
                                  <th className="px-4 py-2 text-right">Unit Price (Rev)</th>
                                  <th className="px-4 py-2 text-right">Total Revenue</th>
                                  <th className="px-4 py-2 text-right bg-red-50/50">Unit Cost (Buy)</th>
                                  <th className="px-4 py-2 text-right bg-red-50/50">Total Cost</th>
                                  <th className="px-4 py-2 text-right">Profit</th>
                                  <th className="px-4 py-2 text-right">Margin</th>
                                  <th className="w-8"></th>
                              </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                              {deliverables.map((item) => {
                                  const totalCost = (item.costPrice || 0) * item.quantity;
                                  const profit = item.totalPrice - totalCost;
                                  const margin = item.totalPrice > 0 ? (profit / item.totalPrice) * 100 : 0;

                                  return (
                                      <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                                          <td className="px-4 py-3 font-medium text-slate-800">{item.name}</td>
                                          <td className="px-4 py-3 text-center text-slate-600">{item.quantity}</td>
                                          <td className="px-4 py-3 text-right text-slate-600">{formatMoney(item.unitPrice)}</td>
                                          <td className="px-4 py-3 text-right font-bold text-green-600">{formatMoney(item.totalPrice)}</td>
                                          <td className="px-4 py-3 text-right bg-red-50/30">
                                              <div className="flex items-center justify-end gap-1">
                                                  <span className="text-slate-400 text-xs">$</span>
                                                  <input 
                                                      type="number" 
                                                      step="any"
                                                      className="w-full text-right px-2 py-1 border border-slate-200 rounded text-sm focus:outline-none focus:border-amber-500"
                                                      value={item.costPrice || ''}
                                                      placeholder="0.00"
                                                      onChange={(e) => {
                                                          const val = parseFloat(e.target.value);
                                                          handleUpdateDeliverableCost(item.id, isNaN(val) ? 0 : val); 
                                                      }} 
                                                  />
                                              </div>
                                          </td>
                                          <td className="px-4 py-3 text-right font-medium text-red-600 bg-red-50/30">
                                              {formatMoney(totalCost)}
                                          </td>
                                          <td className={`px-4 py-3 text-right font-bold ${profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                              {formatMoney(profit)}
                                          </td>
                                          <td className="px-4 py-3 text-right text-slate-500">
                                              {margin.toFixed(1)}%
                                          </td>
                                          <td className="px-4 py-3 text-right">
                                              <button 
                                                  onClick={async () => {
                                                      if(confirm('Delete item?')) await deleteDoc(doc(db, 'project_deliverables', item.id));
                                                  }}
                                                  className="text-slate-300 hover:text-red-500"
                                              >
                                                  <Trash2 size={14} />
                                              </button>
                                          </td>
                                      </tr>
                                  );
                              })}
                              {deliverables.length === 0 && (
                                  <tr>
                                      <td colSpan={9} className="p-8 text-center text-slate-400">
                                          No deliverables found. Upload a Quote PDF to get started.
                                      </td>
                                  </tr>
                              )}
                          </tbody>
                      </table>
                  </div>
              </div>
          </div>
      )}

      {activeTab === 'AI_REPORT' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden p-8">
           {!aiReport ? (
             <div className="text-center">
                <BrainCircuit size={48} className="text-purple-200 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-slate-800">Generate Report</h3>
                <p className="text-slate-500 mb-6">Analyze expenses vs. income vs. budget.</p>
                <button onClick={generateAIAnalysis} disabled={isGenerating} className="bg-purple-600 text-white px-6 py-2 rounded-lg">
                  {isGenerating ? 'Analyzing...' : 'Run Analysis'}
                </button>
             </div>
           ) : (
             <div className="space-y-4">
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">AI Financial Insights</h3>
                    <span className="text-xs font-bold bg-slate-100 px-2 py-1 rounded">{aiReport.riskLevel} Risk</span>
                </div>
                <p className="text-slate-700">{aiReport.summary}</p>
                <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">
                    {aiReport.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
                <button onClick={() => setAiReport(null)} className="text-sm text-purple-600 underline">Reset</button>
             </div>
           )}
        </div>
      ) : activeTab === 'LEDGER' ? (
        <>
        {/* Split Ledger: Income vs Expenses */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* INCOME TABLE */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="p-4 bg-green-50/50 border-b border-green-100 flex justify-between items-center">
                    <h3 className="font-bold text-green-900 flex items-center gap-2">
                        <CreditCard size={18} /> Client Payments
                    </h3>
                </div>
                <div className="overflow-x-auto flex-1">
                   {payments.length === 0 ? (
                       <div className="p-8 text-center text-slate-400 text-sm">No payments recorded.</div>
                   ) : (
                       <table className="w-full text-sm text-left">
                           <thead className="bg-slate-50 text-slate-500 font-medium">
                               <tr>
                                   <th className="px-4 py-2">Date</th>
                                   <th className="px-4 py-2">Type</th>
                                   <th className="px-4 py-2 text-right">Amount</th>
                                   <th className="w-8"></th>
                               </tr>
                           </thead>
                           <tbody className="divide-y divide-slate-100">
                               {payments.map(p => (
                                   <tr key={p.id} className="hover:bg-green-50/30 transition-colors">
                                       <td className="px-4 py-3 text-slate-600">{new Date(p.date).toLocaleDateString()}</td>
                                       <td className="px-4 py-3">
                                           <div className="font-medium text-slate-800">{p.type}</div>
                                           <div className="text-[10px] text-slate-400">{p.reference}</div>
                                       </td>
                                       <td className="px-4 py-3 text-right font-bold text-green-700">{formatMoney(p.amount)}</td>
                                       <td className="px-4 py-3 text-right">
                                           <button onClick={() => handleDeletePayment(p.id)} className="text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
                                       </td>
                                   </tr>
                               ))}
                           </tbody>
                       </table>
                   )}
                </div>
                <div className="p-3 bg-green-50 border-t border-green-100 flex justify-between items-center text-sm font-bold text-green-900">
                    <span>Total Received</span>
                    <span>{formatMoney(totalPaid)}</span>
                </div>
            </div>

            {/* EXPENSE TABLE */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                <div className="p-4 bg-red-50/50 border-b border-red-100 flex justify-between items-center">
                    <h3 className="font-bold text-red-900 flex items-center gap-2">
                        <TrendingDown size={18} /> Project Expenses
                    </h3>
                </div>
                <div className="overflow-x-auto flex-1">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-500 font-medium">
                        <tr>
                          <th className="px-4 py-2">Category</th>
                          <th className="px-4 py-2">Source</th>
                          <th className="px-4 py-2 text-right">Amount</th>
                          <th className="w-8"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {/* 1. Costing: Materials */}
                        {materialsTotal > 0 && (
                            <tr className="hover:bg-red-50/30 transition-colors bg-slate-50/50">
                                <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                    <Box size={14} className="text-amber-600" />
                                    <span>Materials (Costing)</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-500">
                                    {materials.length} Items
                                </td>
                                <td className="px-4 py-3 text-right font-medium text-slate-800">
                                    {formatMoney(materialsTotal)}
                                </td>
                                <td className="px-4 py-3"></td>
                            </tr>
                        )}

                        {/* 2. Costing: Labor */}
                        {laborTotal > 0 && (
                            <tr className="hover:bg-red-50/30 transition-colors bg-slate-50/50">
                                <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                    <HardHat size={14} className="text-blue-600" />
                                    <span>Contractor Labor</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-500">
                                    {laborCosts.length} Contracts
                                </td>
                                <td className="px-4 py-3 text-right font-medium text-slate-800">
                                    {formatMoney(laborTotal)}
                                </td>
                                <td className="px-4 py-3"></td>
                            </tr>
                        )}

                        {/* 3. Costing: Internal Labor */}
                        {internalLaborTotal > 0 && (
                            <tr className="hover:bg-red-50/30 transition-colors bg-slate-50/50">
                                <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                    <HardHat size={14} className="text-purple-600" />
                                    <span>Internal Labor (Time)</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-500">
                                    {laborLogs.length} Logs ({laborLogs.reduce((acc, l) => acc + l.hours, 0)} hrs)
                                </td>
                                <td className="px-4 py-3 text-right font-medium text-slate-800">
                                    {formatMoney(internalLaborTotal)}
                                </td>
                                <td className="px-4 py-3"></td>
                            </tr>
                        )}

                        {/* 4. Deliverables Cost */}
                        {deliverablesCostTotal > 0 && (
                            <tr className="hover:bg-red-50/30 transition-colors bg-slate-50/50">
                                <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                    <Package size={14} className="text-indigo-600" />
                                    <span>Deliverables (Buy Price)</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-500">
                                    {deliverables.length} Items
                                </td>
                                <td className="px-4 py-3 text-right font-medium text-slate-800">
                                    {formatMoney(deliverablesCostTotal)}
                                </td>
                                <td className="px-4 py-3"></td>
                            </tr>
                        )}

                        {/* 5. Overhead */}
                        {overhead > 0 && (
                            <tr className="hover:bg-red-50/30 transition-colors bg-slate-50/50">
                                <td className="px-4 py-3 font-medium text-slate-800 flex items-center gap-2">
                                    <BrainCircuit size={14} className="text-amber-500" />
                                    <span>Overhead ({overheadRate}%)</span>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-500">
                                    Applied to Prime Cost
                                </td>
                                <td className="px-4 py-3 text-right font-medium text-slate-800">
                                    {formatMoney(overhead)}
                                </td>
                                <td className="px-4 py-3"></td>
                            </tr>
                        )}

                        {/* 6. Direct Expenses (Misc) */}
                        {expenses.map((expense) => (
                          <tr key={expense.id} className="hover:bg-red-50/30 transition-colors">
                            <td className="px-4 py-3">
                                <div className="font-medium text-slate-800 truncate max-w-[150px]">{expense.description}</div>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-500">
                                {new Date(expense.date).toLocaleDateString()} • {expense.category}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-slate-800">
                              {formatMoney(expense.amount)}
                            </td>
                            <td className="px-4 py-3 text-right">
                               <button onClick={() => handleDeleteExpense(expense.id)} className="text-slate-300 hover:text-red-500"><Trash2 size={14} /></button>
                            </td>
                          </tr>
                        ))}
                        
                        {expenses.length === 0 && materialsTotal === 0 && laborTotal === 0 && (
                            <tr>
                                <td colSpan={4} className="p-8 text-center text-slate-400 text-sm">No expenses recorded.</td>
                            </tr>
                        )}
                      </tbody>
                    </table>
                </div>
                <div className="p-3 bg-red-50 border-t border-red-100 flex justify-between items-center text-sm font-bold text-red-900">
                    <span>Total Spent</span>
                    <span>{formatMoney(totalExpenses)}</span>
                </div>
            </div>
        </div>

        {/* FINAL PROFIT BREAKDOWN */}
        <div className="bg-slate-900 rounded-xl border border-slate-800 shadow-lg overflow-hidden mt-6 text-white">
            <div className="p-5 border-b border-slate-800 flex justify-between items-center">
                <h3 className="font-bold text-lg flex items-center gap-2">
                    <PieChart size={20} className="text-amber-500" /> Final Profit Breakdown
                </h3>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <div>
                    <p className="text-sm font-medium text-slate-400 mb-1">Total Contract Value</p>
                    <p className="text-2xl font-bold text-white">{formatMoney(project.agreedValue)}</p>
                </div>
                <div>
                    <p className="text-sm font-medium text-slate-400 mb-1">Total Expenses</p>
                    <p className="text-2xl font-bold text-red-400">{formatMoney(totalExpenses)}</p>
                </div>
                <div>
                    <p className="text-sm font-medium text-slate-400 mb-1">Projected Profit</p>
                    <p className={`text-2xl font-bold ${projectedProfit >= 0 ? 'text-green-400' : 'text-red-500'}`}>
                        {formatMoney(projectedProfit)}
                    </p>
                </div>
                <div>
                    <p className="text-sm font-medium text-slate-400 mb-1">Profit Margin</p>
                    <div className="flex items-center gap-2">
                        <p className={`text-2xl font-bold ${profitMargin >= 20 ? 'text-green-400' : profitMargin >= 10 ? 'text-amber-400' : 'text-red-500'}`}>
                            {profitMargin.toFixed(1)}%
                        </p>
                        {profitMargin >= 20 && <span className="text-xs bg-green-500/20 text-green-400 px-2 py-1 rounded-full font-bold">Healthy</span>}
                        {profitMargin < 20 && profitMargin >= 10 && <span className="text-xs bg-amber-500/20 text-amber-400 px-2 py-1 rounded-full font-bold">Warning</span>}
                        {profitMargin < 10 && <span className="text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded-full font-bold">Critical</span>}
                    </div>
                </div>
            </div>
            
            {/* Progress Bar */}
            <div className="px-6 pb-6">
                <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden flex">
                    {project.agreedValue > 0 && (
                        <>
                            <div 
                                className="bg-red-500 h-full" 
                                style={{ width: `${Math.min((totalExpenses / project.agreedValue) * 100, 100)}%` }}
                                title="Expenses"
                            ></div>
                            <div 
                                className="bg-green-500 h-full" 
                                style={{ width: `${Math.max(0, (projectedProfit / project.agreedValue) * 100)}%` }}
                                title="Profit"
                            ></div>
                        </>
                    )}
                </div>
                <div className="flex justify-between text-xs text-slate-500 mt-2 font-medium">
                    <span>0%</span>
                    <span>Expenses vs Profit</span>
                    <span>100%</span>
                </div>
            </div>
        </div>

        {/* ACTUAL RECONCILIATION (ONLY IF COMPLETED) */}
        {project.status === 'Completed' && (
            <div className="bg-white rounded-xl border-2 border-amber-500 shadow-lg overflow-hidden mt-6">
                <div className="p-5 border-b border-slate-100 bg-amber-50 flex justify-between items-center">
                    <h3 className="font-bold text-lg text-amber-900 flex items-center gap-2">
                        <CheckCircle size={20} className="text-amber-600" /> Final Project Reconciliation
                    </h3>
                    <span className="bg-amber-200 text-amber-800 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                        Settlement
                    </span>
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                        <p className="text-sm font-medium text-slate-500 mb-1">Total Paid by Client</p>
                        <p className="text-2xl font-bold text-slate-800">{formatMoney(totalPaid)}</p>
                        <p className="text-xs text-slate-400 mt-1">Actual cash received</p>
                    </div>
                    <div className="bg-red-50 p-4 rounded-xl border border-red-100">
                        <p className="text-sm font-medium text-red-500 mb-1">Total Actual Expenses</p>
                        <p className="text-2xl font-bold text-red-700">{formatMoney(totalExpenses)}</p>
                        <p className="text-xs text-red-400 mt-1">Actual cash spent</p>
                    </div>
                    <div className={`p-4 rounded-xl border ${totalPaid - totalExpenses >= 0 ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                        <p className={`text-sm font-medium mb-1 ${totalPaid - totalExpenses >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {totalPaid - totalExpenses >= 0 ? 'Actual Net Profit' : 'Actual Net Loss'}
                        </p>
                        <p className={`text-3xl font-black ${totalPaid - totalExpenses >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                            {formatMoney(totalPaid - totalExpenses)}
                        </p>
                        <p className={`text-xs mt-1 font-medium ${totalPaid - totalExpenses >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                            {totalPaid > 0 ? (((totalPaid - totalExpenses) / totalPaid) * 100).toFixed(1) : '0.0'}% Actual Margin
                        </p>
                    </div>
                </div>
            </div>
        )}

        {/* ACTUAL RECONCILIATION (ONLY IF COMPLETED) */}
        {project.status === 'Completed' && (
            <div className="bg-white rounded-xl border-2 border-amber-500 shadow-lg overflow-hidden mt-6">
                <div className="p-5 border-b border-slate-100 bg-amber-50 flex justify-between items-center">
                    <h3 className="font-bold text-lg text-amber-900 flex items-center gap-2">
                        <CheckCircle size={20} className="text-amber-600" /> Final Project Reconciliation
                    </h3>
                    <span className="bg-amber-200 text-amber-800 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                        Settlement
                    </span>
                </div>
                <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                        <p className="text-sm font-medium text-slate-500 mb-1">Total Paid by Client</p>
                        <p className="text-2xl font-bold text-slate-800">{formatMoney(totalPaid)}</p>
                        <p className="text-xs text-slate-400 mt-1">Actual cash received</p>
                    </div>
                    <div className="bg-red-50 p-4 rounded-xl border border-red-100">
                        <p className="text-sm font-medium text-red-500 mb-1">Total Actual Expenses</p>
                        <p className="text-2xl font-bold text-red-700">{formatMoney(totalExpenses)}</p>
                        <p className="text-xs text-red-400 mt-1">Actual cash spent</p>
                    </div>
                    <div className={`p-4 rounded-xl border ${totalPaid - totalExpenses >= 0 ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                        <p className={`text-sm font-medium mb-1 ${totalPaid - totalExpenses >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {totalPaid - totalExpenses >= 0 ? 'Actual Net Profit' : 'Actual Net Loss'}
                        </p>
                        <p className={`text-3xl font-black ${totalPaid - totalExpenses >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                            {formatMoney(totalPaid - totalExpenses)}
                        </p>
                        <p className={`text-xs mt-1 font-medium ${totalPaid - totalExpenses >= 0 ? 'text-green-500' : 'text-red-500'}`}>
                            {totalPaid > 0 ? (((totalPaid - totalExpenses) / totalPaid) * 100).toFixed(1) : '0.0'}% Actual Margin
                        </p>
                    </div>
                </div>
            </div>
        )}
        </>
      ) : null}
      
      {/* MODAL: ADD PAYMENT */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-sm">
               <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                  <h3 className="font-bold text-slate-800">Record Client Payment</h3>
                  <button onClick={() => setIsPaymentModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
               </div>
               <form onSubmit={handleSavePayment} className="p-6 space-y-4">
                  <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Payment Type</label>
                      <select 
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                        value={newPayment.type}
                        onChange={e => setNewPayment({...newPayment, type: e.target.value as 'Deposit' | 'Progress' | 'Final' | 'Other'})}
                      >
                          <option value="Deposit">Deposit</option>
                          <option value="Progress">Progress Payment</option>
                          <option value="Final">Final Balance</option>
                          <option value="Other">Other</option>
                      </select>
                  </div>
                  <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Date Received</label>
                      <input 
                        type="date"
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        value={newPayment.date}
                        onChange={e => setNewPayment({...newPayment, date: e.target.value})}
                      />
                  </div>
                  <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Amount</label>
                      <input 
                        type="number"
                        step="any"
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        value={newPayment.amount || ''}
                        onChange={e => setNewPayment({...newPayment, amount: parseFloat(e.target.value)})}
                      />
                  </div>
                  <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Reference (Optional)</label>
                      <input 
                        type="text"
                        placeholder="e.g. Check #104 or Trans ID"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        value={newPayment.reference}
                        onChange={e => setNewPayment({...newPayment, reference: e.target.value})}
                      />
                  </div>
                  <button type="submit" disabled={isUploading} className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-2 rounded-lg">
                      {isUploading ? 'Saving...' : 'Record Payment'}
                  </button>
               </form>
           </div>
        </div>
      )}

      {/* MODAL: ADD EXPENSE */}
      {isExpenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800">Add Project Expense</h3>
              <button onClick={() => !isUploading && setIsExpenseModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveExpense} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                <input 
                  required
                  placeholder="e.g. 10 Gallons of Paint"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  value={newExpense.description}
                  onChange={e => setNewExpense({...newExpense, description: e.target.value})}
                  disabled={isUploading}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
                   <input 
                     type="date"
                     required
                     className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                     value={newExpense.date}
                     onChange={e => setNewExpense({...newExpense, date: e.target.value})}
                     disabled={isUploading}
                   />
                </div>
                <div>
                   <label className="block text-sm font-medium text-slate-700 mb-1">Amount</label>
                   <input 
                     type="number"
                     step="0.01"
                     required
                     className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                     value={newExpense.amount || ''}
                     onChange={e => setNewExpense({...newExpense, amount: parseFloat(e.target.value)})}
                     disabled={isUploading}
                   />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                <select 
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                  value={newExpense.category}
                  onChange={e => setNewExpense({...newExpense, category: e.target.value as ExpenseRecord['category']})}
                  disabled={isUploading}
                >
                  <option value="Materials">Materials</option>
                  <option value="Logistics">Logistics & Transport</option>
                  <option value="Subcontractor">Subcontractor Labor</option>
                  <option value="Overhead">Shop Overhead</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Attach Receipt (Optional)</label>
                <div className="flex items-center justify-center w-full">
                    <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-300 border-dashed rounded-lg cursor-pointer bg-slate-50 hover:bg-slate-100">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                            {receiptFile ? (
                                <div className="text-center">
                                    <FileText className="mx-auto text-amber-600 mb-2" />
                                    <p className="text-sm text-slate-700 truncate max-w-[200px]">{receiptFile.name}</p>
                                </div>
                            ) : (
                                <>
                                    <Upload className="w-8 h-8 mb-4 text-slate-400" />
                                    <p className="text-xs text-slate-500">Click to upload screenshot or PDF</p>
                                </>
                            )}
                        </div>
                        <input 
                          type="file" 
                          className="hidden" 
                          accept="image/*,application/pdf"
                          onChange={e => e.target.files && setReceiptFile(e.target.files[0])}
                          disabled={isUploading}
                        />
                    </label>
                </div>
              </div>

              {receiptFile && receiptFile.type.startsWith('image/') && (
                <button
                  type="button"
                  onClick={handleScanReceipt}
                  disabled={isScanningReceipt || isUploading}
                  className="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-medium py-2 rounded-lg transition-colors flex justify-center gap-2 items-center border border-indigo-200 mt-2"
                >
                  {isScanningReceipt ? <Loader2 size={16} className="animate-spin" /> : <BrainCircuit size={16} />}
                  {isScanningReceipt ? 'Scanning Receipt...' : 'Auto-fill with AI'}
                </button>
              )}

              <div className="pt-2">
                <button 
                  type="submit" 
                  disabled={isUploading}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition-colors flex justify-center gap-2 items-center"
                >
                  {isUploading && <Loader2 className="animate-spin" size={18} />}
                  {isUploading ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};