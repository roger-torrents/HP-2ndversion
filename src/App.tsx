import React, { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Camera, 
  Upload, 
  ChevronRight, 
  AlertCircle, 
  CheckCircle2, 
  Laptop, 
  RefreshCcw,
  X,
  Loader2,
  ShieldCheck,
  Info,
  User,
  LogOut,
  History,
  Shield,
  Download,
  Plus,
  ArrowRight
} from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { analyzeLaptopImage, analyzeSitePrintComponent, type AnalysisResult, type SitePrintAnalysisResult } from './services/geminiService';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const HP_MODELS = [
  "HP Spectre x360",
  "HP Envy",
  "HP Pavilion",
  "HP EliteBook",
  "HP ProBook",
  "HP OMEN",
  "HP Victus",
  "HP ZBook"
];

const HP_LOGO = "https://upload.wikimedia.org/wikipedia/commons/a/ad/HP_logo_2012.svg";
const LAPTOP_HERO = "https://images.unsplash.com/photo-1593642702821-c8da6771f0c6?auto=format&fit=crop&q=80&w=1000";
const SITEPRINT_HERO = "https://aecmag.com/wp-content/uploads/2022/07/HP-SitePrint-1.jpg";
const SITEPRINT_GEARS = "https://images.unsplash.com/photo-1506459225024-1428097a7e18?auto=format&fit=crop&q=80&w=1000";
interface UserProfile {
  id: number;
  email: string;
  name: string;
}

interface InspectionRecord {
  id: number;
  model: string;
  date: string;
  results: any;
  summary: string;
  overall_health: string;
}

interface WarrantyRecord {
  id: number;
  model: string;
  serial_number: string;
  expiry_date: string;
}

