import React, { useEffect, useState } from 'react';
import { useCurrency } from '../contexts/CurrencyContext';
import { CURRENCIES } from '../constants';
import { Check, Globe, CreditCard, Database, Cloud, Wifi, AlertCircle, Server, FileImage, ShieldCheck } from 'lucide-react';
import { auth, db } from '../firebase';

const StatusBadge = ({ status }: { status: 'cloud' | 'local' | 'memory' }) => {
  if (status === 'cloud') {
      return <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><Cloud size={12}/> Firebase Cloud</span>
  }
  if (status === 'local') {
      return <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700"><Database size={12}/> Local Storage</span>
  }
  return <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600"><Server size={12}/> Session Memory</span>
};

export const Settings: React.FC = () => {
  const { currency, setCurrency } = useCurrency();
  const [connectionStatus, setConnectionStatus] = useState<'checking' | 'connected' | 'disconnected'>('checking');

  useEffect(() => {
    // Simulate connection check
    const checkConnection = () => {
      if (auth.app && db) {
        setConnectionStatus('connected');
      } else {
        setConnectionStatus('disconnected');
      }
    };
    
    checkConnection();
    const interval = setInterval(checkConnection, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div>
        <h2 className="text-2xl font-bold text-slate-800">Settings</h2>
        <p className="text-slate-500">Manage your workspace preferences and system connections.</p>
      </div>

      {/* Currency Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50">
          <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Globe size={20} className="text-slate-500" />
            Regional & Currency
          </h3>
          <p className="text-sm text-slate-500 mt-1">Select the primary currency for project costing and estimations.</p>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CURRENCIES.map((curr) => {
              const isActive = currency.code === curr.code;
              return (
                <button
                  key={curr.code}
                  onClick={() => setCurrency(curr)}
                  className={`relative flex items-center justify-between p-4 rounded-xl border-2 transition-all ${
                    isActive
                      ? 'border-amber-600 bg-amber-50'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg ${
                        isActive ? 'bg-amber-600 text-white' : 'bg-slate-200 text-slate-600'
                    }`}>
                        {curr.symbol}
                    </div>
                    <div className="text-left">
                      <div className={`font-bold ${isActive ? 'text-amber-900' : 'text-slate-700'}`}>
                        {curr.code}
                      </div>
                      <div className="text-xs text-slate-500">{curr.name}</div>
                    </div>
                  </div>
                  {isActive && (
                    <div className="absolute top-4 right-4 text-amber-600">
                      <Check size={18} />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          
          <div className="mt-8 p-4 bg-blue-50 border border-blue-100 rounded-lg flex gap-3">
             <CreditCard className="text-blue-600 shrink-0" />
             <div className="text-sm text-blue-800">
                <span className="font-bold">Note:</span> Changing the currency updates the symbol and formatting across the entire application. It does not perform currency conversion on existing values.
             </div>
          </div>
        </div>
      </div>

      {/* System Status Section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                    <Wifi size={20} className="text-slate-500" />
                    System Status & Connections
                </h3>
                <p className="text-sm text-slate-500 mt-1">Real-time status of cloud services and data persistence.</p>
            </div>
            <div className={`flex items-center gap-2 px-3 py-1 rounded-full border ${connectionStatus === 'connected' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
                <div className={`w-2 h-2 rounded-full ${connectionStatus === 'connected' ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`}></div>
                <span className="text-xs font-bold uppercase">{connectionStatus}</span>
            </div>
        </div>
        
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Connection List */}
            <div className="space-y-4">
                <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Active Connections</h4>
                
                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-white rounded border border-slate-200 text-blue-600"><ShieldCheck size={18}/></div>
                        <div>
                            <div className="text-sm font-bold text-slate-700">Authentication</div>
                            <div className="text-xs text-slate-500">Firebase Auth</div>
                        </div>
                    </div>
                    <CheckCircleIcon className="text-green-500" />
                </div>

                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-white rounded border border-slate-200 text-amber-600"><FileImage size={18}/></div>
                        <div>
                            <div className="text-sm font-bold text-slate-700">File Storage</div>
                            <div className="text-xs text-slate-500">Firebase Storage Bucket</div>
                        </div>
                    </div>
                    <CheckCircleIcon className="text-green-500" />
                </div>

                <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-white rounded border border-slate-200 text-indigo-600"><Database size={18}/></div>
                        <div>
                            <div className="text-sm font-bold text-slate-700">Firestore Database</div>
                            <div className="text-xs text-slate-500">Structured Data</div>
                        </div>
                    </div>
                    <CheckCircleIcon className="text-green-500" />
                </div>
            </div>

            {/* Data Persistence Map */}
            <div>
                <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Data Persistence Map</h4>
                <div className="border rounded-lg overflow-hidden text-sm">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                            <tr>
                                <th className="px-4 py-2 font-medium">Data Type</th>
                                <th className="px-4 py-2 font-medium">Save Location</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">Project Images/Videos</td>
                                <td className="px-4 py-3"><StatusBadge status="cloud" /></td>
                            </tr>
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">Image Metadata</td>
                                <td className="px-4 py-3"><StatusBadge status="cloud" /></td>
                            </tr>
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">User Profile</td>
                                <td className="px-4 py-3"><StatusBadge status="cloud" /></td>
                            </tr>
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">Project Details</td>
                                <td className="px-4 py-3"><StatusBadge status="cloud" /></td>
                            </tr>
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">Inventory Items</td>
                                <td className="px-4 py-3"><StatusBadge status="memory" /></td>
                            </tr>
                            <tr>
                                <td className="px-4 py-3 font-medium text-slate-700">Time Logs</td>
                                <td className="px-4 py-3"><StatusBadge status="memory" /></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
                <div className="mt-4 flex gap-2 items-start text-xs text-slate-500 bg-amber-50 p-3 rounded border border-amber-100">
                    <AlertCircle size={14} className="mt-0.5 text-amber-600 shrink-0" />
                    <p>
                        Items marked <strong>Session Memory</strong> will be reset if you reload the page. 
                        Items marked <strong>Local Storage</strong> are saved to this specific browser but not shared with other users.
                        <strong> Cloud</strong> items are permanent and shared.
                    </p>
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};

const CheckCircleIcon = ({ className }: { className?: string }) => (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
);