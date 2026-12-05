import React, { useState, useEffect } from 'react';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { ProjectList } from './pages/ProjectList';
import { ProjectDetails } from './pages/ProjectDetails';
import { Inventory } from './pages/Inventory';
import { Settings } from './pages/Settings';
import { AgentOffice } from './pages/AgentOffice';
import { Sales } from './pages/Sales';
import { FurniturePlans } from './pages/FurniturePlans'; // New Import
import { Team } from './pages/Team';
import { Marketing } from './pages/Marketing';
import { Visualizer } from './pages/Visualizer';
import { Murals } from './pages/Murals'; // New Import
import { Estimator } from './pages/Estimator'; // New Import
import { SharedProjectPage } from './pages/SharedProject';
import { User, Project } from './types';
import { CURRENT_USER } from './constants';
import { auth, db, handleFirestoreError, OperationType, googleProvider } from './firebase';
import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { collection, onSnapshot, addDoc, query, orderBy } from 'firebase/firestore';
import { CurrencyProvider } from './contexts/CurrencyContext';

// Simple State-based Router
type View = 'DASHBOARD' | 'PROJECTS' | 'INVENTORY' | 'PROJECT_DETAIL' | 'SETTINGS' | 'AGENT_OFFICE' | 'SALES' | 'PLANS' | 'TEAM' | 'MARKETING' | 'VISUALIZER' | 'MURALS' | 'ESTIMATOR';

