import React, { useState, useRef, useEffect } from 'react';
import { User, Project } from '../types';
import { Bot, Send, Paperclip, Loader2, CreditCard, Box, Calculator, User as UserIcon, X, FileText, Upload, Trash2, Library, Eye } from 'lucide-react';
import { GoogleGenAI, FunctionDeclaration, Type } from "@google/genai";
import { db, storage } from '../firebase';
import { collection, getDocs, query, addDoc, onSnapshot, deleteDoc, doc, orderBy, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

interface AgentOfficeProps {
  user: User;
}

interface Message {
  id: string;
  sender: 'user' | 'agent';
  text: string;
  isThinking?: boolean;
  attachments?: { name: string, type: string }[];
}

interface AgentDocument {
    id: string;
    name: string;
    url: string;
    type: string;
    size: number;
    uploadedAt: string;
    summary?: string;
    processedContent?: string; // Extracted text/data to save tokens
}

const AGENTS = [
  { id: 'finance', name: 'Chief Financial Agent', role: 'Finance & Accounting', icon: CreditCard, color: 'bg-emerald-600', desc: 'Analyzes M-Pesa statements, tracks expenses, and generates CFO reports.' },
  { id: 'inventory', name: 'Stock Manager', role: 'Inventory Control', icon: Box, color: 'bg-blue-600', desc: 'Tracks stock levels, tools, and suggests reordering.' },
  { id: 'estimator', name: 'Quote Master', role: 'Estimation', icon: Calculator, color: 'bg-amber-600', desc: 'Helps calculate project costs and prepares client quotes.' },
];

export const AgentOffice: React.FC<AgentOfficeProps> = ({ user }) => {
  const [activeAgentId, setActiveAgentId] = useState('finance');
  const activeAgent = AGENTS.find(a => a.id === activeAgentId) || AGENTS[0];
  const [sidebarView, setSidebarView] = useState<'AGENTS' | 'DOCS'>('AGENTS');
  const [showMobileSidebar, setShowMobileSidebar] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    { 
      id: '1', 
      sender: 'agent', 
      text: `Hello ${user.name.split(' ')[0]}! I'm your ${activeAgent.name}. \n\nI can help you analyze financial documents or allocate transactions to specific projects. Upload a statement PDF to get started.` 
    }
  ]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Attachment State
  const [attachedFile, setAttachedFile] = useState<{file: File, base64: string} | null>(null);
  const [selectedLibraryDoc, setSelectedLibraryDoc] = useState<AgentDocument | null>(null);
  
  // Document Library State
  const [documents, setDocuments] = useState<AgentDocument[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [processingDocId, setProcessingDocId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Fetch Documents
  useEffect(() => {
      const q = query(collection(db, 'agent_documents'), orderBy('uploadedAt', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
          setDocuments(snapshot.docs.map(d => ({id: d.id, ...d.data()} as AgentDocument)));
      });
      return () => unsubscribe();
  }, []);
  
  // ... (Tools definitions remain the same) ...
  // --- TOOLS DEFINITIONS ---
  const findProjectTool: FunctionDeclaration = {
    name: 'findProject',
    description: 'Find a project ID by its name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameQuery: { type: Type.STRING, description: 'The name or partial name of the project to search for.' }
      },
      required: ['nameQuery']
    }
  };

  const addExpenseTool: FunctionDeclaration = {
    name: 'addExpense',
    description: 'Add an expense record to a specific project.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectId: { type: Type.STRING, description: 'The ID of the project.' },
        description: { type: Type.STRING, description: 'Description of the expense.' },
        amount: { type: Type.NUMBER, description: 'The cost amount.' },
        date: { type: Type.STRING, description: 'Date of transaction (YYYY-MM-DD).' },
        category: { type: Type.STRING, description: 'Category: Materials, Logistics, Subcontractor, Overhead, or Other.' }
      },
      required: ['projectId', 'description', 'amount', 'date', 'category']
    }
  };
  
  const addMaterialTool: FunctionDeclaration = {
    name: 'addMaterial',
    description: 'Add a material item to the costing sheet of a project.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        projectId: { type: Type.STRING, description: 'The ID of the project.' },
        name: { type: Type.STRING, description: 'Name of the material.' },
        quantity: { type: Type.NUMBER, description: 'Quantity purchased.' },
        unitCost: { type: Type.NUMBER, description: 'Cost per unit.' },
        unit: { type: Type.STRING, description: 'Unit (ea, ft, sheet, etc).' },
        category: { type: Type.STRING, description: 'Timber, Sheet Goods, Hardware, or Finish.' }
      },
      required: ['projectId', 'name', 'quantity', 'unitCost', 'unit', 'category']
    }
  };

  // --- TOOL EXECUTORS ---
  const executeFindProject = async (args: { nameQuery: string }) => {
      console.log("Executing findProject:", args);
      const q = query(collection(db, 'projects')); 
      const snapshot = await getDocs(q);
      const projects = snapshot.docs.map(d => ({id: d.id, ...d.data()})) as Project[];
      
      const matched = projects.filter((p: Project) => 
          p.name.toLowerCase().includes(args.nameQuery.toLowerCase())
      );
      
      if (matched.length === 0) return "No projects found matching that name.";
      return JSON.stringify(matched.map((p: Project) => ({ id: p.id, name: p.name, status: p.status })));
  };

  const executeAddExpense = async (args: { projectId: string; description: string; amount: number; date: string; category: string }) => {
      console.log("Executing addExpense:", args);
      try {
          await addDoc(collection(db, 'project_expenses'), {
              projectId: args.projectId,
              description: args.description,
              amount: Number(args.amount),
              date: args.date,
              category: args.category,
              enteredBy: 'Finance Agent'
          });
          return `Success: Added expense '${args.description}' of ${args.amount}.`;
      } catch (e) {
          return `Error adding expense: ${e}`;
      }
  };

  const executeAddMaterial = async (args: { projectId: string; name: string; quantity: number; unitCost: number; unit: string; category: string }) => {
      console.log("Executing addMaterial:", args);
      try {
          await addDoc(collection(db, 'project_materials'), {
              projectId: args.projectId,
              name: args.name,
              quantity: Number(args.quantity),
              unitCost: Number(args.unitCost),
              unit: args.unit,
              category: args.category,
              date: new Date().toISOString().split('T')[0],
              wasteFactor: 0,
              count: Number(args.quantity) 
          });
          return `Success: Added material '${args.name}'.`;
      } catch (e) {
          return `Error adding material: ${e}`;
      }
  };

  const executeListDocuments = async () => {
      console.log("Executing listDocuments");
      try {
          const q = query(collection(db, 'agent_documents'), orderBy('uploadedAt', 'desc'));
          const snapshot = await getDocs(q);
          const docs = snapshot.docs.map(d => {
              const data = d.data();
              return {
                  id: d.id,
                  name: data.name,
                  uploadedAt: data.uploadedAt?.toDate ? data.uploadedAt.toDate().toISOString() : data.uploadedAt,
                  type: data.type,
                  isProcessed: !!data.processedContent
              };
          });
          return JSON.stringify(docs);
      } catch (e) {
          return `Error listing documents: ${e}`;
      }
  };

  const executeReadDocument = async (args: { documentId?: string; name?: string }) => {
      console.log("Executing readDocument:", args);
      try {
          const q = query(collection(db, 'agent_documents'));
          const snapshot = await getDocs(q);
          const allDocs = snapshot.docs.map(d => ({id: d.id, ...d.data()})) as AgentDocument[];
          
          const doc = allDocs.find((d: AgentDocument) => d.id === args.documentId || d.name === args.name);
          
          if (!doc) return "Document not found.";
          
          // COST SAVING STRATEGY: Use processed content if available
          if (doc.processedContent) {
              return `[SYSTEM: Using pre-processed content to save tokens]\n\nDocument Content for '${doc.name}':\n\n${doc.processedContent}`;
          }
          
          return `Document found: ${doc.name}. It has NOT been processed yet. Ask the user to click the 'Process' (Brain) icon in the library to extract its content for you to read.`;
      } catch (e) {
          return `Error reading document: ${e}`;
      }
  };

  // --- DOCUMENT LIBRARY LOGIC ---
  const handleLibraryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          const file = e.target.files[0];
          setIsUploading(true);
          try {
              // 1. Upload to Firebase Storage
              const storageRef = ref(storage, `agent-documents/${user.id}/${Date.now()}_${file.name}`);
              const snapshot = await uploadBytes(storageRef, file);
              const url = await getDownloadURL(snapshot.ref);

              // 2. Save Metadata to Firestore
              await addDoc(collection(db, 'agent_documents'), {
                  name: file.name,
                  url: url,
                  type: file.type,
                  size: file.size,
                  uploadedAt: new Date().toISOString(),
                  userId: user.id
              });

              setSidebarView('DOCS');
          } catch (error) {
              console.error("Upload failed:", error);
              alert("Failed to upload document.");
          } finally {
              setIsUploading(false);
          }
      }
  };

  const handleProcessDocument = async (agentDoc: AgentDocument) => {
      if (processingDocId) return;
      setProcessingDocId(agentDoc.id);
      
      try {
          const apiKey = process.env.GEMINI_API_KEY;
//           if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

          // 1. Fetch File and convert to Base64
          const base64Data = await fetchDocumentAsBase64(agentDoc.url);
          
          // 2. Call Gemini
          const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });

          const result = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    inlineData: {
                      mimeType: agentDoc.type,
                      data: base64Data
                    }
                  },
                  { text: "Extract all key information from this document into a structured JSON format. Include fields like 'summary', 'dates', 'amounts', 'parties_involved', 'line_items', and 'reference_numbers'. Ensure the output is valid JSON." }
                ]
              }
            ],
            config: {
              responseMimeType: "application/json"
            }
          });

          const extractedJson = result.text;
          
          // 3. Save to Firestore
          await updateDoc(doc(db, 'agent_documents', agentDoc.id), {
              processedContent: extractedJson
          });
          
      } catch (error) {
          console.error("Processing failed:", error);
          alert("Failed to process document: " + (error instanceof Error ? error.message : String(error)));
      } finally {
          setProcessingDocId(null);
      }
  };

  const handleDeleteDocument = async (docId: string, fileUrl?: string) => {
      try {
          await deleteDoc(doc(db, 'agent_documents', docId));
          if (fileUrl) {
              const fileRef = ref(storage, fileUrl);
              await deleteObject(fileRef);
          }
      } catch (error) {
          console.error("Delete failed:", error);
      }
  };


  const fetchDocumentAsBase64 = async (url: string): Promise<string> => {
      // Use our proxy endpoint to bypass CORS issues with Firebase Storage
      const proxyUrl = `/api/proxy-file?url=${encodeURIComponent(url)}`;
      
      try {
          const response = await fetch(proxyUrl);
          if (!response.ok) throw new Error(`Proxy fetch failed: ${response.statusText}`);
          
          const blob = await response.blob();
          return new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => {
                  const result = reader.result as string;
                  // Remove header (e.g., "data:application/pdf;base64,")
                  resolve(result.split(',')[1]);
              };
              reader.onerror = reject;
              reader.readAsDataURL(blob);
          });
      } catch (error) {
          console.error("Error fetching document via proxy:", error);
          throw error;
      }
  };
  const chatSessionRef = useRef<any | null>(null);

  // Initialize Chat Session when Agent changes
  useEffect(() => {
      const initChat = async () => {
          const apiKey = process.env.GEMINI_API_KEY;
          if (!apiKey) return;

          const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
          
          // Define Tools
          const listDocumentsTool: FunctionDeclaration = {
              name: 'listDocuments',
              description: 'List all available documents in the user\'s library.',
              parameters: { type: Type.OBJECT, properties: {}, required: [] }
          };

          const readDocumentTool: FunctionDeclaration = {
              name: 'readDocument',
              description: 'Find details about a specific document.',
              parameters: {
                  type: Type.OBJECT,
                  properties: {
                      name: { type: Type.STRING, description: 'Name of the document' }
                  },
                  required: ['name']
              }
          };

          const tools = activeAgentId === 'finance' 
              ? [{ functionDeclarations: [findProjectTool, addExpenseTool, addMaterialTool, listDocumentsTool, readDocumentTool] }]
              : [{ functionDeclarations: [listDocumentsTool, readDocumentTool] }];

          const systemInstruction = `You are the ${activeAgent.name} for a woodworking business. 
          Your goal is to assist the user with ${activeAgent.role}.
          
          MEMORY & CONTEXT:
          - You have access to a persistent chat history. Remember previous files and instructions.
          - If the user asks about a file uploaded earlier, refer to your context.
          - If the user asks about "files in the library", use 'listDocuments' to see what is available.
          
          DOCUMENT ANALYSIS:
          - If a document is attached, analyze it thoroughly (M-Pesa statements, invoices, drawings).
          - Extract dates, amounts, descriptions, and reference codes.
          
          ACTIONS:
          - To "populate" or "add" transactions:
            1. Search for project ('findProject').
            2. Iterate transactions.
            3. Call 'addExpense' or 'addMaterial'.
          
          Always confirm actions. Format reports with Markdown.`;

          chatSessionRef.current = ai.chats.create({
              model: 'gemini-3-flash-preview',
              config: {
                  tools,
                  systemInstruction
              }
          });
          
          // Reset UI messages when agent changes (optional, but cleaner for this demo)
          setMessages([{ 
              id: Date.now().toString(), 
              sender: 'agent', 
              text: `Hello! I'm your ${activeAgent.name}. I'm ready to help.` 
          }]);
      };

      initChat();
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAgentId]);

  // --- CHAT LOGIC ---
  const handleSendMessage = async () => {
    if ((!input.trim() && !attachedFile && !selectedLibraryDoc) || isProcessing) return;

    // 1. Add User Message to UI
    const userMsg: Message = {
        id: Date.now().toString(),
        sender: 'user',
        text: input,
        attachments: attachedFile 
            ? [{name: attachedFile.file.name, type: attachedFile.file.type}] 
            : selectedLibraryDoc 
                ? [{name: selectedLibraryDoc.name, type: selectedLibraryDoc.type}]
                : undefined
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsProcessing(true);

    // 2. Add "Thinking" Message
    const thinkingMsgId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, { id: thinkingMsgId, sender: 'agent', text: '', isThinking: true }]);

    try {
        if (!chatSessionRef.current) throw new Error("Chat session not initialized");

        // 3. Prepare Message Parts
        const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [{ text: input }];
        
        // Handle Attachments
        if (attachedFile) {
            const mimeType = attachedFile.file.type;
            const base64Data = attachedFile.base64.split(',')[1];
            parts.push({
                inlineData: {
                    mimeType: mimeType,
                    data: base64Data
                }
            });
        } else if (selectedLibraryDoc) {
            try {
                const base64Data = await fetchDocumentAsBase64(selectedLibraryDoc.url);
                parts.push({
                    inlineData: {
                        mimeType: selectedLibraryDoc.type,
                        data: base64Data
                    }
                });
            } catch (e) {
                console.error("Failed to fetch library doc:", e);
                parts.push({ text: "[System: Failed to load selected document content]" });
            }
        }

        // 4. Send to Chat Session (Streaming)
        let result = await chatSessionRef.current.sendMessageStream({
            message: { role: 'user', parts }
        });

        // 5. Handle Tool Calls Loop
        let turnCount = 0;
        let finalResponseText = "";
        
        while (turnCount < 10) {
            const toolCalls: { name: string; args: Record<string, unknown> }[] = [];
            
            // Stream Text Chunks
            for await (const chunk of result) {
                const chunkText = chunk.text;
                if (chunkText) {
                    finalResponseText += chunkText;
                    setMessages(prev => prev.map(m => m.id === thinkingMsgId ? { ...m, text: finalResponseText } : m));
                }
                if (chunk.functionCalls) {
                    toolCalls.push(...chunk.functionCalls);
                }
            }
            
            if (!toolCalls || toolCalls.length === 0) {
                break;
            }

            // Execute Tools
            const toolResponses = [];
            for (const fc of toolCalls) {
                // Update UI to show tool execution
                setMessages(prev => prev.map(m => m.id === thinkingMsgId ? { ...m, isThinking: true, text: finalResponseText + `\n\n_[Running tool: ${fc.name}]_` } : m));
                
                let toolResult = "";
                if (fc.name === 'findProject') {
                    toolResult = await executeFindProject(fc.args as { nameQuery: string });
                } else if (fc.name === 'addExpense') {
                    toolResult = await executeAddExpense(fc.args as { projectId: string; description: string; amount: number; date: string; category: string });
                } else if (fc.name === 'addMaterial') {
                    toolResult = await executeAddMaterial(fc.args as { projectId: string; name: string; quantity: number; unitCost: number; unit: string; category: string });
                } else if (fc.name === 'listDocuments') {
                    toolResult = await executeListDocuments();
                } else if (fc.name === 'readDocument') {
                    toolResult = await executeReadDocument(fc.args as { documentId?: string; name?: string });
                } else {
                    toolResult = "Unknown tool.";
                }

                toolResponses.push({
                    functionResponse: {
                        name: fc.name,
                        response: { result: toolResult }
                    }
                });
            }

            // Send tool outputs back to chat session
            result = await chatSessionRef.current.sendMessageStream({
                message: { role: 'function', parts: toolResponses }
            });
            
            turnCount++;
        }

        // 6. Final UI Update
        setMessages(prev => prev.map(m => m.id === thinkingMsgId ? { ...m, text: finalResponseText, isThinking: false } : m));

    } catch (error) {
        console.error("Agent Error:", error);
        setMessages(prev => prev.map(m => m.id === thinkingMsgId ? { ...m, isThinking: false, text: m.text + "\n\n[Error: Request failed. Please try again.]" } : m));
    } finally {
        setIsProcessing(false);
        setAttachedFile(null);
        setSelectedLibraryDoc(null);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          const file = e.target.files[0];
          const reader = new FileReader();
          reader.onload = (evt) => {
              if (evt.target?.result) {
                  setAttachedFile({
                      file,
                      base64: evt.target.result as string
                  });
                  setSelectedLibraryDoc(null); // Deselect library doc if local file chosen
              }
          };
          reader.readAsDataURL(file);
      }
  };

  return (
    <div className="flex h-[calc(100vh-120px)] lg:h-[calc(100vh-100px)] gap-6 relative">
      {/* Sidebar - Desktop: fixed, Mobile: Overlay/Drawer */}
      <div className={`
        fixed inset-0 z-40 lg:relative lg:inset-auto lg:z-0 lg:flex
        ${showMobileSidebar ? 'flex' : 'hidden'} 
        lg:w-72 flex flex-col gap-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden
      `}>
        {/* Mobile Close Button */}
        <button 
            onClick={() => setShowMobileSidebar(false)}
            className="lg:hidden absolute top-2 right-2 p-2 bg-slate-100 rounded-full text-slate-500"
        >
            <X size={20} />
        </button>

        {/* Sidebar Tabs */}
        <div className="flex border-b border-slate-100">
            <button 
                onClick={() => setSidebarView('AGENTS')}
                className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 ${sidebarView === 'AGENTS' ? 'text-slate-800 border-b-2 border-slate-800' : 'text-slate-400 hover:text-slate-600'}`}
            >
                <Bot size={16} /> Agents
            </button>
            <button 
                onClick={() => setSidebarView('DOCS')}
                className={`flex-1 py-3 text-sm font-bold flex items-center justify-center gap-2 ${sidebarView === 'DOCS' ? 'text-slate-800 border-b-2 border-slate-800' : 'text-slate-400 hover:text-slate-600'}`}
            >
                <Library size={16} /> Library
            </button>
        </div>

        {/* Agents List */}
        {sidebarView === 'AGENTS' && (
            <div className="flex-1 p-4 flex flex-col gap-2 overflow-y-auto">
                {AGENTS.map(agent => (
                    <button
                        key={agent.id}
                        onClick={() => setActiveAgentId(agent.id)}
                        className={`text-left p-3 rounded-xl border transition-all flex items-start gap-3 ${
                            activeAgentId === agent.id 
                                ? 'bg-slate-800 text-white border-slate-800 shadow-md' 
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                        <div className={`p-2 rounded-lg ${activeAgentId === agent.id ? 'bg-white/10' : 'bg-slate-100'}`}>
                            <agent.icon size={20} />
                        </div>
                        <div>
                            <div className="font-bold text-sm">{agent.name}</div>
                            <div className={`text-[10px] ${activeAgentId === agent.id ? 'text-slate-300' : 'text-slate-400'}`}>{agent.role}</div>
                        </div>
                    </button>
                ))}
                
                <div className="mt-auto bg-amber-50 p-4 rounded-xl border border-amber-100 text-sm">
                    <h4 className="font-bold text-amber-900 mb-1 flex items-center gap-2">
                        <Bot size={16} /> Capabilities
                    </h4>
                    <p className="text-amber-800 text-xs leading-relaxed">
                        {activeAgent.desc}
                    </p>
                </div>
            </div>
        )}

        {/* Document Library */}
        {sidebarView === 'DOCS' && (
            <div className="flex-1 p-4 flex flex-col overflow-hidden">
                <div className="mb-4">
                    <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-slate-300 border-dashed rounded-xl cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                            {isUploading ? (
                                <Loader2 className="animate-spin text-slate-400" />
                            ) : (
                                <>
                                    <Upload className="w-6 h-6 text-slate-400 mb-2" />
                                    <p className="text-xs text-slate-500 font-bold">Upload PDF / Image</p>
                                    <p className="text-[10px] text-slate-400">Up to 50 pages supported</p>
                                </>
                            )}
                        </div>
                        <input type="file" className="hidden" accept=".pdf,.png,.jpg,.jpeg" onChange={handleLibraryUpload} disabled={isUploading} />
                    </label>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                    {documents.length === 0 && (
                        <div className="text-center text-slate-400 text-xs py-4">No documents yet.</div>
                    )}
                    {documents.map(doc => (
                        <div key={doc.id} className="group p-3 bg-white border border-slate-200 rounded-xl hover:shadow-sm transition-all">
                            <div className="flex items-start justify-between mb-2">
                                <div className="flex items-center gap-2 overflow-hidden">
                                    <div className="p-1.5 bg-blue-50 text-blue-600 rounded-lg">
                                        <FileText size={16} />
                                    </div>
                                    <div className="truncate">
                                        <div className="font-bold text-xs text-slate-700 truncate max-w-[120px]" title={doc.name}>{doc.name}</div>
                                        <div className="text-[10px] text-slate-400">{(doc.size / 1024).toFixed(1)} KB • {new Date(doc.uploadedAt).toLocaleDateString()}</div>
                                    </div>
                                </div>
                                <button onClick={() => handleDeleteDocument(doc.id, doc.url)} className="text-slate-300 hover:text-red-500">
                                    <Trash2 size={14} />
                                </button>
                            </div>
                            
                            <div className="flex gap-2">
                                <button 
                                    onClick={() => {
                                        setSelectedLibraryDoc(doc);
                                        setAttachedFile(null);
                                    }}
                                    className={`flex-1 text-xs py-1.5 rounded-lg font-medium transition-colors ${selectedLibraryDoc?.id === doc.id ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                                >
                                    {selectedLibraryDoc?.id === doc.id ? 'Selected' : 'Attach'}
                                </button>
                                
                                <button 
                                    onClick={() => handleProcessDocument(doc)}
                                    disabled={!!doc.processedContent || processingDocId === doc.id}
                                    className={`p-1.5 rounded-lg transition-colors ${
                                        doc.processedContent 
                                            ? 'bg-green-100 text-green-600 cursor-default' 
                                            : processingDocId === doc.id
                                                ? 'bg-amber-100 text-amber-600'
                                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                    title={doc.processedContent ? "Processed" : "Process with AI (Extract Text)"}
                                >
                                    {processingDocId === doc.id ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}
                                </button>

                                <a href={doc.url} target="_blank" rel="noreferrer" className="p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200">
                                    <Eye size={14} />
                                </a>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        )}
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden w-full">
        
        {/* Chat Header */}
        <div className={`p-4 border-b border-slate-100 flex items-center justify-between ${activeAgent.color} bg-opacity-10`}>
             <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white ${activeAgent.color}`}>
                    <Bot size={20} />
                </div>
                <div>
                    <h3 className="font-bold text-slate-800">{activeAgent.name}</h3>
                    <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
                        <span className="text-xs text-slate-500">Online • AI Powered</span>
                    </div>
                </div>
             </div>

             <button 
                onClick={() => setShowMobileSidebar(true)}
                className="lg:hidden p-2 bg-white rounded-xl border border-slate-200 text-slate-600 shadow-sm"
             >
                <Library size={20} />
             </button>
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6 bg-slate-50">
            {messages.map(msg => (
                <div key={msg.id} className={`flex gap-3 lg:gap-4 ${msg.sender === 'user' ? 'flex-row-reverse' : ''}`}>
                    <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center ${msg.sender === 'user' ? 'bg-slate-200' : activeAgent.color + ' text-white'}`}>
                        {msg.sender === 'user' ? <UserIcon size={16} /> : <Bot size={16} />}
                    </div>
                    
                    <div className={`max-w-[90%] lg:max-w-[80%] space-y-2`}>
                        <div className={`p-4 rounded-2xl text-sm shadow-sm whitespace-pre-wrap ${
                            msg.sender === 'user' 
                                ? 'bg-white text-slate-800 rounded-tr-none' 
                                : `${activeAgent.color} text-white rounded-tl-none`
                        }`}>
                            {msg.text}
                            {msg.isThinking && (
                                <div className={`flex items-center gap-2 ${msg.text ? 'mt-3 pt-2 border-t border-white/20' : ''}`}>
                                    <Loader2 size={14} className="animate-spin" />
                                    <span className="text-xs opacity-80">
                                        {msg.text ? 'Processing next step...' : 'Thinking...'}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Attachments Display */}
                        {msg.attachments && msg.attachments.map((att, idx) => (
                            <div key={idx} className="flex items-center gap-2 bg-white border border-slate-200 p-2 rounded-lg text-xs text-slate-600 w-fit ml-auto">
                                <FileText size={14} /> {att.name}
                            </div>
                        ))}
                    </div>
                </div>
            ))}
            <div ref={messagesEndRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 bg-white border-t border-slate-100">
            {/* Active Attachment Indicator */}
            {(attachedFile || selectedLibraryDoc) && (
                <div className="flex items-center gap-2 mb-2 bg-slate-100 w-fit px-3 py-1.5 rounded-full text-xs text-slate-600">
                    <Paperclip size={12} />
                    <span className="max-w-[200px] truncate">
                        {attachedFile ? attachedFile.file.name : selectedLibraryDoc?.name}
                    </span>
                    <button 
                        onClick={() => { setAttachedFile(null); setSelectedLibraryDoc(null); }} 
                        className="hover:text-red-500"
                    >
                        <X size={12}/>
                    </button>
                </div>
            )}

            <div className="flex items-end gap-2">
                <label className="p-3 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-xl cursor-pointer transition-colors" title="Upload local file">
                    <Paperclip size={20} />
                    <input type="file" className="hidden" accept=".pdf,.csv,.png,.jpg,.jpeg" onChange={handleFileSelect} />
                </label>
                
                <button 
                    onClick={() => setSidebarView('DOCS')}
                    className={`p-3 rounded-xl transition-colors ${selectedLibraryDoc ? 'text-blue-600 bg-blue-50' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
                    title="Select from Library"
                >
                    <Library size={20} />
                </button>

                <textarea 
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                        }
                    }}
                    placeholder={`Ask ${activeAgent.name} something...`}
                    className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 resize-none max-h-32"
                    rows={1}
                />
                
                <button 
                    onClick={handleSendMessage}
                    disabled={(!input.trim() && !attachedFile && !selectedLibraryDoc) || isProcessing}
                    className="p-3 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl shadow-sm transition-all hover:scale-105 active:scale-95"
                >
                    <Send size={20} />
                </button>
            </div>
            <div className="text-center mt-2">
                 <span className="text-[10px] text-slate-400">
                    Agents can access project data and perform actions. Review changes in relevant tabs.
                 </span>
            </div>
        </div>
      </div>
    </div>
  );
};