import React, { useState, useRef } from 'react';
import { User } from '../types';
import { GoogleGenAI } from '@google/genai';
import { Image as ImageIcon, Wand2, Loader2, Download, Maximize, Key } from 'lucide-react';
import { jsPDF } from 'jspdf';

interface MuralsProps {
  user: User;
}

export const Murals: React.FC<MuralsProps> = ({ user }) => {
  const [width, setWidth] = useState<number>(300);
  const [height, setHeight] = useState<number>(250);
  const [unit, setUnit] = useState<'cm' | 'in' | 'm'>('cm');
  const [prompt, setPrompt] = useState('');
  const [referenceImage, setReferenceImage] = useState<{base64: string, mimeType: string, url: string} | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const match = result.match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
      if (match) {
        setReferenceImage({
          url: result,
          mimeType: match[1],
          base64: match[2]
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const getClosestAspectRatio = (w: number, h: number) => {
    const ratios = [
      { name: "1:8", value: 1/8 },
      { name: "1:4", value: 1/4 },
      { name: "9:16", value: 9/16 },
      { name: "3:4", value: 3/4 },
      { name: "1:1", value: 1 },
      { name: "4:3", value: 4/3 },
      { name: "16:9", value: 16/9 },
      { name: "4:1", value: 4/1 },
      { name: "8:1", value: 8/1 }
    ];
    const target = w / h;
    const closest = ratios.reduce((prev, curr) =>
      Math.abs(curr.value - target) < Math.abs(prev.value - target) ? curr : prev
    );
    return closest.name as "1:8" | "1:4" | "9:16" | "3:4" | "1:1" | "4:3" | "16:9" | "4:1" | "8:1";
  };

  const handleGenerate = async () => {
    if (!prompt.trim() && !referenceImage) {
      setErrorMsg("Please provide a prompt or a reference image.");
      return;
    }
    
    if (width <= 0 || height <= 0) {
      setErrorMsg("Please enter valid dimensions.");
      return;
    }

    setIsGenerating(true);
    setResultImage(null);
    setErrorMsg(null);

    try {
      // Check for API key selection
      if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
        await window.aistudio.openSelectKey();
        // We assume success after the dialog is closed
      }

      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
      if (!apiKey) {
//         throw new Error("API Key not found. Please ensure you have selected a valid API Key.");
      }

      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      
      const parts: any[] = [];
      
      if (referenceImage) {
        parts.push({
          inlineData: {
            data: referenceImage.base64,
            mimeType: referenceImage.mimeType,
          }
        });
      }

      const fullPrompt = prompt.trim() 
        ? `${prompt.trim()}. High-resolution, highly detailed mural or wallpaper design, suitable for large format printing.`
        : `A high-resolution, highly detailed mural or wallpaper design, suitable for large format printing.`;
      
      parts.push({ text: fullPrompt });

      const aspectRatio = getClosestAspectRatio(width, height);

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-image-preview',
        contents: {
          parts: parts,
        },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio,
            imageSize: "4K"
          }
        }
      });

      let foundImage = false;
      let textResponse = "";
      
      if (!response.candidates || response.candidates.length === 0) {
        throw new Error(`No candidates returned. Response: ${JSON.stringify(response)}`);
      }

      const finishReason = response.candidates[0].finishReason;
      if (finishReason === 'SAFETY') {
        throw new Error("The generation was blocked by safety filters. Please try a different prompt or reference image.");
      }
      if (finishReason === 'PROHIBITED_CONTENT') {
        throw new Error("The generation was blocked due to prohibited content. Note: The AI cannot generate or process images containing people/faces. Please try a different prompt or reference image.");
      }

      for (const part of response.candidates[0].content?.parts || []) {
        if (part.inlineData) {
          const base64EncodeString = part.inlineData.data;
          const imageUrl = `data:image/jpeg;base64,${base64EncodeString}`;
          setResultImage(imageUrl);
          foundImage = true;
          break;
        } else if (part.text) {
          textResponse += part.text;
        }
      }

      if (!foundImage) {
        console.error("Full response:", response);
        throw new Error(`No image returned. Finish reason: ${finishReason || 'UNKNOWN'}. Model said: ${textResponse}`);
      }

    } catch (error) {
      console.error("Generation Error:", error);
      setErrorMsg(error instanceof Error ? error.message : "Failed to generate mural. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadPDF = () => {
    if (!resultImage) return;

    try {
      let pdfUnit = unit;
      let pdfW = width;
      let pdfH = height;
      
      if (unit === 'm') {
        pdfUnit = 'cm';
        pdfW = width * 100;
        pdfH = height * 100;
      }

      const pdf = new jsPDF({
        orientation: pdfW > pdfH ? 'landscape' : 'portrait',
        unit: pdfUnit as any,
        format: [pdfW, pdfH]
      });

      pdf.addImage(resultImage, 'JPEG', 0, 0, pdfW, pdfH);
      pdf.save(`mural-${width}x${height}${unit}.pdf`);
    } catch (error) {
      console.error("PDF Generation Error:", error);
      setErrorMsg("Failed to generate PDF. The image might be too large or the dimensions invalid.");
    }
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

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
          <Maximize className="text-amber-600" size={32} />
          High-Res Murals & Wallpapers
        </h1>
        <p className="text-slate-500 mt-2 text-lg">
          Generate stunning, 4K resolution artwork perfectly sized for large format printing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Controls Panel */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Maximize size={20} className="text-amber-600" />
              Wall Dimensions
            </h3>
            
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Width</label>
                <input 
                  type="number" 
                  value={width} 
                  onChange={(e) => setWidth(Number(e.target.value))}
                  className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Height</label>
                <input 
                  type="number" 
                  value={height} 
                  onChange={(e) => setHeight(Number(e.target.value))}
                  className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Unit</label>
              <select 
                value={unit} 
                onChange={(e) => setUnit(e.target.value as 'cm' | 'in' | 'm')}
                className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none bg-white"
              >
                <option value="cm">Centimeters (cm)</option>
                <option value="in">Inches (in)</option>
                <option value="m">Meters (m)</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
            <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
              <Wand2 size={20} className="text-amber-600" />
              Design Prompt
            </h3>
            
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
              <textarea 
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g., A lush tropical rainforest with vibrant exotic birds and misty sunlight filtering through the canopy..."
                className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none resize-none h-32"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Reference Image (Optional)</label>
              <input 
                type="file" 
                accept="image/*" 
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden" 
              />
              
              {referenceImage ? (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 group">
                  <img src={referenceImage.url} alt="Reference" referrerPolicy="no-referrer" className="w-full h-32 object-cover" />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button 
                      onClick={() => setReferenceImage(null)}
                      className="bg-white text-red-600 px-3 py-1.5 rounded-lg text-sm font-medium"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-4 border-2 border-dashed border-slate-300 rounded-xl text-slate-500 hover:bg-slate-50 hover:border-amber-500 hover:text-amber-600 transition-colors flex flex-col items-center justify-center gap-2"
                >
                  <ImageIcon size={24} />
                  <span className="text-sm font-medium">Upload Reference Image</span>
                </button>
              )}
            </div>
          </div>

          <button 
            onClick={handleGenerate}
            disabled={isGenerating || (!prompt.trim() && !referenceImage)}
            className="w-full py-4 bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white rounded-xl font-bold text-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            {isGenerating ? (
              <><Loader2 size={24} className="animate-spin" /> Generating 4K Mural...</>
            ) : (
              <><Wand2 size={24} /> Generate High-Res Mural</>
            )}
          </button>
          
          <div className="bg-blue-50 text-blue-800 p-4 rounded-xl text-sm flex items-start gap-3 border border-blue-100">
            <Key className="shrink-0 mt-0.5" size={18} />
            <p>
              <strong>Note:</strong> Generating 4K images requires a paid Google Cloud API Key. You will be prompted to select your key when generating.
            </p>
          </div>
        </div>

        {/* Result Panel */}
        <div className="lg:col-span-8 flex flex-col">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex-1 flex flex-col">
            <div className="p-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-slate-800">Preview</h3>
              {resultImage && (
                <button 
                  onClick={handleDownloadPDF}
                  className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors shadow-sm"
                >
                  <Download size={16} />
                  Download Print-Ready PDF
                </button>
              )}
            </div>
            
            <div className="flex-1 bg-slate-100 p-6 flex items-center justify-center min-h-[500px] relative">
              {isGenerating ? (
                <div className="flex flex-col items-center text-slate-500">
                  <Loader2 size={48} className="animate-spin text-amber-500 mb-4" />
                  <p className="font-medium text-lg">Rendering 4K Masterpiece...</p>
                  <p className="text-sm mt-2 text-slate-400">This may take up to 30 seconds for ultra-high resolution.</p>
                </div>
              ) : resultImage ? (
                <div className="relative w-full h-full flex items-center justify-center">
                  <img 
                    src={resultImage} 
                    alt="Generated Mural" 
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain shadow-lg rounded-sm"
                    style={{
                      aspectRatio: `${width} / ${height}`
                    }}
                  />
                  <div className="absolute bottom-4 left-4 bg-black/70 text-white text-xs px-3 py-1.5 rounded-md backdrop-blur-sm">
                    {width} {unit} × {height} {unit} (4K Resolution)
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center text-slate-400 text-center max-w-sm">
                  <ImageIcon size={64} className="mb-4 opacity-20" />
                  <p className="font-medium text-slate-500 text-lg">Ready to create</p>
                  <p className="text-sm mt-2">Enter your wall dimensions and a prompt to generate a high-resolution mural.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
