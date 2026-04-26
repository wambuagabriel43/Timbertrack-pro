import React, { useState, useEffect, useRef } from 'react';
import { InventoryItem, Transaction } from '../types';
import { ShoppingCart, Search, Trash2, CreditCard, Smartphone, Banknote, X, Package, ScanLine } from 'lucide-react';
import { db } from '../firebase';
import { collection, onSnapshot, addDoc, updateDoc, doc, query, where } from 'firebase/firestore';
import { useCurrency } from '../contexts/CurrencyContext';
import { Html5QrcodeScanner } from 'html5-qrcode';

export const POS: React.FC = () => {
  const { formatMoney } = useCurrency();
  const [products, setProducts] = useState<InventoryItem[]>([]);
  const [cart, setCart] = useState<{product: InventoryItem, quantity: number}[]>([]);
  const [search, setSearch] = useState('');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'M-Pesa' | 'Card'>('Cash');
  const [mpesaPhone, setMpesaPhone] = useState('');
  
  // Scanner State
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);

  const addToCart = (product: InventoryItem) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleScan = (scannedId: string) => {
      // Find product by ID
      const product = products.find(p => p.id === scannedId);
      
      if (product) {
          addToCart(product);
          // Optional: Beep sound
          const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
          audio.play().catch(() => {});
          
          // Close scanner after successful scan? Or keep open for multiple?
          // Let's keep open for rapid scanning, but show a toast/feedback
          // For now, just alert or toast logic could go here
      } else {
          alert(`Product not found: ${scannedId}`);
      }
  };

  // Fetch Shop Inventory
  useEffect(() => {
    const q = query(collection(db, 'inventory'), where('category', '==', 'Shop Product'));
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as InventoryItem[];
      setProducts(data);
    });
    return () => unsub();
  }, []);

  // Scanner Effect
  useEffect(() => {
      if (isScannerOpen) {
          // Small delay to ensure DOM is ready
          const timer = setTimeout(() => {
              if (!scannerRef.current) {
                  const scanner = new Html5QrcodeScanner(
                      "reader",
                      { fps: 10, qrbox: { width: 250, height: 250 } },
                      /* verbose= */ false
                  );
                  
                  scanner.render((decodedText) => {
                      console.log("Scanned:", decodedText);
                      handleScan(decodedText);
                  }, () => {
                      // console.warn(error);
                  });
                  scannerRef.current = scanner;
              }
          }, 100);
          return () => clearTimeout(timer);
      } else {
          if (scannerRef.current) {
              scannerRef.current.clear().catch(err => console.error("Failed to clear scanner", err));
              scannerRef.current = null;
          }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScannerOpen]);

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const cartTotal = cart.reduce((sum, item) => sum + ((item.product.price || 0) * item.quantity), 0);

  const handleCheckout = async () => {
    if (cart.length === 0) return;

    // Simulate M-Pesa Trigger
    if (paymentMethod === 'M-Pesa') {
      if (!mpesaPhone) {
        alert("Please enter phone number for M-Pesa");
        return;
      }
      // In real app: Call backend to trigger STK Push
      alert(`STK Push sent to ${mpesaPhone}. Please enter PIN.`);
    }

    // Record Transaction
    const transaction: Partial<Transaction> = {
      date: new Date().toISOString(),
      amount: cartTotal,
      method: paymentMethod,
      type: 'Sale',
      status: 'Completed',
      reference: paymentMethod === 'M-Pesa' ? `MPESA-${new Date().getTime().toString().slice(-6)}` : 'CASH-SALE'
    };

    try {
      await addDoc(collection(db, 'transactions'), transaction);
      
      // Update Stock
      const updates = cart.map(item => {
        const newQty = Math.max(0, item.product.quantity - item.quantity);
        return updateDoc(doc(db, 'inventory', item.product.id), { quantity: newQty });
      });
      await Promise.all(updates);

      setCart([]);
      setIsCheckoutOpen(false);
      alert("Sale Completed!");
    } catch (error) {
      console.error("Checkout error:", error);
      alert("Failed to complete sale.");
    }
  };

  const filteredProducts = products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-120px)] gap-6">
      
      {/* Left: Product Grid */}
      <div className="flex-1 flex flex-col gap-6 min-h-0">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
           <div className="flex gap-2 w-full lg:max-w-lg">
               <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 text-slate-400" size={20} />
                  <input 
                    placeholder="Search shop products..." 
                    className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                  />
               </div>
               <button 
                  onClick={() => setIsScannerOpen(true)}
                  className="bg-slate-900 text-white px-4 py-2 rounded-lg flex items-center gap-2 hover:bg-slate-800 transition-colors"
               >
                   <ScanLine size={20} /> <span className="hidden sm:inline">Scan</span>
               </button>
           </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4 overflow-y-auto pr-2 pb-4">
           {filteredProducts.map(product => (
             <div 
               key={product.id} 
               onClick={() => addToCart(product)}
               className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm hover:shadow-md cursor-pointer transition-all hover:border-amber-300 group"
             >
                <div className="h-32 bg-slate-100 rounded-lg mb-3 flex items-center justify-center text-slate-300 overflow-hidden">
                   {product.imageUrl ? <img src={product.imageUrl} referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : <Package size={48} />}
                </div>
                <h3 className="font-bold text-slate-800 truncate">{product.name}</h3>
                <div className="flex justify-between items-center mt-2">
                   <span className="text-amber-600 font-bold">{formatMoney(product.price || 0)}</span>
                   <span className={`text-xs ${product.quantity > 0 ? 'text-slate-400' : 'text-red-500 font-bold'}`}>
                      {product.quantity > 0 ? `${product.quantity} in stock` : 'Out of Stock'}
                   </span>
                </div>
             </div>
           ))}
           {filteredProducts.length === 0 && (
              <div className="col-span-full text-center py-12 text-slate-400">
                 <Package size={48} className="mx-auto mb-4 opacity-20" />
                 <p>No products found in Shop Inventory.</p>
                 <p className="text-sm">Go to Inventory & Tools {'>'} Shop Floor to add items.</p>
              </div>
           )}
        </div>
      </div>

      {/* Right: Cart */}
      <div className="w-full lg:w-96 bg-white rounded-xl border border-slate-200 shadow-lg flex flex-col h-full lg:min-h-0">
         <div className="p-4 border-b border-slate-100 bg-slate-50 rounded-t-xl">
            <h2 className="font-bold text-slate-800 flex items-center gap-2">
               <ShoppingCart size={20} /> Current Order
            </h2>
         </div>
         
         <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400">
                 <ShoppingCart size={48} className="mb-2 opacity-20" />
                 <p>Cart is empty</p>
              </div>
            ) : (
              cart.map(item => (
                <div key={item.product.id} className="flex justify-between items-center bg-slate-50 p-3 rounded-lg">
                   <div className="flex-1">
                      <div className="font-medium text-slate-800">{item.product.name}</div>
                      <div className="text-xs text-slate-500">{formatMoney(item.product.price || 0)} x {item.quantity}</div>
                   </div>
                   <div className="flex items-center gap-3">
                      <div className="flex items-center bg-white rounded border border-slate-200">
                         <button onClick={() => updateQuantity(item.product.id, -1)} className="px-2 py-1 hover:bg-slate-100">-</button>
                         <span className="px-2 text-sm font-medium">{item.quantity}</span>
                         <button onClick={() => updateQuantity(item.product.id, 1)} className="px-2 py-1 hover:bg-slate-100">+</button>
                      </div>
                      <button onClick={() => removeFromCart(item.product.id)} className="text-slate-300 hover:text-red-500">
                         <Trash2 size={16} />
                      </button>
                   </div>
                </div>
              ))
            )}
         </div>

         <div className="p-6 border-t border-slate-100 bg-slate-50 rounded-b-xl">
            <div className="flex justify-between items-center mb-6">
               <span className="text-slate-500">Total</span>
               <span className="text-2xl font-bold text-slate-900">{formatMoney(cartTotal)}</span>
            </div>
            <button 
              onClick={() => setIsCheckoutOpen(true)}
              disabled={cart.length === 0}
              className="w-full bg-amber-600 hover:bg-amber-700 text-white py-3 rounded-xl font-bold shadow-lg shadow-amber-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Checkout
            </button>
         </div>
      </div>

      {/* Checkout Modal */}
      {isCheckoutOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
           <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                 <h3 className="font-bold text-slate-800">Complete Payment</h3>
                 <button onClick={() => setIsCheckoutOpen(false)}><X size={20} className="text-slate-400" /></button>
              </div>
              <div className="p-6 space-y-6">
                 <div className="text-center mb-6">
                    <p className="text-slate-500 mb-1">Total Amount</p>
                    <h2 className="text-4xl font-bold text-slate-900">{formatMoney(cartTotal)}</h2>
                 </div>

                 <div className="grid grid-cols-3 gap-3">
                    <button 
                      onClick={() => setPaymentMethod('Cash')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${paymentMethod === 'Cash' ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-slate-200 hover:border-amber-200'}`}
                    >
                       <Banknote size={24} />
                       <span className="text-xs font-bold">Cash</span>
                    </button>
                    <button 
                      onClick={() => setPaymentMethod('M-Pesa')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${paymentMethod === 'M-Pesa' ? 'border-green-500 bg-green-50 text-green-700' : 'border-slate-200 hover:border-green-200'}`}
                    >
                       <Smartphone size={24} />
                       <span className="text-xs font-bold">M-Pesa</span>
                    </button>
                    <button 
                      onClick={() => setPaymentMethod('Card')}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 transition-all ${paymentMethod === 'Card' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 hover:border-blue-200'}`}
                    >
                       <CreditCard size={24} />
                       <span className="text-xs font-bold">Card</span>
                    </button>
                 </div>

                 {paymentMethod === 'M-Pesa' && (
                    <div className="bg-green-50 p-4 rounded-lg border border-green-100 animate-in fade-in slide-in-from-top-2">
                       <label className="block text-xs font-bold text-green-800 mb-2">Customer Phone Number</label>
                       <div className="flex gap-2">
                          <input 
                            placeholder="2547..." 
                            className="flex-1 border border-green-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-green-500 outline-none"
                            value={mpesaPhone}
                            onChange={e => setMpesaPhone(e.target.value)}
                          />
                          <button className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-bold">
                             Push
                          </button>
                       </div>
                       <p className="text-[10px] text-green-600 mt-2">This will trigger an STK push to the customer's phone.</p>
                    </div>
                 )}

                 <button 
                   onClick={handleCheckout}
                   className="w-full bg-slate-900 text-white py-3 rounded-xl font-bold hover:bg-slate-800"
                 >
                   Confirm Payment
                 </button>
              </div>
           </div>
        </div>
      )}

      {/* Scanner Modal */}
      {isScannerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-sm">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                      <h3 className="font-bold text-slate-800">Scan Item Barcode</h3>
                      <button onClick={() => setIsScannerOpen(false)}><X size={20} className="text-slate-400" /></button>
                  </div>
                  <div className="p-6">
                      <div id="reader" className="w-full rounded-lg overflow-hidden border border-slate-200"></div>
                      <p className="text-center text-sm text-slate-500 mt-4">
                          Point camera at the item's QR code.
                      </p>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
};
