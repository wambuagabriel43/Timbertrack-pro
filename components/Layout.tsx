import React from 'react';
import { 
  LayoutDashboard, 
  FolderKanban, 
  Hammer, 
  Users, 
  Settings, 
  LogOut,
  LogIn,
  Bell,
  Menu,
  Bot,
  ShoppingCart,
  BookOpen,
  Megaphone,
  Wand2,
  Maximize,
  Calculator
} from 'lucide-react';
import { User, UserRole } from '../types';
import { auth, googleProvider } from '../firebase';
import { signInWithPopup, signOut } from 'firebase/auth';

interface LayoutProps {
  children: React.ReactNode;
  currentView: string;
  onNavigate: (view: any) => void;
  activeUser: User;
  onRoleChange: (role: UserRole) => void;
}

const NavItem = ({ view, icon: Icon, label, currentView, onNavigate }: { view: string, icon: React.ElementType, label: string, currentView: string, onNavigate: (view: string) => void }) => (
  <button
    onClick={() => onNavigate(view)}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
      currentView === view 
        ? 'bg-amber-600 text-white shadow-md' 
        : 'text-slate-400 hover:bg-slate-800 hover:text-white'
    }`}
  >
    <Icon size={20} />
    <span className="font-medium">{label}</span>
  </button>
);

export const Layout: React.FC<LayoutProps> = ({ 
  children, 
  currentView, 
  onNavigate,
  activeUser,
  onRoleChange
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const handleAuth = async () => {
    try {
      if (auth.currentUser) {
        localStorage.removeItem('admin_auth');
        await signOut(auth);
      } else {
        await signInWithPopup(auth, googleProvider);
      }
    } catch (error: any) {
      console.error("Authentication error:", error);
      if (error?.code === 'auth/admin-restricted-operation' || error?.code === 'auth/operation-not-allowed') {
        alert("Sign-in failed: User sign-up is disabled or the provider is not enabled in Firebase Console.");
      } else {
        alert("Failed to authenticate. See console for details.");
      }
    }
  };

  return (
    <div className="flex h-screen bg-slate-100 overflow-hidden">
      {/* Sidebar Overlay */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 text-slate-100 transform transition-transform duration-300 ease-in-out
        ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}
        md:relative md:translate-x-0 flex flex-col
      `}>
        <div className="p-6 border-b border-slate-800 flex items-center gap-3">
          <div className="w-8 h-8 bg-amber-600 rounded flex items-center justify-center">
            <Hammer className="text-white" size={18} />
          </div>
          <h1 className="text-xl font-bold tracking-tight">TimberTrack</h1>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <NavItem view="DASHBOARD" icon={LayoutDashboard} label="Dashboard" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="ESTIMATOR" icon={Calculator} label="Pro Estimator" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="PROJECTS" icon={FolderKanban} label="Projects" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="SALES" icon={ShoppingCart} label="Sales & Orders" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="PLANS" icon={BookOpen} label="Furniture Plans" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="MARKETING" icon={Megaphone} label="Marketing Hub" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="VISUALIZER" icon={Wand2} label="Space Visualizer" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="MURALS" icon={Maximize} label="High-Res Murals" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="INVENTORY" icon={Hammer} label="Inventory & Tools" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="AGENT_OFFICE" icon={Bot} label="Smart Agents" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="TEAM" icon={Users} label="Team & Contractors" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
          <NavItem view="SETTINGS" icon={Settings} label="Settings" currentView={currentView} onNavigate={(v) => { onNavigate(v); setMobileMenuOpen(false); }} />
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 px-4 py-2 mb-3">
            <img src={activeUser.avatar} alt="User" referrerPolicy="no-referrer" className="w-8 h-8 rounded-full border border-slate-600 object-cover" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">{activeUser.name}</p>
              <p className="text-xs text-slate-400 truncate">{activeUser.role}</p>
            </div>
          </div>
          <button 
            onClick={handleAuth}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg transition-colors border border-slate-700"
          >
            {auth.currentUser ? (
              <>
                <LogOut size={16} />
                <span className="text-sm font-medium">Log Out</span>
              </>
            ) : (
              <>
                <LogIn size={16} />
                <span className="text-sm font-medium">Sign In</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200 h-16 flex items-center justify-between px-6 shadow-sm z-10">
          <button 
            className="md:hidden text-slate-600"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            <Menu />
          </button>
          
          <div className="flex items-center gap-4 ml-auto">
            {/* RBAC Switcher for Demo */}
            <div className="hidden md:flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-full border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase">View As:</span>
              <select 
                value={activeUser.role} 
                onChange={(e) => onRoleChange(e.target.value as UserRole)}
                className="bg-transparent text-sm font-medium text-slate-700 focus:outline-none cursor-pointer"
              >
                {Object.values(UserRole).map(role => (
                  <option key={role} value={role}>{role}</option>
                ))}
              </select>
            </div>

            <button className="relative p-2 text-slate-500 hover:bg-slate-100 rounded-full">
              <Bell size={20} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full"></span>
            </button>
            <button 
              onClick={handleAuth}
              className="md:hidden flex items-center justify-center p-2 text-slate-500 hover:bg-slate-100 rounded-full"
              title={auth.currentUser ? "Log Out" : "Sign In"}
            >
              {auth.currentUser ? <LogOut size={20} /> : <LogIn size={20} />}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <div className="flex-1 overflow-auto p-4 md:p-8">
          {children}
        </div>
      </main>
    </div>
  );
};