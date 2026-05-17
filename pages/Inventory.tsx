import React, { useState, useEffect } from 'react';
import { User, InventoryItem } from '../types';
import { Search, Wrench, Box, Plus, Edit2, Trash2, X, AlertCircle, Package, ShoppingBag, Upload, Loader2, DollarSign, Printer, Minus } from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, query, onSnapshot, addDoc, updateDoc, deleteDoc, doc, orderBy } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist';
import QRCode from 'react-qr-code';


// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

import { useCurrency } from '../contexts/CurrencyContext';

interface InventoryProps {
  user: User;
}

export const Inventory: React.FC<InventoryProps> = () => {
  const { formatMoney } = useCurrency();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'WORKSHOP' | 'SHOP'>('WORKSHOP');
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // AI Import State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewItems, setPreviewItems] = useState<Partial<InventoryItem>[]>([]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<InventoryItem>>({
    name: '',
    category: 'Consumable',
    quantity: 0,
    unit: 'ea',
    location: '',
    status: 'Available',
    price: 0,
    description: ''
  });

  // Delete Confirmation State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [itemsToDelete, setItemsToDelete] = useState<string[]>([]);

  // Label Printing State
  const [labelItem, setLabelItem] = useState<InventoryItem | null>(null);



  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingImage(true);
    try {
        const storageRef = ref(storage, `inventory/images/${Date.now()}_${file.name}`);
        const uploadTask = await uploadBytesResumable(storageRef, file);
        const downloadUrl = await getDownloadURL(uploadTask.ref);
        
        setFormData(prev => ({ ...prev, imageUrl: downloadUrl }));
    } catch (error) {
        console.error("Error uploading image:", error instanceof Error ? error.message : String(error));
        alert("Failed to upload image.");
    } finally {
        setIsUploadingImage(false);
    }
  };

  // 1. Real-time Fetch
  useEffect(() => {
    const q = query(collection(db, 'inventory'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedItems = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as InventoryItem[];
      setItems(fetchedItems);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // 2. Filter Logic
  const filteredItems = items.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          item.location.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          item.category.toLowerCase().includes(searchTerm.toLowerCase());
    
    if (activeTab === 'WORKSHOP') {
        return matchesSearch && item.category !== 'Shop Product';
    } else {
        return matchesSearch && item.category === 'Shop Product';
    }
  });

  // Pagination Logic
  const totalPages = Math.ceil(filteredItems.length / itemsPerPage);
  const paginatedItems = filteredItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // 3. Handlers
  const handleOpenAdd = () => {
    setEditingId(null);
    setFormData({
      name: '',
      category: activeTab === 'SHOP' ? 'Shop Product' : 'Consumable',
      quantity: 0,
      unit: 'ea',
      location: '',
      status: activeTab === 'SHOP' ? 'For Sale' : 'Available',
      price: 0,
      description: ''
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: InventoryItem) => {
    setEditingId(item.id);
    setFormData({ ...item });
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    setItemsToDelete([id]);
    setIsDeleteModalOpen(true);
  };

  const handleBulkDelete = () => {
    if (selectedItems.length === 0) return;
    setItemsToDelete(selectedItems);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    try {
        const batch = itemsToDelete.map(id => deleteDoc(doc(db, 'inventory', id)));
        await Promise.all(batch);
        
        // Clear selection if bulk delete
        if (itemsToDelete.length > 1) {
            setSelectedItems([]);
        } else {
            // If single delete, remove from selection if present
            setSelectedItems(prev => prev.filter(id => id !== itemsToDelete[0]));
        }
        
        setIsDeleteModalOpen(false);
        setItemsToDelete([]);
        // Optional: Show success toast
    } catch (err) {
        console.error("Error deleting items:", err);
        alert("Failed to delete items.");
    }
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === paginatedItems.length) {
        setSelectedItems([]);
    } else {
        setSelectedItems(paginatedItems.map(i => i.id));
    }
  };

  const toggleSelectItem = (id: string) => {
    if (selectedItems.includes(id)) {
        setSelectedItems(selectedItems.filter(i => i !== id));
    } else {
        setSelectedItems([...selectedItems, id]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingId) {
        // Update
        const itemRef = doc(db, 'inventory', editingId);
        await updateDoc(itemRef, formData);
      } else {
        // Create
        await addDoc(collection(db, 'inventory'), {
            ...formData,
            quantity: Number(formData.quantity),
            price: Number(formData.price || 0)
        });
      }
      setIsModalOpen(false);
    } catch (err) {
      console.error("Error saving item:", err);
      alert("Failed to save item.");
    }
  };

  const handleUpdateQuantity = async (id: string, currentQuantity: number, change: number) => {
    try {
        const itemRef = doc(db, 'inventory', id);
        const newQuantity = Math.max(0, currentQuantity + change);
        await updateDoc(itemRef, { quantity: newQuantity });
    } catch (err) {
        console.error("Error updating quantity:", err);
    }
  };

  const handlePrintLabel = (item: InventoryItem) => {
      setLabelItem(item);
      // Wait for render then print
      setTimeout(() => {
          window.print();
      }, 500);
  };

  const handleAutoFillDescription = async () => {
    if (!formData.imageUrl) return;
    setIsAutoFilling(true);
    try {
        const response = await fetch(formData.imageUrl);
        const blob = await response.blob();
        
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        const base64Image = await new Promise<string>((resolve) => {
            reader.onloadend = () => resolve(reader.result?.toString().split(',')[1] || '');
        });

        const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
        const aiResponse = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: [{
                role: 'user',
                parts: [
                    { text: 'Analyze this tool or inventory item. Provide a short, detailed description suitable for an inventory tracking system (max 2 sentences). Output ONLY the description text.' },
                    { inlineData: { mimeType: blob.type, data: base64Image } }
                ]
            }]
        });
        
        if (aiResponse.text) {
            setFormData(prev => ({ ...prev, description: aiResponse.text?.trim() }));
        }
    } catch (error) {
        console.error("Error auto-filling description:", error);
        alert("Failed to auto-fill description. Make sure the image is accessible.");
    } finally {
        setIsAutoFilling(false);
    }
  };

  // AI Catalogue Import
  const handleProcessCatalogue = async () => {
    if (!importFile) return;
    setIsProcessing(true);

    try {
      // 1. Upload Image (Full Page)
      const storageRef = ref(storage, `catalogues/${Date.now()}_${importFile.name}`);
      const uploadTask = await uploadBytesResumable(storageRef, importFile);
      const fullPageUrl = await getDownloadURL(uploadTask.ref);

      // 2. Convert to Base64 for Gemini
      const reader = new FileReader();
      reader.readAsDataURL(importFile);
      reader.onloadend = async () => {
        const base64Data = reader.result?.toString().split(',')[1];
        if (!base64Data) return;

        // 3. Call Gemini
        const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
        
        const prompt = `
          Analyze this product catalogue page. Extract all products visible.
          Return a STRICT JSON array where each object has:
          - name: string
          - price: number (extract value only)
          - description: string (detailed visual description of the item)
          - category: 'Shop Product'
          - unit: 'ea'
          - status: 'For Sale'
          - box_2d: [ymin, xmin, ymax, xmax] (The bounding box of the product image, normalized 0-1 float scale. Example: [0.1, 0.2, 0.3, 0.4])
          
          Important: 
          1. Accurately identify the bounding box for the *image* of each product so I can crop it.
          2. Return ONLY the JSON array. No markdown formatting, no code blocks, no explanation.
        `;

        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: [{
                role: 'user',
                parts: [
                    { text: prompt },
                    { inlineData: { mimeType: importFile.type, data: base64Data } }
                ]
            }]
        });

        const text = response.text || '';
        console.log("AI Raw Response:", text); // Debug log

        let products = [];
        try {
            // Robust JSON extraction: Find the first valid JSON array
            const jsonStart = text.indexOf('[');
            if (jsonStart === -1) {
                throw new Error("No JSON array found in response");
            }

            let jsonEnd = -1;
            let balance = 0;
            let inString = false;
            let escape = false;

            // Iterate to find the matching closing bracket for the first array
            for (let i = jsonStart; i < text.length; i++) {
                const char = text[i];
                
                if (escape) {
                    escape = false;
                    continue;
                }
                
                if (char === '\\') {
                    escape = true;
                    continue;
                }
                
                if (char === '"') {
                    inString = !inString;
                    continue;
                }
                
                if (!inString) {
                    if (char === '[') {
                        balance++;
                    } else if (char === ']') {
                        balance--;
                        if (balance === 0) {
                            jsonEnd = i;
                            break;
                        }
                    }
                }
            }

            if (jsonEnd === -1) {
                // Fallback: If balancing fails, try the last closing bracket
                jsonEnd = text.lastIndexOf(']');
            }

            if (jsonEnd === -1) {
                 throw new Error("No closing bracket found for JSON array");
            }

            const jsonStr = text.substring(jsonStart, jsonEnd + 1);
            products = JSON.parse(jsonStr);
        } catch (parseError) {
            console.error("JSON Parse Error:", parseError);
            console.error("Failed JSON String:", text);
            alert("Failed to parse AI response. See console for details.");
            setIsProcessing(false);
            return;
        }

        // 4. Process Images (Crop & Upload)
        console.log("Processing images for", products.length, "products");

        // Prepare Source for Cropping (PDF Page 1 or Image)
        let sourceElement: HTMLImageElement | HTMLCanvasElement | null = null;
        let sourceWidth = 0;
        let sourceHeight = 0;

        try {
            if (importFile.type === 'application/pdf') {
                const arrayBuffer = await importFile.arrayBuffer();
                const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
                const page = await pdf.getPage(1);
                const viewport = page.getViewport({ scale: 2.0 }); // Higher scale for quality
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                
                if (context) {
                    await page.render({ canvasContext: context, viewport: viewport } as any).promise;
                    sourceElement = canvas;
                    sourceWidth = viewport.width;
                    sourceHeight = viewport.height;
                }
            } else if (importFile.type.startsWith('image/')) {
                const img = new Image();
                img.src = URL.createObjectURL(importFile);
                await new Promise((resolve, reject) => {
                    img.onload = () => resolve(true);
                    img.onerror = () => reject(new Error("Failed to load image source"));
                });
                sourceElement = img;
                sourceWidth = img.naturalWidth;
                sourceHeight = img.naturalHeight;
            }
        } catch (err) {
            console.error("Failed to prepare source for cropping:", err instanceof Error ? err.message : "Unknown error");
        }

        const processedProducts = await Promise.all(products.map(async (p: { name: string; box_2d?: number[] }) => {
            let imageUrl = fullPageUrl; // Default to full page if cropping fails

            // Only attempt crop if we have a valid source and coordinates
            if (sourceElement && p.box_2d && Array.isArray(p.box_2d) && p.box_2d.length === 4) {
                try {
                    console.log(`Cropping image for ${p.name} with box:`, p.box_2d);
                    
                    const [ymin, xmin, ymax, xmax] = p.box_2d;
                    const canvas = document.createElement('canvas');

                    const cropX = xmin * sourceWidth;
                    const cropY = ymin * sourceHeight;
                    const cropWidth = (xmax - xmin) * sourceWidth;
                    const cropHeight = (ymax - ymin) * sourceHeight;

                    // Add some padding/margin (5%)
                    const padding = 0.05;
                    const padX = cropWidth * padding;
                    const padY = cropHeight * padding;

                    // Ensure we don't go out of bounds
                    const finalX = Math.max(0, cropX - padX);
                    const finalY = Math.max(0, cropY - padY);
                    const finalW = Math.min(sourceWidth - finalX, cropWidth + (padX * 2));
                    const finalH = Math.min(sourceHeight - finalY, cropHeight + (padY * 2));

                    if (finalW <= 0 || finalH <= 0) {
                        console.warn("Invalid crop dimensions for", p.name, finalW, finalH);
                        throw new Error("Invalid crop dimensions");
                    }

                    canvas.width = finalW;
                    canvas.height = finalH;
                    const ctx = canvas.getContext('2d');
                    
                    if (ctx) {
                        // Draw from sourceElement (Canvas or Image)
                        ctx.drawImage(sourceElement, finalX, finalY, finalW, finalH, 0, 0, finalW, finalH);
                        
                        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
                        
                        if (blob) {
                            const cropRef = ref(storage, `inventory/cropped/${Date.now()}_${p.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.jpg`);
                            const cropUpload = await uploadBytesResumable(cropRef, blob);
                            imageUrl = await getDownloadURL(cropUpload.ref);
                            console.log("Cropped image uploaded:", imageUrl);
                        } else {
                            console.warn("Failed to create blob for", p.name);
                        }
                    }
                } catch (imgErr) {
                    console.error("Image cropping failed for", p.name, imgErr instanceof Error ? imgErr.message : "Unknown error");
                }
            } else {
                console.log("Skipping crop for", p.name, "Type:", importFile.type, "Box:", p.box_2d);
            }

            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            const { box_2d: _unusedBox, ...cleanProduct } = p;
            return {
                ...cleanProduct,
                quantity: 0,
                location: 'Shop Floor',
                imageUrl: imageUrl,
            };
        }));

        setPreviewItems(processedProducts);
        setIsProcessing(false);
      };

    } catch (error) {
      console.error("AI Import Error:", error instanceof Error ? error.message : String(error));
      alert("Failed to process catalogue. Please try again.");
      setIsProcessing(false);
    }
  };

  const handleSaveImport = async () => {
    try {
        const batch = previewItems.map(item => addDoc(collection(db, 'inventory'), item));
        await Promise.all(batch);
        setIsImportModalOpen(false);
        setPreviewItems([]);
        setImportFile(null);
        alert("Catalogue imported successfully!");
    } catch (error) {
        console.error("Save Import Error:", error instanceof Error ? error.message : String(error));
        alert("Failed to save imported items.");
    }
  };

  const getStatusColor = (status: string | undefined) => {
      switch(status) {
          case 'Available': return 'bg-green-100 text-green-800 border-green-200';
          case 'For Sale': return 'bg-purple-100 text-purple-800 border-purple-200';
          case 'Checked Out': return 'bg-amber-100 text-amber-800 border-amber-200';
          case 'Maintenance': return 'bg-red-100 text-red-800 border-red-200';
          default: return 'bg-slate-100 text-slate-800 border-slate-200';
      }
  };

  return (
    <div className="space-y-6">
      {/* Header & Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
            <h2 className="text-2xl font-bold text-slate-900">Inventory & Tools</h2>
            <p className="text-slate-500 text-sm">Manage shop assets, stock levels, and tool availability.</p>
        </div>
        
        {/* Tabs */}
        <div className="flex bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button 
                onClick={() => setActiveTab('WORKSHOP')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'WORKSHOP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <Wrench size={16} /> Workshop
            </button>
            <button 
                onClick={() => setActiveTab('SHOP')}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors flex items-center gap-2 ${activeTab === 'SHOP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
                <ShoppingBag size={16} /> Shop Floor
            </button>
        </div>

        <div className="flex gap-3 w-full sm:w-auto">
            {selectedItems.length > 0 && (
                <button 
                    onClick={handleBulkDelete}
                    className="flex items-center gap-2 bg-red-100 hover:bg-red-200 text-red-700 px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
                >
                    <Trash2 size={18} /> <span className="hidden sm:inline">Delete ({selectedItems.length})</span>
                </button>
            )}

            <div className="relative flex-1 sm:flex-none">
                <input 
                    type="text" 
                    placeholder="Search items..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9 pr-4 py-2 w-full border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
            </div>
            
            {activeTab === 'SHOP' && (
                <button 
                    onClick={() => setIsImportModalOpen(true)}
                    className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
                >
                    <Upload size={18} /> <span className="hidden sm:inline">Import Catalogue</span>
                </button>
            )}

            <button 
                onClick={handleOpenAdd}
                className="flex items-center gap-2 bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
            >
                <Plus size={18} /> <span className="hidden sm:inline">Add Item</span>
            </button>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? (
            <div className="p-12 text-center text-slate-400">Loading inventory...</div>
        ) : filteredItems.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                    <Package className="text-slate-300" size={32} />
                </div>
                <h3 className="text-slate-900 font-medium">No items found</h3>
                <p className="text-slate-500 text-sm mb-4">Try adjusting your search or add a new item.</p>
                <button onClick={handleOpenAdd} className="text-amber-600 font-medium hover:underline text-sm">Add New Item</button>
            </div>
        ) : (
            <>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                        <tr>
                        <th className="px-6 py-3 w-10">
                            <input 
                                type="checkbox" 
                                className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                checked={selectedItems.length === paginatedItems.length && paginatedItems.length > 0}
                                onChange={toggleSelectAll}
                            />
                        </th>
                        <th className="px-6 py-3">Item Name</th>
                        <th className="px-6 py-3">Category</th>
                        <th className="px-6 py-3">Location</th>
                        <th className="px-6 py-3">Qty</th>
                        {activeTab === 'SHOP' && <th className="px-6 py-3">Price</th>}
                        <th className="px-6 py-3">Status</th>
                        <th className="px-6 py-3 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {paginatedItems.map(item => (
                        <tr key={item.id} className={`hover:bg-slate-50 transition-colors group ${selectedItems.includes(item.id) ? 'bg-amber-50' : ''}`}>
                            <td className="px-6 py-4">
                                <input 
                                    type="checkbox" 
                                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                    checked={selectedItems.includes(item.id)}
                                    onChange={() => toggleSelectItem(item.id)}
                                />
                            </td>
                            <td className="px-6 py-4 font-medium text-slate-800">
                                <div className="flex items-center gap-3">
                                    <div className={`p-2 rounded-lg ${item.category === 'Tool' ? 'bg-amber-100 text-amber-700' : item.category === 'Shop Product' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'} overflow-hidden`}>
                                        {item.imageUrl ? (
                                            <img src={item.imageUrl} alt={item.name} referrerPolicy="no-referrer" className="w-8 h-8 object-cover rounded" />
                                        ) : (
                                            item.category === 'Tool' ? <Wrench size={16} /> : item.category === 'Shop Product' ? <ShoppingBag size={16} /> : <Box size={16} />
                                        )}
                                    </div>
                                    <div>
                                        <div>{item.name}</div>
                                        {item.description && <div className="text-xs text-slate-400 truncate max-w-[200px]">{item.description}</div>}
                                    </div>
                                </div>
                            </td>
                            <td className="px-6 py-4 text-slate-600">{item.category}</td>
                            <td className="px-6 py-4 text-slate-600">{item.location || '-'}</td>
                            <td className="px-6 py-4">
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={(e) => { e.stopPropagation(); handleUpdateQuantity(item.id, item.quantity, -1); }}
                                        className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors bg-white border border-slate-200"
                                        title="Decrease quantity"
                                    >
                                        <Minus size={14} />
                                    </button>
                                    <span className="font-medium text-slate-800 min-w-[2rem] text-center">
                                        {item.quantity}
                                    </span>
                                    <button 
                                        onClick={(e) => { e.stopPropagation(); handleUpdateQuantity(item.id, item.quantity, 1); }}
                                        className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors bg-white border border-slate-200"
                                        title="Increase quantity"
                                    >
                                        <Plus size={14} />
                                    </button>
                                    <span className="text-xs text-slate-400 font-normal ml-1">{item.unit}</span>
                                </div>
                            </td>
                            {activeTab === 'SHOP' && (
                                <td className="px-6 py-4 font-medium text-slate-800">
                                    {formatMoney(item.price || 0)}
                                </td>
                            )}
                            <td className="px-6 py-4">
                                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(item.status)}`}>
                                    {item.status}
                                </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                                <div className="flex justify-end gap-2">
                                    <button 
                                        onClick={() => handleOpenEdit(item)}
                                        className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
                                        title="Edit Item"
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                    <button 
                                        onClick={() => handlePrintLabel(item)}
                                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                        title="Print QR Label"
                                    >
                                        <Printer size={16} />
                                    </button>
                                    <button 
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            console.log("Delete clicked for item:", item.id);
                                            handleDelete(item.id);
                                        }}
                                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </td>
                        </tr>
                        ))}
                    </tbody>
                    </table>
                </div>
                
                {/* Pagination Controls */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 bg-slate-50">
                        <div className="text-sm text-slate-500">
                            Showing <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-medium">{Math.min(currentPage * itemsPerPage, filteredItems.length)}</span> of <span className="font-medium">{filteredItems.length}</span> results
                        </div>
                        <div className="flex gap-2">
                            <button 
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={currentPage === 1}
                                className="px-3 py-1 border border-slate-300 rounded-md text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Previous
                            </button>
                            <button 
                                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                disabled={currentPage === totalPages}
                                className="px-3 py-1 border border-slate-300 rounded-md text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}
            </>
        )}
      </div>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm print:hidden">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                    <h3 className="font-bold text-slate-800">{editingId ? 'Edit Item' : 'Add New Item'}</h3>
                    <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                        <X size={20} />
                    </button>
                </div>
                <form onSubmit={handleSave} className="p-6 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Item Name</label>
                        <input 
                            required
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                            placeholder="e.g. Festool Domino or Walnut Board"
                            value={formData.name}
                            onChange={e => setFormData({...formData, name: e.target.value})}
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
                            <select 
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                                value={formData.category}
                                onChange={e => setFormData({...formData, category: e.target.value as 'Consumable' | 'Raw Material' | 'Tool' | 'Shop Product'})}
                            >
                                {activeTab === 'WORKSHOP' ? (
                                    <>
                                        <option value="Consumable">Consumable</option>
                                        <option value="Raw Material">Raw Material</option>
                                        <option value="Tool">Tool</option>
                                    </>
                                ) : (
                                    <option value="Shop Product">Shop Product</option>
                                )}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                            <select 
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
                                value={formData.status}
                                onChange={e => setFormData({...formData, status: e.target.value as 'Available' | 'Checked Out' | 'Maintenance' | 'For Sale'})}
                            >
                                {activeTab === 'WORKSHOP' ? (
                                    <>
                                        <option value="Available">Available</option>
                                        <option value="Checked Out">Checked Out</option>
                                        <option value="Maintenance">Maintenance</option>
                                    </>
                                ) : (
                                    <option value="For Sale">For Sale</option>
                                )}
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Quantity</label>
                            <input 
                                type="number"
                                required
                                min="0"
                                step="any"
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                                value={formData.quantity}
                                onChange={e => setFormData({...formData, quantity: Number(e.target.value)})}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Unit</label>
                            <input 
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                                placeholder="e.g. ea, lbs, ft"
                                value={formData.unit}
                                onChange={e => setFormData({...formData, unit: e.target.value})}
                            />
                        </div>
                    </div>

                    {activeTab === 'SHOP' && (
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-1">Price</label>
                            <div className="relative">
                                <DollarSign className="absolute left-3 top-2.5 text-slate-400" size={16} />
                                <input 
                                    type="number"
                                    min="0"
                                    step="any"
                                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                                    value={formData.price}
                                    onChange={e => setFormData({...formData, price: Number(e.target.value)})}
                                />
                            </div>
                        </div>
                    )}

                    <div>
                        <div className="flex justify-between items-center mb-1">
                            <label className="block text-sm font-medium text-slate-700">Description</label>
                            {formData.imageUrl && (
                                <button
                                    type="button"
                                    onClick={handleAutoFillDescription}
                                    disabled={isAutoFilling}
                                    className="text-xs text-amber-600 hover:text-amber-700 font-medium flex items-center gap-1 disabled:opacity-50"
                                >
                                    {isAutoFilling ? <Loader2 size={12} className="animate-spin" /> : null}
                                    Auto-fill from image
                                </button>
                            )}
                        </div>
                        <textarea 
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                            placeholder="Product description..."
                            rows={3}
                            value={formData.description}
                            onChange={e => setFormData({...formData, description: e.target.value})}
                        />
                    </div>

                        <div className="mt-4">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Image (Optional)</label>
                            
                            <div className="space-y-3">
                                {/* Image Preview Area */}
                                {formData.imageUrl ? (
                                    <div className="relative w-full h-48 bg-slate-50 rounded-lg border border-slate-200 overflow-hidden group">
                                        <img 
                                            src={formData.imageUrl} 
                                            alt="Product" 
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-contain"
                                        />
                                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => document.getElementById('image-upload')?.click()}
                                                className="p-2 bg-white text-slate-900 rounded-full hover:bg-slate-100"
                                                title="Change Image"
                                            >
                                                <Edit2 size={16} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setFormData({...formData, imageUrl: ''})}
                                                className="p-2 bg-white text-red-600 rounded-full hover:bg-red-50"
                                                title="Remove Image"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div 
                                        onClick={() => document.getElementById('image-upload')?.click()}
                                        className="w-full h-32 border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 hover:border-slate-400 transition-colors"
                                    >
                                        {isUploadingImage ? (
                                            <Loader2 className="animate-spin text-amber-600 mb-2" size={24} />
                                        ) : (
                                            <Upload className="text-slate-400 mb-2" size={24} />
                                        )}
                                        <span className="text-sm text-slate-500 font-medium">
                                            {isUploadingImage ? 'Uploading...' : 'Click to Upload Image'}
                                        </span>
                                    </div>
                                )}

                                {/* Hidden File Input */}
                                <input 
                                    id="image-upload"
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleImageUpload}
                                    disabled={isUploadingImage}
                                />

                                {/* Fallback URL Input */}
                                <div className="relative">
                                    <span className="absolute left-3 top-2.5 text-slate-400 text-xs font-medium">URL</span>
                                    <input 
                                        className="w-full pl-10 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-600 bg-slate-50"
                                        placeholder="Or paste image URL..."
                                        value={formData.imageUrl || ''}
                                        onChange={e => setFormData({...formData, imageUrl: e.target.value})}
                                    />
                                </div>
                            </div>
                        </div>

                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Location (Optional)</label>
                        <input 
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                            placeholder="e.g. Shelf A, Tool Crib"
                            value={formData.location}
                            onChange={e => setFormData({...formData, location: e.target.value})}
                        />
                    </div>

                    <div className="pt-2">
                        <button type="submit" className="w-full bg-slate-900 hover:bg-slate-800 text-white font-medium py-2.5 rounded-lg transition-colors">
                            {editingId ? 'Save Changes' : 'Add Item'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
      )}

      {/* AI Import Modal */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                    <h3 className="font-bold text-slate-800">Import Catalogue (AI)</h3>
                    <button onClick={() => setIsImportModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                        <X size={20} />
                    </button>
                </div>
                
                <div className="p-6 overflow-y-auto flex-1">
                    {!previewItems.length ? (
                        <div className="text-center py-8 space-y-4">
                            <div className="border-2 border-dashed border-slate-300 rounded-xl p-8 hover:bg-slate-50 transition-colors cursor-pointer relative">
                                <input 
                                    type="file" 
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                    accept="image/*,application/pdf"
                                    onChange={e => e.target.files && setImportFile(e.target.files[0])}
                                />
                                <Upload className="mx-auto text-slate-400 mb-2" size={32} />
                                <p className="text-slate-600 font-medium">{importFile ? importFile.name : 'Upload Catalogue Page (Image/PDF)'}</p>
                                <p className="text-xs text-slate-400">AI will extract product names, prices, and descriptions.</p>
                            </div>
                            
                            <button 
                                onClick={handleProcessCatalogue}
                                disabled={!importFile || isProcessing}
                                className="bg-purple-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 mx-auto"
                            >
                                {isProcessing ? <Loader2 className="animate-spin" /> : <Package size={18} />}
                                {isProcessing ? 'Analyzing...' : 'Process with AI'}
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <h4 className="font-bold text-slate-700">Preview Extracted Items</h4>
                            <p className="text-sm text-slate-500">Please verify details and enter stock quantities.</p>
                            
                            <div className="space-y-3">
                                {previewItems.map((item, idx) => (
                                    <div key={idx} className="flex gap-4 p-3 border border-slate-200 rounded-lg bg-slate-50 items-start">
                                        <div className="flex-1 space-y-2">
                                            <input 
                                                className="w-full font-bold bg-transparent border-none p-0 focus:ring-0"
                                                value={item.name}
                                                onChange={e => {
                                                    const newItems = [...previewItems];
                                                    newItems[idx].name = e.target.value;
                                                    setPreviewItems(newItems);
                                                }}
                                            />
                                            <textarea 
                                                className="w-full text-xs text-slate-500 bg-transparent border-none p-0 focus:ring-0 resize-none"
                                                value={item.description}
                                                rows={2}
                                                onChange={e => {
                                                    const newItems = [...previewItems];
                                                    newItems[idx].description = e.target.value;
                                                    setPreviewItems(newItems);
                                                }}
                                            />
                                        </div>
                                        <div className="w-24">
                                            <label className="text-[10px] uppercase font-bold text-slate-400">Price</label>
                                            <input 
                                                type="number"
                                                step="any"
                                                className="w-full border border-slate-300 rounded px-2 py-1 text-sm"
                                                value={item.price}
                                                onChange={e => {
                                                    const newItems = [...previewItems];
                                                    newItems[idx].price = Number(e.target.value);
                                                    setPreviewItems(newItems);
                                                }}
                                            />
                                        </div>
                                        <div className="w-24">
                                            <label className="text-[10px] uppercase font-bold text-slate-400">Stock</label>
                                            <input 
                                                type="number"
                                                step="any"
                                                className="w-full border border-slate-300 rounded px-2 py-1 text-sm bg-white"
                                                placeholder="Qty"
                                                value={item.quantity}
                                                onChange={e => {
                                                    const newItems = [...previewItems];
                                                    newItems[idx].quantity = Number(e.target.value);
                                                    setPreviewItems(newItems);
                                                }}
                                            />
                                        </div>
                                        <button 
                                            onClick={() => setPreviewItems(previewItems.filter((_, i) => i !== idx))}
                                            className="text-slate-300 hover:text-red-500"
                                        >
                                            <X size={16} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {previewItems.length > 0 && (
                    <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
                        <button onClick={() => setPreviewItems([])} className="text-slate-500 hover:text-slate-700 font-medium">Cancel</button>
                        <button onClick={handleSaveImport} className="bg-slate-900 text-white px-6 py-2 rounded-lg font-bold hover:bg-slate-800">
                            Import {previewItems.length} Items
                        </button>
                    </div>
                )}
            </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-sm overflow-hidden">
                <div className="p-6 text-center">
                    <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                        <AlertCircle className="text-red-600" size={24} />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mb-2">Confirm Delete</h3>
                    <p className="text-slate-500 text-sm mb-6">
                        Are you sure you want to delete {itemsToDelete.length} item{itemsToDelete.length > 1 ? 's' : ''}? This action cannot be undone.
                    </p>
                    <div className="flex gap-3 justify-center">
                        <button 
                            onClick={() => setIsDeleteModalOpen(false)}
                            className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-medium hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button 
                            onClick={confirmDelete}
                            className="px-4 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors"
                        >
                            Delete
                        </button>
                    </div>
                </div>
            </div>
        </div>
      )}
      {/* Label Print Modal (Visible only when printing) */}
      {labelItem && (
        <div className="fixed inset-0 z-[100] bg-white flex items-center justify-center print:flex hidden">
            <div className="text-center p-8 border-4 border-black rounded-xl w-[300px] h-[400px] flex flex-col items-center justify-center">
                <h2 className="text-2xl font-bold mb-2">{labelItem.name}</h2>
                <p className="text-lg font-mono mb-4">{formatMoney(labelItem.price || 0)}</p>
                
                <div className="mb-4">
                    <QRCode value={labelItem.id} size={150} />
                </div>
                
                <p className="text-xs text-slate-500 font-mono">{labelItem.id}</p>
                <p className="text-xs mt-2">{labelItem.category}</p>
            </div>
        </div>
      )}

      {/* Print Preview Modal (UI for user to confirm print) */}
      {labelItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm print:hidden">
              <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full text-center">
                  <h3 className="font-bold text-lg mb-4">Print Label</h3>
                  <div className="border-2 border-dashed border-slate-300 p-4 rounded-lg mb-4 flex flex-col items-center">
                      <p className="font-bold mb-1">{labelItem.name}</p>
                      <QRCode value={labelItem.id} size={120} />
                      <p className="text-xs text-slate-400 mt-2 font-mono">{labelItem.id}</p>
                  </div>
                  <div className="flex gap-2">
                      <button 
                          onClick={() => setLabelItem(null)}
                          className="flex-1 py-2 border border-slate-300 rounded-lg text-slate-600 font-medium hover:bg-slate-50"
                      >
                          Cancel
                      </button>
                      <button 
                          onClick={() => window.print()}
                          className="flex-1 py-2 bg-slate-900 text-white rounded-lg font-medium hover:bg-slate-800 flex items-center justify-center gap-2"
                      >
                          <Printer size={16} /> Print
                      </button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};