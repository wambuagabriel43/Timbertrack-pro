import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { Upload, FileText, Image as ImageIcon, Ruler, Loader2, BookOpen, Trash2, CheckCircle, Save, Download, MessageSquare, Sparkles, Globe, ExternalLink, Plus } from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, addDoc, query, onSnapshot, deleteDoc, doc, orderBy, where, getDocs, Timestamp, getDoc, setDoc, increment } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

// Configure PDF.js worker
// Use unpkg to ensure the worker version matches the installed package version
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface FurniturePlansProps {
  user: User;
}

interface TrainingDoc {
  id: string;
  name: string;
  url: string;
  extractedText: string;
  uploadedAt: string;
}

interface DiscoveredPlan {
  id: string;
  title: string;
  url: string;
  description: string;
  difficulty: string;
  source: string;
  imageUrl?: string;
  discoveredAt: { toDate: () => Date } | null;
  status: string;
  type?: 'scraped' | 'self_generated';
  generatedPlanData?: GeneratedPlan;
}

interface GeneratedPlan {
  title: string;
  description: string;
  dimensions: {
    width: string;
    depth: string;
    height: string;
  };
  materials: { item: string; quantity: string; notes?: string }[];
  cutList: { part: string; quantity: number; dimensions: string; material: string }[];
  steps: { step: number; instruction: string }[];
}

