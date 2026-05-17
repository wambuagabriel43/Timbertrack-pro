import React, { useState, useRef, useEffect } from 'react';
import { User } from '../types';
import { GoogleGenAI } from '@google/genai';
import { Upload, Image as ImageIcon, Wand2, Loader2, Sofa, Home, Download, PenTool, Eraser, X, Clock } from 'lucide-react';

interface VisualizerProps {
  user: User;
}

type Mode = 'DECORATE' | 'FURNITURE';

interface HistoryItem {
  id: string;
  imageUrl: string;
  prompt: string;
  type: 'DECORATE' | 'FURNITURE' | 'EDIT';
  timestamp: number;
}

export const Visualizer: React.FC<VisualizerProps> = ({ user }) => {
  const [mode, setMode] = useState<Mode>('DECORATE');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [base64Data, setBase64Data] = useState<string>('');
  const [furniturePrompt, setFurniturePrompt] = useState('');
  const [furnitureImages, setFurnitureImages] = useState<{base64: string, mimeType: string, url: string}[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const furnitureInputRef = useRef<HTMLInputElement>(null);
  
  // Modal State
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  // Load history from localStorage on mount
  useEffect(() => {
    const savedHistory = localStorage.getItem('visualizer_history');
    if (savedHistory) {
      try {
        setHistory(JSON.parse(savedHistory));
      } catch (e) {
        console.error("Failed to parse history", e);
      }
    }
  }, []);

  // Save history to localStorage when it changes
  useEffect(() => {
    localStorage.setItem('visualizer_history', JSON.stringify(history));
  }, [history]);

  // Edit Mode State
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [brushSize, setBrushSize] = useState(40);
  const [isDrawing, setIsDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (isEditing && resultImage && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        if (ctx) {
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
        }
      };
      img.src = resultImage;
    }
  }, [isEditing, resultImage]);

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    let clientX, clientY;
    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }
    
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setIsDrawing(true);
    const { x, y } = getCoordinates(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isDrawing) return;
    const { x, y } = getCoordinates(e);
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.lineWidth = brushSize;
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.5)'; // Amber-500 semi-transparent
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };
  
  const clearMask = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const handleApplyEdit = async () => {
    if (!editPrompt.trim() || !resultImage) return;
    setIsGenerating(true);

    try {
      const apiKey = process.env.GEMINI_API_KEY;
//       if (!apiKey) throw new Error("API Key not found");
      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });

      const base64Image = resultImage.split(',')[1];
      const mimeType = resultImage.match(/^data:(image\/[a-zA-Z+]+);base64,/)?.[1] || 'image/jpeg';

      const parts: any[] = [
        {
          inlineData: {
            data: base64Image,
            mimeType: mimeType
          }
        }
      ];

      const canvas = canvasRef.current;
      let hasMask = false;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const pixelBuffer = new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
          hasMask = pixelBuffer.some(color => color !== 0);
        }
      }

      if (hasMask && canvas) {
        const compositeCanvas = document.createElement('canvas');
        compositeCanvas.width = canvas.width;
        compositeCanvas.height = canvas.height;
        const compositeCtx = compositeCanvas.getContext('2d');
        if (compositeCtx) {
          const img = new Image();
          await new Promise((resolve, reject) => { 
            img.onload = resolve; 
            img.onerror = reject;
            img.src = resultImage;
          });
          compositeCtx.drawImage(img, 0, 0);
          compositeCtx.drawImage(canvas, 0, 0);
          
          const compositeDataUrl = compositeCanvas.toDataURL('image/jpeg');
          const compositeBase64 = compositeDataUrl.split(',')[1];
          
          parts[0] = {
            inlineData: {
              data: compositeBase64,
              mimeType: 'image/jpeg'
            }
          };
        }
      }

      let finalPrompt = editPrompt;
      if (hasMask) {
        finalPrompt = `Edit this image: ${editPrompt}. The yellow drawing shows where to apply the edit.`;
      } else {
        finalPrompt = `Edit this image: ${editPrompt}`;
      }

      parts.push({ text: finalPrompt });

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts }
      });

      if (!response.candidates || response.candidates.length === 0) {
        console.error("No candidates in response:", response);
        throw new Error(`No candidates returned from the model. Response: ${JSON.stringify(response)}`);
      }

      const finishReason = response.candidates[0].finishReason;
      if (finishReason === 'SAFETY') {
        throw new Error("The edit was blocked by safety filters. Please try a different prompt or edit.");
      }

      let foundImage = false;
      let textResponse = "";
      for (const part of response.candidates[0].content?.parts || []) {
        if (part.inlineData) {
          const newImageUrl = `data:image/jpeg;base64,${part.inlineData.data}`;
          setResultImage(newImageUrl);
          
          // Add to history
          const newHistoryItem: HistoryItem = {
            id: Date.now().toString(),
            imageUrl: newImageUrl,
            prompt: finalPrompt,
            type: 'EDIT',
            timestamp: Date.now()
          };
          setHistory(prev => [newHistoryItem, ...prev]);
          
          setIsEditing(false);
          setEditPrompt('');
          foundImage = true;
          break;
        } else if (part.text) {
          textResponse += part.text;
        }
      }

      if (!foundImage) {
        console.error("Full response:", response);
        throw new Error(`No image returned. Finish reason: ${finishReason}. Model said: ${textResponse}`);
      }

    } catch (error) {
      console.error("Edit Error:", error);
      setErrorMsg(error instanceof Error ? error.message : "Failed to apply edit. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      setSelectedImage(result);
      
      // Extract base64 data and mime type
      const match = result.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      if (match) {
        setMimeType(match[1]);
        setBase64Data(match[2]);
      }
      setResultImage(null); // Clear previous result
    };
    reader.readAsDataURL(file);
  };

  const handleFurnitureImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const remainingSlots = 3 - furnitureImages.length;
    const filesToProcess = files.slice(0, remainingSlots);

    filesToProcess.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        const match = result.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
        if (match) {
          setFurnitureImages(prev => [...prev, {
            url: result,
            mimeType: match[1],
            base64: match[2]
          }]);
        }
      };
      reader.readAsDataURL(file);
    });
    
    // Reset input
    if (furnitureInputRef.current) {
      furnitureInputRef.current.value = '';
    }
  };

  const removeFurnitureImage = (index: number) => {
    setFurnitureImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleGenerate = async () => {
    if (!base64Data) return;
    
    setIsGenerating(true);
    setResultImage(null);

    try {
      const apiKey = process.env.GEMINI_API_KEY;
//       if (!apiKey) throw new Error("API Key not found");

      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      
      let promptText = "";
      const parts: any[] = [
        {
          inlineData: {
            data: base64Data,
            mimeType: mimeType,
          },
        }
      ];

      if (mode === 'DECORATE') {
        promptText = "Decorate this empty room with modern, stylish furniture and decor. Make it look like a high-end interior design magazine photo, keeping the original room structure intact.";
      } else {
        if (!furniturePrompt.trim() && furnitureImages.length === 0) {
          setErrorMsg("Please describe the furniture or upload at least one reference image.");
          setIsGenerating(false);
          return;
        }
        
        promptText = "Add custom furniture to this room in a natural, realistic way, matching the lighting and perspective.";
        
        if (furniturePrompt.trim()) {
          promptText += ` Description: ${furniturePrompt}`;
        }
        
        if (furnitureImages.length > 0) {
          promptText += ` Please use the additional reference images provided to guide the design and style of the furniture to be placed in the room.`;
          
          furnitureImages.forEach((img) => {
            parts.push({
              inlineData: {
                data: img.base64,
                mimeType: img.mimeType,
              }
            });
          });
        }
      }

      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: parts,
        },
      });

      let foundImage = false;
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          const imageUrl = `data:image/jpeg;base64,${base64EncodeString}`;
          setResultImage(imageUrl);
          
          // Add to history
          const newHistoryItem: HistoryItem = {
            id: Date.now().toString(),
            imageUrl: imageUrl,
            prompt: promptText,
            type: mode,
            timestamp: Date.now()
          };
          setHistory(prev => [newHistoryItem, ...prev]);
          
          foundImage = true;
          break;
        }
      }

      if (!foundImage) {
        throw new Error("No image returned from the model.");
      }

    } catch (error) {
      console.error("Generation Error:", error);
      setErrorMsg(error instanceof Error ? error.message : "Failed to generate image. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!resultImage) return;
    const link = document.createElement('a');
    link.href = resultImage;
    link.download = `visualizer_${Date.now()}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-6xl mx-auto relative">
      {/* Error Modal */}
      {errorMsg && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-red-600 mb-2">Error</h3>
            <p className="text-slate-700 mb-6">{errorMsg}</p>
            <div className="flex justify-end">
              <button 
                onClick={() => setErrorMsg(null)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Clear Modal */}
      {confirmClear && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-slate-800 mb-2">Clear History</h3>
            <p className="text-slate-700 mb-6">Are you sure you want to clear your entire generation history? This cannot be undone.</p>
            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setConfirmClear(false)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={() => {
                  setHistory([]);
                  setConfirmClear(false);
                }}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition-colors"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
          <Wand2 className="text-amber-600" size={32} />
          Space & Furniture Visualizer
        </h1>
        <p className="text-slate-500 mt-2 text-lg">
          Upload a photo of your space and let AI decorate it or place custom furniture inside.
        </p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Mode Selector */}
        <div className="flex border-b border-slate-200">
          <button
            onClick={() => setMode('DECORATE')}
            className={`flex-1 py-4 px-6 flex items-center justify-center gap-2 font-medium transition-colors ${
              mode === 'DECORATE' 
                ? 'bg-amber-50 text-amber-700 border-b-2 border-amber-600' 
                : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <Home size={20} />
            Decorate Empty Room
          </button>
          <button
            onClick={() => setMode('FURNITURE')}
            className={`flex-1 py-4 px-6 flex items-center justify-center gap-2 font-medium transition-colors ${
              mode === 'FURNITURE' 
                ? 'bg-amber-50 text-amber-700 border-b-2 border-amber-600' 
                : 'text-slate-500 hover:bg-slate-50'
            }`}
          >
            <Sofa size={20} />
            Place Custom Furniture
          </button>
        </div>

        <div className="p-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Input Section */}
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-lg font-bold text-slate-800 mb-3">1. Upload Photo</h3>
                
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                    selectedImage ? 'border-amber-400 bg-amber-50' : 'border-slate-300 hover:border-amber-400 hover:bg-slate-50'
                  }`}
                >
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleImageUpload} 
                    accept="image/*" 
                    className="hidden" 
                  />
                  
                  {selectedImage ? (
                    <div className="relative aspect-video w-full overflow-hidden rounded-lg">
                      <img src={selectedImage} alt="Selected room" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                        <span className="text-white font-medium flex items-center gap-2">
                          <Upload size={18} /> Change Photo
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-8">
                      <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mb-4">
                        <ImageIcon size={32} />
                      </div>
                      <p className="font-medium text-slate-700">Click to upload a photo</p>
                      <p className="text-sm text-slate-500 mt-1">JPG, PNG up to 5MB</p>
                    </div>
                  )}
                </div>
              </div>

              {mode === 'FURNITURE' && (
                <div className="flex flex-col gap-6">
                  <div>
                    <h3 className="text-lg font-bold text-slate-800 mb-3">2. Describe Furniture</h3>
                    <textarea
                      value={furniturePrompt}
                      onChange={(e) => setFurniturePrompt(e.target.value)}
                      placeholder="e.g., A rustic solid oak coffee table with black metal hairpin legs in the center of the room."
                      className="w-full p-4 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none resize-none h-32"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-lg font-bold text-slate-800">3. Upload Furniture Images (Optional)</h3>
                      <span className="text-xs font-bold bg-slate-100 text-slate-500 px-2 py-1 rounded-full">
                        {furnitureImages.length}/3
                      </span>
                    </div>
                    <p className="text-sm text-slate-500 mb-3">Upload up to 3 reference images of the furniture pieces you want to include.</p>
                    
                    <div className="flex gap-3 overflow-x-auto pb-2">
                      {furnitureImages.map((img, index) => (
                        <div key={index} className="relative w-24 h-24 flex-shrink-0 rounded-lg overflow-hidden border border-slate-200 group">
                          <img src={img.url} alt={`Furniture ${index + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          <button
                            onClick={() => removeFurnitureImage(index)}
                            className="absolute top-1 right-1 bg-black/60 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-500"
                            title="Remove image"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                          </button>
                        </div>
                      ))}
                      
                      {furnitureImages.length < 3 && (
                        <div 
                          onClick={() => furnitureInputRef.current?.click()}
                          className="w-24 h-24 flex-shrink-0 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:border-amber-400 hover:text-amber-500 hover:bg-amber-50 cursor-pointer transition-colors"
                        >
                          <Upload size={20} className="mb-1" />
                          <span className="text-xs font-medium">Add</span>
                          <input 
                            type="file" 
                            ref={furnitureInputRef} 
                            onChange={handleFurnitureImageUpload} 
                            accept="image/*" 
                            multiple
                            className="hidden" 
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <button
                onClick={handleGenerate}
                disabled={!selectedImage || isGenerating || (mode === 'FURNITURE' && !furniturePrompt.trim() && furnitureImages.length === 0)}
                className="w-full py-4 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-xl font-bold text-lg transition-colors flex items-center justify-center gap-2 mt-auto"
              >
                {isGenerating ? (
                  <><Loader2 size={24} className="animate-spin" /> Generating Magic...</>
                ) : (
                  <><Wand2 size={24} /> {mode === 'DECORATE' ? 'Decorate Room' : 'Place Furniture'}</>
                )}
              </button>
            </div>

            {/* Output Section */}
            <div className="flex flex-col">
              <h3 className="text-lg font-bold text-slate-800 mb-3">Result</h3>
              
              <div className="flex-1 bg-slate-100 rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center min-h-[400px]">
                {isGenerating ? (
                  <div className="flex flex-col items-center text-slate-500">
                    <Loader2 size={48} className="animate-spin text-amber-500 mb-4" />
                    <p className="font-medium">AI is working its magic...</p>
                    <p className="text-sm mt-2">This usually takes 10-15 seconds.</p>
                  </div>
                ) : resultImage ? (
                  isEditing ? (
                    <div className="flex flex-col w-full h-full p-4 bg-white">
                      <div className="flex justify-between items-center mb-4">
                        <h4 className="font-bold text-slate-800 flex items-center gap-2">
                          <PenTool size={18} className="text-amber-600" /> Edit Image
                        </h4>
                        <div className="flex gap-2">
                          <button onClick={clearMask} className="px-3 py-1.5 text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg flex items-center gap-1 transition-colors">
                            <Eraser size={14} /> Clear Mask
                          </button>
                          <button onClick={() => setIsEditing(false)} className="px-3 py-1.5 text-sm bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg flex items-center gap-1 transition-colors">
                            <X size={14} /> Cancel
                          </button>
                        </div>
                      </div>
                      
                      <div className="flex-1 overflow-hidden flex items-center justify-center bg-slate-100 rounded-lg mb-4 border border-slate-200 relative">
                        <div className="relative inline-block max-w-full max-h-full">
                          <img src={resultImage} alt="To edit" referrerPolicy="no-referrer" className="w-auto h-auto max-w-full max-h-[350px] object-contain pointer-events-none" />
                          <canvas
                            ref={canvasRef}
                            onMouseDown={startDrawing}
                            onMouseMove={draw}
                            onMouseUp={stopDrawing}
                            onMouseLeave={stopDrawing}
                            onTouchStart={startDrawing}
                            onTouchMove={draw}
                            onTouchEnd={stopDrawing}
                            className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-3">
                        <div className="flex items-center gap-3 bg-slate-50 p-2 rounded-lg border border-slate-200">
                          <label className="text-sm font-medium text-slate-700 whitespace-nowrap">Brush Size:</label>
                          <input type="range" min="10" max="100" value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="flex-1 accent-amber-500" />
                        </div>
                        <textarea
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          placeholder="Describe the edits (e.g., 'Change the wall color to blue'). Draw on the image to restrict edits to a specific area."
                          className="w-full p-3 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none resize-none h-20 text-sm"
                        />
                        <button
                          onClick={handleApplyEdit}
                          disabled={!editPrompt.trim() || isGenerating}
                          className="w-full py-2.5 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-lg font-bold transition-colors flex items-center justify-center gap-2"
                        >
                          <Wand2 size={18} /> Apply Edit
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full h-full group flex items-center justify-center p-4">
                      <img src={resultImage} alt="Generated result" referrerPolicy="no-referrer" className="max-w-full max-h-[500px] object-contain shadow-sm rounded-lg" />
                      <div className="absolute top-6 right-6 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
                        <button 
                          onClick={() => setIsEditing(true)}
                          className="bg-white text-slate-800 hover:bg-slate-50 p-2 rounded-lg shadow-md flex items-center gap-2 font-medium text-sm transition-colors"
                        >
                          <PenTool size={16} /> Edit
                        </button>
                        <button 
                          onClick={handleDownload}
                          className="bg-white text-slate-800 hover:bg-slate-50 p-2 rounded-lg shadow-md flex items-center gap-2 font-medium text-sm transition-colors"
                        >
                          <Download size={16} /> Download
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="flex flex-col items-center text-slate-400 p-8 text-center">
                    <ImageIcon size={64} className="mb-4 opacity-20" />
                    <p className="font-medium text-slate-500">Your visualized space will appear here</p>
                    <p className="text-sm mt-2">Upload a photo and click generate to start.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* History Gallery */}
      {history.length > 0 && (
        <div className="mt-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
              <Clock className="text-amber-600" size={24} />
              Your Generation History
            </h2>
            <button 
              onClick={() => setConfirmClear(true)}
              className="text-sm text-red-500 hover:text-red-600 font-medium"
            >
              Clear History
            </button>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {history.map((item) => (
              <div key={item.id} className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
                <div className="relative aspect-video bg-slate-100 group">
                  <img src={item.imageUrl} alt={item.prompt} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                    <button 
                      onClick={() => {
                        const link = document.createElement('a');
                        link.href = item.imageUrl;
                        link.download = `visualizer_${item.id}.jpg`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                      }}
                      className="bg-white text-slate-800 p-2 rounded-lg shadow-md hover:bg-slate-50 transition-colors"
                      title="Download"
                    >
                      <Download size={18} />
                    </button>
                    <button 
                      onClick={() => {
                        setResultImage(item.imageUrl);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="bg-amber-600 text-white p-2 rounded-lg shadow-md hover:bg-amber-700 transition-colors"
                      title="Load into Editor"
                    >
                      <PenTool size={18} />
                    </button>
                  </div>
                  <div className="absolute top-2 left-2">
                    <span className="bg-black/60 text-white text-xs font-bold px-2 py-1 rounded-md backdrop-blur-sm">
                      {item.type}
                    </span>
                  </div>
                </div>
                <div className="p-4 flex-1 flex flex-col">
                  <p className="text-sm text-slate-600 line-clamp-3 flex-1" title={item.prompt}>
                    {item.prompt || "No prompt provided"}
                  </p>
                  <p className="text-xs text-slate-400 mt-3 pt-3 border-t border-slate-100">
                    {new Date(item.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