const AppContent = () => {
  const [currentView, setCurrentView] = useState<View>('DASHBOARD');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  
  // Default to Guest/Mock user, update if real Firebase user logs in
  const [activeUser, setActiveUser] = useState<User>(CURRENT_USER);
  const [projects, setProjects] = useState<Project[]>([]);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  // const [isLoading, setIsLoading] = useState(true);

  // 1. Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setActiveUser(prev => ({
          ...prev,
          id: user.uid,
          name: user.displayName || 'Authenticated User',
          avatar: user.photoURL || 'https://i.pravatar.cc/150?u=a042581f4e29026704d',
        }));
      } else {
        setActiveUser(CURRENT_USER);
      }
    });

    return () => unsubscribe();
  }, []);

  // 2. Firestore Listener for Projects
  useEffect(() => {
    const q = query(collection(db, 'projects'), orderBy('startDate', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const projectData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Project[];
      
      setProjects(projectData);
    }, (error) => {
      console.error("Firestore snapshot error:", error);
      setFirestoreError(error.message);
      try {
        handleFirestoreError(error, OperationType.GET, 'projects');
      } catch (e) {
        // Error is already thrown by handleFirestoreError, but we caught it here to set state
      }
    });

    return () => unsubscribe();
  }, [activeUser.id]);

  const handleCreateProject = async (newProject: Project) => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _ignoredId, ...projectData } = newProject;
      await addDoc(collection(db, 'projects'), projectData);
      setCurrentView('PROJECTS');
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.CREATE, 'projects');
      } catch (e) {
        console.error(e);
        setFirestoreError("Failed to create project: Missing or insufficient permissions.");
      }
    }
  };

  const navigateToProject = (id: string) => {
    setSelectedProjectId(id);
    setCurrentView('PROJECT_DETAIL');
  };

  const renderView = () => {
    switch (currentView) {
      case 'DASHBOARD':
        return <Dashboard user={activeUser} projects={projects} />;
      case 'PROJECTS':
        return <ProjectList projects={projects} onCreateProject={handleCreateProject} onSelectProject={navigateToProject} />;
      case 'INVENTORY':
        return <Inventory user={activeUser} />;
      case 'AGENT_OFFICE':
        return <AgentOffice user={activeUser} />;
      case 'SALES':
        return <Sales />;
      case 'PLANS':
        return <FurniturePlans user={activeUser} />;
      case 'MARKETING':
        return <Marketing user={activeUser} />;
      case 'VISUALIZER':
        return <Visualizer user={activeUser} />;
      case 'MURALS':
        return <Murals user={activeUser} />;
      case 'ESTIMATOR':
        return <Estimator onNavigate={navigateToProject} />;
      case 'TEAM':
        return <Team user={activeUser} />;
      case 'SETTINGS':
        return <Settings />;
      case 'PROJECT_DETAIL': {
        const selectedProject = projects.find(p => p.id === selectedProjectId);
        return selectedProject ? (
          <ProjectDetails 
            project={selectedProject} 
            user={activeUser}
            onBack={() => setCurrentView('PROJECTS')} 
          />
        ) : <ProjectList projects={projects} onCreateProject={handleCreateProject} onSelectProject={navigateToProject} />;
      }
      default:
        return <Dashboard user={activeUser} projects={projects} />;
    }
  };

  return (
    <Layout 
      currentView={currentView} 
      onNavigate={setCurrentView}
      activeUser={activeUser}
      onRoleChange={(role) => setActiveUser({...activeUser, role})}
    >
      {firestoreError && (
        <div className="bg-red-50 border-l-4 border-red-500 p-6 m-6 rounded-md shadow-lg">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-6 w-6 text-red-500" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-bold text-red-800">Firebase Permission Error</h3>
              <div className="mt-2 text-red-700 space-y-4">
                <p className="font-medium">{firestoreError}</p>
                
                <div className="bg-white p-4 rounded border border-red-200">
                  <p className="font-bold text-slate-800 mb-2">How to fix this right now:</p>
                  <ol className="list-decimal list-inside space-y-2 text-slate-700">
                    <li>Go to your <a href="https://console.firebase.google.com/" target="_blank" rel="noreferrer" className="text-blue-600 underline">Firebase Console</a></li>
                    <li>Click on your project: <strong>gen-lang-client-0893038505</strong></li>
                    <li>Click <strong>Firestore Database</strong> in the left menu, then click the <strong>Rules</strong> tab.</li>
                    <li>Replace everything with this code and click Publish:</li>
                  </ol>
                  <pre className="bg-slate-800 text-green-400 p-3 rounded mt-2 text-sm overflow-x-auto">
{`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}`}
                  </pre>
                  
                  <ol className="list-decimal list-inside space-y-2 text-slate-700 mt-4">
                    <li>Next, click <strong>Storage</strong> in the left menu, then click the <strong>Rules</strong> tab.</li>
                    <li>Replace everything with this code and click Publish:</li>
                  </ol>
                  <pre className="bg-slate-800 text-green-400 p-3 rounded mt-2 text-sm overflow-x-auto">
{`rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if request.auth != null;
    }
  }
}`}
                  </pre>
                  <p className="mt-4 font-bold text-slate-800">After publishing both, refresh this page!</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {renderView()}
    </Layout>
  );
};

const AuthGate = ({ children }: { children: React.ReactNode }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthReady, setIsAuthReady] = useState(false);
  
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setIsAuthenticated(true);
        setIsAuthReady(true);
      } else {
        setIsAuthenticated(false);
        setIsAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');
    try {
      if (isForgotPassword) {
        const { sendPasswordResetEmail } = await import('firebase/auth');
        await sendPasswordResetEmail(auth, email);
        setSuccessMessage('Password reset email sent! Check your inbox.');
        setIsForgotPassword(false);
      } else if (isLogin) {
        const { signInWithEmailAndPassword } = await import('firebase/auth');
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        const { createUserWithEmailAndPassword } = await import('firebase/auth');
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) {
      console.error("Auth failed:", err);
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        setError('Invalid email or password.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('An account with this email already exists.');
      } else if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password login is not enabled. Please enable it in your Firebase Console under Authentication > Sign-in method.');
      } else {
        setError(err.message);
      }
    }
  };

  const handleGoogleLogin = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error("Google auth failed:", err);
      if (err?.code === 'auth/admin-restricted-operation' || err?.code === 'auth/operation-not-allowed') {
        setError('Google Sign-In is disabled. Please enable Google provider in Firebase Console under Authentication > Sign-in method.');
      } else {
        setError('Failed to authenticate with Google: ' + err.message);
      }
    }
  };

  if (!isAuthReady) {
    return <div className="min-h-screen bg-slate-900 flex items-center justify-center"><div className="text-white">Loading...</div></div>;
  }

  if (isAuthenticated) return <>{children}</>;

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-xl">
        <div className="flex justify-center mb-6">
          <div className="w-12 h-12 bg-amber-600 rounded-xl flex items-center justify-center">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </div>
        </div>
        <h2 className="text-2xl font-bold text-slate-800 mb-2 text-center">
          {isForgotPassword ? 'Reset Password' : isLogin ? 'Welcome Back' : 'Create Account'}
        </h2>
        <p className="text-slate-500 text-center mb-6 text-sm">
          {isForgotPassword ? 'Enter your email to reset your password.' : 'Sign in to access the application.'}
        </p>
        
        <button 
          onClick={handleGoogleLogin}
          className="w-full py-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl font-bold transition-colors flex items-center justify-center gap-3 mb-6"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          Sign in with Google
        </button>

        <div className="relative mb-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-2 bg-white text-slate-500">Or continue with email</span>
          </div>
        </div>

        <form onSubmit={handleAuth} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
              placeholder="you@example.com"
            />
          </div>
          
          {!isForgotPassword && (
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-sm font-medium text-slate-700">Password</label>
                {isLogin && (
                  <button type="button" onClick={() => setIsForgotPassword(true)} className="text-xs text-amber-600 hover:text-amber-700 font-medium">
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 outline-none"
                placeholder="••••••••"
              />
            </div>
          )}
          
          {error && <p className="text-red-500 text-sm font-medium">{error}</p>}
          {successMessage && <p className="text-green-600 text-sm font-medium">{successMessage}</p>}
          
          <button type="submit" className="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold transition-colors">
            {isForgotPassword ? 'Reset Password' : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-slate-600">
          {isForgotPassword ? (
            <button onClick={() => setIsForgotPassword(false)} className="text-amber-600 font-bold hover:underline">
              Back to Sign In
            </button>
          ) : isLogin ? (
            <p>
              Don't have an account?{' '}
              <button onClick={() => {setIsLogin(false); setError('');}} className="text-amber-600 font-bold hover:underline">
                Sign up
              </button>
            </p>
          ) : (
            <p>
              Already have an account?{' '}
              <button onClick={() => {setIsLogin(true); setError('');}} className="text-amber-600 font-bold hover:underline">
                Sign in
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

const App = () => {
  const shareToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('share')
      : null;

  return (
    <CurrencyProvider>
      {shareToken ? (
        <SharedProjectPage token={shareToken} />
      ) : (
        <AuthGate>
          <AppContent />
        </AuthGate>
      )}
    </CurrencyProvider>
  );
}

export default App;