export default function App() {
  const [step, setStep] = useState(0); // 0: Hero, 1: Model/Type, 2: Upload, 3: Analysis, 4: Profile
  const [inspectionMode, setInspectionMode] = useState<'laptop' | 'siteprint'>('laptop');
  const [selectedModel, setSelectedModel] = useState("");
  const [images, setImages] = useState<{ 
    file: File; 
    preview: string; 
    result?: AnalysisResult; 
    sitePrintResult?: SitePrintAnalysisResult;
    loading?: boolean; 
    error?: string 
  }[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  
  // Auth State
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('hp_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authForm, setAuthForm] = useState({ email: '', password: '', name: '' });
  const [authError, setAuthError] = useState('');

  // Profile Data
  const [pastInspections, setPastInspections] = useState<InspectionRecord[]>([]);
  const [warranties, setWarranties] = useState<WarrantyRecord[]>([]);

  useEffect(() => {
    if (user) {
      fetchProfileData();
    }
  }, [user]);

  const fetchProfileData = async () => {
    if (!user) return;
    try {
      const [inspRes, warRes] = await Promise.all([
        fetch(`/api/inspections/${user.id}`),
        fetch(`/api/warranties/${user.id}`)
      ]);
      const inspections = await inspRes.json();
      const warranties = await warRes.json();
      setPastInspections(inspections);
      setWarranties(warranties);
    } catch (err) {
      console.error("Failed to fetch profile data", err);
    }
  };

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const newImages = acceptedFiles.map(file => ({
      file,
      preview: URL.createObjectURL(file),
      loading: false
    }));
    setImages(prev => [...prev, ...newImages]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [] },
    multiple: true
  } as any);

  const removeImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const handleAnalyze = async () => {
    if (images.length === 0) return;
    setIsAnalyzing(true);
    setStep(3);

    const updatedImages = [...images];
    
    for (let i = 0; i < updatedImages.length; i++) {
      if (updatedImages[i].result || updatedImages[i].sitePrintResult) continue;
      
      updatedImages[i].loading = true;
      setImages([...updatedImages]);

      try {
        const base64 = await fileToBase64(updatedImages[i].file);
        let result;
        if (inspectionMode === 'laptop') {
          result = await analyzeLaptopImage(base64, selectedModel);
          updatedImages[i].result = result;
        } else {
          result = await analyzeSitePrintComponent(base64);
          updatedImages[i].sitePrintResult = result;
        }
        
        updatedImages[i].loading = false;
        
        if (result.isBlurry) {
          updatedImages[i].error = result.blurReason || "Image is too blurry to analyze.";
        } else if (user) {
          // Save to backend if user is logged in
          await fetch('/api/inspections', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: user.id,
              model: inspectionMode === 'laptop' ? selectedModel : `HP SitePrint ${result.componentType || 'Component'}`,
              results: result,
              summary: result.summary,
              overall_health: inspectionMode === 'laptop' ? (result as any).overallHealth : (result as any).condition
            })
          });
        }
      } catch (err) {
        console.error(err);
        updatedImages[i].error = "Analysis failed. Please try again.";
        updatedImages[i].loading = false;
      }
      setImages([...updatedImages]);
    }
    
    setIsAnalyzing(false);
    if (user) fetchProfileData();
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();
      if (res.ok) {
        setUser(data);
        localStorage.setItem('hp_user', JSON.stringify(data));
        setShowAuthModal(false);
      } else {
        setAuthError(data.error || 'Authentication failed');
      }
    } catch (err) {
      setAuthError('Server error');
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('hp_user');
    setStep(0);
  };

  const downloadReport = () => {
    const reportData = {
      type: inspectionMode,
      model: inspectionMode === 'laptop' ? selectedModel : 'HP SitePrint Component',
      date: new Date().toLocaleString(),
      results: images.map(img => {
        if (inspectionMode === 'laptop') {
          return {
            health: img.result?.overallHealth,
            summary: img.result?.summary,
            originalPrice: img.result?.originalPrice,
            totalRepairCost: img.result?.totalRepairCost,
            estimatedResaleValue: img.result?.estimatedResaleValue,
            recommendation: img.result?.recommendation,
            errors: img.result?.errors?.map(e => ({
              type: e.type,
              description: e.description,
              repairCost: e.repairCost
            }))
          };
        } else {
          return {
            component: img.sitePrintResult?.componentType,
            condition: img.sitePrintResult?.condition,
            wearLevel: img.sitePrintResult?.wearLevel,
            remainingLifeYears: img.sitePrintResult?.estimatedRemainingLifeYears,
            repairNeeded: img.sitePrintResult?.repairNeeded,
            devaluation: img.sitePrintResult?.devaluationPercentage,
            summary: img.sitePrintResult?.summary,
            issues: img.sitePrintResult?.detectedIssues
          };
        }
      })
    };
    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const fileName = inspectionMode === 'laptop' ? selectedModel : 'HP_SitePrint_Component';
    a.download = `HP_Care_Report_${fileName.replace(/\s+/g, '_')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const reset = () => {
    setStep(0);
    setSelectedModel("");
    setImages([]);
  };

  return (
    <div className="min-h-screen flex flex-col font-sans bg-slate-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-md border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 cursor-pointer" onClick={reset}>
            <img src={HP_LOGO} alt="HP Logo" className="h-8 w-8" referrerPolicy="no-referrer" />
            <span className="text-xl font-semibold tracking-tight text-hp-dark">Care AI</span>
          </div>
          
          <div className="flex items-center gap-4">
            {user ? (
              <div className="flex items-center gap-4">
                <button 
                  onClick={() => setStep(4)}
                  className="flex items-center gap-2 px-4 py-2 rounded-full hover:bg-slate-100 transition-colors"
                >
                  <User className="w-5 h-5 text-hp-blue" />
                  <span className="font-medium text-sm hidden sm:block">{user.name}</span>
                </button>
                <button onClick={logout} className="p-2 hover:bg-red-50 text-red-500 rounded-full transition-colors">
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <button 
                onClick={() => { setAuthMode('login'); setShowAuthModal(true); }}
                className="px-6 py-2 bg-hp-blue text-white rounded-full text-sm font-bold hover:bg-hp-blue/90 transition-all shadow-lg shadow-hp-blue/20"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div
              key="hero"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative overflow-hidden"
            >
              <div className="max-w-7xl mx-auto px-4 py-20 sm:py-32 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
                <div className="space-y-8 text-center lg:text-left">
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.2 }}
                  >
                    <span className="px-4 py-1.5 bg-hp-blue/10 text-hp-blue rounded-full text-sm font-bold tracking-wider uppercase">
                      AI-Powered Diagnostics
                    </span>
                    <h1 className="mt-6 text-5xl sm:text-7xl font-bold text-hp-dark tracking-tighter leading-tight">
                      The Future of <br />
                      <span className="text-hp-blue">Laptop Care</span>
                    </h1>
                    <p className="mt-6 text-xl text-slate-500 max-w-xl mx-auto lg:mx-0">
                      Professional-grade external inspection for your HP device. 
                      Detect damage, screen defects, and keyboard issues in seconds.
                    </p>
                  </motion.div>

                  <motion.div 
                    className="flex flex-col sm:flex-row items-center gap-4 justify-center lg:justify-start"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.4 }}
                  >
                    <button 
                      onClick={() => setStep(1)}
                      className="px-10 py-4 bg-hp-blue text-white rounded-full font-bold text-lg shadow-xl shadow-hp-blue/30 hover:scale-105 transition-all flex items-center gap-2"
                    >
                      Start Inspection
                      <ArrowRight className="w-5 h-5" />
                    </button>
                    {!user && (
                      <button 
                        onClick={() => { setAuthMode('signup'); setShowAuthModal(true); }}
                        className="px-10 py-4 bg-white text-hp-dark border-2 border-slate-200 rounded-full font-bold text-lg hover:bg-slate-50 transition-all"
                      >
                        Create Account
                      </button>
                    )}
                  </motion.div>
                </div>

                <motion.div
                  className="relative"
                  initial={{ opacity: 0, scale: 0.8, rotateY: -20 }}
                  animate={{ 
                    opacity: 1, 
                    scale: 1, 
                    rotateY: [0, 10, 0, -10, 0] 
                  }}
                  transition={{ 
                    opacity: { duration: 1 },
                    scale: { duration: 1 },
                    rotateY: { 
                      duration: 10, 
                      repeat: Infinity, 
                      ease: "easeInOut" 
                    }
                  }}
                  style={{ perspective: "1200px", transformStyle: "preserve-3d" }}
                >
                  <div className="relative z-10 rounded-3xl overflow-hidden shadow-2xl shadow-hp-blue/20 border border-white/20 bg-white">
                    <img 
                      src={LAPTOP_HERO} 
                      alt="HP Laptop" 
                      className="w-full h-64 sm:h-96 object-contain p-8"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-hp-dark/5 to-transparent" />
                  </div>
                  {/* Decorative Elements */}
                  <div className="absolute -top-10 -right-10 w-40 h-40 bg-hp-blue/20 rounded-full blur-3xl animate-pulse" />
                  <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-emerald-400/20 rounded-full blur-3xl animate-pulse delay-700" />
                </motion.div>
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="max-w-4xl mx-auto px-4 py-12 space-y-12"
            >
              <div className="text-center space-y-4">
                <h2 className="text-4xl font-bold text-hp-dark">Select Inspection Type</h2>
                <p className="text-slate-500">Choose the hardware you want to diagnose today.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Laptop Option */}
                <button 
                  onClick={() => setInspectionMode('laptop')}
                  className={cn(
                    "p-8 rounded-3xl border-2 transition-all text-left group relative overflow-hidden",
                    inspectionMode === 'laptop' ? "border-hp-blue bg-hp-blue/5 ring-4 ring-hp-blue/10" : "border-slate-200 bg-white hover:border-hp-blue/30"
                  )}
                >
                  <div className="relative z-10 space-y-4">
                    <div className={cn(
                      "w-14 h-14 rounded-2xl flex items-center justify-center transition-colors",
                      inspectionMode === 'laptop' ? "bg-hp-blue text-white" : "bg-slate-100 text-slate-400 group-hover:bg-hp-blue/10 group-hover:text-hp-blue"
                    )}>
                      <Laptop className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-hp-dark">HP Laptop Refurbishment</h3>
                      <p className="text-sm text-slate-500">External health, repair costs, and resale valuation.</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <Laptop className="w-32 h-32" />
                  </div>
                </button>

                {/* SitePrint Option */}
                <button 
                  onClick={() => setInspectionMode('siteprint')}
                  className={cn(
                    "p-8 rounded-3xl border-2 transition-all text-left group relative overflow-hidden",
                    inspectionMode === 'siteprint' ? "border-hp-blue bg-hp-blue/5 ring-4 ring-hp-blue/10" : "border-slate-200 bg-white hover:border-hp-blue/30"
                  )}
                >
                  <div className="relative z-10 space-y-4">
                    <div className={cn(
                      "w-14 h-14 rounded-2xl flex items-center justify-center transition-colors",
                      inspectionMode === 'siteprint' ? "bg-hp-blue text-white" : "bg-slate-100 text-slate-400 group-hover:bg-hp-blue/10 group-hover:text-hp-blue"
                    )}>
                      <RefreshCcw className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-hp-dark">HP SitePrint Components</h3>
                      <p className="text-sm text-slate-500">Analyze gears or inkjet devices for wear and maintenance.</p>
                    </div>
                  </div>
                  <div className="absolute -right-4 -bottom-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <RefreshCcw className="w-32 h-32" />
                  </div>
                </button>
              </div>

              {inspectionMode === 'laptop' ? (
                <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4">
                  <h3 className="text-xl font-bold text-hp-dark text-center">Select Model</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {HP_MODELS.map((model) => (
                      <button
                        key={model}
                        onClick={() => { setSelectedModel(model); setStep(2); }}
                        className={cn(
                          "group p-6 text-left rounded-2xl border-2 transition-all duration-300 hover:shadow-lg",
                          selectedModel === model ? "border-hp-blue bg-hp-blue/5" : "border-slate-200 bg-white hover:border-hp-blue/50"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-4">
                            <div className="p-3 rounded-xl bg-slate-100 group-hover:bg-hp-blue/10 transition-colors">
                              <Laptop className="w-6 h-6 text-slate-600 group-hover:text-hp-blue" />
                            </div>
                            <span className="font-semibold text-lg">{model}</span>
                          </div>
                          <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-hp-blue" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 rounded-3xl p-8 text-white flex flex-col md:flex-row items-center gap-8 animate-in fade-in slide-in-from-bottom-4">
                  <div className="w-full md:w-1/2 aspect-video rounded-2xl overflow-hidden border border-white/10">
                    <img src={SITEPRINT_HERO} alt="HP SitePrint" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                  <div className="w-full md:w-1/2 space-y-4">
                    <div className="px-3 py-1 bg-hp-blue/20 text-hp-blue rounded-full text-xs font-bold w-fit uppercase tracking-widest">HP SitePrint Robot</div>
                    <h3 className="text-2xl font-bold">Autonomous Layout Robot</h3>
                    <p className="text-slate-400 text-sm leading-relaxed">
                      HP SitePrint is designed to automate construction layout with high precision. 
                      Regular gear inspection ensures the robot maintains its accuracy and longevity in harsh environments.
                    </p>
                    <div className="flex items-center gap-4 text-xs text-slate-500">
                      <div className="flex items-center gap-1"><ShieldCheck className="w-4 h-4 text-emerald-500" /> Precision Gears</div>
                      <div className="flex items-center gap-1"><ShieldCheck className="w-4 h-4 text-emerald-500" /> Rugged Design</div>
                    </div>
                    <button
                      onClick={() => setStep(2)}
                      className="mt-4 px-8 py-3 bg-hp-blue text-white rounded-full font-bold text-sm shadow-lg shadow-hp-blue/30 hover:bg-hp-blue/90 transition-all flex items-center gap-2 w-fit"
                    >
                      Start Gear Inspection
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="max-w-4xl mx-auto px-4 py-12 space-y-8"
            >
              <div className="flex items-center justify-between">
                <button onClick={() => setStep(1)} className="flex items-center gap-2 text-slate-500 hover:text-hp-dark">
                  <RefreshCcw className="w-4 h-4" /> Change Model
                </button>
                <div className="px-3 py-1 bg-hp-blue/10 text-hp-blue rounded-full text-sm font-bold">
                  {inspectionMode === 'laptop' ? selectedModel : 'HP SitePrint Gears'}
                </div>
              </div>

              <div className="text-center space-y-2">
                <h2 className="text-3xl font-bold text-hp-dark">
                  {inspectionMode === 'laptop' ? 'Capture or Upload Photos' : 'Inspect SitePrint Gears'}
                </h2>
                <p className="text-slate-500">
                  {inspectionMode === 'laptop' 
                    ? 'Take clear photos of the shell, screen, and keyboard.' 
                    : 'Take close-up photos of robot gears or the inkjet device.'}
                </p>
              </div>

              <div {...getRootProps()} className={cn(
                "border-2 border-dashed rounded-3xl p-12 text-center transition-all cursor-pointer",
                isDragActive ? "border-hp-blue bg-hp-blue/5" : "border-slate-200 bg-white hover:border-hp-blue/30"
              )}>
                <input {...getInputProps()} />
                <div className="flex flex-col items-center gap-4">
                  <div className="w-16 h-16 bg-hp-blue/10 rounded-full flex items-center justify-center">
                    <Camera className="w-8 h-8 text-hp-blue" />
                  </div>
                  <div>
                    <p className="text-lg font-semibold">Drop images here or click to upload</p>
                    <p className="text-sm text-slate-400">Supports JPG, PNG (Max 10MB)</p>
                  </div>
                </div>
              </div>

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {images.map((img, idx) => (
                    <div key={idx} className="relative aspect-square rounded-2xl overflow-hidden border border-slate-200 group">
                      <img src={img.preview} alt="Preview" className="w-full h-full object-cover" />
                      <button onClick={() => removeImage(idx)} className="absolute top-2 right-2 p-1 bg-black/50 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-center">
                <button
                  disabled={images.length === 0}
                  onClick={handleAnalyze}
                  className="px-10 py-4 bg-hp-blue text-white rounded-full font-bold text-lg shadow-xl shadow-hp-blue/30 hover:bg-hp-blue/90 disabled:opacity-50 transition-all flex items-center gap-2"
                >
                  Start AI Analysis
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="max-w-4xl mx-auto px-4 py-12 space-y-8"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-3xl font-bold text-hp-dark">Diagnostic Results</h2>
                <div className="flex gap-3">
                  <button onClick={downloadReport} className="flex items-center gap-2 px-4 py-2 border-2 border-slate-200 rounded-full font-bold hover:bg-slate-50 transition-all">
                    <Download className="w-4 h-4" /> Report
                  </button>
                  <button onClick={reset} className="text-hp-blue font-bold hover:underline">New Diagnostic</button>
                </div>
              </div>

              <div className="space-y-12">
                {images.map((img, idx) => (
                  <div key={idx} className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="grid grid-cols-1 md:grid-cols-2">
                      <div className="relative aspect-video md:aspect-auto bg-slate-900 flex items-center justify-center overflow-hidden">
                        <img src={img.preview} alt="Analyzed" className={cn("max-w-full max-h-full object-contain", img.loading && "opacity-50")} />
                        {img.loading && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-white gap-4">
                            <Loader2 className="w-10 h-10 animate-spin" />
                            <p className="font-medium">
                              AI is analyzing {inspectionMode === 'laptop' ? `image ${idx + 1}` : 'gears'}...
                            </p>
                          </div>
                        )}
                        {img.result && !img.result.isBlurry && (
                          <svg viewBox="0 0 1000 1000" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="none">
                            {img.result.errors.map((error, eIdx) => (
                              <rect key={eIdx} x={error.coordinates.x} y={error.coordinates.y} width={error.coordinates.width} height={error.coordinates.height} fill="none" stroke="#EF4444" strokeWidth="4" className="animate-pulse" />
                            ))}
                          </svg>
                        )}
                        {img.error && (
                          <div className="absolute inset-0 bg-red-500/10 flex items-center justify-center">
                            <div className="bg-white p-4 rounded-2xl shadow-xl flex items-center gap-3 max-w-[80%]">
                              <AlertCircle className="w-6 h-6 text-red-500 shrink-0" />
                              <p className="text-sm font-medium text-red-600">{img.error}</p>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="p-8 space-y-6">
                        {img.loading ? (
                          <div className="space-y-4">
                            <div className="h-8 w-32 bg-slate-100 animate-pulse rounded" />
                            <div className="h-24 w-full bg-slate-100 animate-pulse rounded-xl" />
                          </div>
                        ) : (img.result || img.sitePrintResult) ? (
                          <>
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                {(img.result?.isBlurry || img.sitePrintResult?.isBlurry) ? <AlertCircle className="w-5 h-5 text-amber-500" /> : <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                                <span className="font-bold text-lg">{(img.result?.isBlurry || img.sitePrintResult?.isBlurry) ? "Inconclusive" : "Analysis Complete"}</span>
                              </div>
                              {img.result && !img.result.isBlurry && (
                                <span className={cn(
                                  "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider",
                                  img.result.overallHealth === "Excellent" ? "bg-emerald-100 text-emerald-700" :
                                  img.result.overallHealth === "Good" ? "bg-blue-100 text-blue-700" :
                                  img.result.overallHealth === "Fair" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
                                )}>Health: {img.result.overallHealth}</span>
                              )}
                              {img.sitePrintResult && !img.sitePrintResult.isBlurry && (
                                <div className="flex flex-col items-end gap-1">
                                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">Component: {img.sitePrintResult.componentType}</span>
                                  <span className={cn(
                                    "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider",
                                    img.sitePrintResult.condition === "Excellent" ? "bg-emerald-100 text-emerald-700" :
                                    img.sitePrintResult.condition === "Good" ? "bg-blue-100 text-blue-700" :
                                    img.sitePrintResult.condition === "Fair" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
                                  )}>Condition: {img.sitePrintResult.condition}</span>
                                </div>
                              )}
                            </div>

                            {(img.result?.isBlurry || img.sitePrintResult?.isBlurry) ? (
                              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl space-y-2">
                                <p className="font-semibold text-amber-800">Retake Required</p>
                                <p className="text-sm text-amber-700">{img.result?.blurReason || img.sitePrintResult?.blurReason}</p>
                                <button onClick={() => { removeImage(idx); setStep(2); }} className="mt-2 text-sm font-bold text-amber-800 flex items-center gap-1 hover:underline">
                                  <Camera className="w-4 h-4" /> Try Again
                                </button>
                              </div>
                            ) : (
                              <>
                                {img.result && (
                                  <>
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-slate-900 flex items-center gap-2"><Info className="w-4 h-4 text-hp-blue" /> Summary</h4>
                                      <p className="text-slate-600 text-sm leading-relaxed">{img.result.summary}</p>
                                    </div>
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-slate-900">Detected Issues ({img.result.errors.length})</h4>
                                      {img.result.errors.length > 0 ? (
                                        <div className="space-y-2">
                                          {img.result.errors.map((error, eIdx) => (
                                            <div key={eIdx} className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-start justify-between gap-3">
                                              <div className="flex items-start gap-3">
                                                <div className="w-2 h-2 rounded-full bg-red-500 mt-2 shrink-0" />
                                                <div>
                                                  <p className="font-bold text-sm text-hp-dark">{error.type}</p>
                                                  <p className="text-xs text-slate-500">{error.description}</p>
                                                </div>
                                              </div>
                                              <div className="text-right">
                                                <p className="text-sm font-bold text-hp-blue">${error.repairCost}</p>
                                                <p className="text-[10px] text-slate-400 uppercase font-bold">Repair</p>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center gap-3">
                                          <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                                          <p className="text-sm font-medium text-emerald-700">No external defects detected.</p>
                                        </div>
                                      )}
                                    </div>

                                    <div className="space-y-6 pt-4 border-t border-slate-100">
                                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                                        <div className="p-4 bg-slate-100 rounded-2xl text-slate-600">
                                          <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1">Original Price</p>
                                          <p className="text-xl font-bold">${img.result.originalPrice}</p>
                                        </div>
                                        <div className="p-4 bg-slate-900 rounded-2xl text-white">
                                          <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1">Total Repair</p>
                                          <p className="text-xl font-bold">${img.result.totalRepairCost}</p>
                                        </div>
                                        <div className="p-4 bg-hp-blue rounded-2xl text-white">
                                          <p className="text-[10px] uppercase font-bold tracking-wider text-blue-100 mb-1">Est. Resale</p>
                                          <p className="text-xl font-bold">${img.result.estimatedResaleValue}</p>
                                        </div>
                                        <div className="p-4 bg-emerald-100 rounded-2xl text-emerald-700">
                                          <p className="text-[10px] uppercase font-bold tracking-wider text-emerald-600 mb-1">Useful Life</p>
                                          <p className="text-xl font-bold">{img.result.estimatedRemainingLifeYears}Y</p>
                                        </div>
                                        <div className="p-4 bg-slate-100 rounded-2xl text-slate-700">
                                          <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1">Retained</p>
                                          <p className="text-xl font-bold">
                                            {Math.round((img.result.estimatedResaleValue / img.result.originalPrice) * 100)}%
                                          </p>
                                        </div>
                                      </div>

                                      <div className={cn(
                                        "p-5 rounded-3xl border-2 flex gap-4 items-start",
                                        img.result.recommendation.action === "Repair" ? "bg-emerald-50 border-emerald-100" :
                                        img.result.recommendation.action === "Sell As-Is" ? "bg-blue-50 border-blue-100" : "bg-red-50 border-red-100"
                                      )}>
                                        <div className={cn(
                                          "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0",
                                          img.result.recommendation.action === "Repair" ? "bg-emerald-500 text-white" :
                                          img.result.recommendation.action === "Sell As-Is" ? "bg-blue-500 text-white" : "bg-red-500 text-white"
                                        )}>
                                          {img.result.recommendation.action === "Repair" ? <ShieldCheck className="w-6 h-6" /> : 
                                           img.result.recommendation.action === "Sell As-Is" ? <RefreshCcw className="w-6 h-6" /> : <X className="w-6 h-6" />}
                                        </div>
                                        <div>
                                          <p className={cn(
                                            "text-xs font-bold uppercase tracking-widest mb-1",
                                            img.result.recommendation.action === "Repair" ? "text-emerald-600" :
                                            img.result.recommendation.action === "Sell As-Is" ? "text-blue-600" : "text-red-600"
                                          )}>AI Recommendation: {img.result.recommendation.action}</p>
                                          <p className="text-sm text-slate-700 leading-relaxed">{img.result.recommendation.reasoning}</p>
                                        </div>
                                      </div>
                                    </div>
                                  </>
                                )}

                                {img.sitePrintResult && (
                                  <div className="space-y-6 pt-4">
                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-slate-900 flex items-center gap-2"><Info className="w-4 h-4 text-hp-blue" /> {img.sitePrintResult.componentType} Analysis</h4>
                                      <p className="text-slate-600 text-sm leading-relaxed">{img.sitePrintResult.summary}</p>
                                    </div>

                                    <div className="grid grid-cols-2 gap-4">
                                      <div className="p-4 bg-slate-100 rounded-2xl">
                                        <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1">
                                          {img.sitePrintResult.componentType === 'Inkjet' ? 'Clog/Wear Level' : 'Wear Level'}
                                        </p>
                                        <div className="flex items-center gap-2">
                                          <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                                            <div className="h-full bg-hp-blue" style={{ width: `${img.sitePrintResult.wearLevel}%` }} />
                                          </div>
                                          <span className="text-sm font-bold">{img.sitePrintResult.wearLevel}%</span>
                                        </div>
                                      </div>
                                      <div className="p-4 bg-slate-900 rounded-2xl text-white">
                                        <p className="text-[10px] uppercase font-bold tracking-wider text-slate-400 mb-1">Useful Life Left</p>
                                        <p className="text-xl font-bold">{img.sitePrintResult.estimatedRemainingLifeYears} Years</p>
                                      </div>
                                    </div>

                                    <div className="space-y-3">
                                      <h4 className="font-semibold text-slate-900">Maintenance Issues ({img.sitePrintResult.detectedIssues.length})</h4>
                                      <div className="space-y-2">
                                        {img.sitePrintResult.detectedIssues.map((issue, iIdx) => (
                                          <div key={iIdx} className="p-3 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between">
                                            <div className="flex items-center gap-3">
                                              <div className={cn(
                                                "w-2 h-2 rounded-full",
                                                issue.severity === "High" ? "bg-red-500" : issue.severity === "Medium" ? "bg-amber-500" : "bg-emerald-500"
                                              )} />
                                              <div>
                                                <p className="font-bold text-sm text-hp-dark">{issue.type}</p>
                                                <p className="text-xs text-slate-500">{issue.description}</p>
                                              </div>
                                            </div>
                                            <span className={cn(
                                              "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                                              issue.severity === "High" ? "bg-red-100 text-red-700" : 
                                              issue.severity === "Medium" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
                                            )}>{issue.severity}</span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>

                                    <div className={cn(
                                      "p-5 rounded-3xl border-2 flex gap-4 items-start",
                                      img.sitePrintResult.repairNeeded ? "bg-amber-50 border-amber-100" : "bg-emerald-50 border-emerald-100"
                                    )}>
                                      <div className={cn(
                                        "w-12 h-12 rounded-2xl flex items-center justify-center shrink-0",
                                        img.sitePrintResult.repairNeeded ? "bg-amber-500 text-white" : "bg-emerald-500 text-white"
                                      )}>
                                        {img.sitePrintResult.repairNeeded ? <RefreshCcw className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
                                      </div>
                                      <div>
                                        <p className={cn(
                                          "text-xs font-bold uppercase tracking-widest mb-1",
                                          img.sitePrintResult.repairNeeded ? "text-amber-600" : "text-emerald-600"
                                        )}>Maintenance Verdict: {img.sitePrintResult.repairNeeded ? "Repair Required" : "Healthy"}</p>
                                        <p className="text-sm text-slate-700 leading-relaxed">
                                          {img.sitePrintResult.repairNeeded 
                                            ? `Maintenance is recommended ${img.sitePrintResult.repairTimeline}. System devaluation is currently at ${img.sitePrintResult.devaluationPercentage}%.` 
                                            : `Gears are in optimal condition. No immediate repairs needed. Devaluation is minimal at ${img.sitePrintResult.devaluationPercentage}%.`}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {step === 4 && user && (
            <motion.div
              key="profile"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="max-w-6xl mx-auto px-4 py-12 space-y-12"
            >
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="flex items-center gap-6">
                  <div className="w-20 h-20 bg-hp-blue rounded-full flex items-center justify-center text-white text-3xl font-bold">
                    {user.name[0]}
                  </div>
                  <div>
                    <h2 className="text-3xl font-bold text-hp-dark">{user.name}</h2>
                    <p className="text-slate-500">{user.email}</p>
                  </div>
                </div>
                <div className="flex gap-4">
                  <button onClick={reset} className="px-6 py-2 bg-hp-blue text-white rounded-full font-bold shadow-lg shadow-hp-blue/20">New Inspection</button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Past Inspections */}
                <div className="lg:col-span-2 space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      <History className="w-5 h-5 text-hp-blue" />
                      Inspection History
                    </h3>
                  </div>
                  <div className="space-y-4">
                    {pastInspections.length > 0 ? pastInspections.map((record) => (
                      <div key={record.id} className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all">
                        <div className="flex items-center justify-between mb-4">
                          <div>
                            <p className="font-bold text-lg">{record.model}</p>
                            <p className="text-sm text-slate-400">{new Date(record.date).toLocaleDateString()}</p>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <span className={cn(
                              "px-3 py-1 rounded-full text-xs font-bold uppercase",
                              record.overall_health === "Excellent" ? "bg-emerald-100 text-emerald-700" :
                              record.overall_health === "Good" ? "bg-blue-100 text-blue-700" :
                              record.overall_health === "Fair" ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"
                            )}>
                              {record.overall_health}
                            </span>
                            {record.results.estimatedResaleValue && (
                              <span className="text-xs font-bold text-hp-blue">
                                Valued at ${record.results.estimatedResaleValue}
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-sm text-slate-600 line-clamp-2 mb-4">{record.summary}</p>
                        {record.results.recommendation && (
                          <div className="pt-4 border-t border-slate-50 flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase text-slate-400">Recommendation:</span>
                            <span className={cn(
                              "text-[10px] font-bold px-2 py-0.5 rounded-md",
                              record.results.recommendation.action === "Repair" ? "bg-emerald-50 text-emerald-600" :
                              record.results.recommendation.action === "Sell As-Is" ? "bg-blue-50 text-blue-600" : "bg-red-50 text-red-600"
                            )}>
                              {record.results.recommendation.action}
                            </span>
                          </div>
                        )}
                      </div>
                    )) : (
                      <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300">
                        <p className="text-slate-400">No inspections found. Start your first one!</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Warranties */}
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold flex items-center gap-2">
                      <Shield className="w-5 h-5 text-hp-blue" />
                      Warranties
                    </h3>
                    <button className="p-2 bg-hp-blue/10 text-hp-blue rounded-full hover:bg-hp-blue/20">
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-4">
                    {warranties.length > 0 ? warranties.map((war) => (
                      <div key={war.id} className="bg-hp-dark text-white p-6 rounded-2xl shadow-xl relative overflow-hidden">
                        <div className="relative z-10">
                          <p className="text-xs font-bold text-hp-blue uppercase tracking-widest mb-1">Active Warranty</p>
                          <p className="font-bold text-lg mb-4">{war.model}</p>
                          <div className="space-y-2">
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-400">Serial No.</span>
                              <span className="font-mono">{war.serial_number}</span>
                            </div>
                            <div className="flex justify-between text-xs">
                              <span className="text-slate-400">Expires</span>
                              <span className="font-bold text-emerald-400">{war.expiry_date}</span>
                            </div>
                          </div>
                        </div>
                        <div className="absolute -right-4 -bottom-4 opacity-10">
                          <Shield className="w-24 h-24" />
                        </div>
                      </div>
                    )) : (
                      <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300">
                        <p className="text-slate-400">No active warranties registered.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Auth Modal */}
      <AnimatePresence>
        {showAuthModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-hp-dark/60 backdrop-blur-sm"
              onClick={() => setShowAuthModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-8 space-y-6">
                <div className="text-center space-y-2">
                  <img src={HP_LOGO} alt="HP" className="h-10 w-10 mx-auto" referrerPolicy="no-referrer" />
                  <h3 className="text-2xl font-bold">{authMode === 'login' ? 'Welcome Back' : 'Join HP Care AI'}</h3>
                  <p className="text-slate-500 text-sm">Access personalized diagnostics and history.</p>
                </div>

                <form onSubmit={handleAuth} className="space-y-4">
                  {authMode === 'signup' && (
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-500 uppercase">Full Name</label>
                      <input 
                        required type="text" 
                        className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-hp-blue outline-none transition-all"
                        value={authForm.name} onChange={e => setAuthForm({...authForm, name: e.target.value})}
                      />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-500 uppercase">Email Address</label>
                    <input 
                      required type="email" 
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-hp-blue outline-none transition-all"
                      value={authForm.email} onChange={e => setAuthForm({...authForm, email: e.target.value})}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-500 uppercase">Password</label>
                    <input 
                      required type="password" 
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-hp-blue outline-none transition-all"
                      value={authForm.password} onChange={e => setAuthForm({...authForm, password: e.target.value})}
                    />
                  </div>

                  {authError && <p className="text-sm text-red-500 font-medium">{authError}</p>}

                  <button className="w-full py-4 bg-hp-blue text-white rounded-xl font-bold shadow-lg shadow-hp-blue/20 hover:bg-hp-blue/90 transition-all">
                    {authMode === 'login' ? 'Sign In' : 'Create Account'}
                  </button>
                </form>

                <div className="text-center">
                  <button 
                    onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
                    className="text-sm font-bold text-hp-blue hover:underline"
                  >
                    {authMode === 'login' ? "Don't have an account? Sign up" : "Already have an account? Sign in"}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="bg-white border-t border-slate-200 py-12">
        <div className="max-w-7xl mx-auto px-4 text-center space-y-6">
          <img src={HP_LOGO} alt="HP Logo" className="h-8 w-8 mx-auto opacity-30 grayscale" referrerPolicy="no-referrer" />
          <div className="flex justify-center gap-8 text-sm font-bold text-slate-400 uppercase tracking-widest">
            <a href="#" className="hover:text-hp-blue transition-colors">Privacy</a>
            <a href="#" className="hover:text-hp-blue transition-colors">Terms</a>
            <a href="#" className="hover:text-hp-blue transition-colors">Support</a>
          </div>
          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} HP Development Company, L.P. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
