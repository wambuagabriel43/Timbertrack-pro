import React, { useState, useEffect } from 'react';
import { Project, MarketingAsset, ProjectImage } from '../types';
import { GoogleGenAI } from "@google/genai";
import { 
    Sparkles, 
    Copy, 
    Image as ImageIcon, 
    Video, 
    Wand2, 
    Share2, 
    Loader2, 
    Layout, 
    Music, 
    Play,
    Pause,
    Download,
    Megaphone
} from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, query, where, onSnapshot, addDoc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';

interface ProjectMarketingProps {
    project: Project;
}

const ENVIRONMENTS = [
    { id: 'kids', label: 'Kids Room', prompt: 'in a playful, colorful kids bedroom with fun wallpaper' },
    { id: 'modern', label: 'Modern Living', prompt: 'in a sleek, minimalist modern living room with concrete accents' },
    { id: 'industrial', label: 'Industrial Loft', prompt: 'in a converted industrial loft with exposed brick and large windows' },
    { id: 'scandi', label: 'Scandinavian', prompt: 'in a bright, airy Scandinavian interior with light wood floors' },
    { id: 'luxury', label: 'Luxury Hotel', prompt: 'in a high-end luxury hotel suite with dramatic lighting' },
];

export const ProjectMarketing: React.FC<ProjectMarketingProps> = ({ project }) => {
    const [activeSection, setActiveSection] = useState<'COPY' | 'VISUALS' | 'REELS'>('COPY');
    const [assets, setAssets] = useState<MarketingAsset[]>([]);
    const [marketingImages, setMarketingImages] = useState<ProjectImage[]>([]);
    
    // AI State
    const [isGenerating, setIsGenerating] = useState(false);
    
    // Copy State
    const [copyTone, setCopyTone] = useState('Professional');
    
    // Visuals State
    const [selectedEnv, setSelectedEnv] = useState(ENVIRONMENTS[1]);
    
    // Reels State
    const [selectedReelImages, setSelectedReelImages] = useState<string[]>([]);
    const [isPlayingReel, setIsPlayingReel] = useState(false);
    const [currentReelIndex, setCurrentReelIndex] = useState(0);

    // Fetch Marketing Assets & Project Images
    useEffect(() => {
        const qAssets = query(collection(db, 'marketing_assets'), where('projectId', '==', project.id));
        const unsubAssets = onSnapshot(qAssets, (snap) => {
            setAssets(snap.docs.map(d => ({id: d.id, ...d.data()})) as MarketingAsset[]);
        });

        const qImages = query(collection(db, 'project_images'), where('projectId', '==', project.id));
        const unsubImages = onSnapshot(qImages, (snap) => {
             const imgs = snap.docs.map(d => ({id: d.id, ...d.data()})) as ProjectImage[];
             // Filter for marketing approved assets only
             const approved = imgs.filter(img => img.isMarketingAsset && img.type === 'image');
             setMarketingImages(approved.sort((a,b) => new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime()));
        });

        return () => { unsubAssets(); unsubImages(); };
    }, [project.id]);

    // --- AI HANDLERS ---
    
    const generateCaption = async () => {
        setIsGenerating(true);
        try {
            // Use standard GEMINI_API_KEY for text generation
            const apiKey = process.env.GEMINI_API_KEY;
//             if (!apiKey) throw new Error("GEMINI_API_KEY not found in environment variables");

            const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
            
            // Multimodal Input Preparation
            let imagePart = null;
            if (marketingImages.length > 0) {
                try {
                    // Try to fetch the first approved marketing image to use as context
                    // Use proxy to bypass CORS
                    const proxyUrl = `/api/proxy-file?url=${encodeURIComponent(marketingImages[0].url)}`;
                    const response = await fetch(proxyUrl);
                    const blob = await response.blob();
                    
                    // Improved Base64 conversion
                    const base64Data = await new Promise<string>((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                            const result = reader.result as string;
                            resolve(result.split(',')[1]);
                        };
                        reader.readAsDataURL(blob);
                    });
                    
                    imagePart = {
                        inlineData: {
                            mimeType: "image/jpeg", 
                            data: base64Data
                        }
                    };
                } catch (e) {
                    console.warn("Could not fetch image for context, falling back to text only", e);
                }
            }

            const promptText = `Write a ${copyTone} Instagram caption for this custom furniture project.
            Project Name: ${project.name}
            Description: ${project.description}
            Client: ${project.clientName}
            Include relevant hashtags and emojis.
            ${imagePart ? "Describe the specific visual details, colors, and textures seen in the attached image." : ""}`;

            const parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] = [{ text: promptText }];
            if (imagePart) parts.push(imagePart);

            const response = await ai.models.generateContent({
                model: 'gemini-3-flash-preview',
                contents: [{ parts }]
            });

            if (response.text) {
                await addDoc(collection(db, 'marketing_assets'), {
                    projectId: project.id,
                    type: 'caption',
                    content: response.text,
                    createdAt: new Date().toISOString(),
                    promptUsed: copyTone
                });
            }
        } catch (error) {
            console.error("AI Generation Error:", error);
            alert("Failed to generate caption. Ensure API Key is configured and images are accessible.");
        } finally {
            setIsGenerating(false);
        }
    };

    const generateVisual = async () => {
        setIsGenerating(true);
        try {
            // Check for paid API key selection
            if (window.aistudio && !await window.aistudio.hasSelectedApiKey()) {
                await window.aistudio.openSelectKey();
                // After selection, we might need to wait or retry, but usually the env var is updated?
                // The guidelines say: "Create a new GoogleGenAI instance right before making an API call"
            }

            // Use the injected API_KEY which should now be the user-selected one
            const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
//             if (!apiKey) throw new Error("API Key not found");
            
            const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
            
            const prompt = `A professional architectural photography shot of a ${project.description}, ${selectedEnv.prompt}. High resolution, photorealistic, interior design magazine style.`;

            const response = await ai.models.generateContent({
                model: 'gemini-3-pro-image-preview',
                contents: {
                    parts: [{ text: prompt }]
                },
                config: {
                    imageConfig: {
                        aspectRatio: "1:1",
                        imageSize: "1K"
                    }
                }
            });

            let imageUrl = '';
            if (response.candidates?.[0]?.content?.parts) {
                for (const part of response.candidates[0].content.parts) {
                    if (part.inlineData) {
                        imageUrl = `data:image/png;base64,${part.inlineData.data}`;
                        break;
                    }
                }
            }

            if (imageUrl) {
                await addDoc(collection(db, 'marketing_assets'), {
                    projectId: project.id,
                    type: 'image',
                    content: imageUrl,
                    createdAt: new Date().toISOString(),
                    promptUsed: selectedEnv.label,
                    setting: selectedEnv.id
                });
            }
        } catch (error) {
            console.error("AI Image Error:", error);
            alert("Failed to generate image. Please ensure you have selected a valid API Key.");
        } finally {
            setIsGenerating(false);
        }
    };

    const generateVeoVideo = async () => {
        setIsGenerating(true);
        try {
            // Veo requires the user-selected paid API key
            if ((window as any).aistudio && !await (window as any).aistudio.hasSelectedApiKey()) {
                await (window as any).aistudio.openSelectKey();
            }

            const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
            if (!apiKey) {
//                 throw new Error("API Key not found");
            }
            
            const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
            
            let operation = await ai.models.generateVideos({
                model: 'veo-3.1-fast-generate-preview',
                prompt: `Cinematic pan of ${project.description}, ${selectedEnv.prompt}, 4k, highly detailed.`,
                config: {
                    numberOfVideos: 1,
                    resolution: '720p',
                    aspectRatio: '9:16'
                }
            });

            alert("Video generation started! This can take a few minutes. Please don't close this page.");

            while (!operation.done) {
                await new Promise(resolve => setTimeout(resolve, 10000));
                operation = await ai.operations.getVideosOperation({operation: operation});
            }

            const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
            if (!downloadLink) {
                throw new Error("Video generation failed. No URI returned.");
            }

            const videoResponse = await fetch(downloadLink, {
                method: 'GET',
                headers: {
                    'x-goog-api-key': apiKey,
                },
            });
            if (!videoResponse.ok) {
                throw new Error(`Failed to fetch video: ${videoResponse.statusText}`);
            }
            const videoBlob = await videoResponse.blob();

            const storageRef = ref(storage, `marketing_videos/${Date.now()}_veo.mp4`);
            await uploadBytesResumable(storageRef, videoBlob);
            const videoUrl = await getDownloadURL(storageRef);

            await addDoc(collection(db, 'project_images'), {
                projectId: project.id,
                url: videoUrl,
                type: 'video',
                phase: 'Completed',
                uploadedBy: 'AI',
                uploadedAt: new Date().toISOString(),
                description: `Veo Animation of ${project.description}, ${selectedEnv.prompt}`,
                isMarketingAsset: true
            });

            alert("Video successfully generated and added to your Approved Visuals!");
        } catch (error) {
            console.error("Veo Video Error:", error);
            alert("Failed to generate video. Please ensure you have selected a valid API Key.");
        } finally {
            setIsGenerating(false);
        }
    };

    // --- REEL PLAYER LOGIC ---
    useEffect(() => {
        let interval: NodeJS.Timeout;
        if (isPlayingReel && selectedReelImages.length > 0) {
            interval = setInterval(() => {
                setCurrentReelIndex(prev => (prev + 1) % selectedReelImages.length);
            }, 800); 
        }
        return () => clearInterval(interval);
    }, [isPlayingReel, selectedReelImages.length]);

    const toggleImageSelection = (url: string) => {
        if (selectedReelImages.includes(url)) {
            setSelectedReelImages(selectedReelImages.filter(u => u !== url));
        } else {
            setSelectedReelImages([...selectedReelImages, url]);
        }
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[calc(100vh-200px)]">
            {/* Sidebar Navigation */}
            <div className="lg:col-span-1 space-y-2">
                <button 
                    onClick={() => setActiveSection('COPY')}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-all ${activeSection === 'COPY' ? 'bg-amber-50 border-amber-200 text-amber-900 shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                    <div className={`p-2 rounded-lg ${activeSection === 'COPY' ? 'bg-amber-100' : 'bg-slate-100'}`}>
                        <Copy size={18} />
                    </div>
                    <div className="text-left">
                        <div className="font-bold text-sm">AI Copywriter</div>
                        <div className="text-xs opacity-70">Captions & Hashtags</div>
                    </div>
                </button>

                <button 
                    onClick={() => setActiveSection('VISUALS')}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-all ${activeSection === 'VISUALS' ? 'bg-purple-50 border-purple-200 text-purple-900 shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                    <div className={`p-2 rounded-lg ${activeSection === 'VISUALS' ? 'bg-purple-100' : 'bg-slate-100'}`}>
                        <ImageIcon size={18} />
                    </div>
                    <div className="text-left">
                        <div className="font-bold text-sm">Scene Visualizer</div>
                        <div className="text-xs opacity-70">In-situ Rendering</div>
                    </div>
                </button>

                <button 
                    onClick={() => setActiveSection('REELS')}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl border transition-all ${activeSection === 'REELS' ? 'bg-pink-50 border-pink-200 text-pink-900 shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                    <div className={`p-2 rounded-lg ${activeSection === 'REELS' ? 'bg-pink-100' : 'bg-slate-100'}`}>
                        <Video size={18} />
                    </div>
                    <div className="text-left">
                        <div className="font-bold text-sm">Reel Studio</div>
                        <div className="text-xs opacity-70">Video Maker</div>
                    </div>
                </button>
            </div>

            {/* Main Content Area */}
            <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
                
                {/* --- COPYWRITER SECTION --- */}
                {activeSection === 'COPY' && (
                    <div className="flex flex-col h-full">
                        <div className="p-6 border-b border-slate-100 bg-amber-50/30">
                            <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                                <Sparkles className="text-amber-500" size={20} /> AI Caption Generator
                            </h3>
                            <p className="text-sm text-slate-500 mt-1">Generate engaging social media copy based on your selected marketing images.</p>
                        </div>
                        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 flex-1 overflow-auto">
                            <div className="space-y-4">
                                <div className="bg-amber-50 p-4 rounded-lg border border-amber-100">
                                     <div className="flex items-center gap-2 mb-2 font-bold text-amber-900 text-xs uppercase">
                                        <Megaphone size={14} /> Context Source
                                     </div>
                                     <p className="text-sm text-amber-800">
                                         {marketingImages.length > 0 
                                            ? `Using ${marketingImages.length} selected marketing images for context.` 
                                            : "No marketing images selected. Go to Visual Gallery to select images."}
                                     </p>
                                     {marketingImages.length > 0 && (
                                         <div className="flex gap-2 mt-2 overflow-x-auto pb-1">
                                             {marketingImages.slice(0, 4).map(img => (
                                                 <img key={img.id} src={img.url} referrerPolicy="no-referrer" className="w-10 h-10 rounded object-cover border border-amber-200" alt="" />
                                             ))}
                                         </div>
                                     )}
                                </div>

                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-2">Tone of Voice</label>
                                    <div className="flex flex-wrap gap-2">
                                        {['Professional', 'Casual', 'Excited', 'Minimalist', 'Artisan'].map(tone => (
                                            <button 
                                                key={tone}
                                                onClick={() => setCopyTone(tone)}
                                                className={`px-3 py-1.5 rounded-full text-xs font-medium border ${copyTone === tone ? 'bg-amber-600 text-white border-amber-600' : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300'}`}
                                            >
                                                {tone}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                
                                <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 text-sm space-y-2">
                                    <p className="font-bold text-slate-700">Prompt Preview:</p>
                                    <p className="text-slate-600 italic">"Write a {copyTone} caption for {project.name}... {marketingImages.length > 0 ? "[with image context]" : ""}"</p>
                                </div>

                                <button 
                                    onClick={generateCaption}
                                    disabled={isGenerating}
                                    className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors"
                                >
                                    {isGenerating ? <Loader2 className="animate-spin" /> : <Wand2 size={18} />}
                                    Generate Caption
                                </button>
                            </div>

                            <div className="space-y-4 overflow-y-auto custom-scrollbar pr-2 max-h-[500px]">
                                <h4 className="font-bold text-sm text-slate-500 uppercase">Generated Content</h4>
                                {assets.filter(a => a.type === 'caption').length === 0 && (
                                    <div className="text-center py-10 text-slate-400 border-2 border-dashed border-slate-200 rounded-lg">
                                        No captions generated yet.
                                    </div>
                                )}
                                {assets.filter(a => a.type === 'caption').map(asset => (
                                    <div key={asset.id} className="bg-slate-50 p-4 rounded-xl border border-slate-200 group relative hover:shadow-md transition-shadow">
                                        <div className="flex justify-between items-start mb-2">
                                            <span className="text-[10px] font-bold uppercase text-slate-400 bg-white px-2 py-1 rounded border">{asset.promptUsed}</span>
                                            <span className="text-[10px] text-slate-400">{new Date(asset.createdAt).toLocaleDateString()}</span>
                                        </div>
                                        <p className="text-slate-700 text-sm whitespace-pre-wrap">{asset.content}</p>
                                        <div className="mt-3 flex gap-2">
                                            <button 
                                                onClick={() => navigator.clipboard.writeText(asset.content)}
                                                className="text-xs flex items-center gap-1 text-slate-500 hover:text-amber-600 font-medium"
                                            >
                                                <Copy size={12} /> Copy
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* --- SCENE VISUALIZER --- */}
                {activeSection === 'VISUALS' && (
                    <div className="flex flex-col h-full">
                        <div className="p-6 border-b border-slate-100 bg-purple-50/30">
                            <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                                <Layout className="text-purple-500" size={20} /> In-Situ Visualizer
                            </h3>
                            <p className="text-sm text-slate-500 mt-1">Place your creation in stunning AI-generated environments.</p>
                        </div>
                        
                        <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 overflow-auto">
                            <div className="lg:col-span-1 space-y-6">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 mb-3">Select Environment</label>
                                    <div className="space-y-2">
                                        {ENVIRONMENTS.map(env => (
                                            <button
                                                key={env.id}
                                                onClick={() => setSelectedEnv(env)}
                                                className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-all ${selectedEnv.id === env.id ? 'bg-purple-50 border-purple-500 text-purple-900 ring-1 ring-purple-500' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                                            >
                                                <div className="font-bold">{env.label}</div>
                                                <div className="text-xs opacity-70 truncate">{env.prompt}</div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <button 
                                    onClick={generateVisual}
                                    disabled={isGenerating}
                                    className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors"
                                >
                                    {isGenerating ? <Loader2 className="animate-spin" /> : <ImageIcon size={18} />}
                                    Generate Visual
                                </button>
                            </div>

                            <div className="lg:col-span-2 grid grid-cols-2 gap-4 overflow-y-auto max-h-[600px]">
                                {assets.filter(a => a.type === 'image').length === 0 && (
                                     <div className="col-span-2 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-xl min-h-[300px]">
                                        <Wand2 size={48} className="mb-4 opacity-20" />
                                        <p>Select an environment to visualize your project.</p>
                                     </div>
                                )}
                                {assets.filter(a => a.type === 'image').map(asset => (
                                    <div key={asset.id} className="relative group rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                                        <img src={asset.content} alt="AI Generated" referrerPolicy="no-referrer" className="w-full h-48 object-cover" />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-3">
                                            <span className="text-white font-bold text-sm">{ENVIRONMENTS.find(e => e.id === asset.setting)?.label || 'Custom'}</span>
                                            <div className="flex gap-2 mt-2">
                                                <button className="bg-white/20 hover:bg-white/40 text-white p-1.5 rounded backdrop-blur-md">
                                                    <Download size={14} />
                                                </button>
                                                <button className="bg-white/20 hover:bg-white/40 text-white p-1.5 rounded backdrop-blur-md">
                                                    <Share2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* --- REEL STUDIO --- */}
                {activeSection === 'REELS' && (
                    <div className="flex flex-col h-full">
                         <div className="p-6 border-b border-slate-100 bg-pink-50/30 flex justify-between items-center">
                            <div>
                                <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                                    <Video className="text-pink-500" size={20} /> Reel Creator
                                </h3>
                                <p className="text-sm text-slate-500 mt-1">Combine selected marketing shots into a viral reel.</p>
                            </div>
                            <button 
                                onClick={generateVeoVideo}
                                disabled={isGenerating}
                                className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-2"
                            >
                                <Sparkles size={14} className="text-pink-400" />
                                Generate AI Video (Veo)
                            </button>
                        </div>

                        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-0 overflow-hidden">
                            {/* Asset Selector */}
                            <div className="p-6 overflow-y-auto border-r border-slate-100">
                                <h4 className="font-bold text-sm text-slate-700 mb-4 uppercase tracking-wide">Approved Marketing Assets</h4>
                                <div className="grid grid-cols-3 gap-3">
                                    {marketingImages.map(img => (
                                        <div 
                                            key={img.id} 
                                            onClick={() => toggleImageSelection(img.url)}
                                            className={`relative aspect-square rounded-lg overflow-hidden cursor-pointer border-2 transition-all ${selectedReelImages.includes(img.url) ? 'border-pink-500 ring-2 ring-pink-200' : 'border-transparent hover:border-slate-300'}`}
                                        >
                                            <img src={img.url} referrerPolicy="no-referrer" className="w-full h-full object-cover" alt="" />
                                            {selectedReelImages.includes(img.url) && (
                                                <div className="absolute top-1 right-1 bg-pink-500 text-white rounded-full p-0.5">
                                                    <Layout size={10} />
                                                </div>
                                            )}
                                            <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-[8px] px-1 py-0.5 truncate">
                                                {img.phase}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                                {marketingImages.length === 0 && (
                                    <div className="text-center py-10 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                                        <p className="text-sm text-slate-400 italic">No marketing assets selected.</p>
                                        <p className="text-xs text-slate-400 mt-1">Go to Visual Gallery and click the megaphone icon on images.</p>
                                    </div>
                                )}
                            </div>

                            {/* Preview Player */}
                            <div className="p-6 bg-slate-50 flex flex-col items-center justify-center">
                                <div className="w-[280px] aspect-[9/16] bg-black rounded-2xl shadow-2xl overflow-hidden relative group">
                                    {selectedReelImages.length > 0 ? (
                                        <>
                                            <img 
                                                src={selectedReelImages[currentReelIndex]} 
                                                alt="Reel Preview" 
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full object-cover transition-opacity duration-300" 
                                            />
                                            {/* Progress Bar */}
                                            <div className="absolute top-0 left-0 right-0 flex gap-1 p-2">
                                                {selectedReelImages.map((_, idx) => (
                                                    <div key={idx} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
                                                        <div className={`h-full bg-white transition-all duration-0 ${idx === currentReelIndex ? 'w-full' : idx < currentReelIndex ? 'w-full' : 'w-0'}`}></div>
                                                    </div>
                                                ))}
                                            </div>
                                            
                                            {/* Overlay UI */}
                                            <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent">
                                                <div className="flex items-center gap-2 text-white mb-2">
                                                    <div className="w-6 h-6 rounded-full bg-slate-200"></div>
                                                    <span className="text-xs font-bold">{project.name}</span>
                                                </div>
                                                <p className="text-white text-xs line-clamp-2">{project.description}</p>
                                                <div className="flex items-center gap-1 text-white/80 text-[10px] mt-2">
                                                    <Music size={10} />
                                                    <span>Trending Audio • Original</span>
                                                </div>
                                            </div>
                                        </>
                                    ) : (
                                        <div className="flex flex-col items-center justify-center h-full text-white/50 space-y-2">
                                            <Layout size={32} />
                                            <span className="text-xs">Select assets to build reel</span>
                                        </div>
                                    )}

                                    {/* Play Controls */}
                                    {selectedReelImages.length > 0 && (
                                        <button 
                                            onClick={() => setIsPlayingReel(!isPlayingReel)}
                                            className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity"
                                        >
                                            {isPlayingReel ? <Pause size={48} className="text-white" /> : <Play size={48} className="text-white" />}
                                        </button>
                                    )}
                                </div>
                                
                                <div className="mt-6 flex gap-3">
                                     <button className="px-4 py-2 bg-pink-600 hover:bg-pink-700 text-white rounded-full text-sm font-bold shadow-lg shadow-pink-200 transition-colors flex items-center gap-2">
                                         <Share2 size={16} /> Export Reel
                                     </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
};