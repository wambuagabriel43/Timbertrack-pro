import React, { useState, useEffect } from 'react';
import { Quote, QuoteItem } from '../types';
import { Plus, Trash2, Upload, FileText, Send, Printer, Save, Sparkles, Loader2, X, Download } from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useCurrency } from '../contexts/CurrencyContext';
import { GoogleGenAI } from '@google/genai';
// @ts-ignore
import html2pdf from 'html2pdf.js';

interface QuoteBuilderProps {
  existingQuote?: Quote;
  onClose?: () => void;
}

export const QuoteBuilder: React.FC<QuoteBuilderProps> = ({ existingQuote, onClose }) => {
  const { formatMoney } = useCurrency();
  const [loading, setLoading] = useState(false);
  
  // Default Standard Logo (Kids Furniture)
  const STANDARD_LOGO = "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&q=80&w=200&h=200";

  // Quote State
  const [quote, setQuote] = useState<Partial<Quote>>(existingQuote || {
    date: new Date().toISOString().split('T')[0],
    validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +7 days
    status: 'Draft',
    type: 'Custom Order',
    taxEnabled: true,
    items: [],
    subtotal: 0,
    taxAmount: 0,
    total: 0,
    terms: '50% Deposit required to begin work. Balance due upon completion.',
    clientName: '',
    clientPhone: '',
    clientEmail: '',
    notes: '',
    kraPin: '',
    vatNumber: '',
    logoUrl: STANDARD_LOGO,
    logoSize: 250,
    printFontSize: 14
  });

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(existingQuote?.logoUrl || STANDARD_LOGO);
  const [showPreviewModal, setShowPreviewModal] = useState<boolean>(false);

  // Item State
  const [newItem, setNewItem] = useState<Partial<QuoteItem>>({
    description: '',
    quantity: 1,
    unitPrice: 0,
    taxable: true
  });
  const [itemImage, setItemImage] = useState<File | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  // AI Import State
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [isRewriting, setIsRewriting] = useState(false);

  const handleAiGenerate = async () => {
    if (!aiPrompt.trim()) return;
    setIsAiProcessing(true);
    try {
      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      const prompt = `
        Parse the following text and extract quote/estimate items. 
        Resolve shorthand like "sh. 42,000" to currency numbers. Assume total cost = unit price * quantity, OR assume the price is unit price. Use your best judgment.
        If a price is not provided, use 0. If quantity is not explicitly set, use 1 or what comes out of context.
        Return a STRICT JSON array where each object has "description" (string), "quantity" (number), and "unitPrice" (number). 
        Do not use markdown formatting around the JSON string. Ensure it is purely parseable JSON.
        Here is the text:
        ${aiPrompt}
      `;
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt
      });

      let responseText = response.text || '[]';
      responseText = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const parsedItems = JSON.parse(responseText);
      
      const newItems: QuoteItem[] = parsedItems.map((item: { description?: string, quantity?: number, unitPrice?: number }) => ({
        id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
        description: item.description || 'Unknown Item',
        quantity: typeof item.quantity === 'number' ? item.quantity : 1,
        unitPrice: typeof item.unitPrice === 'number' ? item.unitPrice : 0,
        taxable: true,
      }));

      setQuote(prev => ({
        ...prev,
        items: [...(prev.items || []), ...newItems]
      }));

      setIsAiModalOpen(false);
      setAiPrompt('');
    } catch (e) {
      console.error(e);
      alert('Failed to parse AI response. Please check your text and try again.');
    } finally {
      setIsAiProcessing(false);
    }
  };

  // Calculations
  useEffect(() => {
    const sub = (quote.items || []).reduce((sum, item) => sum + (item.quantity * item.unitPrice), 0);
    const tax = (quote.items || []).reduce((sum, item) => {
      return sum + (item.taxable && quote.taxEnabled ? (item.quantity * item.unitPrice * 0.16) : 0); // 16% VAT
    }, 0);
    
    setQuote(prev => ({
      ...prev,
      subtotal: sub,
      taxAmount: tax,
      total: sub + tax
    }));
  }, [quote.items, quote.taxEnabled]);

  // Handlers
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setLogoFile(e.target.files[0]);
      setLogoPreview(URL.createObjectURL(e.target.files[0]));
    }
  };

  const handleRewriteItemDescription = async () => {
    if (!newItem.description) return;
    setIsRewriting(true);
    try {
      const ai = new GoogleGenAI({ apiKey: "proxy", httpOptions: { baseUrl: window.location.origin + "/api/gemini" } });
      const prompt = `Rewrite the following quote line item description to be more professional, articulate, and appealing. Keep it concise. Ensure it is purely the rewritten description text without any markdown or quotes around it.\n\nDescription: ${newItem.description}`;
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });
      const text = response.text;
      if (text) {
        setNewItem(prev => ({ ...prev, description: text.trim() }));
      }
    } catch (err) {
      console.error("Rewrite failed", err);
    } finally {
      setIsRewriting(false);
    }
  };

  const handleAddItem = async () => {
    if (!newItem.description || newItem.unitPrice === undefined || newItem.unitPrice === null) return;

    setLoading(true);
    try {
      let imageUrl = '';

      if (itemImage) {
        const storageRef = ref(storage, `quotes/items/${Date.now()}_${itemImage.name}`);
        const uploadTask = await uploadBytesResumable(storageRef, itemImage);
        imageUrl = await getDownloadURL(uploadTask.ref);
      } else if (editingItemId) {
        const existingItem = quote.items?.find((i) => i.id === editingItemId);
        if (existingItem?.imageUrl) imageUrl = existingItem.imageUrl;
      }

      const item: QuoteItem = {
        id: editingItemId || (Date.now().toString() + Math.random().toString(36).substring(2, 9)),
        description: newItem.description,
        quantity: newItem.quantity !== undefined ? newItem.quantity : 1,
        unitPrice: newItem.unitPrice,
        taxable: newItem.taxable || false,
        imageUrl
      };

      setQuote(prev => {
        let updatedItems = prev.items || [];
        if (editingItemId) {
          updatedItems = updatedItems.map((i) => (i.id === editingItemId ? item : i));
        } else {
          updatedItems = [...updatedItems, item];
        }
        return { ...prev, items: updatedItems }
      });

      setNewItem(prev => ({ description: '', quantity: 1, unitPrice: 0, taxable: prev.taxable }));
      setItemImage(null);
      setEditingItemId(null);
    } catch (e) {
      console.error("Error adding item:", e);
      alert("Failed to add item. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleEditItem = (item: QuoteItem) => {
    setEditingItemId(item.id);
    setNewItem({
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      taxable: item.taxable
    });
    setItemImage(null);
    // Optionally alert the user that image needs re-uploading if they want to change it.
  };

  const handleCancelEdit = () => {
    setEditingItemId(null);
    setNewItem(prev => ({ description: '', quantity: 1, unitPrice: 0, taxable: prev.taxable }));
    setItemImage(null);
  };

  const handleRemoveItem = (id: string) => {
    setQuote(prev => ({
      ...prev,
      items: prev.items?.filter(i => i.id !== id)
    }));
  };

  const handleSaveQuote = async () => {
    setLoading(true);
    try {
      let logoUrl = quote.logoUrl;
      if (logoFile) {
        const storageRef = ref(storage, `quotes/logos/${Date.now()}_${logoFile.name}`);
        const uploadTask = await uploadBytesResumable(storageRef, logoFile);
        logoUrl = await getDownloadURL(uploadTask.ref);
      }

      const rawQuoteData = {
        ...quote,
        logoUrl,
        updatedAt: new Date().toISOString()
      };

      // Firestore rejects explicitly undefined values. JSON conversion strips them safely.
      const quoteData = JSON.parse(JSON.stringify(rawQuoteData));

      if (quoteData.id) {
        await updateDoc(doc(db, 'quotes', quoteData.id), quoteData);
      } else {
        await addDoc(collection(db, 'quotes'), quoteData);
      }
      
      alert('Quote saved successfully!');
      if (onClose) onClose();
    } catch (error) {
      console.error("Error saving quote:", error);
      alert("Failed to save quote.");
    } finally {
      setLoading(false);
    }
  };

  // M-Pesa Integration Stub
 
  const executePrint = () => {
    let printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(getHTML());
      printWindow.document.close();
      printWindow.focus();
      // wait for image to load before printing
      setTimeout(() => {
        printWindow.print();
        printWindow.close();
      }, 500);
    } else {
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(iframe);
      const printWin = iframe.contentWindow;
      if (printWin) {
        printWin.document.open();
        printWin.document.write(getHTML());
        printWin.document.close();
        setTimeout(() => {
          printWin.focus();
          printWin.print();
          setTimeout(() => document.body.removeChild(iframe), 1000);
        }, 500);
      }
    }
  };

  const executeDownloadPdf = () => {
    const clientNameFormatted = quote.clientName ? quote.clientName.trim().replace(/[^a-zA-Z0-9]/g, '_') : 'Draft';
    const opt = {
      margin:       0,
      filename:     `Quotation_${clientNameFormatted}.pdf`,
      image:        { type: 'jpeg' as const, quality: 0.98 },
      html2canvas:  { scale: 2, useCORS: true, windowWidth: 800 },
      jsPDF:        { unit: 'in' as const, format: 'a4' as const, orientation: 'portrait' as const }
    };

    const tempDiv = document.createElement('div');
    const htmlContent = getHTML();
    const styleMatch = htmlContent.match(/<style>([\s\S]*?)<\/style>/);
    const bodyMatch = htmlContent.match(/<body>([\s\S]*?)<\/body>/);
    
    if (styleMatch && bodyMatch) {
       tempDiv.innerHTML = `<style>
         ${styleMatch[1]}
         .pdf-wrapper { width: 800px; padding: 40px; background: white; color: #1e293b; font-family: 'Inter', sans-serif; font-size: ${quote.printFontSize || 14}px; box-sizing: border-box; }
         .pdf-wrapper .logo-container { text-align: center; margin-bottom: 30px; }
         .pdf-wrapper .logo { max-height: ${quote.logoSize || 250}px; max-width: 100%; object-fit: contain; }
         .pdf-wrapper .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; }
         .pdf-wrapper .header-left h2 { margin: 0 0 10px 0; font-size: 24px; color: #0f172a; }
         .pdf-wrapper .header-left p { margin: 5px 0; font-size: 18px; color: #1e293b; }
         .pdf-wrapper .header-right { text-align: left; margin-left: auto; width: 35%; }
         .pdf-wrapper .header-right h1 { margin: 0 0 15px 0; font-size: 36px; font-weight: bold; color: #0f172a; letter-spacing: 1px; }
         .pdf-wrapper .header-right p { margin: 5px 0; font-size: 18px; color: #1e293b; }
         .pdf-wrapper table { width: 100%; border-collapse: collapse; margin-bottom: 40px; border: 1px solid #e2e8f0; }
         .pdf-wrapper th { text-align: left; padding: 16px; background: #f8fafc; font-weight: bold; border: 1px solid #e2e8f0; color: #0f172a; }
         .pdf-wrapper td { padding: 16px; border: 1px solid #e2e8f0; vertical-align: top; }
         .pdf-wrapper .bottom-section { display: flex; justify-content: space-between; margin-top: 40px; align-items: flex-start; }
         .pdf-wrapper .payment-terms { width: 50%; font-size: 14px; }
         .pdf-wrapper .payment-terms h4 { margin: 0 0 5px 0; text-decoration: underline; font-weight: bold; }
         .pdf-wrapper .payment-terms p { margin: 0; line-height: 1.4; white-space: pre-wrap; color: #1e293b; }
         .pdf-wrapper .thank-you { margin-top: 30px; font-size: 14px; color: #1e293b; }
         .pdf-wrapper .totals-section { width: 40%; text-align: right; }
         .pdf-wrapper .totals-section table { width: 100%; border: none; margin-bottom: 0; }
         .pdf-wrapper .totals-section td { padding: 8px; border: none; font-size: 18px; text-align: left; }
         .pdf-wrapper .totals-section td:last-child { text-align: right; font-weight: bold; }
         .pdf-wrapper .grand-total-label { font-size: 20px; font-weight: bold; text-align: left; }
         .pdf-wrapper .grand-total-amount { font-size: 20px; font-weight: bold; text-align: right; }
       </style>
       <div class="pdf-wrapper">${bodyMatch[1]}</div>`;
    } else {
       tempDiv.innerHTML = htmlContent;
    }
    
    tempDiv.style.position = 'absolute';
    tempDiv.style.top = '0';
    tempDiv.style.left = '0';
    tempDiv.style.zIndex = '-9999';
    tempDiv.style.width = '800px';
    document.body.appendChild(tempDiv);
    
    html2pdf().set(opt).from(tempDiv).save().then(() => {
       document.body.removeChild(tempDiv);
    });
  };

  const getSortedItems = () => {
    return [...(quote.items || [])].sort((a, b) => {
      const getGroup = (desc: string) => {
        const lowerDesc = (desc || '').toLowerCase();
        if (lowerDesc.includes('installation') || lowerDesc.includes('assembl') || lowerDesc.includes('labour') || lowerDesc.includes('labor')) return 2;
        if (lowerDesc.includes('transport') || lowerDesc.includes('logistic')) return 1;
        return 0;
      };

      const groupA = getGroup(a.description);
      const groupB = getGroup(b.description);

      if (groupA !== groupB) {
        return groupA - groupB; 
      }

      const costA = a.quantity * a.unitPrice;
      const costB = b.quantity * b.unitPrice;
      return costB - costA;
    });
  };

  const getHTML = () => {
    let finalLogoSrc = '';
    if (logoPreview && logoPreview.startsWith('blob:')) {
      finalLogoSrc = logoPreview;
    } else if (logoPreview || quote.logoUrl) {
      finalLogoSrc = `/api/proxy-file?url=${encodeURIComponent((logoPreview || quote.logoUrl) as string)}`;
    }
    const clientNameFormatted = quote.clientName ? quote.clientName.trim().replace(/[^a-zA-Z0-9]/g, '_') : 'Draft';
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Quotation_${clientNameFormatted}</title>
        <style>
          body { font-family: 'Inter', sans-serif; padding: 40px; color: #1e293b; background: white; font-size: ${quote.printFontSize || 14}px; }
          @media print {
            @page { margin: 0; }
            body { margin: 1.6cm; padding: 0; }
          }
          .logo-container { text-align: center; margin-bottom: 30px; }
          .logo { max-height: ${quote.logoSize || 250}px; max-width: 100%; object-fit: contain; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 40px; }
          .header-left h2 { margin: 0 0 10px 0; font-size: 24px; color: #0f172a; }
          .header-left p { margin: 5px 0; font-size: 18px; color: #1e293b; }
          .header-right { text-align: left; margin-left: auto; width: 35%; }
          .header-right h1 { margin: 0 0 15px 0; font-size: 36px; font-weight: bold; color: #0f172a; letter-spacing: 1px; }
          .header-right p { margin: 5px 0; font-size: 18px; color: #1e293b; }

          table { width: 100%; border-collapse: collapse; margin-bottom: 40px; border: 1px solid #e2e8f0; }
          th { text-align: left; padding: 16px; background: #f8fafc; font-weight: bold; border: 1px solid #e2e8f0; color: #0f172a; }
          td { padding: 16px; border: 1px solid #e2e8f0; vertical-align: top; }

          .bottom-section { display: flex; justify-content: space-between; margin-top: 40px; align-items: flex-start; }
          .payment-terms { width: 50%; font-size: 14px; }
          .payment-terms h4 { margin: 0 0 5px 0; text-decoration: underline; font-weight: bold; }
          .payment-terms p { margin: 0; line-height: 1.4; white-space: pre-wrap; color: #1e293b; }
          .thank-you { margin-top: 30px; font-size: 14px; color: #1e293b; }

          .totals-section { width: 40%; text-align: right; }
          .totals-section table { width: 100%; border: none; margin-bottom: 0; }
          .totals-section td { padding: 8px; border: none; font-size: 18px; text-align: left; }
          .totals-section td:last-child { text-align: right; font-weight: bold; }
          
          .grand-total-label { font-size: 20px; font-weight: bold; text-align: left; }
          .grand-total-amount { font-size: 20px; font-weight: bold; text-align: right; }
        </style>
      </head>
      <body>
        <div class="logo-container">
          ${finalLogoSrc ? `<img src="${finalLogoSrc}" class="logo" crossorigin="anonymous" referrerpolicy="no-referrer" />` : ''}
        </div>

        <div class="header">
          <div class="header-left">
            <h2>To:</h2>
            ${quote.clientName ? `<p>${quote.clientName}</p>` : ''}
            ${quote.clientPhone ? `<p>${quote.clientPhone}</p>` : ''}
            ${quote.clientEmail ? `<p>${quote.clientEmail}</p>` : ''}
            ${quote.clientAddress ? `<p>${quote.clientAddress}</p>` : ''}
          </div>
          <div class="header-right">
            <h1>QUOTATION</h1>
            <p>Date: ${new Date(quote.date || '').toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric'})}</p>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Item Descriptions</th>
              <th>Quantity/Size</th>
              <th>Unit Price (KES)</th>
              ${quote.taxEnabled ? '<th>Tax</th>' : ''}
              <th>Total Cost (KES)</th>
            </tr>
          </thead>
          <tbody>
            ${getSortedItems().map(item => `
              <tr>
                <td>${item.description || ''}</td>
                <td>${item.quantity || ''}</td>
                <td>sh. ${Number(item.unitPrice || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                ${quote.taxEnabled ? `<td>${item.taxable ? '16%' : '-'}</td>` : ''}
                <td>${Number((item.quantity || 0) * (item.unitPrice || 0)).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="bottom-section">
          <div class="payment-terms">
            ${quote.terms ? `<h4>Payment terms:</h4>
            <p>${quote.terms}</p>` : ''}
            <div class="thank-you">Thank You For Your Business</div>
          </div>
          
          <div class="totals-section">
            <table style="width: auto; margin-left: auto;">
              ${quote.taxEnabled ? `
              <tr>
                <td>Subtotal:</td>
                <td>Kes. ${Number(quote.subtotal || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
              <tr>
                <td>VAT (16%):</td>
                <td>Kes. ${Number(quote.taxAmount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
              ` : ''}
              <tr>
                <td class="grand-total-label">Total:</td>
                <td class="grand-total-amount">Kes. ${Number(quote.total || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>
            </table>

            ${quote.notes ? `
            <div style="margin-top: 30px; text-align: center; white-space: pre-wrap; font-size: 16px; font-weight: bold; font-style: italic;">
              ${quote.notes}
            </div>
            ` : ''}
          </div>
        </div>
      </body>
      </html>
    `;
  };

  const handlePrint = () => {
    setShowPreviewModal(true);
  };

  return (
    <div className="bg-white min-h-screen p-4 md:p-8 max-w-5xl mx-auto shadow-xl rounded-xl border border-slate-200">
      {/* Header / Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-slate-100 pb-6">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Quote Builder</h1>
          <p className="text-sm text-slate-500">Create and manage client quotations</p>
        </div>
        <div className="flex gap-3">
           <button onClick={onClose} className="flex-1 sm:flex-none px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
           <button onClick={handleSaveQuote} disabled={loading} className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-lg hover:bg-slate-800">
             <Save size={18} /> {loading ? 'Saving...' : 'Save Quote'}
           </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Inputs */}
        <div className="lg:col-span-2 space-y-8">
          
          {/* Business & Client Info */}
          <div className="bg-slate-50 p-6 rounded-xl border border-slate-200">
             <div className="flex justify-between items-start mb-4">
                <h3 className="font-bold text-slate-800">Client Details</h3>
                <div className="flex items-center gap-2">
                   <label className="cursor-pointer bg-white border border-slate-300 px-3 py-1.5 rounded text-sm hover:bg-slate-50 flex items-center gap-2">
                      <Upload size={14} /> {logoPreview ? 'Change Logo' : 'Upload Logo'}
                      <input type="file" className="hidden" onChange={handleLogoUpload} accept="image/*" />
                   </label>
                   {logoPreview && <img src={logoPreview} alt="Logo" referrerPolicy="no-referrer" className="h-8 w-auto object-contain" />}
                </div>
             </div>
             
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input 
                  placeholder="Client Name" 
                  className="input-field"
                  value={quote.clientName}
                  onChange={e => setQuote({...quote, clientName: e.target.value})}
                />
                <input 
                  placeholder="Phone (e.g. 2547...)" 
                  className="input-field"
                  value={quote.clientPhone}
                  onChange={e => setQuote({...quote, clientPhone: e.target.value})}
                />
                <input 
                  placeholder="Email Address" 
                  className="input-field"
                  value={quote.clientEmail}
                  onChange={e => setQuote({...quote, clientEmail: e.target.value})}
                />
                <input 
                  placeholder="Address / Location" 
                  className="input-field"
                  value={quote.clientAddress}
                  onChange={e => setQuote({...quote, clientAddress: e.target.value})}
                />
             </div>
          </div>

          {/* Items Section */}
          <div>
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-slate-800">Quote Items</h3>
              <button
                onClick={() => setIsAiModalOpen(true)}
                className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 text-indigo-600 hover:bg-indigo-100 rounded-lg text-sm font-medium transition-colors"
                title="Generate items from text using AI"
              >
                <Sparkles size={14} /> AI Import
              </button>
            </div>
            
            {/* Add Item Form */}
            <div className="bg-white border border-slate-200 p-4 rounded-lg mb-4 shadow-sm">
               <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-5">
                     <div className="flex justify-between items-center mb-1">
                        <label className="label mb-0">Description</label>
                        {newItem.description && (
                          <button 
                            onClick={handleRewriteItemDescription}
                            disabled={isRewriting}
                            className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 font-medium transition-colors"
                          >
                             {isRewriting ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                             {isRewriting ? 'Rewriting...' : 'AI Rewrite'}
                          </button>
                        )}
                     </div>
                     <textarea 
                       className="input-field min-h-[80px]" 
                       placeholder="Item description"
                       value={newItem.description}
                       onChange={e => setNewItem({...newItem, description: e.target.value})}
                     />
                  </div>
                  <div className="md:col-span-2">
                     <label className="label">Qty</label>
                     <input 
                       type="number" 
                       className="input-field" 
                       value={newItem.quantity === undefined || Number.isNaN(newItem.quantity) ? '' : newItem.quantity}
                       onChange={e => setNewItem({...newItem, quantity: e.target.value ? parseFloat(e.target.value) : 0})}
                     />
                  </div>
                  <div className="md:col-span-3">
                     <label className="label">Unit Price</label>
                     <input 
                       type="number" 
                       className="input-field" 
                       value={newItem.unitPrice === undefined || Number.isNaN(newItem.unitPrice) ? '' : newItem.unitPrice}
                       onChange={e => setNewItem({...newItem, unitPrice: e.target.value ? parseFloat(e.target.value) : 0})}
                     />
                  </div>
                  <div className="md:col-span-2">
                     <button 
                       onClick={handleAddItem}
                       disabled={loading}
                       className="w-full bg-amber-600 text-white py-2 rounded-lg hover:bg-amber-700 flex justify-center items-center gap-1"
                     >
                       <Plus size={16} /> {editingItemId ? 'Save' : 'Add'}
                     </button>
                  </div>
               </div>
               <div className="mt-3 flex items-center justify-between">
                 <div className="flex items-center gap-4">
                   <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={newItem.taxable}
                        onChange={e => setNewItem({...newItem, taxable: e.target.checked})}
                        className="rounded text-amber-600 focus:ring-amber-500"
                      />
                      Taxable (VAT)
                   </label>
                   <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer hover:text-amber-600">
                      <Upload size={14} />
                      {itemImage ? 'Image Selected' : 'Attach Image'}
                      <input type="file" className="hidden" onChange={e => e.target.files && setItemImage(e.target.files[0])} />
                   </label>
                 </div>
                 {editingItemId && (
                   <button onClick={handleCancelEdit} className="text-sm text-slate-500 hover:text-slate-800">
                     Cancel Edit
                   </button>
                 )}
               </div>
            </div>

            {/* Items List */}
            <div className="space-y-2">
               {getSortedItems().map((item, idx) => (
                 <div key={item.id} className="flex items-center justify-between p-4 bg-white border border-slate-100 rounded-lg hover:border-slate-300 transition-colors group">
                    <div className="flex items-center gap-4">
                       <span className="text-slate-400 font-mono text-xs w-6">{idx + 1}</span>
                       {item.imageUrl && <img src={item.imageUrl} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded object-cover bg-slate-100" />}
                       <div>
                          <div className="font-medium text-slate-800">{item.description}</div>
                          <div className="text-xs text-slate-500">
                             {item.quantity} x {formatMoney(item.unitPrice)} 
                             {item.taxable && <span className="ml-2 text-amber-600 bg-amber-50 px-1 rounded">VAT</span>}
                          </div>
                       </div>
                    </div>
                    <div className="flex items-center gap-4">
                       <span className="font-bold text-slate-700">{formatMoney(item.quantity * item.unitPrice)}</span>
                       <button onClick={() => handleEditItem(item)} className="text-slate-300 hover:text-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity" title="Edit Item">
                          <FileText size={16} />
                       </button>
                       <button onClick={() => handleRemoveItem(item.id)} className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" title="Remove Item">
                          <Trash2 size={16} />
                       </button>
                    </div>
                 </div>
               ))}
               {(quote.items || []).length === 0 && (
                 <div className="text-center p-8 border-2 border-dashed border-slate-200 rounded-lg text-slate-400">
                    No items added yet.
                 </div>
               )}
            </div>
          </div>

          {/* Terms & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
             <div>
                <label className="label">Terms & Conditions</label>
                <textarea 
                  className="input-field h-24"
                  value={quote.terms}
                  onChange={e => setQuote({...quote, terms: e.target.value})}
                />
             </div>
             <div>
                <label className="label">Notes</label>
                <textarea 
                  className="input-field h-24"
                  value={quote.notes}
                  onChange={e => setQuote({...quote, notes: e.target.value})}
                />
             </div>
          </div>

        </div>

        {/* Right Column: Summary & Settings */}
        <div className="space-y-6">
           
           {/* Settings Card */}
           <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
                 <FileText size={18} /> Quote Settings
              </h3>
              
              <div className="space-y-4">
                 <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-600">Quote Date</span>
                    <input 
                      type="date" 
                      className="border border-slate-300 rounded px-2 py-1 text-sm"
                      value={quote.date}
                      onChange={e => setQuote({...quote, date: e.target.value})}
                    />
                 </div>
                 <div className="flex items-center justify-between">
                    <span className="text-sm text-slate-600">Valid Until</span>
                    <input 
                      type="date" 
                      className="border border-slate-300 rounded px-2 py-1 text-sm"
                      value={quote.validUntil}
                      onChange={e => setQuote({...quote, validUntil: e.target.value})}
                    />
                 </div>
                 
                 <div className="border-t border-slate-100 pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                       <span className="text-sm text-slate-600">Logo Size</span>
                       <input 
                         type="range"
                         min="40"
                         max="600"
                         className="w-32"
                         value={quote.logoSize || 250}
                         onChange={e => setQuote({...quote, logoSize: parseInt(e.target.value)})}
                       />
                    </div>
                    <div className="flex items-center justify-between">
                       <span className="text-sm text-slate-600">Font Size</span>
                       <input 
                         type="range"
                         min="10"
                         max="20"
                         className="w-32"
                         value={quote.printFontSize || 14}
                         onChange={e => setQuote({...quote, printFontSize: parseInt(e.target.value)})}
                       />
                    </div>
                 </div>
                 
                 <div className="border-t border-slate-100 pt-4">
                    <label className="flex items-center justify-between cursor-pointer mb-2">
                       <span className="text-sm font-medium text-slate-700">Enable Tax (VAT)</span>
                       <input 
                         type="checkbox" 
                         checked={quote.taxEnabled}
                         onChange={e => setQuote({...quote, taxEnabled: e.target.checked})}
                         className="toggle"
                       />
                    </label>
                    {quote.taxEnabled && (
                       <div className="space-y-2 mt-2 bg-slate-50 p-3 rounded-lg">
                          <input 
                            placeholder="KRA PIN" 
                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm"
                            value={quote.kraPin}
                            onChange={e => setQuote({...quote, kraPin: e.target.value})}
                          />
                          <input 
                            placeholder="VAT Number" 
                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm"
                            value={quote.vatNumber}
                            onChange={e => setQuote({...quote, vatNumber: e.target.value})}
                          />
                       </div>
                    )}
                 </div>

                 <div className="border-t border-slate-100 pt-4">
                    <label className="block text-xs font-bold text-slate-500 mb-2">Quote Type</label>
                    <div className="flex gap-2">
                       <button 
                         onClick={() => setQuote({...quote, type: 'Custom Order'})}
                         className={`flex-1 py-2 text-xs font-medium rounded-lg border ${quote.type === 'Custom Order' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                       >
                         Custom Order
                       </button>
                       <button 
                         onClick={() => setQuote({...quote, type: 'Shop Floor'})}
                         className={`flex-1 py-2 text-xs font-medium rounded-lg border ${quote.type === 'Shop Floor' ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                       >
                         Shop Floor
                       </button>
                    </div>
                 </div>
              </div>
           </div>

           {/* Totals Card */}
           <div className="bg-slate-900 text-white p-6 rounded-xl shadow-lg">
              <div className="space-y-3 mb-6">
                 <div className="flex justify-between text-slate-400 text-sm">
                    <span>Subtotal</span>
                    <span>{formatMoney(quote.subtotal || 0)}</span>
                 </div>
                 {quote.taxEnabled && (
                    <div className="flex justify-between text-slate-400 text-sm">
                       <span>VAT (16%)</span>
                       <span>{formatMoney(quote.taxAmount || 0)}</span>
                    </div>
                 )}
                 <div className="border-t border-slate-700 pt-3 flex justify-between font-bold text-xl">
                    <span>Total</span>
                    <span>{formatMoney(quote.total || 0)}</span>
                 </div>
              </div>
              
              <div className="space-y-3">
                 <a 
                   href={quote.clientPhone ? `https://wa.me/${quote.clientPhone}?text=${encodeURIComponent(`Hello ${quote.clientName || 'valued customer'}, please find your quote for Kes. ${Number(quote.total || 0).toLocaleString('en-GB')}. \n\nTo pay via M-Pesa:\nPaybill: 123456\nAccount: QUOTE-${Date.now().toString().slice(-4)}\nAmount: Kes. ${Number(quote.total || 0).toLocaleString('en-GB')}\n\nOr click here to pay: https://timbertrack.app/pay/${quote.id}`)}` : '#'}
                   target="_blank"
                   rel="noopener noreferrer"
                   onClick={(e) => {
                     if (!quote.clientPhone) {
                       e.preventDefault();
                       alert("Please enter a client phone number first.");
                     }
                   }}
                   className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                 >
                    <Send size={18} /> Send via WhatsApp
                 </a>
                 <button 
                   onClick={handlePrint}
                   className="w-full bg-slate-700 hover:bg-slate-600 text-white py-3 rounded-lg font-medium flex items-center justify-center gap-2 transition-colors"
                 >
                    <Printer size={18} /> Preview / Print
                 </button>
              </div>
           </div>

        </div>
      </div>
      
      {/* AI Generate Modal */}
      {isAiModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h2 className="font-bold text-slate-800 flex items-center gap-2">
                <Sparkles size={18} className="text-indigo-600" />
                Generate Items from Text
              </h2>
              <button 
                onClick={() => setIsAiModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 bg-white rounded-full p-1 border border-slate-200"
              >
                <X size={18} />
              </button>
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto">
              <p className="text-sm text-slate-600 mb-4">
                Paste your list of items, materials, or estimate requirements below. 
                AI will extract the descriptions, quantities, and prices to build your quote line items.
              </p>
              
              <textarea 
                className="w-full h-64 p-3 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-sm resize-none"
                placeholder={"Example:\n\n1. Grey 3 seater sofa with 4 throw pillows sh. 42,000\n2. 1 seater sofa ( 2) sh. 28,000\n3. Privacy Glass partition"}
                value={aiPrompt}
                onChange={e => setAiPrompt(e.target.value)}
              />
            </div>
            
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
              <button
                onClick={() => setIsAiModalOpen(false)}
                className="px-4 py-2 text-slate-600 font-medium hover:bg-slate-200 rounded-lg transition-colors"
                disabled={isAiProcessing}
              >
                Cancel
              </button>
              <button
                onClick={handleAiGenerate}
                disabled={!aiPrompt.trim() || isAiProcessing}
                className="px-6 py-2 bg-indigo-600 text-white font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 transition-colors shadow-sm"
              >
                {isAiProcessing ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {isAiProcessing ? 'Generating...' : 'Generate Line Items'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPreviewModal && (
        <div className="fixed inset-0 bg-black bg-opacity-75 z-50 flex flex-col items-center p-4 sm:p-8">
           <div className="bg-white w-full max-w-4xl h-full rounded-xl overflow-hidden shadow-2xl flex flex-col">
              <div className="p-4 border-b flex justify-between items-center bg-slate-50">
                 <h2 className="text-lg font-bold">Print Preview</h2>
                 <div className="flex gap-3">
                    <button onClick={() => setShowPreviewModal(false)} className="px-4 py-2 bg-slate-200 hover:bg-slate-300 transition-colors rounded text-slate-800">Close</button>
                    <button onClick={executeDownloadPdf} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 transition-colors text-white rounded flex items-center gap-2">
                       <Download size={16} /> Download PDF
                    </button>
                    <button onClick={executePrint} className="px-4 py-2 bg-slate-900 hover:bg-slate-800 transition-colors text-white rounded flex items-center gap-2">
                       <Printer size={16} /> Print Document
                    </button>
                 </div>
              </div>
              <div className="flex-1 bg-slate-200 p-4 overflow-auto flex justify-center">
                 <iframe 
                   id="preview-iframe"
                   srcDoc={getHTML()} 
                   className="w-[210mm] h-[297mm] bg-white shadow-lg mx-auto" 
                   title="Preview" 
                 />
              </div>
           </div>
        </div>
      )}

      <style>{`
        .input-field {
          width: 100%;
          padding: 0.5rem 0.75rem;
          border: 1px solid #e2e8f0;
          border-radius: 0.5rem;
          outline: none;
          font-size: 0.875rem;
          transition: border-color 0.2s;
        }
        .input-field:focus {
          border-color: #d97706;
          box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.1);
        }
        .label {
          display: block;
          font-size: 0.75rem;
          font-weight: 600;
          color: #64748b;
          margin-bottom: 0.25rem;
        }
      `}</style>
    </div>
  );
};
