import React, { useState, useEffect } from 'react';
import { User, Project, MarketingAsset, ProjectImage } from '../types';
import { db, storage } from '../firebase';
import { collection, query, onSnapshot, where, getDocs, addDoc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { Megaphone, Image as ImageIcon, Copy, Check, ExternalLink, Loader2, Filter, Wand2, Video, Instagram, Facebook, Download, PlayCircle } from 'lucide-react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { GoogleGenAI } from '@google/genai';

interface MarketingProps {
  user: User;
}

export const Marketing: React.FC<MarketingProps> = ({ user }) => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [assets, setAssets] = useState<MarketingAsset[]>([]);
  const [marketingImages, setMarketingImages] = useState<ProjectImage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'ASSETS' | 'CAMPAIGN_BUILDER'>('ASSETS');

  // Campaign Builder State
  const [selectedImagesForCampaign, setSelectedImagesForCampaign] = useState<string[]>([]);
  const [isGeneratingCampaign, setIsGeneratingCampaign] = useState(false);
  const [isGeneratingMultiVeo, setIsGeneratingMultiVeo] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [generatingVeoFor, setGeneratingVeoFor] = useState<string | null>(null);
  const [campaignResult, setCampaignResult] = useState<{ caption: string, hashtags: string } | null>(null);

  useEffect(() => {
    // Fetch Projects
    const fetchProjects = async () => {
      const q = query(collection(db, 'projects'));
      const snap = await getDocs(q);
      setProjects(snap.docs.map(d => ({ id: d.id, ...d.data() })) as Project[]);
    };
    fetchProjects();

    // Fetch Marketing Assets
    const assetsQ = query(collection(db, 'marketing_assets'));
    const unsubAssets = onSnapshot(assetsQ, (snap) => {
      setAssets(snap.docs.map(d => ({ id: d.id, ...d.data() })) as MarketingAsset[]);
    });

    // Fetch Approved Marketing Images
    const imagesQ = query(collection(db, 'project_images'), where('isMarketingAsset', '==', true));
    const unsubImages = onSnapshot(imagesQ, (snap) => {
      setMarketingImages(snap.docs.map(d => ({ id: d.id, ...d.data() })) as ProjectImage[]);
      setIsLoading(false);
    });

    return () => {
      unsubAssets();
      unsubImages();
    };
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleCampaignImage = (imgId: string) => {
    setSelectedImagesForCampaign(prev => 
      prev.includes(imgId) ? prev.filter(id => id !== imgId) : [...prev, imgId]
    );
  };

  const handleGenerateCampaign = () => {
    if (selectedImagesForCampaign.length === 0) return;
    setIsGeneratingCampaign(true);
    
    // Simulate AI generation delay
    setTimeout(() => {
      setCampaignResult({
        caption: "Transforming raw timber into functional art. 🪵✨ Watch how we brought this custom piece to life from the first cut to the final finish. The grain on this wood is absolutely stunning!\n\nWhat do you think of the final result? Let us know in the comments below! 👇",
        hashtags: "#Woodworking #CustomFurniture #TimberTrack #Craftsmanship #WoodworkerOfInstagram #FurnitureDesign #MakerSpace #WoodArt"
      });
      setIsGeneratingCampaign(false);
    }, 2500);
  };

  const handleDownloadMedia = async () => {
    if (selectedImagesForCampaign.length === 0) return;
    setIsDownloading(true);

    try {
      const zip = new JSZip();
      const folder = zip.folder("marketing_campaign");

      if (!folder) {
        throw new Error("Failed to create zip folder");
      }

      // Add text file with caption and hashtags if generated
      if (campaignResult) {
        folder.file("caption.txt", `${campaignResult.caption}\n\n${campaignResult.hashtags}`);
      }

      // Fetch and add images to zip
      const imagePromises = selectedImagesForCampaign.map(async (imgId, index) => {
        const img = marketingImages.find(i => i.id === imgId);
        if (img && img.url) {
          try {
            const proxyUrl = `/api/proxy-file?url=${encodeURIComponent(img.url)}`;
            const response = await fetch(proxyUrl);
            if (!response.ok) throw new Error(`Proxy fetch failed: ${response.statusText}`);
            const blob = await response.blob();
            // Try to get extension from URL or default to jpg
            const ext = img.url.split('.').pop()?.split('?')[0] || (img.type === 'video' ? 'mp4' : 'jpg');
            folder.file(`media_${index + 1}.${ext}`, blob);
          } catch (err) {
            console.error(`Failed to fetch image ${img.url}`, err);
          }
        }
      });

      await Promise.all(imagePromises);

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, "marketing_campaign.zip");
    } catch (error) {
      console.error("Error downloading media:", error);
      alert("Failed to download media. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleAnimateWithVeo = async (img: ProjectImage) => {
    if (img.type !== 'image') {
      alert("Only static images can be animated with Veo.");
      return;
    }

    try {
      setGeneratingVeoFor(img.id);
      
      // 1. Check API Key
      // @ts-expect-error window.aistudio is injected
      if (window.aistudio && !await window.aistudio.hasSelectedApiKey()) {
        // @ts-expect-error window.aistudio is injected
        await window.aistudio.openSelectKey();
      }

      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("API Key not found. Please select a valid API Key.");
      }
      
      // 2. Fetch image and convert to base64
      // Use proxy to bypass CORS on Firebase Storage
      const proxyUrl = `/api/proxy-file?url=${encodeURIComponent(img.url)}`;
      const response = await fetch(proxyUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch image via proxy: ${response.statusText}`);
      }
      const blob = await response.blob();
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          resolve(result.split(',')[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      // 3. Call Veo
      const ai = new GoogleGenAI({ apiKey });
      
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: 'A cinematic, slow pan revealing the details of this woodworking project.',
        image: {
          imageBytes: base64Data,
          mimeType: blob.type || 'image/jpeg',
        },
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '9:16'
        }
      });

      // 4. Poll for completion
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({operation: operation});
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (!downloadLink) {
        throw new Error("Video generation failed. No URI returned.");
      }

      // 5. Fetch the video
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

      // 6. Upload to Firebase Storage
      const storageRef = ref(storage, `marketing_videos/${Date.now()}_veo.mp4`);
      await uploadBytesResumable(storageRef, videoBlob);
      const videoUrl = await getDownloadURL(storageRef);

      // 7. Save as ProjectImage
      await addDoc(collection(db, 'project_images'), {
        projectId: img.projectId,
        url: videoUrl,
        type: 'video',
        phase: img.phase || 'Completed',
        uploadedBy: user.id,
        uploadedAt: new Date().toISOString(),
        description: `Veo Animation of ${img.description || 'Project Image'}`,
        isMarketingAsset: true
      });

      alert("Video successfully generated and added to your Approved Visuals!");

    } catch (error) {
      console.error("Veo Animation Error:", error);
      alert("Failed to generate video. Please ensure you have selected a valid API Key and try again.");
    } finally {
      setGeneratingVeoFor(null);
    }
  };

  const handleGenerateMultiVeo = async () => {
    if (selectedImagesForCampaign.length === 0) return;
    if (selectedImagesForCampaign.length > 3) {
      alert("You can select a maximum of 3 images to generate a video.");
      return;
    }

    const selectedMedia = selectedImagesForCampaign.map(id => marketingImages.find(i => i.id === id)).filter(Boolean) as ProjectImage[];
    
    if (selectedMedia.some(m => m.type !== 'image')) {
      alert("Only static images can be used as references for video generation.");
      return;
    }

    try {
      setIsGeneratingMultiVeo(true);
      
      // 1. Check API Key
      // @ts-expect-error window.aistudio is injected
      if (window.aistudio && !await window.aistudio.hasSelectedApiKey()) {
        // @ts-expect-error window.aistudio is injected
        await window.aistudio.openSelectKey();
      }

      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("API Key not found. Please select a valid API Key.");
      }
      
      // 2. Fetch images and convert to base64
      const referenceImagesPayload: any[] = [];
      for (const img of selectedMedia) {
        const proxyUrl = `/api/proxy-file?url=${encodeURIComponent(img.url)}`;
        const response = await fetch(proxyUrl);
        if (!response.ok) {
          throw new Error(`Failed to fetch image via proxy: ${response.statusText}`);
        }
        const blob = await response.blob();
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const result = reader.result as string;
            resolve(result.split(',')[1]);
          };
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });

        referenceImagesPayload.push({
          image: {
            imageBytes: base64Data,
            mimeType: blob.type || 'image/jpeg',
          },
          referenceType: 'ASSET',
        });
      }

      // 3. Call Veo
      const ai = new GoogleGenAI({ apiKey });
      
      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-generate-preview',
        prompt: 'A cinematic video revealing the details of this woodworking project from multiple angles.',
        config: {
          numberOfVideos: 1,
          referenceImages: referenceImagesPayload,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      // 4. Poll for completion
      while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({operation: operation});
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (!downloadLink) {
        throw new Error("Video generation failed. No URI returned.");
      }

      // 5. Fetch the video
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

      // 6. Upload to Firebase Storage
      const storageRef = ref(storage, `marketing_videos/${Date.now()}_veo_multi.mp4`);
      await uploadBytesResumable(storageRef, videoBlob);
      const videoUrl = await getDownloadURL(storageRef);

      // 7. Save as ProjectImage
      await addDoc(collection(db, 'project_images'), {
        projectId: selectedMedia[0].projectId, // Use the first image's project ID
        url: videoUrl,
        type: 'video',
        phase: 'Completed',
        uploadedBy: user.id,
        uploadedAt: new Date().toISOString(),
        description: `Veo Multi-Angle Animation`,
        isMarketingAsset: true
      });

      alert("Multi-angle video successfully generated and added to your Approved Visuals!");

    } catch (error) {
      console.error("Veo Animation Error:", error);
      alert("Failed to generate video. Please ensure you have selected a valid API Key and try again.");
    } finally {
      setIsGeneratingMultiVeo(false);
    }
  };

  const filteredAssets = selectedProject === 'ALL' 
    ? assets 
    : assets.filter(a => a.projectId === selectedProject);
    
  const filteredImages = selectedProject === 'ALL'
    ? marketingImages
    : marketingImages.filter(img => img.projectId === selectedProject);

  const getProjectName = (projectId: string) => {
    return projects.find(p => p.id === projectId)?.name || 'Unknown Project';
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="animate-spin text-amber-600" size={48} />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Megaphone className="text-amber-600" />
            Global Marketing Hub
          </h2>
          <p className="text-slate-500">Manage all your approved marketing assets and AI captions across all projects.</p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex bg-slate-200 p-1 rounded-lg">
            <button 
              onClick={() => setActiveTab('ASSETS')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === 'ASSETS' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Asset Library
            </button>
            <button 
              onClick={() => setActiveTab('CAMPAIGN_BUILDER')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${activeTab === 'CAMPAIGN_BUILDER' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Campaign Builder
            </button>
          </div>

          <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-sm">
            <Filter size={18} className="text-slate-400" />
            <select 
              className="bg-transparent border-none text-sm font-medium text-slate-700 focus:ring-0 outline-none"
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
            >
              <option value="ALL">All Projects</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {activeTab === 'ASSETS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Approved Images Gallery */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[800px]">
            <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <ImageIcon size={18} className="text-amber-600" />
                Approved Visuals
              </h3>
              <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">
                {filteredImages.length} Assets
              </span>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4">
              {filteredImages.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <ImageIcon size={48} className="mx-auto mb-3 opacity-20" />
                  <p>No approved marketing images found.</p>
                  <p className="text-xs mt-1">Approve images from individual Project Galleries.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {filteredImages.map(img => (
                    <div key={img.id} className="group relative rounded-xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100">
                      {img.type === 'video' ? (
                        <video 
                          src={img.url} 
                          className="w-full h-48 object-cover group-hover:scale-105 transition-transform duration-500"
                          muted
                          loop
                          playsInline
                          onMouseEnter={(e) => e.currentTarget.play()}
                          onMouseLeave={(e) => e.currentTarget.pause()}
                        />
                      ) : (
                        <img 
                          src={img.url} 
                          alt="Marketing Asset" 
                          referrerPolicy="no-referrer"
                          className="w-full h-48 object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      )}
                      
                      {img.type === 'video' && (
                        <div className="absolute top-2 right-2 bg-black/50 text-white p-1 rounded backdrop-blur-sm">
                          <Video size={14} />
                        </div>
                      )}

                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3">
                        <p className="text-white text-xs font-medium truncate mb-2">{getProjectName(img.projectId)}</p>
                        <div className="flex gap-2">
                          <a 
                            href={img.url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="flex-1 bg-white/20 hover:bg-white/40 text-white text-xs py-1.5 rounded backdrop-blur-sm flex items-center justify-center gap-1 transition-colors"
                          >
                            <ExternalLink size={12} /> View Full
                          </a>
                          
                          {img.type === 'image' && (
                            <button 
                              onClick={() => handleAnimateWithVeo(img)}
                              disabled={generatingVeoFor === img.id}
                              className="flex-1 bg-amber-600/80 hover:bg-amber-600 text-white text-xs py-1.5 rounded backdrop-blur-sm flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
                              title="Animate with Google Veo"
                            >
                              {generatingVeoFor === img.id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <PlayCircle size={12} />
                              )}
                              Animate
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* AI Captions & Copy */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[800px]">
            <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Megaphone size={18} className="text-amber-600" />
                AI Generated Copy
              </h3>
              <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">
                {filteredAssets.length} Captions
              </span>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {filteredAssets.length === 0 ? (
                <div className="text-center py-12 text-slate-400">
                  <Megaphone size={48} className="mx-auto mb-3 opacity-20" />
                  <p>No marketing copy generated yet.</p>
                  <p className="text-xs mt-1">Generate copy from the Marketing Studio in any project.</p>
                </div>
              ) : (
                filteredAssets.map(asset => (
                  <div key={asset.id} className="bg-slate-50 border border-slate-200 rounded-xl p-4 hover:border-amber-300 transition-colors">
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 bg-amber-100 px-2 py-1 rounded">
                          {asset.setting || 'General'}
                        </span>
                        <p className="text-xs font-medium text-slate-500 mt-2">{getProjectName(asset.projectId)}</p>
                      </div>
                      <button 
                        onClick={() => handleCopy(asset.content, asset.id)}
                        className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                        title="Copy to clipboard"
                      >
                        {copiedId === asset.id ? <Check size={16} className="text-green-500" /> : <Copy size={16} />}
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {asset.content}
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-200 flex justify-between items-center text-xs text-slate-400">
                      <span>Generated: {new Date(asset.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Step 1: Select Media */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-col h-[800px]">
            <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs">1</span>
              Select Media
            </h3>
            <p className="text-sm text-slate-500 mb-4">Choose up to 10 images or videos to include in this post.</p>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-3">
              {filteredImages.map(img => (
                <div 
                  key={img.id} 
                  onClick={() => toggleCampaignImage(img.id)}
                  className={`relative rounded-lg overflow-hidden cursor-pointer border-2 transition-all bg-slate-100 ${selectedImagesForCampaign.includes(img.id) ? 'border-amber-500 shadow-md' : 'border-transparent hover:border-slate-300'}`}
                >
                  {img.type === 'video' ? (
                    <video 
                      src={img.url} 
                      className="w-full h-32 object-cover"
                      muted
                      playsInline
                    />
                  ) : (
                    <img src={img.url} alt="Selectable" referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                  )}
                  
                  {img.type === 'video' && (
                    <div className="absolute top-2 left-2 bg-black/50 text-white p-1 rounded backdrop-blur-sm">
                      <Video size={12} />
                    </div>
                  )}

                  {selectedImagesForCampaign.includes(img.id) && (
                    <div className="absolute top-2 right-2 bg-amber-500 text-white p-1 rounded-full shadow-sm">
                      <Check size={14} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Step 2: AI Generation */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-col h-[800px]">
            <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs">2</span>
              AI Analysis & Copy
            </h3>
            <p className="text-sm text-slate-500 mb-6">Let AI analyze your selected media to write the perfect caption and hashtags.</p>
            
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center mb-6">
              <Wand2 size={32} className="mx-auto text-amber-500 mb-3" />
              <h4 className="font-medium text-slate-800 mb-1">Generate Campaign</h4>
              <p className="text-xs text-slate-500 mb-4">Selected {selectedImagesForCampaign.length} media items</p>
              
              <div className="flex flex-col gap-3">
                <button 
                  onClick={handleGenerateCampaign}
                  disabled={selectedImagesForCampaign.length === 0 || isGeneratingCampaign}
                  className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {isGeneratingCampaign ? (
                    <><Loader2 size={18} className="animate-spin" /> Analyzing Media...</>
                  ) : (
                    <>Generate Copy</>
                  )}
                </button>

                <button 
                  onClick={handleGenerateMultiVeo}
                  disabled={selectedImagesForCampaign.length === 0 || selectedImagesForCampaign.length > 3 || isGeneratingMultiVeo}
                  className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                  title="Generate a video using up to 3 selected images as reference"
                >
                  {isGeneratingMultiVeo ? (
                    <><Loader2 size={18} className="animate-spin" /> Generating Video...</>
                  ) : (
                    <><Video size={18} /> Generate Video (Max 3)</>
                  )}
                </button>
              </div>
            </div>

            {campaignResult && (
              <div className="flex-1 flex flex-col gap-4">
                <div className="flex-1 bg-white border border-slate-200 rounded-lg p-4 shadow-inner overflow-y-auto">
                  <h5 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Caption</h5>
                  <p className="text-sm text-slate-700 whitespace-pre-wrap mb-4">{campaignResult.caption}</p>
                  
                  <h5 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Hashtags</h5>
                  <p className="text-sm text-blue-600">{campaignResult.hashtags}</p>
                </div>
                <button 
                  onClick={() => handleCopy(`${campaignResult.caption}\n\n${campaignResult.hashtags}`, 'campaign-copy')}
                  className="w-full py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {copiedId === 'campaign-copy' ? <Check size={18} className="text-green-600" /> : <Copy size={18} />}
                  Copy to Clipboard
                </button>
              </div>
            )}
          </div>

          {/* Step 3: Export & Publish */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-col h-[800px]">
            <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs">3</span>
              Export & Publish
            </h3>
            <p className="text-sm text-slate-500 mb-6">Download your compiled media or post directly to social networks.</p>

            {/* Video Preview Placeholder */}
            <div className="w-full aspect-[9/16] bg-slate-900 rounded-xl mb-6 relative overflow-hidden flex items-center justify-center shadow-inner">
              {selectedImagesForCampaign.length > 0 ? (
                <>
                  {marketingImages.find(i => i.id === selectedImagesForCampaign[0])?.type === 'video' ? (
                    <video 
                      src={marketingImages.find(i => i.id === selectedImagesForCampaign[0])?.url} 
                      className="absolute inset-0 w-full h-full object-cover opacity-50"
                      muted
                      autoPlay
                      loop
                      playsInline
                    />
                  ) : (
                    <img 
                      src={marketingImages.find(i => i.id === selectedImagesForCampaign[0])?.url} 
                      className="absolute inset-0 w-full h-full object-cover opacity-50"
                      referrerPolicy="no-referrer"
                      alt="Preview"
                    />
                  )}
                  <div className="z-10 text-center">
                    <Video size={48} className="text-white/80 mx-auto mb-2" />
                    <p className="text-white font-medium">Reel Preview</p>
                    <p className="text-white/60 text-xs">{selectedImagesForCampaign.length} clips</p>
                  </div>
                </>
              ) : (
                <div className="text-slate-500 text-center">
                  <Video size={32} className="mx-auto mb-2 opacity-50" />
                  <p className="text-sm">Select media to preview</p>
                </div>
              )}
            </div>

            <div className="space-y-3 mt-auto">
              <button 
                onClick={handleDownloadMedia}
                disabled={selectedImagesForCampaign.length === 0 || isDownloading}
                className="w-full py-3 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
              >
                {isDownloading ? (
                  <><Loader2 size={18} className="animate-spin" /> Packaging Media...</>
                ) : (
                  <><Download size={18} /> Download Media (ZIP)</>
                )}
              </button>
              
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200"></div>
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-2 text-slate-400 uppercase tracking-wider">Direct Posting</span>
                </div>
              </div>

              <button 
                disabled={true}
                className="w-full py-3 bg-gradient-to-r from-purple-500 to-pink-500 opacity-50 cursor-not-allowed text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                title="Requires Instagram Developer API setup"
              >
                <Instagram size={18} /> Post to Instagram (Setup Required)
              </button>
              
              <button 
                disabled={true}
                className="w-full py-3 bg-blue-600 opacity-50 cursor-not-allowed text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                title="Requires Facebook Developer API setup"
              >
                <Facebook size={18} /> Post to Facebook (Setup Required)
              </button>

              <button 
                disabled={true}
                className="w-full py-3 bg-black opacity-50 cursor-not-allowed text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                title="Requires TikTok Developer API setup"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/>
                </svg>
                Post to TikTok (Setup Required)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
