import React, { useState, useEffect } from 'react';
import { QuoteBuilder } from '../components/QuoteBuilder';
import { POS } from '../components/POS';
import { Quote, Transaction, Project, ProjectStatus } from '../types';
import { Plus, Search, MoreHorizontal, DollarSign, Briefcase, Smartphone, CreditCard, Copy } from 'lucide-react';
import { db } from '../firebase';
import { collection, onSnapshot, query, orderBy, addDoc, updateDoc, doc } from 'firebase/firestore';
import { useCurrency } from '../contexts/CurrencyContext';

export const Sales: React.FC = () => {
  const { formatMoney } = useCurrency();
  const [activeTab, setActiveTab] = useState<'QUOTES' | 'POS' | 'TRANSACTIONS'>('QUOTES');
  const [isQuoteBuilderOpen, setIsQuoteBuilderOpen] = useState(false);
  const [selectedQuote, setSelectedQuote] = useState<Quote | undefined>(undefined);

  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  useEffect(() => {
    const q = query(collection(db, 'quotes'), orderBy('updatedAt', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Quote[];
      setQuotes(data);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'transactions'), orderBy('date', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Transaction[];
      setTransactions(data);
    });
    return () => unsub();
  }, []);

  const handleEditQuote = (quote: Quote) => {
    setSelectedQuote(quote);
    setIsQuoteBuilderOpen(true);
  };

  const handleDuplicateQuote = (e: React.MouseEvent, quote: Quote) => {
    e.stopPropagation();
    const duplicatedQuote = JSON.parse(JSON.stringify(quote));
    delete duplicatedQuote.id; // Remove the ID so it's treated as a new document
    duplicatedQuote.clientName = `${duplicatedQuote.clientName} (Copy)`;
    duplicatedQuote.status = 'Draft';
    duplicatedQuote.date = new Date().toISOString().split('T')[0];
    setSelectedQuote(duplicatedQuote);
    setIsQuoteBuilderOpen(true);
  };

  const handleNewQuote = () => {
    setSelectedQuote(undefined);
    setIsQuoteBuilderOpen(true);
  };

  const handleConvertToProject = async (e: React.MouseEvent, quote: Quote) => {
    e.stopPropagation();

    try {
      // 1. Update Quote Status
      await updateDoc(doc(db, 'quotes', quote.id), {
        status: 'Converted'
      });

      // 2. Create Project
      const newProject: Partial<Project> = {
        name: `Order #${quote.id.slice(0, 6)} - ${quote.clientName}`,
        clientName: quote.clientName,
        status: ProjectStatus.ACTIVE,
        startDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(new Date().getTime() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // +14 days default
        agreedValue: quote.total,
        budget: quote.subtotal * 0.7, // Rough estimate
        description: `Converted from Quote. \n\nItems:\n${quote.items.map(i => `- ${i.quantity}x ${i.description}`).join('\n')}`,
        thumbnail: quote.items.find(i => i.imageUrl)?.imageUrl || 'https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&q=80&w=1000',
      };

      await addDoc(collection(db, 'projects'), newProject);

      // 3. Record Transaction
      await addDoc(collection(db, 'transactions'), {
        date: new Date().toISOString(),
        amount: quote.total,
        method: 'M-Pesa', // Defaulting for now
        reference: `QUOTE-${quote.id.slice(0,6)}`,
        type: 'Payment',
        sourceId: quote.id,
        clientName: quote.clientName,
        status: 'Completed'
      });

      alert("Quote converted to Project and Payment recorded!");
    } catch (error) {
      console.error("Error converting quote:", error);
      alert("Failed to convert quote.");
    }
  };

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Sales & Orders</h1>
          <p className="text-sm md:text-base text-slate-500">Manage quotes, point of sale, and transactions</p>
        </div>
        <div className="flex overflow-x-auto no-scrollbar gap-1 bg-white p-1 rounded-lg border border-slate-200 shadow-sm">
           <button 
             onClick={() => setActiveTab('QUOTES')}
             className={`whitespace-nowrap px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === 'QUOTES' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
           >
             Quotes
           </button>
           <button 
             onClick={() => setActiveTab('POS')}
             className={`whitespace-nowrap px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === 'POS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
           >
             Point of Sale
           </button>
           <button 
             onClick={() => setActiveTab('TRANSACTIONS')}
             className={`whitespace-nowrap px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === 'TRANSACTIONS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
           >
             Transactions
           </button>
        </div>
      </div>

      {activeTab === 'QUOTES' && (
        <>
          {isQuoteBuilderOpen ? (
            <QuoteBuilder existingQuote={selectedQuote} onClose={() => setIsQuoteBuilderOpen(false)} />
          ) : (
            <div className="space-y-6">
               <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="relative w-full sm:max-w-md">
                     <Search className="absolute left-3 top-2.5 text-slate-400" size={20} />
                     <input placeholder="Search quotes..." className="pl-10 pr-4 py-2 w-full border border-slate-200 rounded-lg" />
                  </div>
                  <button onClick={handleNewQuote} className="bg-amber-600 text-white px-4 py-2 rounded-lg flex items-center justify-center gap-2 hover:bg-amber-700 font-medium w-full sm:w-auto">
                     <Plus size={18} /> New Quote
                  </button>
               </div>

               <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
                  <table className="w-full text-sm text-left min-w-[600px]">
                     <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                        <tr>
                           <th className="px-6 py-4">Client</th>
                           <th className="px-6 py-4">Date</th>
                           <th className="px-6 py-4">Status</th>
                           <th className="px-6 py-4 text-right">Total</th>
                           <th className="px-6 py-4"></th>
                        </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-100">
                        {quotes.map(quote => (
                           <tr key={quote.id} className="hover:bg-slate-50 transition-colors group cursor-pointer" onClick={() => handleEditQuote(quote)}>
                              <td className="px-6 py-4">
                                 <div className="font-bold text-slate-800">{quote.clientName}</div>
                                 <div className="text-xs text-slate-500">{quote.type}</div>
                              </td>
                              <td className="px-6 py-4 text-slate-600">{new Date(quote.date).toLocaleDateString()}</td>
                              <td className="px-6 py-4">
                                 <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                                    quote.status === 'Accepted' ? 'bg-green-100 text-green-700' :
                                    quote.status === 'Sent' ? 'bg-blue-100 text-blue-700' :
                                    quote.status === 'Converted' ? 'bg-purple-100 text-purple-700' :
                                    quote.status === 'Draft' ? 'bg-slate-100 text-slate-600' :
                                    'bg-amber-100 text-amber-700'
                                 }`}>
                                    {quote.status}
                                 </span>
                              </td>
                              <td className="px-6 py-4 text-right font-bold text-slate-800">{formatMoney(quote.total)}</td>
                              <td className="px-6 py-4 text-right flex justify-end gap-2">
                                 {quote.status !== 'Converted' && quote.type === 'Custom Order' && (
                                    <button 
                                      onClick={(e) => handleConvertToProject(e, quote)}
                                      className="text-slate-400 hover:text-purple-600 p-2 rounded-full hover:bg-purple-50 transition-colors"
                                      title="Mark Paid & Create Project"
                                    >
                                       <Briefcase size={18} />
                                    </button>
                                 )}
                                 <button 
                                   onClick={(e) => handleDuplicateQuote(e, quote)}
                                   className="text-slate-400 hover:text-indigo-600 p-2 rounded-full hover:bg-indigo-50 transition-colors"
                                   title="Duplicate Quote"
                                 >
                                    <Copy size={18} />
                                 </button>
                                 <button className="text-slate-400 hover:text-slate-600 p-2"><MoreHorizontal size={18} /></button>
                              </td>
                           </tr>
                        ))}
                        {quotes.length === 0 && (
                           <tr>
                              <td colSpan={5} className="p-12 text-center text-slate-400">No quotes found. Create one to get started.</td>
                           </tr>
                        )}
                     </tbody>
                  </table>
               </div>
            </div>
          )}
        </>
      )}

      {activeTab === 'POS' && <POS />}

      {activeTab === 'TRANSACTIONS' && (
         <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left min-w-[700px]">
               <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
                  <tr>
                     <th className="px-6 py-4">Reference</th>
                     <th className="px-6 py-4">Date</th>
                     <th className="px-6 py-4">Method</th>
                     <th className="px-6 py-4">Status</th>
                     <th className="px-6 py-4 text-right">Amount</th>
                  </tr>
               </thead>
               <tbody className="divide-y divide-slate-100">
                  {transactions.map(tx => (
                     <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 font-mono text-slate-600">{tx.reference}</td>
                        <td className="px-6 py-4 text-slate-600">{new Date(tx.date).toLocaleString()}</td>
                        <td className="px-6 py-4">
                           <div className="flex items-center gap-2">
                              {tx.method === 'M-Pesa' ? <Smartphone size={16} className="text-green-600" /> : 
                               tx.method === 'Cash' ? <DollarSign size={16} className="text-amber-600" /> : 
                               <CreditCard size={16} className="text-blue-600" />}
                              {tx.method}
                           </div>
                        </td>
                        <td className="px-6 py-4">
                           <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                              tx.status === 'Completed' ? 'bg-green-100 text-green-700' :
                              tx.status === 'Pending' ? 'bg-amber-100 text-amber-700' :
                              'bg-red-100 text-red-700'
                           }`}>
                              {tx.status}
                           </span>
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-slate-800">{formatMoney(tx.amount)}</td>
                     </tr>
                  ))}
                  {transactions.length === 0 && (
                     <tr>
                        <td colSpan={5} className="p-12 text-center text-slate-400">No transactions recorded yet.</td>
                     </tr>
                  )}
               </tbody>
            </table>
         </div>
      )}
    </div>
  );
};
