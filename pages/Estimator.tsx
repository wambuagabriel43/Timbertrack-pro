import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, FunctionDeclaration, Part } from '@google/genai';
import { Bot, Send, User, Upload, ArrowRight, Loader2, Sparkles, Receipt, HardHat, FileText, Package } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, addDoc } from 'firebase/firestore';
import { useCurrency } from '../contexts/CurrencyContext';
import { ProjectStatus, MaterialItem, LaborCostItem, ProjectDeliverable } from '../types';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
  isStreaming?: boolean;
}

interface DraftEstimate {
  projectName: string;
  clientName: string;
  description: string;
  materials: Partial<MaterialItem>[];
  labor: Partial<LaborCostItem>[];
  deliverables: Partial<ProjectDeliverable>[];
  overheadPercentage: number;
}

interface EstimatorProps {
  onNavigate: (view: string) => void;
}

export const Estimator: React.FC<EstimatorProps> = ({ onNavigate }) => {
  const { formatMoney } = useCurrency();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'init',
      role: 'assistant',
      content: "Hello! I'm your Professional Estimator AI. Describe the project, upload sketches, or give me dimensions, and I'll help you build out a comprehensive material list, labor estimation, and client quote in real-time."
    }
  ]);
  const [input, setInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  // The Live Draft
  const [draft, setDraft] = useState<DraftEstimate>({
    projectName: 'Untitled Project',
    clientName: 'New Client',
    description: '',
    materials: [],
    labor: [],
    deliverables: [],
    overheadPercentage: 20,
  });

  // Calculate totals
  const materialsTotal = draft.materials.reduce((sum, m) => sum + ((m.unitCost || 0) * (m.quantity || 1)), 0);
  const laborTotal = draft.labor.reduce((sum, l) => sum + (l.totalAgreedCost || 0), 0);
  const deliverablesTotal = draft.deliverables.reduce((sum, d) => sum + ((d.unitPrice || 0) * (d.quantity || 1)), 0);
  
  const primeCost = materialsTotal + laborTotal;
  const overhead = primeCost * (draft.overheadPercentage / 100);
  const estimatedCost = primeCost + overhead;
  const targetRevenue = deliverablesTotal;
  const estimatedProfit = targetRevenue - estimatedCost;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleImageAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAttachedImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeAttachment = () => {
    setAttachedImage(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Define Tools
  const updateProjectInfoTool: FunctionDeclaration = {
    name: 'updateProjectInfo',
    description: 'Update the core project details based on the discussion.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectName: { type: Type.STRING, description: 'A catchy, descriptive name for the project.' },
        clientName: { type: Type.STRING, description: 'The name of the client.' },
        description: { type: Type.STRING, description: 'A detailed scope or brief of the project.' },
        overheadPercentage: { type: Type.NUMBER, description: 'Estimated overhead margin (e.g. 20).' }
      },
      required: []
    }
  };

  const addMaterialTool: FunctionDeclaration = {
    name: 'addMaterial',
    description: 'Add a new material required for the project build.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Name of the material (e.g., MDF Board, Screws).' },
        category: { type: Type.STRING, description: 'Category: Timber, Sheet Goods, Hardware, or Finish', enum: ['Timber', 'Sheet Goods', 'Hardware', 'Finish'] },
        quantity: { type: Type.NUMBER, description: 'Total units required.' },
        unit: { type: Type.STRING, description: 'Unit of measurement (e.g., sheet, bf, ea, box).' },
        unitCost: { type: Type.NUMBER, description: 'Cost per unit in local currency.' }
      },
      required: ['name', 'category', 'quantity', 'unitCost']
    }
  };

  const addLaborTool: FunctionDeclaration = {
    name: 'addLabor',
    description: 'Add a labor or subcontractor cost estimate.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskDescription: { type: Type.STRING, description: 'Description of the labor task.' },
        contractorName: { type: Type.STRING, description: 'Name or role of the worker.' },
        totalAgreedCost: { type: Type.NUMBER, description: 'Estimated total cost for this labor.' }
      },
      required: ['taskDescription', 'totalAgreedCost']
    }
  };

  const addDeliverableTool: FunctionDeclaration = {
    name: 'addDeliverable',
    description: 'Add a deliverable item that the client will be billed for (the actual product/service sold).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Name of the deliverable item or furniture piece.' },
        quantity: { type: Type.NUMBER, description: 'Quantity being provided to client.' },
        unitPrice: { type: Type.NUMBER, description: 'The selling price per unit to the client.' }
      },
      required: ['name', 'quantity', 'unitPrice']
    }
  };

  const executeUpdateProjectInfo = (args: any) => {
    setDraft(prev => ({
      ...prev,
      projectName: args.projectName || prev.projectName,
      clientName: args.clientName || prev.clientName,
      description: args.description || prev.description,
      overheadPercentage: args.overheadPercentage !== undefined ? args.overheadPercentage : prev.overheadPercentage
    }));
    return { success: true, message: `Project info updated to ${args.projectName || 'Untitled'}` };
  };

  const executeAddMaterial = (args: any) => {
    const newItem: Partial<MaterialItem> = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      name: args.name,
      category: args.category as any || 'Hardware',
      quantity: args.quantity || 1,
      unit: args.unit || 'ea',
      unitCost: args.unitCost || 0,
      wasteFactor: 0
    };
    setDraft(prev => ({ ...prev, materials: [...prev.materials, newItem] }));
    return { success: true, message: `Added material: ${args.name}` };
  };

  const executeAddLabor = (args: any) => {
    const newItem: Partial<LaborCostItem> = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      taskDescription: args.taskDescription,
      contractorName: args.contractorName || 'Internal Staff',
      totalAgreedCost: args.totalAgreedCost || 0
    };
    setDraft(prev => ({ ...prev, labor: [...prev.labor, newItem] }));
    return { success: true, message: `Added labor estimate: ${args.taskDescription}` };
  };

  const executeAddDeliverable = (args: any) => {
    const newItem: Partial<ProjectDeliverable> = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
      name: args.name,
      quantity: args.quantity || 1,
      unitPrice: args.unitPrice || 0,
      totalPrice: (args.quantity || 1) * (args.unitPrice || 0),
      status: 'Pending'
    };
    setDraft(prev => ({ ...prev, deliverables: [...prev.deliverables, newItem] }));
    return { success: true, message: `Added deliverable: ${args.name}` };
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() && !attachedImage) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      imageUrl: previewUrl || undefined
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsTyping(true);
    
    // Save state for processing
    const currentText = input;
    const imageToProcess = attachedImage;
    const currentPreviewUrl = previewUrl;
    
    // Clear input
    removeAttachment();

    try {
      if (!process.env.GEMINI_API_KEY) throw new Error("Gemini API key is not configured.");
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const parts: Part[] = [{ text: currentText || "Please analyze this image for estimations." }];
      
      if (imageToProcess && currentPreviewUrl) {
         const base64Data = currentPreviewUrl.split(',')[1];
         parts.push({
             inlineData: { mimeType: imageToProcess.type, data: base64Data }
         });
      }

      // Context
      const systemInstruction = `You are a professional estimator and AI assistant for a workshop/fabrication business.
You help the user scope out a project, determine materials, labor, and final deliverables.
Currently the draft has:
Project Name: ${draft.projectName}
Client Name: ${draft.clientName}
Materials Cost: ${materialsTotal}
Labor Cost: ${laborTotal}
Deliverables (Target Revenue): ${deliverablesTotal}

Call tools 'updateProjectInfo', 'addMaterial', 'addLabor', and 'addDeliverable' strictly whenever the user mentions details that can be tabulated. Don't be afraid to make assumptions on standard costs if asked to estimate, but narrate what you assumed. Ensure you use function calls to update the right side of the screen automatically! ALWAYS be extremely helpful and proactive building the estimate.`;

      const chat = ai.chats.create({
          model: 'gemini-3.1-pro-preview', // The best model for function calling & visual reasoning
          config: {
              systemInstruction,
              tools: [{ functionDeclarations: [updateProjectInfoTool, addMaterialTool, addLaborTool, addDeliverableTool] }]
          }
      });

      // Send recent history (simplify context size)
      // For simplicity in this tool setup, we'll just send the immediate user prompt since chats.create() handles history if we keep the instance, but we aren't keeping the chat instance between sends in this simplified approach. We will just send the multi-part message.
      
      let response = await chat.sendMessage({ parts });
      
      let finalResponseText = '';
      let functionCallsCount = 0;

      // Handle function calls if any
      while (response.functionCalls && response.functionCalls.length > 0) {
          const call = response.functionCalls[0];
          console.log("LLM called function:", call.name, call.args);
          let result;
          
          if (call.name === 'updateProjectInfo') result = executeUpdateProjectInfo(call.args);
          else if (call.name === 'addMaterial') result = executeAddMaterial(call.args);
          else if (call.name === 'addLabor') result = executeAddLabor(call.args);
          else if (call.name === 'addDeliverable') result = executeAddDeliverable(call.args);
          else result = { error: "Unknown function" };
          
          functionCallsCount++;
          if (functionCallsCount > 10) break; // Infinite loop protection

          // Send back function result
          response = await chat.sendMessage([
             { functionResponse: { name: call.name, response: result } }
          ]);
      }

      finalResponseText = response.text || "I've updated the draft estimate.";

      const aiMessage: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: finalResponseText
      };
      
      setMessages(prev => [...prev, aiMessage]);

    } catch (error: any) {
      console.error("AI Error:", error);
      setMessages(prev => [...prev, {
        id: Date.now().toString(),
        role: 'assistant',
        content: `Sorry, there was an error processing your request: ${error.message}`
      }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleCreateProject = async () => {
    if (!draft.projectName || draft.projectName === 'Untitled Project') {
      alert("Please give the project a valid name.");
      return;
    }
    
    setIsSaving(true);
    try {
      // 1. Create Project
      const projectData = {
        name: draft.projectName,
        clientName: draft.clientName,
        status: ProjectStatus.ESTIMATING,
        startDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +30 days 
        agreedValue: targetRevenue,
        budget: estimatedCost,
        description: draft.description,
        thumbnail: 'https://images.unsplash.com/photo-1621252178220-410086ffb00c?auto=format&fit=crop&q=80',
        overheadPercentage: draft.overheadPercentage,
        createdAt: new Date().toISOString()
      };

      const docRef = await addDoc(collection(db, 'projects'), projectData);
      const newProjectId = docRef.id;

      // 2. Add Deliverables
      for (const d of draft.deliverables) {
        await addDoc(collection(db, 'project_deliverables'), {
          ...d,
          projectId: newProjectId,
          qtyCompleted: 0
        });
      }

      // 3. Add Materials (Drafts as allocated items in ledger)
      // A full implementation would distinguish drafted items vs purchased
      // We'll mark them as estimated materials if we had an "estimated" flag, but we'll just add to project_materials
      for (const m of draft.materials) {
        await addDoc(collection(db, 'project_materials'), {
          ...m,
          projectId: newProjectId,
          date: new Date().toISOString().split('T')[0]
        });
      }

      // 4. Add Labor Costs
      for (const l of draft.labor) {
        await addDoc(collection(db, 'project_labor_costs'), {
          ...l,
          projectId: newProjectId,
          payments: []
        });
      }

      alert("Project Estimate created successfully!");
      onNavigate(newProjectId);

    } catch (error) {
      console.error(error);
      alert("Failed to save project.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden bg-slate-50">
      
      {/* Header */}
      <header className="bg-white px-6 py-4 border-b border-slate-200 flex justify-between items-center z-10 shrink-0 shadow-sm">
        <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-100 text-indigo-600 rounded-xl flex items-center justify-center">
                <Sparkles size={20} />
            </div>
            <div>
                <h1 className="text-xl font-bold text-slate-800">Professional Estimator</h1>
                <p className="text-sm text-slate-500">AI-powered scope, materials, and cost estimation</p>
            </div>
        </div>
        <div className="flex items-center gap-3">
             <button 
                 onClick={handleCreateProject}
                 disabled={isSaving || targetRevenue === 0}
                 className="bg-slate-900 text-white px-5 py-2.5 rounded-lg flex items-center gap-2 hover:bg-slate-800 transition-colors disabled:opacity-50 font-medium"
             >
                 {isSaving ? <Loader2 className="animate-spin" size={18} /> : <FileText size={18} />}
                 Save as Real Project
             </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* Left Side: Chat Interface */}
        <div className="flex-1 flex flex-col bg-white border-r border-slate-200 relative w-full lg:w-1/2 min-w-[400px]">
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
            {messages.map(msg => (
                <div key={msg.id} className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'assistant' && (
                        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                            <Bot size={16} className="text-indigo-600" />
                        </div>
                    )}
                    
                    <div className={`flex flex-col max-w-[85%] ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                        {msg.imageUrl && (
                            <img src={msg.imageUrl} alt="Uploaded attachment" className="max-w-full rounded-xl mb-2 object-contain border border-slate-200 max-h-64 shadow-sm" />
                        )}
                        <div className={`p-4 rounded-2xl ${msg.role === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-slate-100 text-slate-800 rounded-tl-sm shadow-sm border border-slate-200'} whitespace-pre-wrap leading-relaxed text-[15px]`}>
                            {msg.content}
                        </div>
                    </div>
                </div>
            ))}
            
            {isTyping && (
                <div className="flex gap-4 justify-start">
                    <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                        <Bot size={16} className="text-indigo-600" />
                    </div>
                    <div className="p-4 rounded-2xl bg-slate-100 text-slate-500 rounded-tl-sm flex gap-2 w-20 justify-center">
                        <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{animationDelay: '0ms'}}></span>
                        <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{animationDelay: '150ms'}}></span>
                        <span className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{animationDelay: '300ms'}}></span>
                    </div>
                </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="p-4 bg-white border-t border-slate-100">
             {previewUrl && (
                 <div className="mb-3 flex items-center gap-3 p-3 bg-indigo-50/50 rounded-xl border border-indigo-100">
                     <img src={previewUrl} alt="Preview" className="w-12 h-12 rounded-lg object-cover" />
                     <div className="flex-1 text-sm font-medium text-indigo-900 truncate">
                         {attachedImage?.name}
                     </div>
                     <button onClick={removeAttachment} className="text-indigo-400 hover:text-indigo-600 p-1">
                         <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                     </button>
                 </div>
             )}
             
            <form onSubmit={handleSendMessage} className="flex gap-2">
                <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    ref={fileInputRef} 
                    onChange={handleImageAttach} 
                />
                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-3 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors bg-slate-50 border border-slate-200"
                >
                    <Upload size={20} />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  placeholder="Describe requirements, ask for standard pricing, or analyze an image..."
                  className="flex-1 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all placeholder:text-slate-400"
                  disabled={isTyping}
                />
                <button
                  type="submit"
                  disabled={isTyping || (!input.trim() && !attachedImage)}
                  className="px-4 py-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center transition-colors"
                >
                  <Send size={20} />
                </button>
            </form>
            <div className="text-center mt-2 text-xs text-slate-400 font-medium tracking-wide">
                AI Agent automatically builds the estimate on the right.
            </div>
          </div>
        </div>

        {/* Right Side: Live Estimate Planner */}
        <div className="flex-1 hidden lg:flex flex-col bg-slate-50 overflow-y-auto">
           <div className="p-8 max-w-4xl mx-auto w-full space-y-8">
              
              {/* Project Head */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                  <div className="flex justify-between items-start mb-6">
                      <div>
                          <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Project Name</div>
                          <h2 className="text-3xl font-black text-slate-800">{draft.projectName}</h2>
                      </div>
                      <div className="text-right">
                          <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Client</div>
                          <div className="text-xl font-medium text-slate-700">{draft.clientName}</div>
                      </div>
                  </div>
                  <div className="pt-4 border-t border-slate-100">
                      <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2">Scope / Description</div>
                      <p className="text-slate-600 whitespace-pre-wrap text-sm leading-relaxed">
                          {draft.description || "Drafting..."}
                      </p>
                  </div>
              </div>

              {/* Financial Summary */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center">
                       <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Est. Cost</span>
                       <span className="text-2xl font-bold text-red-500">{formatMoney(estimatedCost)}</span>
                       <span className="text-xs text-slate-400 mt-1">Prime Cost + {draft.overheadPercentage}% OH</span>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-center md:col-span-2 relative overflow-hidden group">
                       <div className="absolute inset-0 bg-green-500 opacity-0 group-hover:opacity-5 transition-opacity"></div>
                       <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Target Revenue (Total Price)</span>
                       <span className="text-3xl font-black text-green-600">{formatMoney(targetRevenue)}</span>
                  </div>
                  <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-sm flex flex-col justify-center relative overflow-hidden">
                       <div className="absolute top-0 right-0 p-4 opacity-10">
                           <Receipt size={64} />
                       </div>
                       <span className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">Est. Profit</span>
                       <span className={`text-2xl font-bold ${estimatedProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{formatMoney(estimatedProfit)}</span>
                       {targetRevenue > 0 && (
                          <span className="text-xs text-slate-400 mt-1 pb-1 border-b border-white/10 w-fit">
                             {((estimatedProfit / targetRevenue) * 100).toFixed(1)}% Margin
                          </span>
                       )}
                  </div>
              </div>

              {/* Scope Modules Grid */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                  
                  {/* Target Deliverables */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden xl:col-span-2">
                      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-green-50/30">
                          <div className="flex items-center gap-2 text-green-700">
                             <Package size={18} />
                             <h3 className="font-bold">Items to Produce (Deliverables)</h3>
                          </div>
                      </div>
                      <div className="p-0">
                          <table className="w-full text-left border-collapse">
                              <thead>
                                  <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider">
                                      <th className="p-4 font-medium">Item Name</th>
                                      <th className="p-4 font-medium text-right w-24">Qty</th>
                                      <th className="p-4 font-medium text-right">Unit Price</th>
                                      <th className="p-4 font-medium text-right bg-slate-50/50">Total</th>
                                  </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-sm">
                                  {draft.deliverables.map((item, i) => (
                                      <tr key={item.id || i} className="hover:bg-slate-50 transition-colors">
                                          <td className="p-4 font-medium text-slate-800">{item.name}</td>
                                          <td className="p-4 text-right text-slate-600">{item.quantity}</td>
                                          <td className="p-4 text-right text-slate-600">{formatMoney(item.unitPrice || 0)}</td>
                                          <td className="p-4 text-right font-bold text-green-600 bg-green-50/10">
                                              {formatMoney((item.quantity || 1) * (item.unitPrice || 0))}
                                          </td>
                                      </tr>
                                  ))}
                                  {draft.deliverables.length === 0 && (
                                      <tr><td colSpan={4} className="p-6 text-center text-slate-400">Waiting for deliverables...</td></tr>
                                  )}
                              </tbody>
                          </table>
                      </div>
                  </div>

                  {/* Materials List */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
                          <div className="flex items-center gap-2 text-amber-700">
                             <FileText size={18} />
                             <h3 className="font-bold">Required Materials</h3>
                          </div>
                          <span className="text-sm font-bold text-amber-700">{formatMoney(materialsTotal)}</span>
                      </div>
                      <div className="p-0">
                          <table className="w-full text-left border-collapse">
                              <tbody className="divide-y divide-slate-100 text-sm">
                                  {draft.materials.map((mat, i) => (
                                      <tr key={mat.id || i} className="hover:bg-slate-50">
                                          <td className="px-4 py-3">
                                              <div className="font-medium text-slate-800">{mat.name}</div>
                                              <div className="text-xs text-slate-400">{mat.category}</div>
                                          </td>
                                          <td className="px-4 py-3 text-right">
                                              {mat.quantity} <span className="text-slate-400">{mat.unit}</span>
                                          </td>
                                          <td className="px-4 py-3 text-right text-slate-600">
                                              {formatMoney(mat.unitCost || 0)}
                                          </td>
                                      </tr>
                                  ))}
                                  {draft.materials.length === 0 && (
                                      <tr><td colSpan={3} className="p-6 text-center text-slate-400">Waiting for materials...</td></tr>
                                  )}
                              </tbody>
                          </table>
                      </div>
                  </div>

                  {/* Labor Costs */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-blue-50/50">
                          <div className="flex items-center gap-2 text-blue-700">
                             <HardHat size={18} />
                             <h3 className="font-bold">Labor Budget</h3>
                          </div>
                          <span className="text-sm font-bold text-blue-700">{formatMoney(laborTotal)}</span>
                      </div>
                      <div className="p-0">
                          <table className="w-full text-left border-collapse text-sm">
                              <tbody className="divide-y divide-slate-100 text-sm">
                                  {draft.labor.map((lab, i) => (
                                      <tr key={lab.id || i} className="hover:bg-slate-50">
                                          <td className="px-4 py-3">
                                              <div className="font-medium text-slate-800">{lab.taskDescription}</div>
                                              <div className="text-xs text-slate-400">{lab.contractorName}</div>
                                          </td>
                                          <td className="px-4 py-3 text-right font-medium text-slate-600">
                                              {formatMoney(lab.totalAgreedCost || 0)}
                                          </td>
                                      </tr>
                                  ))}
                                  {draft.labor.length === 0 && (
                                      <tr><td colSpan={2} className="p-6 text-center text-slate-400">Waiting for labor tasks...</td></tr>
                                  )}
                              </tbody>
                          </table>
                      </div>
                  </div>

              </div>

           </div>
        </div>
      </div>
    </div>
  );
};
