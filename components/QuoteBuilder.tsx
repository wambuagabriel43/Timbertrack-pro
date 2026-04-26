import React, { useState, useEffect } from 'react';
import { Quote, QuoteItem } from '../types';
import { Plus, Trash2, Upload, FileText, Send, Printer, Save } from 'lucide-react';
import { db, storage } from '../firebase';
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useCurrency } from '../contexts/CurrencyContext';

interface QuoteBuilderProps {
  existingQuote?: Quote;
  onClose?: () => void;
}

export const QuoteBuilder: React.FC<QuoteBuilderProps> = ({ existingQuote, onClose }) => {
  const { formatMoney } = useCurrency();
  const [loading, setLoading] = useState(false);
  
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
    kraPin: '',
    vatNumber: ''
  });

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(existingQuote?.logoUrl || null);

  // Item State
  const [newItem, setNewItem] = useState<Partial<QuoteItem>>({
    description: '',
    quantity: 1,
    unitPrice: 0,
    taxable: true
  });
  const [itemImage, setItemImage] = useState<File | null>(null);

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

  const handleAddItem = async () => {
    if (!newItem.description || !newItem.unitPrice) return;

    setLoading(true);
    let imageUrl = '';

    if (itemImage) {
      const storageRef = ref(storage, `quotes/items/${Date.now()}_${itemImage.name}`);
      const uploadTask = await uploadBytesResumable(storageRef, itemImage);
      imageUrl = await getDownloadURL(uploadTask.ref);
    }

    const item: QuoteItem = {
      id: crypto.randomUUID(),
      description: newItem.description,
      quantity: newItem.quantity || 1,
      unitPrice: newItem.unitPrice,
      taxable: newItem.taxable || false,
      imageUrl
    };

    setQuote(prev => ({
      ...prev,
      items: [...(prev.items || []), item]
    }));

    setNewItem({ description: '', quantity: 1, unitPrice: 0, taxable: true });
    setItemImage(null);
    setLoading(false);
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

      const quoteData = {
        ...quote,
        logoUrl,
        updatedAt: new Date().toISOString()
      };

      if (quote.id) {
        await updateDoc(doc(db, 'quotes', quote.id), quoteData);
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
  const handleSendPaymentLink = () => {
    if (!quote.clientPhone) {
      alert("Please enter a client phone number first.");
      return;
    }
    
    // In a real app, this would generate a unique payment link.
    // For now, we'll generate a WhatsApp message with payment instructions.
    const message = `Hello ${quote.clientName}, please find your quote for ${formatMoney(quote.total || 0)}. \n\nTo pay via M-Pesa:\nPaybill: 123456\nAccount: QUOTE-${Date.now().toString().slice(-4)}\nAmount: ${quote.total}\n\nOr click here to pay: https://timbertrack.app/pay/${quote.id}`;
    const url = `https://wa.me/${quote.clientPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Quote #${quote.id || 'Draft'}</title>
        <style>
          body { font-family: 'Inter', sans-serif; padding: 40px; color: #1e293b; }
          .header { display: flex; justify-content: space-between; margin-bottom: 40px; }
          .logo { max-height: 80px; margin-bottom: 10px; }
          .title { font-size: 32px; font-weight: bold; color: #0f172a; }
          .meta { color: #64748b; font-size: 14px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-bottom: 40px; }
          .box { background: #f8fafc; padding: 20px; border-radius: 8px; }
          .box h3 { margin: 0 0 10px 0; font-size: 14px; text-transform: uppercase; color: #64748b; }
          .box p { margin: 0; font-weight: 500; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 40px; }
          th { text-align: left; padding: 12px; background: #f1f5f9; font-size: 12px; text-transform: uppercase; color: #64748b; }
          td { padding: 12px; border-bottom: 1px solid #e2e8f0; }
          .totals { margin-left: auto; width: 300px; }
          .total-row { display: flex; justify-content: space-between; padding: 8px 0; }
          .grand-total { font-size: 20px; font-weight: bold; border-top: 2px solid #0f172a; padding-top: 12px; margin-top: 12px; }
          .terms { margin-top: 60px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 20px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            ${quote.logoUrl ? `<img src="${quote.logoUrl}" class="logo" />` : ''}
            <div class="title">Quotation</div>
            <div class="meta">#${quote.id ? quote.id.slice(0, 8).toUpperCase() : 'DRAFT'}</div>
          </div>
          <div style="text-align: right;">
            <p><strong>Date:</strong> ${new Date(quote.date || '').toLocaleDateString()}</p>
            <p><strong>Valid Until:</strong> ${new Date(quote.validUntil || '').toLocaleDateString()}</p>
          </div>
        </div>

        <div class="grid">
          <div class="box">
            <h3>Bill To</h3>
            <p>${quote.clientName}</p>
            <p>${quote.clientPhone}</p>
            <p>${quote.clientEmail}</p>
            <p>${quote.clientAddress}</p>
          </div>
          <div class="box">
            <h3>Details</h3>
            ${quote.taxEnabled ? `<p>KRA PIN: ${quote.kraPin || 'N/A'}</p><p>VAT No: ${quote.vatNumber || 'N/A'}</p>` : ''}
            <p>Type: ${quote.type}</p>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Description</th>
              <th>Qty</th>
              <th>Unit Price</th>
              <th>Tax</th>
              <th style="text-align: right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${(quote.items || []).map(item => `
              <tr>
                <td>
                  <strong>${item.description}</strong>
                </td>
                <td>${item.quantity}</td>
                <td>${formatMoney(item.unitPrice)}</td>
                <td>${item.taxable ? '16%' : '-'}</td>
                <td style="text-align: right;">${formatMoney(item.quantity * item.unitPrice)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="totals">
          <div class="total-row">
            <span>Subtotal</span>
            <span>${formatMoney(quote.subtotal || 0)}</span>
          </div>
          ${quote.taxEnabled ? `
            <div class="total-row">
              <span>VAT (16%)</span>
              <span>${formatMoney(quote.taxAmount || 0)}</span>
            </div>
          ` : ''}
          <div class="total-row grand-total">
            <span>Total</span>
            <span>${formatMoney(quote.total || 0)}</span>
          </div>
        </div>

        <div class="terms">
          <h3>Terms & Conditions</h3>
          <p>${quote.terms || 'No terms specified.'}</p>
        </div>
        
        <script>
          window.onload = () => window.print();
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(html);
    printWindow.document.close();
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
            <h3 className="font-bold text-slate-800 mb-4">Quote Items</h3>
            
            {/* Add Item Form */}
            <div className="bg-white border border-slate-200 p-4 rounded-lg mb-4 shadow-sm">
               <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-5">
                     <label className="label">Description</label>
                     <input 
                       className="input-field" 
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
                       value={newItem.quantity}
                       onChange={e => setNewItem({...newItem, quantity: parseFloat(e.target.value)})}
                     />
                  </div>
                  <div className="md:col-span-3">
                     <label className="label">Unit Price</label>
                     <input 
                       type="number" 
                       className="input-field" 
                       value={newItem.unitPrice}
                       onChange={e => setNewItem({...newItem, unitPrice: parseFloat(e.target.value)})}
                     />
                  </div>
                  <div className="md:col-span-2">
                     <button 
                       onClick={handleAddItem}
                       disabled={loading}
                       className="w-full bg-amber-600 text-white py-2 rounded-lg hover:bg-amber-700 flex justify-center items-center gap-1"
                     >
                       <Plus size={16} /> Add
                     </button>
                  </div>
               </div>
               <div className="mt-3 flex items-center gap-4">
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
            </div>

            {/* Items List */}
            <div className="space-y-2">
               {(quote.items || []).map((item, idx) => (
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
                       <button onClick={() => handleRemoveItem(item.id)} className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity">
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
                <label className="label">Internal Notes</label>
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
                 <button 
                   onClick={handleSendPaymentLink}
                   className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-colors"
                 >
                    <Send size={18} /> Send via WhatsApp
                 </button>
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