export const FurniturePlans: React.FC<FurniturePlansProps> = () => {
  const [activeTab, setActiveTab] = useState<'CREATE' | 'TRAIN' | 'DISCOVER'>('CREATE');
  const [discoverSubTab, setDiscoverSubTab] = useState<'scraped' | 'self'>('self');
  
  // --- TRAINING STATE ---
  const [trainingDocs, setTrainingDocs] = useState<TrainingDoc[]>([]);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  
  // --- DISCOVERY STATE ---
  const [discoveredPlans, setDiscoveredPlans] = useState<DiscoveredPlan[]>([]);
  const [isScraping, setIsScraping] = useState(false);
  
  // --- KNOWLEDGE CHECK STATE ---
  const [testQuery, setTestQuery] = useState('');
  const [testResult, setTestResult] = useState('');
  const [isTesting, setIsTesting] = useState(false);

  // --- GENERATION STATE ---
  const [refImages, setRefImages] = useState<File[]>([]);
  const [dimensions, setDimensions] = useState({ width: '', depth: '', height: '', notes: '' });
  const [preferredUnit, setPreferredUnit] = useState<'inches' | 'mm' | 'cm' | 'm'>('inches');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<GeneratedPlan | null>(null);
  const planRef = React.useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isEditingMode, setIsEditingMode] = useState(false);
  
  // --- CHAT STATE ---
  const [chatMessages, setChatMessages] = useState<{role: 'user'|'model', text: string}[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isChatting, setIsChatting] = useState(false);

  // Fetch Training Docs
  useEffect(() => {
    const q = query(collection(db, 'knowledge_base'), orderBy('uploadedAt', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const docs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as TrainingDoc[];
      setTrainingDocs(docs);
    });
    return () => unsub();
  }, []);

  // Fetch Discovered Plans
  useEffect(() => {
    const q = query(collection(db, 'discovered_plans'), orderBy('discoveredAt', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const plans = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as DiscoveredPlan[];
      setDiscoveredPlans(plans);
    });
    return () => unsub();
  }, []);

  // Automatic Daily Scrape Check
  useEffect(() => {
    const checkAndScrape = async () => {
      try {
        const docRef = doc(db, "system_status", "plan_scraper");
        const snap = await getDoc(docRef);
        
        let shouldRun = true;
        if (snap.exists()) {
          const lastRun = snap.data().lastRun.toDate();
          const hoursSince = (new Date().getTime() - lastRun.getTime()) / (1000 * 60 * 60);
          if (hoursSince < 24) shouldRun = false;
        }

        if (shouldRun) {
          console.log("Automated daily scrape triggered...");
          handleTriggerScrape(true); // true means silent/background
        }
      } catch (error) {
        console.error("Auto-scrape check failed:", error);
      }
    };

    checkAndScrape();
  }, []);

  // --- HANDLERS: TRAINING ---
  const handleUploadTrainingDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    // Check type or extension
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
        alert("Please upload PDF documents only.");
        return;
    }

    setIsUploadingDoc(true);
    try {
        // 1. Extract Text from PDF
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument(arrayBuffer);
        const pdf = await loadingTask.promise;
        let fullText = '';
        
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                .map((item: any) => item.str || '')
                .join(' ');
            fullText += pageText + '\n';
        }

        // 2. Upload File
        const storageRef = ref(storage, `knowledge_base/${new Date().getTime()}_${file.name}`);
        await uploadBytesResumable(storageRef, file);
        const url = await getDownloadURL(storageRef);

        // 3. Save to Firestore
        await addDoc(collection(db, 'knowledge_base'), {
            name: file.name,
            url: url,
            extractedText: fullText,
            uploadedAt: new Date().toISOString()
        });

        alert("Document added to Knowledge Base!");
    } catch (error) {
        console.error("Training upload error:", error);
        alert("Failed to process document.");
    } finally {
        setIsUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
      await deleteDoc(doc(db, 'knowledge_base', id));
  };

  const handleTestKnowledge = async () => {
    if (!testQuery) return;
    setIsTesting(true);
    try {
        // Use a larger slice for testing context since we aren't sending an image
        const context = trainingDocs.map(d => `Document: ${d.name}\nContent: ${d.extractedText.slice(0, 5000)}`).join('\n\n');
        
        const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
        
        const prompt = `
            You are an expert assistant with access to a knowledge base of furniture plans.
            Answer the user's question based STRICTLY on the provided documents.
            If the answer is not in the documents, state that clearly.
            
            Knowledge Base:
            ${context}
            
            User Question: ${testQuery}
        `;
        
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: [{ parts: [{ text: prompt }] }]
        });
        
        setTestResult(response.text || "No response generated.");
    } catch (error) {
        console.error("Test failed:", error);
        setTestResult("Error: Failed to get response.");
    } finally {
        setIsTesting(false);
    }
  };

  // --- HANDLERS: GENERATION ---
  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (files && files.length > 0) {
          setRefImages(prev => [...prev, ...Array.from(files)]);
      }
  };

  const handleGeneratePlan = async () => {
      if (refImages.length === 0 || !dimensions.width) {
          alert("Please upload at least one image and provide at least the width dimension.");
          return;
      }

      setIsGenerating(true);
      try {
          // 1. Convert Images to Base64 parts
          const parts: any[] = [];
          
          for (const image of refImages) {
              const reader = new FileReader();
              reader.readAsDataURL(image);
              const base64Image = await new Promise<string>((resolve) => {
                  reader.onloadend = () => resolve(reader.result?.toString().split(',')[1] || '');
              });
              parts.push({ inlineData: { mimeType: image.type, data: base64Image } });
          }

          // 2. Prepare Context from Training Data (Limit to avoid token limits)
          // We'll take the first 2-3 docs or summarize them. For now, let's take snippets.
          const context = trainingDocs.map(d => `Example Plan Style (${d.name}):\n${d.extractedText.slice(0, 1000)}...`).join('\n\n');

          // 3. Call Gemini
          const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
          
          const prompt = `
            You are an expert furniture designer and woodworker. 
            Create a detailed build plan for the furniture piece in the provided image(s). Note that there may be multiple reference images.
            
            User Dimensions:
            Width: ${dimensions.width}
            Depth: ${dimensions.depth}
            Height: ${dimensions.height}
            Notes: ${dimensions.notes}

            CRITICAL: ALL DIMENSIONS (both overall dimensions and individual cut list dimensions) MUST be generated using the following unit: ${preferredUnit}. Do not use other units unless explicitly requested in the notes.

            Reference Knowledge Base (Learn from these examples):
            ${context}

            CRITICAL LEARNING INSTRUCTION:
            Analyze the Reference Knowledge Base examples above. Identify the common sizes of wood panels, lumber dimensions, and joinery methods typically used for this type of furniture. Apply those exact standards and proportions to the cut list and materials for this new plan.

            Output a STRICT JSON object with this structure:
            {
                "title": "Name of the piece",
                "description": "Brief description of style and construction method",
                "dimensions": { "width": "...", "depth": "...", "height": "..." },
                "materials": [ { "item": "e.g. 4/4 Walnut Board", "quantity": "10 bdft", "notes": "..." } ],
                "cutList": [ { "part": "Legs", "quantity": 4, "dimensions": "1.5 x 1.5 x 30", "material": "Walnut" } ],
                "steps": [ { "step": 1, "instruction": "..." } ]
            }
            Do not include markdown formatting. Just the JSON.
          `;
          
          parts.unshift({ text: prompt });

          const response = await ai.models.generateContent({
              model: 'gemini-3-flash-preview',
              contents: [{
                  role: 'user',
                  parts: parts
              }]
          });

          const text = response.text || '';
          console.log("AI Plan Response:", text);

          // Clean and Parse JSON
          const jsonStr = text.replace(/```json/g, '').replace(/```/g, '').trim();
          const plan = JSON.parse(jsonStr);
          setGeneratedPlan(plan);

      } catch (error) {
          console.error("Plan generation error:", error);
          alert("Failed to generate plan. Please try again.");
      } finally {
          setIsGenerating(false);
      }
  };

  const handleSavePlan = async () => {
      if (!generatedPlan) return;
      try {
          let downloadUrl = '';
          if (refImages.length > 0) {
              const storageRef = ref(storage, `discovered_plans/${new Date().getTime()}_${refImages[0].name || 'image'}`);
              await uploadBytesResumable(storageRef, refImages[0]);
              downloadUrl = await getDownloadURL(storageRef);
          }

          await addDoc(collection(db, 'discovered_plans'), {
              title: generatedPlan.title,
              url: '',
              description: generatedPlan.description,
              difficulty: 'Custom',
              source: 'Self Generated',
              imageUrl: downloadUrl,
              discoveredAt: new Date(),
              status: 'saved',
              type: 'self_generated',
              generatedPlanData: generatedPlan
          });
          alert("Plan saved to your Self Plans in the Discover tab!");
      } catch (error) {
          console.error("Error saving plan:", error);
          alert("Failed to save plan.");
      }
  };

  const handleConvertSelfPlanToProject = async (plan: DiscoveredPlan) => {
    if (!plan.generatedPlanData) return;
    try {
        await addDoc(collection(db, 'projects'), {
            name: plan.title,
            clientName: 'Internal / Spec',
            status: 'Estimating',
            startDate: new Date().toISOString().split('T')[0],
            dueDate: new Date(new Date().getTime() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            agreedValue: 0,
            budget: 0,
            description: `${plan.description}\n\nMATERIALS:\n${plan.generatedPlanData.materials.map(m => `- ${m.quantity} ${m.item}`).join('\n')}`,
            notes: JSON.stringify(plan.generatedPlanData),
            thumbnail: plan.imageUrl || ''
        });
        alert("Plan converted to an Active Project!");
    } catch (error) {
        console.error("Error converting plan:", error);
        alert("Failed to convert plan.");
    }
  };

  const handleDownloadPdf = async () => {
      if (!planRef.current || !generatedPlan) return;
      setIsGeneratingPdf(true);
      try {
          const canvas = await html2canvas(planRef.current, {
              scale: 2,
              useCORS: true,
              logging: false,
          });
          
          const imgData = canvas.toDataURL('image/png');
          
          // Use natural dimensions of the canvas for the PDF page size
          // to prevent cutting into multiple pages arbitrarily.
          const pdf = new jsPDF({
              orientation: canvas.width > canvas.height ? 'l' : 'p',
              unit: 'px',
              format: [canvas.width, canvas.height]
          });
          
          pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
          pdf.save(`${generatedPlan.title.replace(/\s+/g, '_')}_Plan.pdf`);
      } catch (error) {
          console.error("PDF generation failed", error);
          alert("Failed to generate PDF");
      } finally {
          setIsGeneratingPdf(false);
      }
  };

  const handleTriggerScrape = async (silent = false) => {
    if (!silent) setIsScraping(true);
    try {
      const apiKey = process.env.GEMINI_API_KEY;
//       if (!apiKey) throw new Error("Missing GEMINI_API_KEY");

      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: "You MUST use the googleSearch tool to find 5 REAL, currently active web pages containing free kids furniture build plans (like cribs, bunk beds, toy boxes). Do NOT hallucinate or make up URLs. Every 'url' MUST be a real link found in your search results. Every 'imageUrl' MUST be a real image URL from that page. If you cannot find a real image, do not include the plan. Return them as a STRICT JSON array of objects with 'title', 'url', 'description', 'difficulty', 'source', and 'imageUrl'. Do not include markdown formatting.",
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json"
        }
      });

      // Track token usage
      const tokens = response.usageMetadata?.totalTokenCount || 0;
      if (tokens > 0) {
        await setDoc(doc(db, "system_status", "usage_metrics"), {
          totalTokensUsed: increment(tokens)
        }, { merge: true });
      }

      const plans = JSON.parse(response.text || "[]");
      let validCount = 0;
      
      for (const plan of plans) {
        // Check if already exists by URL
        const q = query(collection(db, "discovered_plans"), where("url", "==", plan.url));
        const existing = await getDocs(q);
        
        if (existing.empty) {
          try {
            // Validate URL before adding
            const valRes = await fetch('/api/validate-url', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: plan.url })
            });
            const valData = await valRes.json();
            
            if (valData.valid) {
              await addDoc(collection(db, "discovered_plans"), {
                ...plan,
                imageUrl: valData.imageUrl || plan.imageUrl || '',
                discoveredAt: Timestamp.now(),
                status: 'new'
              });
              validCount++;
            } else {
              console.log("Skipping invalid URL (404/Error):", plan.url);
            }
          } catch (error) {
             console.error("Validation check failed, skipping:", plan.url, error);
          }
        }
      }

      // Update last run status
      await setDoc(doc(db, "system_status", "plan_scraper"), {
        type: 'plan_scraper',
        lastRun: Timestamp.now(),
        plansFound: validCount
      });

      if (!silent) alert("AI Scraper finished! New plans discovered.");
    } catch (error) {
      console.error("Scrape error:", error);
      if (!silent) alert("Failed to start scraper: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      if (!silent) setIsScraping(false);
    }
  };

  const handleImportDiscovered = async (plan: DiscoveredPlan) => {
    try {
      await addDoc(collection(db, 'knowledge_base'), {
        name: plan.title,
        url: plan.url,
        extractedText: `Source: ${plan.source}\nDescription: ${plan.description}\nDifficulty: ${plan.difficulty}`,
        uploadedAt: new Date().toISOString(),
        isImported: true
      });
      alert("Plan imported to Knowledge Base!");
    } catch (error) {
      console.error("Import error:", error);
      alert("Failed to import plan.");
    }
  };

  const handleSendChat = async () => {
    if (!chatInput.trim() || !generatedPlan) return;
    const newMsg = { role: 'user' as const, text: chatInput };
    setChatMessages(prev => [...prev, newMsg]);
    setChatInput('');
    setIsChatting(true);

    try {
        const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
        const systemInstruction = `You are a woodworking assistant. You are helping a user build a project. The current plan data is:\n\n${JSON.stringify(generatedPlan, null, 2)}\n\nAnswer the user's questions about this plan, provide ideas, options, or clarifications. Keep responses practical and concise.`;
        
        const contents = chatMessages.map(m => ({ role: m.role, parts: [{ text: m.text }] }));
        contents.push({ role: 'user', parts: [{ text: chatInput }] });

        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents,
            config: { systemInstruction }
        });

        setChatMessages(prev => [...prev, { role: 'model', text: response.text || '' }]);
    } catch (error) {
        console.error("Chat error:", error);
    } finally {
        setIsChatting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
            <h1 className="text-3xl font-bold text-slate-900">Furniture Plans AI</h1>
            <p className="text-slate-500">Generate professional build plans from images.</p>
        </div>
        <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button 
                onClick={() => setActiveTab('CREATE')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'CREATE' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <Ruler size={16} /> Create Plan
            </button>
            <button 
                onClick={() => setActiveTab('DISCOVER')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'DISCOVER' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <Globe size={16} /> Discover
            </button>
            <button 
                onClick={() => setActiveTab('TRAIN')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'TRAIN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <BookOpen size={16} /> Training Center
            </button>
        </div>
      </div>

      {activeTab === 'DISCOVER' && (
        <div className="space-y-6">
          {/* Sub-tab toggle */}
          <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200 w-fit">
              <button 
                  onClick={() => setDiscoverSubTab('self')}
                  className={`px-6 py-2 rounded-md text-sm font-bold transition-colors ${discoverSubTab === 'self' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                  Self Generated Plans
              </button>
              <button 
                  onClick={() => setDiscoverSubTab('scraped')}
                  className={`px-6 py-2 rounded-md text-sm font-bold transition-colors ${discoverSubTab === 'scraped' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                  Scraped Plans
              </button>
          </div>

          {discoverSubTab === 'scraped' && (
            <div className="bg-amber-50 border border-amber-200 p-6 rounded-2xl flex flex-col md:flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center text-amber-600">
                  <Sparkles size={24} />
                </div>
                <div>
                  <h3 className="font-bold text-amber-900">AI Discovery Agent</h3>
                  <p className="text-sm text-amber-700">Automatically finding 5 new kids furniture plans every 24 hours.</p>
                </div>
              </div>
              <button 
                onClick={() => handleTriggerScrape()}
                disabled={isScraping}
                className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-2.5 rounded-xl font-bold shadow-lg shadow-amber-600/20 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isScraping ? <Loader2 className="animate-spin" size={20} /> : <Plus size={20} />}
                Scrape Now
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {discoveredPlans.filter(p => discoverSubTab === 'self' ? p.type === 'self_generated' : p.type !== 'self_generated').length === 0 ? (
              <div className="col-span-full py-20 text-center bg-white rounded-2xl border border-slate-200 border-dashed">
                <Globe size={48} className="mx-auto mb-4 text-slate-200" />
                <h3 className="text-lg font-bold text-slate-800">No {discoverSubTab === 'self' ? 'self-generated' : 'scraped'} plans yet</h3>
                <p className="text-slate-500">{discoverSubTab === 'self' ? 'Generate a plan from an image and save it here.' : 'Click "Scrape Now" to start the first discovery run.'}</p>
              </div>
            ) : (
              discoveredPlans.filter(p => discoverSubTab === 'self' ? p.type === 'self_generated' : p.type !== 'self_generated').map(plan => (
                <div key={plan.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col">
                  <div className="h-48 w-full bg-slate-100 border-b border-slate-100 overflow-hidden relative group shrink-0 flex items-center justify-center">
                    {plan.imageUrl ? (
                      <img 
                        src={plan.imageUrl} 
                        alt={plan.title} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                          (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                        }}
                      />
                    ) : null}
                    <div className={`absolute inset-0 flex flex-col items-center justify-center text-slate-300 bg-slate-50 ${plan.imageUrl ? 'hidden' : ''}`}>
                      <ImageIcon size={48} className="mb-2 opacity-50" />
                      <span className="text-xs font-bold uppercase tracking-widest opacity-50">No Image</span>
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  </div>
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex justify-between items-start mb-3">
                      <span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${
                        plan.difficulty === 'Easy' ? 'bg-green-100 text-green-700' :
                        plan.difficulty === 'Intermediate' ? 'bg-blue-100 text-blue-700' :
                        'bg-red-100 text-red-700'
                      }`}>
                        {plan.difficulty}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        {plan.discoveredAt?.toDate ? new Date(plan.discoveredAt.toDate()).toLocaleDateString() : 'Recently'}
                      </span>
                    </div>
                    <h4 className="font-bold text-slate-900 text-lg mb-2">{plan.title}</h4>
                    <p className="text-sm text-slate-600 line-clamp-3 mb-4 flex-1">{plan.description}</p>
                    <div className="text-xs text-slate-400 flex items-center gap-1">
                      <Globe size={12} /> {plan.source}
                    </div>
                  </div>
                  <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-2">
                    {discoverSubTab === 'scraped' ? (
                      <>
                        <a 
                          href={plan.url} 
                          target="_blank" 
                          rel="noreferrer"
                          className="flex-1 bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-lg text-sm font-bold hover:bg-slate-100 flex items-center justify-center gap-2"
                        >
                          <ExternalLink size={16} /> View Original
                        </a>
                        <button 
                          onClick={() => handleImportDiscovered(plan)}
                          className="bg-slate-900 text-white px-3 py-2 rounded-lg text-sm font-bold hover:bg-slate-800 flex items-center justify-center gap-2"
                        >
                          <Plus size={16} /> Import
                        </button>
                      </>
                    ) : (
                      <button 
                        onClick={() => handleConvertSelfPlanToProject(plan)}
                        className="w-full bg-amber-600 text-white px-3 py-2 rounded-lg text-sm font-bold hover:bg-amber-700 flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Plus size={16} /> Convert to Active Project
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'TRAIN' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Upload & Test Section */}
              <div className="md:col-span-1 space-y-6">
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                      <h3 className="font-bold text-slate-800 mb-4">Upload Reference Plans</h3>
                      <p className="text-sm text-slate-500 mb-6">
                          Upload PDF plans (e.g., from magazines, past projects) to teach the AI your preferred style, terminology, and formatting.
                      </p>
                      
                      <label className="block w-full h-48 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-amber-400 transition-all group">
                          {isUploadingDoc ? (
                              <Loader2 className="animate-spin text-amber-600" size={32} />
                          ) : (
                              <>
                                  <div className="p-3 bg-slate-100 rounded-full mb-3 group-hover:bg-amber-100 transition-colors">
                                      <Upload className="text-slate-400 group-hover:text-amber-600" size={24} />
                                  </div>
                                  <span className="text-sm font-medium text-slate-600">Click to Upload PDF</span>
                                  <span className="text-xs text-slate-400 mt-1">Max 10MB</span>
                              </>
                          )}
                          <input type="file" accept="application/pdf" className="hidden" onChange={handleUploadTrainingDoc} disabled={isUploadingDoc} />
                      </label>
                  </div>

                  {/* Knowledge Check Section */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                      <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                          <Sparkles className="text-amber-500" size={18} /> Test Knowledge
                      </h3>
                      <p className="text-sm text-slate-500 mb-4">
                          Ask a question to verify the AI understands your uploaded documents.
                      </p>
                      
                      <div className="space-y-3">
                          <textarea 
                              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm h-24 resize-none focus:ring-2 focus:ring-amber-500 focus:border-transparent outline-none"
                              placeholder="e.g. What is the standard leg thickness in the uploaded plans?"
                              value={testQuery}
                              onChange={(e) => setTestQuery(e.target.value)}
                          />
                          <button 
                              onClick={handleTestKnowledge}
                              disabled={isTesting || !testQuery}
                              className="w-full bg-slate-900 text-white py-2 rounded-lg text-sm font-medium hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-2"
                          >
                              {isTesting ? <Loader2 className="animate-spin" size={16} /> : <MessageSquare size={16} />}
                              Ask AI
                          </button>
                      </div>

                      {testResult && (
                          <div className="mt-4 p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-700 max-h-48 overflow-y-auto">
                              <p className="font-bold text-xs text-slate-400 uppercase mb-1">AI Response:</p>
                              {testResult}
                          </div>
                      )}
                  </div>
              </div>

              {/* Library Section */}
              <div className="md:col-span-2">
                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-4 border-b border-slate-100 bg-slate-50">
                          <h3 className="font-bold text-slate-800">Knowledge Base ({trainingDocs.length})</h3>
                      </div>
                      <div className="divide-y divide-slate-100">
                          {trainingDocs.length === 0 ? (
                              <div className="p-12 text-center text-slate-400">
                                  <BookOpen size={48} className="mx-auto mb-4 opacity-20" />
                                  <p>No training documents yet.</p>
                              </div>
                          ) : (
                              trainingDocs.map(doc => (
                                  <div key={doc.id} className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors">
                                      <div className="flex items-center gap-3">
                                          <div className="p-2 bg-red-50 text-red-600 rounded-lg">
                                              <FileText size={20} />
                                          </div>
                                          <div>
                                              <h4 className="font-medium text-slate-800">{doc.name}</h4>
                                              <p className="text-xs text-slate-500">Uploaded {new Date(doc.uploadedAt).toLocaleDateString()}</p>
                                          </div>
                                      </div>
                                      <div className="flex items-center gap-2">
                                          <a href={doc.url} target="_blank" rel="noreferrer" className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
                                              <Download size={18} />
                                          </a>
                                          <button onClick={() => handleDeleteDoc(doc.id)} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
                                              <Trash2 size={18} />
                                          </button>
                                      </div>
                                  </div>
                              ))
                          )}
                      </div>
                  </div>
              </div>
          </div>
      )}

      {activeTab === 'CREATE' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Input Column */}
              <div className="space-y-6">
                  {/* Image Upload */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                      <h3 className="font-bold text-slate-800 mb-4 flex items-center justify-between">
                          <span className="flex items-center gap-2"><ImageIcon size={18} className="text-amber-600" /> 1. Reference Images</span>
                          <span className="text-xs text-slate-400 font-normal">{refImages.length} selected</span>
                      </h3>
                      <div className="relative">
                          {refImages.length > 0 ? (
                              <div className="grid grid-cols-2 gap-3 mb-3">
                                  {refImages.map((file, idx) => (
                                      <div key={idx} className="relative rounded-lg overflow-hidden border border-slate-200 group">
                                          <img src={URL.createObjectURL(file)} alt="Reference" referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                                          <button 
                                              onClick={() => setRefImages(prev => prev.filter((_, i) => i !== idx))}
                                              className="absolute top-1 right-1 p-1.5 bg-white/90 text-red-600 rounded-full hover:bg-white shadow-sm"
                                          >
                                              <Trash2 size={14} />
                                          </button>
                                      </div>
                                  ))}
                                  <label className="border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-amber-400 transition-all h-32">
                                      <Plus className="text-slate-400 mb-1" size={20} />
                                      <span className="text-xs font-medium text-slate-500">Add More</span>
                                      <input type="file" multiple accept="image/*" className="hidden" onChange={handleImageSelect} />
                                  </label>
                              </div>
                          ) : (
                              <label className="block w-full h-64 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-amber-400 transition-all">
                                  <div className="p-4 bg-slate-100 rounded-full mb-3">
                                      <Upload className="text-slate-400" size={24} />
                                  </div>
                                  <span className="text-sm font-medium text-slate-600">Upload Photos or Sketches</span>
                                  <input type="file" multiple accept="image/*" className="hidden" onChange={handleImageSelect} />
                              </label>
                          )}
                      </div>
                  </div>

                  {/* Dimensions */}
                  <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
                      <div className="flex items-center justify-between mb-4">
                          <h3 className="font-bold text-slate-800 flex items-center gap-2">
                              <Ruler size={18} className="text-amber-600" /> 2. Dimensions & Details
                          </h3>
                          <select 
                              value={preferredUnit}
                              onChange={(e) => setPreferredUnit(e.target.value as any)}
                              className="text-sm border border-slate-300 rounded-lg px-2 py-1 text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-500"
                          >
                              <option value="inches">Inches (in)</option>
                              <option value="mm">Millimeters (mm)</option>
                              <option value="cm">Centimeters (cm)</option>
                              <option value="m">Meters (m)</option>
                          </select>
                      </div>
                      <div className="grid grid-cols-3 gap-4 mb-4">
                          <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Width</label>
                              <input 
                                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                  placeholder='e.g. 36"'
                                  value={dimensions.width}
                                  onChange={e => setDimensions({...dimensions, width: e.target.value})}
                              />
                          </div>
                          <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Depth</label>
                              <input 
                                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                  placeholder='e.g. 18"'
                                  value={dimensions.depth}
                                  onChange={e => setDimensions({...dimensions, depth: e.target.value})}
                              />
                          </div>
                          <div>
                              <label className="block text-xs font-bold text-slate-500 mb-1">Height</label>
                              <input 
                                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                  placeholder='e.g. 30"'
                                  value={dimensions.height}
                                  onChange={e => setDimensions({...dimensions, height: e.target.value})}
                              />
                          </div>
                      </div>
                      <div>
                          <label className="block text-xs font-bold text-slate-500 mb-1">Additional Notes</label>
                          <textarea 
                              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm h-24 resize-none"
                              placeholder="e.g. Modern style, tapered legs, using White Oak..."
                              value={dimensions.notes}
                              onChange={e => setDimensions({...dimensions, notes: e.target.value})}
                          />
                      </div>
                  </div>

                  <button 
                      onClick={handleGeneratePlan}
                      disabled={isGenerating || refImages.length === 0}
                      className="w-full py-4 bg-slate-900 text-white rounded-xl font-bold text-lg hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-slate-200"
                  >
                      {isGenerating ? (
                          <>
                              <Loader2 className="animate-spin" /> Analyzing & Drafting...
                          </>
                      ) : (
                          <>
                              <BookOpen size={20} /> Generate Build Plan
                          </>
                      )}
                  </button>
              </div>

              {/* Output Column */}
              <div className="bg-slate-50 rounded-xl border border-slate-200 p-6 h-[calc(100vh-140px)] overflow-y-auto">
                  {generatedPlan ? (
                      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
                          {/* Header */}
                          <div className="flex justify-between items-start border-b border-slate-200 pb-6">
                              <div>
                                  <h2 className="text-2xl font-bold text-slate-900">{generatedPlan.title}</h2>
                                  <p className="text-slate-500 mt-1">{generatedPlan.description}</p>
                              </div>
                              <div className="flex gap-2">
                                  <button 
                                      onClick={() => setIsEditingMode(!isEditingMode)}
                                      className={`px-4 py-2 rounded-lg font-medium flex items-center gap-2 border shadow-sm ${isEditingMode ? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}`}
                                  >
                                      {isEditingMode ? <CheckCircle size={18} /> : <FileText size={18} />}
                                      {isEditingMode ? 'Done Editing' : 'Edit Plan'}
                                  </button>
                                  <button 
                                      onClick={handleDownloadPdf}
                                      disabled={isGeneratingPdf}
                                      className="bg-slate-100 text-slate-700 px-4 py-2 rounded-lg font-medium hover:bg-slate-200 flex items-center gap-2 border border-slate-200 shadow-sm"
                                  >
                                      {isGeneratingPdf ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />}
                                      PDF
                                  </button>
                                  <button 
                                      onClick={handleSavePlan}
                                      className="bg-amber-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-amber-700 flex items-center gap-2 shadow-sm"
                                  >
                                      <Save size={18} /> Save Project
                                  </button>
                              </div>
                          </div>

                          <div ref={planRef} className="space-y-8 bg-slate-50 p-4 rounded-xl">
                              {refImages.length > 0 && (
                                  <div className="mb-6 flex justify-center gap-4 flex-wrap">
                                      {refImages.map((img, idx) => (
                                          <img key={idx} src={URL.createObjectURL(img)} alt={`Reference ${idx + 1}`} className="max-h-64 rounded-xl shadow-sm object-contain" />
                                      ))}
                                  </div>
                              )}
                              {/* Dimensions Box */}
                              <div className="bg-white p-4 rounded-lg border border-slate-200 flex justify-around text-center">
                                  <div className="flex-1 px-4">
                                      <div className="text-xs text-slate-400 uppercase tracking-wide">Width</div>
                                      {isEditingMode ? (
                                        <input 
                                            value={generatedPlan.dimensions.width} 
                                            onChange={(e) => setGeneratedPlan({...generatedPlan, dimensions: {...generatedPlan.dimensions, width: e.target.value}})}
                                            className="w-full text-center mt-1 border-b border-amber-300 focus:outline-none focus:border-amber-500 font-bold text-slate-800"
                                        />
                                      ) : (
                                        <div className="font-bold text-slate-800">{generatedPlan.dimensions.width}</div>
                                      )}
                                  </div>
                                  <div className="w-px bg-slate-100"></div>
                                  <div className="flex-1 px-4">
                                      <div className="text-xs text-slate-400 uppercase tracking-wide">Depth</div>
                                      {isEditingMode ? (
                                        <input 
                                            value={generatedPlan.dimensions.depth} 
                                            onChange={(e) => setGeneratedPlan({...generatedPlan, dimensions: {...generatedPlan.dimensions, depth: e.target.value}})}
                                            className="w-full text-center mt-1 border-b border-amber-300 focus:outline-none focus:border-amber-500 font-bold text-slate-800"
                                        />
                                      ) : (
                                        <div className="font-bold text-slate-800">{generatedPlan.dimensions.depth}</div>
                                      )}
                                  </div>
                                  <div className="w-px bg-slate-100"></div>
                                  <div className="flex-1 px-4">
                                      <div className="text-xs text-slate-400 uppercase tracking-wide">Height</div>
                                      {isEditingMode ? (
                                        <input 
                                            value={generatedPlan.dimensions.height} 
                                            onChange={(e) => setGeneratedPlan({...generatedPlan, dimensions: {...generatedPlan.dimensions, height: e.target.value}})}
                                            className="w-full text-center mt-1 border-b border-amber-300 focus:outline-none focus:border-amber-500 font-bold text-slate-800"
                                        />
                                      ) : (
                                        <div className="font-bold text-slate-800">{generatedPlan.dimensions.height}</div>
                                      )}
                                  </div>
                              </div>

                              {/* Cut List */}
                              <div>
                                  <div className="flex items-center justify-between mb-3">
                                      <h3 className="font-bold text-slate-800 flex items-center gap-2">
                                          <Ruler size={18} className="text-slate-400" /> Cut List
                                      </h3>
                                      {isEditingMode && (
                                          <button 
                                              onClick={() => setGeneratedPlan({...generatedPlan, cutList: [...generatedPlan.cutList, { part: 'New Part', quantity: 1, dimensions: '', material: '' }]})}
                                              className="text-xs text-amber-600 font-bold flex items-center gap-1 hover:text-amber-700"
                                          >
                                              <Plus size={14} /> Add Part
                                          </button>
                                      )}
                                  </div>
                                  <div className="bg-white rounded-lg border border-slate-200 overflow-hidden divide-y divide-slate-100">
                                      {generatedPlan.cutList.map((part, i) => (
                                          <div key={i} className="p-4 flex flex-col sm:flex-row gap-4">
                                              <div className="flex-1 min-w-[120px]">
                                                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wide mb-1">Part</div>
                                                  {isEditingMode ? (
                                                      <input 
                                                          value={part.part} 
                                                          onChange={(e) => {
                                                              const newList = [...generatedPlan.cutList];
                                                              newList[i].part = e.target.value;
                                                              setGeneratedPlan({...generatedPlan, cutList: newList});
                                                          }}
                                                          className="w-full border-b border-amber-300 focus:outline-none focus:border-amber-500 font-medium text-slate-800"
                                                      />
                                                  ) : (
                                                      <div className="font-medium text-slate-800 break-words">{part.part}</div>
                                                  )}
                                              </div>
                                              <div className="w-full sm:w-20 shrink-0">
                                                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wide mb-1">Qty</div>
                                                  {isEditingMode ? (
                                                      <input 
                                                          type="number"
                                                          value={part.quantity} 
                                                          onChange={(e) => {
                                                              const newList = [...generatedPlan.cutList];
                                                              newList[i].quantity = Number(e.target.value);
                                                              setGeneratedPlan({...generatedPlan, cutList: newList});
                                                          }}
                                                          className="w-full border-b border-amber-300 focus:outline-none focus:border-amber-500 text-slate-600"
                                                      />
                                                  ) : (
                                                      <div className="text-slate-600">{part.quantity}</div>
                                                  )}
                                              </div>
                                              <div className="flex-1 min-w-[120px]">
                                                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wide mb-1">Dimensions</div>
                                                  {isEditingMode ? (
                                                      <input 
                                                          value={part.dimensions} 
                                                          onChange={(e) => {
                                                              const newList = [...generatedPlan.cutList];
                                                              newList[i].dimensions = e.target.value;
                                                              setGeneratedPlan({...generatedPlan, cutList: newList});
                                                          }}
                                                          className="w-full border-b border-amber-300 focus:outline-none focus:border-amber-500 font-mono text-slate-600"
                                                      />
                                                  ) : (
                                                      <div className="font-mono text-slate-600 break-words">{part.dimensions}</div>
                                                  )}
                                              </div>
                                              <div className="flex-1 min-w-[120px]">
                                                  <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wide mb-1">Material</div>
                                                  {isEditingMode ? (
                                                      <input 
                                                          value={part.material} 
                                                          onChange={(e) => {
                                                              const newList = [...generatedPlan.cutList];
                                                              newList[i].material = e.target.value;
                                                              setGeneratedPlan({...generatedPlan, cutList: newList});
                                                          }}
                                                          className="w-full border-b border-amber-300 focus:outline-none focus:border-amber-500 text-slate-600"
                                                      />
                                                  ) : (
                                                      <div className="text-slate-600 break-words">{part.material}</div>
                                                  )}
                                              </div>
                                              {isEditingMode && (
                                                  <div className="flex items-center justify-end sm:justify-center shrink-0">
                                                      <button 
                                                          onClick={() => {
                                                              const newList = [...generatedPlan.cutList];
                                                              newList.splice(i, 1);
                                                              setGeneratedPlan({...generatedPlan, cutList: newList});
                                                          }}
                                                          className="text-red-400 hover:text-red-500 p-1"
                                                      >
                                                          <Trash2 size={18} />
                                                      </button>
                                                  </div>
                                              )}
                                          </div>
                                      ))}
                                  </div>
                              </div>

                              {/* Instructions */}
                              <div>
                                  <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
                                      <CheckCircle size={18} className="text-slate-400" /> Instructions
                                  </h3>
                                  <div className="space-y-4">
                                      {generatedPlan.steps.map((step) => (
                                          <div key={step.step} className="flex gap-4">
                                              <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold shrink-0">
                                                  {step.step}
                                              </div>
                                              <div className="bg-white p-4 rounded-lg border border-slate-200 flex-1 text-slate-700 text-sm leading-relaxed">
                                                  {step.instruction}
                                              </div>
                                          </div>
                                      ))}
                                  </div>
                              </div>

                              {/* AI Chat Session */}
                              <div className="mt-8 pt-8 border-t border-slate-200">
                                  <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                                      <MessageSquare size={18} className="text-blue-500" /> Discuss Plan with AI
                                  </h3>
                                  <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-80">
                                      <div className="flex-1 overflow-y-auto p-4 space-y-4">
                                          {chatMessages.length === 0 ? (
                                              <div className="flex items-center justify-center h-full text-slate-400 italic text-sm">
                                                  Ask for assembly tips, alternative joints, or finishing ideas.
                                              </div>
                                          ) : (
                                              chatMessages.map((msg, idx) => (
                                                  <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                                      <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${msg.role === 'user' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-800'}`}>
                                                          {msg.text}
                                                      </div>
                                                  </div>
                                              ))
                                          )}
                                          {isChatting && (
                                              <div className="flex justify-start">
                                                  <div className="bg-slate-100 rounded-2xl px-4 py-2 text-sm text-slate-500 flex items-center gap-2">
                                                      <Loader2 size={14} className="animate-spin" /> Thinking...
                                                  </div>
                                              </div>
                                          )}
                                      </div>
                                      <div className="p-3 border-t border-slate-100 bg-slate-50 flex gap-2 rounded-b-xl">
                                          <input 
                                              value={chatInput}
                                              onChange={(e) => setChatInput(e.target.value)}
                                              onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                                              placeholder="Ask a question..."
                                              className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
                                          />
                                          <button 
                                              onClick={handleSendChat}
                                              disabled={isChatting || !chatInput.trim()}
                                              className="bg-amber-600 text-white px-4 py-2 rounded-lg font-bold hover:bg-amber-700 disabled:opacity-50"
                                          >
                                              Send
                                          </button>
                                      </div>
                                  </div>
                              </div>
                          </div>
                      </div>
                  ) : (
                      <div className="h-full flex flex-col items-center justify-center text-slate-400">
                          <BookOpen size={64} className="mb-4 opacity-20" />
                          <p className="text-lg font-medium">Ready to Draft</p>
                          <p className="text-sm max-w-xs text-center mt-2">Upload an image and details on the left to generate a complete build plan.</p>
                      </div>
                  )}
              </div>
          </div>
      )}
    </div>
  );
};
