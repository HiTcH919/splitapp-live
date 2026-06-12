import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Camera, Share2, Settings, Moon, Sun, DollarSign, 
  Users, CheckCircle2, Plus, Trash2, ReceiptText, Loader2, 
  ArrowRight, QrCode, X, ImagePlus, CheckCircle, Circle,
  SmartphoneNfc, Share, UserPlus, Send, RotateCcw, Building2, User,
  Bell, Sparkles, Wand2
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, doc, setDoc, updateDoc, onSnapshot, getDoc, arrayUnion } from 'firebase/firestore';

// --- Firebase Configuration & Initialization ---
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = 'splitapp-live-default';

// --- API Configuration ---
const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

// --- Utility Functions ---
const generateRoomId = () => Math.random().toString(36).substring(2, 8).toUpperCase();
const generateColor = () => {
  const colors = ['bg-red-500', 'bg-blue-500', 'bg-green-500', 'bg-yellow-500', 'bg-purple-500', 'bg-pink-500', 'bg-indigo-500', 'bg-teal-500'];
  return colors[Math.floor(Math.random() * colors.length)];
};

// Generates a unique ID per device to prevent host/guest overlap
const getOrCreateParticipantId = (roomId) => {
  const key = `splitapp_part_${roomId}`;
  let pid = localStorage.getItem(key);
  if (!pid) {
    pid = Math.random().toString(36).substring(2, 15);
    localStorage.setItem(key, pid);
  }
  return pid;
};

// Robust URL generation
const getAppUrl = (roomId) => `${window.location.origin}${window.location.pathname}?room=${roomId}`;

export default function App() {
  // --- Core State ---
  const [user, setUser] = useState(null);
  const [roomId, setRoomId] = useState(null);
  const [sessionData, setSessionData] = useState(null);
  const [localUser, setLocalUser] = useState(null);
  
  // --- UI Navigation State ---
  const [view, setView] = useState('home'); // home, scanning, verifying, join, live
  const [isDark, setIsDark] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  
  // --- Global App Settings ---
  const [currency, setCurrency] = useState('EGP');
  const [toastMessage, setToastMessage] = useState(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiInsight, setAiInsight] = useState('');

  // --- Session Setup State ---
  const [taxRate, setTaxRate] = useState(14);
  const [serviceRate, setServiceRate] = useState(12);
  const [payToOption, setPayToOption] = useState('Host'); // 'Host' or 'Place'
  const [scannedItems, setScannedItems] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [hostName, setHostName] = useState('Host');
  const [expectedGuests, setExpectedGuests] = useState([]);
  const [newExpectedGuest, setNewExpectedGuest] = useState('');
  
  const fileInputCameraRef = useRef(null);
  const fileInputGalleryRef = useRef(null);

  // --- Join State ---
  const [joinName, setJoinName] = useState('');
  const [manualCode, setManualCode] = useState('');

  // --- Custom Toast System (Prevents browser popup issues) ---
  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // ==========================================
  // 1. Initialization & Authentication
  // ==========================================
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const roomParam = urlParams.get('room');
    if (roomParam) {
      setRoomId(roomParam.toUpperCase());
      setView('join');
    }

    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error("Auth error:", err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, setUser);
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setIsDark(true);
    }

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (isDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [isDark]);

  // ==========================================
  // 2. Real-time Database Sync (Firestore)
  // ==========================================
  useEffect(() => {
    if (!user || !roomId) return;

    const sessionRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', roomId);
    
    const unsubscribe = onSnapshot(sessionRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setSessionData(data);
        
        const savedPid = localStorage.getItem(`splitapp_part_${roomId}`);
        if (savedPid) {
          const existingUser = data.users.find(u => u.id === savedPid);
          if (existingUser) {
            setLocalUser(existingUser);
            if (view === 'join') setView('live');
          }
        }
      } else {
        if (view !== 'home') {
          showToast("Session has ended or does not exist.");
          setView('home');
          setRoomId(null);
        }
      }
    }, (error) => {
      console.error("Firestore sync error:", error);
    });

    return () => unsubscribe();
  }, [user, roomId, view]);

  // ==========================================
  // 3. AI Features (Vision & Text)
  // ==========================================
  const callGeminiText = async (prompt) => {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const data = await response.json();
      return data.candidates[0].content.parts[0].text;
    } catch (e) {
      console.error(e);
      return null;
    }
  };

  const processReceiptImage = async (base64Image) => {
    setIsScanning(true);
    setView('scanning');

    try {
      const payload = {
        contents: [{
          role: "user",
          parts: [
            { text: "Extract all line items and their prices. Look for tax percentages (often 14%) and service/tip percentages (often 12%). Respond ONLY with a valid JSON object matching this schema: { \"items\": [ { \"name\": \"string\", \"price\": number } ], \"taxRate\": number, \"serviceRate\": number }. Default taxes/tips to 0 if not found." },
            { inlineData: { mimeType: "image/jpeg", data: base64Image } }
          ]
        }],
        generationConfig: { responseMimeType: "application/json" }
      };

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
      });
      
      const result = await response.json();
      const data = JSON.parse(result.candidates[0].content.parts[0].text);
      
      const itemsWithIds = (data.items || []).map(item => ({
        id: Math.random().toString(36).substr(2, 9),
        name: item.name,
        price: item.price,
        assignedTo: []
      }));

      setScannedItems(itemsWithIds);
      if (data.taxRate !== undefined) setTaxRate(data.taxRate);
      if (data.serviceRate !== undefined) setServiceRate(data.serviceRate);
      
      setView('verifying');
    } catch (error) {
      showToast("Could not perfectly read the receipt. You can manually enter items.");
      setScannedItems([]);
      setView('verifying');
    } finally {
      setIsScanning(false);
    }
  };

  const organizeItemsWithAI = async () => {
    setLoadingAi(true);
    const prompt = `Organize and correct these receipt items: ${JSON.stringify(scannedItems)}. Group similar items, fix obvious typos, and format them as a valid JSON array of objects with {name, price}. Do not explain, just return the JSON.`;
    const result = await callGeminiText(prompt);
    try {
      if (result) {
        const cleaned = JSON.parse(result.replace(/```json/g, '').replace(/```/g, ''));
        setScannedItems(cleaned.map(i => ({...i, id: Math.random().toString(), assignedTo: []})));
        showToast("✨ Items organized by AI!");
      }
    } catch { showToast("Failed to parse AI output."); }
    setLoadingAi(false);
  };

  const generateSplitInsight = async () => {
    setLoadingAi(true);
    const summary = JSON.stringify(totals.userBreakdown.map(u => ({ name: u.user.name, total: u.total, paid: u.user.hasPaid })));
    const prompt = `Given this settlement summary: ${summary}, draft a friendly, short message (2 sentences max) for the WhatsApp group to remind people to pay. Then give one quick tip on how to handle any unassigned items.`;
    const response = await callGeminiText(prompt);
    if (response) setAiInsight(response);
    setLoadingAi(false);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => processReceiptImage(reader.result.split(',')[1]);
    reader.readAsDataURL(file);
    
    if (fileInputCameraRef.current) fileInputCameraRef.current.value = "";
    if (fileInputGalleryRef.current) fileInputGalleryRef.current.value = "";
  };

  // ==========================================
  // 4. Session Management
  // ==========================================
  const startLiveSession = async () => {
    if (!user) return;
    const newRoomId = generateRoomId();
    const myParticipantId = getOrCreateParticipantId(newRoomId);
    
    const hostUser = { 
      id: myParticipantId, 
      name: hostName.trim() || 'Host', 
      color: generateColor(),
      isHost: true,
      hasPaid: payToOption === 'Host' ? true : false 
    };

    const sessionPayload = {
      createdAt: Date.now(),
      status: 'active',
      currency,
      taxRate,
      serviceRate,
      payToOption,
      items: scannedItems,
      users: [hostUser],
      expectedGuests: expectedGuests
    };

    const sessionRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', newRoomId);
    await setDoc(sessionRef, sessionPayload);
    
    setRoomId(newRoomId);
    setLocalUser(hostUser);
    setView('live');
    
    try { window.history.pushState({}, '', `?room=${newRoomId}`); } catch(e){}
  };

  const handleManualJoin = (e) => {
    e.preventDefault();
    if (manualCode.trim().length > 0) {
      setRoomId(manualCode.trim().toUpperCase());
      setView('join');
    }
  };

  const joinSessionAs = async (nameToJoin) => {
    if (!user || !roomId || !nameToJoin.trim()) return;

    const sessionRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', roomId);
    const docSnap = await getDoc(sessionRef);
    
    if (docSnap.exists()) {
      const myParticipantId = getOrCreateParticipantId(roomId);
      const newUser = { 
        id: myParticipantId, 
        name: nameToJoin.trim(), 
        color: generateColor(),
        isHost: false,
        hasPaid: false
      };
      await updateDoc(sessionRef, { users: arrayUnion(newUser) });
      setLocalUser(newUser);
      setView('live');
    } else {
      showToast("Session not found. Please check the code.");
      setView('home');
      setRoomId(null);
    }
  };

  const startNewSession = () => {
    setRoomId(null);
    setSessionData(null);
    setLocalUser(null);
    setScannedItems([]);
    setExpectedGuests([]);
    setHostName('Host');
    setJoinName('');
    setAiInsight('');
    try { window.history.pushState({}, '', window.location.pathname); } catch(e){}
    setView('home');
    setShowSettings(false);
    showToast("Session cleared successfully.");
  };

  // ==========================================
  // 5. Live Interactions & Payments
  // ==========================================
  const toggleItemAssignment = async (itemId) => {
    if (!user || !sessionData || !localUser) return;
    const sessionRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', roomId);
    
    const updatedItems = sessionData.items.map(item => {
      if (item.id === itemId) {
        const isAssigned = item.assignedTo.includes(localUser.id);
        return {
          ...item,
          assignedTo: isAssigned 
            ? item.assignedTo.filter(id => id !== localUser.id) 
            : [...item.assignedTo, localUser.id]
        };
      }
      return item;
    });
    await updateDoc(sessionRef, { items: updatedItems });
  };

  const togglePaymentStatus = async (targetUserId) => {
    if (!user || !sessionData || !localUser) return;
    if (!localUser.isHost && localUser.id !== targetUserId) return; 

    const sessionRef = doc(db, 'artifacts', appId, 'public', 'data', 'sessions', roomId);
    const updatedUsers = sessionData.users.map(u => {
      if (u.id === targetUserId) {
        return { ...u, hasPaid: !u.hasPaid };
      }
      return u;
    });
    await updateDoc(sessionRef, { users: updatedUsers });
  };

  const handleNfcPayment = async (targetUserId) => {
    try {
      if ('NDEFReader' in window) {
        const ndef = new window.NDEFReader();
        await ndef.scan();
        showToast("NFC Scanner active. Please tap the receiving device or card.");
        ndef.addEventListener("reading", () => {
          showToast("NFC Read Successful! Marking as paid.");
          togglePaymentStatus(targetUserId);
        });
      } else {
        showToast("Web NFC is not supported on this browser. Please mark as paid manually.");
      }
    } catch (error) {
      showToast("NFC scanning failed: " + error.message);
    }
  };

  // ==========================================
  // 6. Sharing Capabilities (FULLY FIXED)
  // ==========================================
  const shareLink = async () => {
    const url = getAppUrl(roomId);
    const shareText = `Join my SplitApp Room! Code: ${roomId}\nLink: ${url}`;
    
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join SplitApp Live', text: shareText, url: url });
        return;
      } catch (err) { 
        console.log("Native share cancelled or failed."); 
      }
    }
    
    // Bulletproof Clipboard Fallback
    try {
      const textArea = document.createElement("textarea");
      textArea.value = shareText;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      showToast(`Link & Room Code copied to clipboard!`);
    } catch (err) {
      showToast(`Room Code is: ${roomId}. (Could not copy automatically)`);
    }
  };

  const shareReceiptSummary = async () => {
    if (!totals || !sessionData) return;
    
    let text = `🧾 SplitApp Final Receipt\nRoom: ${roomId}\nPay To: ${sessionData.payToOption}\n\n`;
    totals.userBreakdown.forEach(u => {
      if (u.total > 0 || u.user.isHost) {
        text += `${u.user.name}: ${formatCurrency(u.total)} ${u.user.hasPaid ? '✅ Paid' : '❌ Owes'}\n`;
      }
    });
    
    if (totals.unassignedTotal > 0) {
      text += `\n⚠️ Unassigned Items: ${formatCurrency(totals.unassignedTotal)}`;
    }
    text += `\n\nGrand Total: ${formatCurrency(totals.grandTotal)}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: 'SplitApp Final Receipt', text: text });
        return;
      } catch (err) { console.log("User cancelled sharing."); }
    } 
    
    try {
      const textArea = document.createElement("textarea");
      textArea.value = text;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      showToast("Receipt summary copied to clipboard!");
    } catch(err) { 
      showToast("Failed to copy receipt summary."); 
    }
  };

  // ==========================================
  // 7. Core Math & Calculations
  // ==========================================
  const totals = useMemo(() => {
    if (!sessionData) return null;
    let subtotal = 0;
    const userBreakdown = {};

    sessionData.users.forEach(u => {
      userBreakdown[u.id] = { user: u, subtotal: 0, tax: 0, service: 0, total: 0 };
    });

    sessionData.items.forEach(item => {
      subtotal += Number(item.price);
      if (item.assignedTo.length > 0) {
        const splitCost = Number(item.price) / item.assignedTo.length;
        item.assignedTo.forEach(uid => {
          if (userBreakdown[uid]) userBreakdown[uid].subtotal += splitCost;
        });
      }
    });

    const taxMult = sessionData.taxRate / 100;
    const serviceMult = sessionData.serviceRate / 100;

    Object.values(userBreakdown).forEach(data => {
      data.tax = data.subtotal * taxMult;
      data.service = data.subtotal * serviceMult;
      data.total = data.subtotal + data.tax + data.service;
    });

    const grandTotal = subtotal + (subtotal * taxMult) + (subtotal * serviceMult);
    const unassignedTotal = sessionData.items
      .filter(i => i.assignedTo.length === 0)
      .reduce((sum, i) => sum + Number(i.price), 0);

    const sortedUsers = Object.values(userBreakdown).sort((a, b) => {
      if (a.user.isHost) return -1;
      if (b.user.isHost) return 1;
      return 0;
    });

    return { subtotal, grandTotal, userBreakdown: sortedUsers, unassignedTotal };
  }, [sessionData]);

  const formatCurrency = (val) => new Intl.NumberFormat('en-EG', { style: 'currency', currency: currency || 'EGP', minimumFractionDigits: 2 }).format(val || 0);

  // ==========================================
  // 8. Render Views
  // ==========================================

  const renderHome = () => (
    <div className="flex flex-col items-center justify-center min-h-[85vh] px-6 text-center animate-fade-in max-w-md mx-auto">
      <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-900/50 rounded-3xl flex items-center justify-center mb-8 shadow-inner border border-indigo-200 dark:border-indigo-800">
        <ReceiptText className="w-10 h-10 text-indigo-600 dark:text-indigo-400" />
      </div>
      <h1 className="text-4xl font-bold text-slate-900 dark:text-white mb-4 tracking-tight">SplitApp <span className="text-indigo-600 dark:text-indigo-400">Live</span></h1>
      <p className="text-slate-600 dark:text-slate-400 mb-8 text-lg">Snap a receipt, share the code, and split fairly.</p>
      
      <input type="file" accept="image/*" capture="environment" ref={fileInputCameraRef} className="hidden" onChange={handleFileUpload} />
      <input type="file" accept="image/*" ref={fileInputGalleryRef} className="hidden" onChange={handleFileUpload} />
      
      <div className="w-full space-y-3">
        <button onClick={() => fileInputCameraRef.current?.click()} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-4 px-8 rounded-2xl shadow-lg transition-all active:scale-95 flex items-center justify-center gap-3 text-lg">
          <Camera className="w-6 h-6" /> Take Photo
        </button>

        <button onClick={() => fileInputGalleryRef.current?.click()} className="w-full bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-semibold py-4 px-8 rounded-2xl shadow-sm border border-indigo-100 dark:border-indigo-500/30 transition-all active:scale-95 flex items-center justify-center gap-3 text-lg">
          <ImagePlus className="w-6 h-6" /> Upload from Gallery
        </button>

        <button onClick={() => { setScannedItems([{ id: '1', name: 'Custom Item', price: 0, assignedTo: [] }]); setView('verifying'); }} className="w-full bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium py-4 px-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 transition-all active:scale-95">
          Enter Items Manually
        </button>
      </div>

      <div className="w-full mt-10 pt-8 border-t border-slate-200 dark:border-slate-800">
        <p className="text-sm font-medium text-slate-500 mb-3">Or join an existing session</p>
        <form onSubmit={handleManualJoin} className="flex gap-2">
          <input 
            type="text" 
            placeholder="Enter Room Code" 
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            className="flex-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white outline-none focus:border-indigo-500 uppercase font-mono tracking-widest text-center shadow-sm"
            maxLength={6}
          />
          <button type="submit" disabled={!manualCode} className="bg-slate-900 dark:bg-slate-700 text-white px-6 rounded-xl font-semibold disabled:opacity-50 transition-all shadow-sm">
            Join
          </button>
        </form>
      </div>
    </div>
  );

  const renderScanning = () => (
    <div className="flex flex-col items-center justify-center min-h-[85vh] px-6 text-center">
      <div className="relative mb-8">
        <div className="w-24 h-24 bg-indigo-50 dark:bg-indigo-900/20 rounded-full flex items-center justify-center">
          <Loader2 className="w-10 h-10 text-indigo-600 dark:text-indigo-400 animate-spin" />
        </div>
        <div className="absolute inset-0 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin" style={{ animationDuration: '3s' }}></div>
      </div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Analyzing Receipt...</h2>
      <p className="text-slate-500 dark:text-slate-400">Detecting items, taxes, and tips automatically.</p>
    </div>
  );

  const renderVerifying = () => (
    <div className="pb-32 px-4 pt-6 max-w-2xl mx-auto animate-fade-in">
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Setup Session</h2>

      <div className="bg-white dark:bg-slate-800/80 rounded-2xl p-5 mb-6 border border-slate-200 dark:border-slate-700 shadow-sm">
        <h3 className="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
          <Users className="w-5 h-5 text-indigo-500" /> Who is eating?
        </h3>
        <div className="mb-4">
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Your Name (Host)</label>
          <input type="text" value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Host Name" className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow" />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Pre-add Guests (Optional)</label>
          <div className="flex gap-2 mb-2">
            <input 
              type="text" 
              value={newExpectedGuest} 
              onChange={e => setNewExpectedGuest(e.target.value)} 
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newExpectedGuest.trim()) {
                  setExpectedGuests([...expectedGuests, newExpectedGuest.trim()]);
                  setNewExpectedGuest('');
                }
              }}
              placeholder="Guest name" 
              className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 transition-shadow" 
            />
            <button 
              onClick={() => {
                if(newExpectedGuest.trim()) {
                  setExpectedGuests([...expectedGuests, newExpectedGuest.trim()]);
                  setNewExpectedGuest('');
                }
              }}
              className="bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 px-4 rounded-xl font-medium transition-colors"
            >
              Add
            </button>
          </div>
          {expectedGuests.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {expectedGuests.map((g, i) => (
                <div key={i} className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 px-3 py-1 rounded-lg text-sm flex items-center gap-2 border border-indigo-100 dark:border-indigo-500/30">
                  {g}
                  <button onClick={() => setExpectedGuests(expectedGuests.filter((_, idx) => idx !== i))}><X className="w-3 h-3 hover:text-red-500" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ReceiptText className="w-5 h-5 text-indigo-500" /> Receipt Items
          </h3>
          <div className="flex gap-2">
             {scannedItems.length > 0 && (
                 <button onClick={organizeItemsWithAI} disabled={loadingAi} className="text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-1.5 rounded-full text-sm hover:bg-indigo-100 transition-colors disabled:opacity-50">
                   {loadingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} AI Clean
                 </button>
             )}
             <button onClick={() => setScannedItems([...scannedItems, { id: Math.random().toString(), name: '', price: 0, assignedTo: [] }])} className="text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-1.5 rounded-full text-sm hover:bg-indigo-100 transition-colors">
               <Plus className="w-4 h-4" /> Add Item
             </button>
          </div>
        </div>
        <div className="space-y-3">
          {scannedItems.map((item, idx) => (
            <div key={item.id} className="flex gap-3 items-center bg-white dark:bg-slate-800 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm transition-all focus-within:ring-2 focus-within:ring-indigo-500/50">
              <input value={item.name} onChange={(e) => { const newItems = [...scannedItems]; newItems[idx].name = e.target.value; setScannedItems(newItems); }} placeholder="Item name" className="flex-1 bg-transparent border-none focus:ring-0 text-slate-900 dark:text-white placeholder:text-slate-400 outline-none" />
              <div className="flex items-center gap-2">
                <span className="text-slate-400 text-sm">{currency}</span>
                <input type="number" value={item.price} onChange={(e) => { const newItems = [...scannedItems]; newItems[idx].price = Number(e.target.value); setScannedItems(newItems); }} className="w-20 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-right text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500" />
                <button onClick={() => { const newItems = [...scannedItems]; newItems.splice(idx, 1); setScannedItems(newItems); }} className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 p-2 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
          {scannedItems.length === 0 && (
             <div className="text-center p-6 border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl text-slate-500">
                No items added. Add an item manually to proceed.
             </div>
          )}
        </div>
      </div>

      <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-5 mb-8 border border-slate-200 dark:border-slate-700 shadow-sm">
        <h3 className="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2"><DollarSign className="w-5 h-5 text-indigo-500" /> Settings & Fees</h3>
        
        <div className="mb-4 bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
           <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Who receives the payments?</label>
           <div className="flex gap-2">
             <button onClick={() => setPayToOption('Host')} className={`flex-1 py-3 px-3 rounded-lg flex flex-col items-center gap-1.5 border transition-all ${payToOption === 'Host' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300' : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <User className="w-5 h-5" />
                <span className="text-xs font-semibold">The Host</span>
             </button>
             <button onClick={() => setPayToOption('Place')} className={`flex-1 py-3 px-3 rounded-lg flex flex-col items-center gap-1.5 border transition-all ${payToOption === 'Place' ? 'bg-indigo-50 border-indigo-500 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300' : 'bg-transparent border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <Building2 className="w-5 h-5" />
                <span className="text-xs font-semibold">The Place</span>
             </button>
           </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Tax Rate (%)</label>
            <input type="number" value={taxRate} onChange={e => setTaxRate(Number(e.target.value))} className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Service/Tip (%)</label>
            <input type="number" value={serviceRate} onChange={e => setServiceRate(Number(e.target.value))} className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm" />
          </div>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 p-4 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-slate-200 dark:border-slate-800">
        <button onClick={startLiveSession} disabled={scannedItems.length === 0} className="w-full max-w-2xl mx-auto bg-indigo-600 disabled:bg-slate-400 hover:bg-indigo-700 text-white font-semibold py-4 px-6 rounded-2xl shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2">
          Start Live Session <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );

  const renderJoin = () => {
    if (!sessionData) return <div className="flex justify-center items-center h-[85vh]"><Loader2 className="w-8 h-8 animate-spin text-indigo-500" /></div>;

    const claimedNames = sessionData.users.map(u => u.name);
    const availableExpectedGuests = (sessionData.expectedGuests || []).filter(g => !claimedNames.includes(g));

    return (
      <div className="flex flex-col items-center justify-center min-h-[85vh] px-6 text-center animate-fade-in max-w-md mx-auto">
        <div className="w-20 h-20 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center mb-6">
          <UserPlus className="w-10 h-10 text-indigo-600 dark:text-indigo-400" />
        </div>
        <h2 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">Join Room</h2>
        <p className="text-slate-500 dark:text-slate-400 mb-8">Code: <span className="font-mono font-bold text-indigo-500">{roomId}</span></p>
        
        {availableExpectedGuests.length > 0 && (
          <div className="w-full mb-8">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400 mb-3">Are you one of these guests?</p>
            <div className="flex flex-col gap-2">
              {availableExpectedGuests.map((g, i) => (
                <button 
                  key={i} 
                  onClick={() => joinSessionAs(g)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-500 text-slate-700 dark:text-slate-200 font-medium py-3 px-4 rounded-xl shadow-sm transition-all"
                >
                  Join as {g}
                </button>
              ))}
            </div>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200 dark:border-slate-700"></div></div>
              <div className="relative flex justify-center text-sm"><span className="bg-slate-50 dark:bg-slate-950 px-2 text-slate-500">Or enter your name</span></div>
            </div>
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); joinSessionAs(joinName); }} className="w-full flex flex-col gap-4">
          <input 
            autoFocus 
            type="text" 
            required 
            placeholder="Your custom name" 
            value={joinName} 
            onChange={(e) => setJoinName(e.target.value)} 
            className="w-full bg-white dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 rounded-2xl px-5 py-4 text-lg text-slate-900 dark:text-white outline-none focus:border-indigo-500 shadow-sm" 
          />
          <button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 px-8 rounded-2xl shadow-lg transition-all active:scale-95">
            Join Room
          </button>
        </form>
      </div>
    );
  };

  const renderLive = () => {
    if (!sessionData || !localUser || !totals) return <div className="flex justify-center items-center h-[85vh]"><Loader2 className="w-8 h-8 animate-spin text-indigo-500" /></div>;
    const myTotals = totals.userBreakdown.find(u => u.user.id === localUser.id) || { total: 0 };

    return (
      <div className="pb-40 px-4 pt-6 max-w-3xl mx-auto animate-fade-in flex flex-col min-h-screen">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white leading-tight flex items-center gap-2">
              Live Session <span className="bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded text-sm font-mono">{roomId}</span>
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
              <span className={`w-2 h-2 rounded-full ${localUser.color}`}></span>
              Playing as <strong className="text-slate-700 dark:text-slate-200">{localUser.name}</strong>
              {localUser.isHost && <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 px-1.5 py-0.5 rounded font-bold ml-1">HOST</span>}
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowSummaryModal(true)} className="bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 p-2.5 rounded-full shadow-sm border border-slate-200 dark:border-slate-700 transition-colors" title="View Summary">
              <ReceiptText className="w-5 h-5" />
            </button>
            <button onClick={() => setShowShareModal(true)} className="bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-300 px-3.5 py-2.5 rounded-full font-medium flex items-center gap-2 shadow-sm text-sm border border-indigo-100 dark:border-indigo-500/30 transition-colors">
              <QrCode className="w-4 h-4" /> Share
            </button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-4 mb-2 scrollbar-hide">
          {sessionData.users.map(u => (
            <div key={u.id} className="flex-shrink-0 flex flex-col items-center gap-1">
              <div className={`w-11 h-11 rounded-full flex items-center justify-center text-white font-bold shadow-sm ${u.color} relative`}>
                {u.name.charAt(0).toUpperCase()}
                {u.hasPaid && <div className="absolute -bottom-1 -right-1 bg-white dark:bg-slate-900 rounded-full border border-white dark:border-slate-900"><CheckCircle className="w-4 h-4 text-green-500" /></div>}
              </div>
              <span className="text-xs text-slate-600 dark:text-slate-400 max-w-[60px] truncate text-center font-medium">{u.name}</span>
            </div>
          ))}
        </div>

        {totals.unassignedTotal > 0 && (
          <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 px-4 py-3 rounded-xl text-sm mb-6 flex items-center justify-between shadow-sm">
            <span className="font-medium">Some items are unassigned!</span>
            <span className="font-bold">{formatCurrency(totals.unassignedTotal)}</span>
          </div>
        )}

        <div className="space-y-3 flex-1">
          {sessionData.items.map((item) => {
            const isMine = item.assignedTo.includes(localUser.id);
            const numAssigned = item.assignedTo.length;
            
            return (
              <div key={item.id} onClick={() => toggleItemAssignment(item.id)} className={`relative overflow-hidden cursor-pointer p-4 rounded-2xl border transition-all ${isMine ? 'bg-indigo-50 border-indigo-200 dark:bg-indigo-900/30 dark:border-indigo-500/50 shadow-sm' : 'bg-white border-slate-200 hover:border-slate-300 dark:bg-slate-800/80 dark:border-slate-700 shadow-sm'}`}>
                <div className="flex items-center justify-between mb-2 relative z-10">
                  <div className="flex items-center gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-colors ${isMine ? 'bg-indigo-500 border-indigo-500 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                      {isMine && <CheckCircle2 className="w-4 h-4" />}
                    </div>
                    <span className={`font-semibold text-lg ${isMine ? 'text-indigo-900 dark:text-indigo-100' : 'text-slate-900 dark:text-white'}`}>{item.name}</span>
                  </div>
                  <span className={`font-bold text-lg ${isMine ? 'text-indigo-900 dark:text-indigo-100' : 'text-slate-900 dark:text-white'}`}>{formatCurrency(item.price)}</span>
                </div>
                
                <div className="flex items-center gap-1.5 ml-9 relative z-10 min-h-[24px]">
                  {numAssigned > 0 ? (
                    <>
                      {item.assignedTo.map(uid => {
                        const u = sessionData.users.find(x => x.id === uid);
                        if (!u) return null;
                        return <div key={uid} className={`w-6 h-6 rounded-full border-2 border-white dark:border-slate-800 flex items-center justify-center text-[10px] text-white font-bold ${u.color}`} title={u.name}>{u.name.charAt(0).toUpperCase()}</div>;
                      })}
                      {numAssigned > 1 && <span className="text-xs text-slate-500 dark:text-slate-400 ml-1 font-medium">Split {numAssigned} ways ({formatCurrency(item.price / numAssigned)} ea)</span>}
                    </>
                  ) : <span className="text-xs text-slate-400 italic">Tap to claim</span>}
                </div>
              </div>
            );
          })}
        </div>

        <div className="fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-10px_40px_-15px_rgba(0,0,0,0.1)] p-5 z-40">
          <div className="max-w-3xl mx-auto flex gap-4 items-center">
            <div className="flex-1">
              <p className="text-sm text-slate-500 dark:text-slate-400 font-medium mb-0.5">Your total share</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white leading-none">{formatCurrency(myTotals.total)}</h3>
            </div>
            <button onClick={() => setShowSummaryModal(true)} className="bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white font-bold py-3.5 px-6 rounded-2xl flex items-center justify-center gap-2 text-md transition-all active:scale-95 shadow-lg flex-shrink-0">
               Summary & Settle <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderSummaryModal = () => {
    if (!totals) return null;

    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
        <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
          
          <div className="flex items-center justify-between mb-2 sticky top-0 bg-white dark:bg-slate-900 z-10 pt-2 pb-2">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ReceiptText className="w-6 h-6 text-indigo-500" /> Settlement
            </h2>
            <button onClick={() => setShowSummaryModal(false)} className="bg-slate-100 dark:bg-slate-800 p-2 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors">
              <X className="w-5 h-5 text-slate-500 dark:text-slate-400" />
            </button>
          </div>

          <div className="mb-4 text-center pb-4 border-b border-slate-100 dark:border-slate-800">
             <p className="text-sm text-slate-500 font-medium">Payments are going to</p>
             <p className="font-bold text-lg text-indigo-600 dark:text-indigo-400">{sessionData.payToOption === 'Host' ? 'The Host' : 'The Place'}</p>
          </div>

          <div className="space-y-4 mb-8">
            
            {localUser.isHost && (
               <button onClick={generateSplitInsight} disabled={loadingAi} className="w-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/40 text-amber-700 dark:text-amber-400 p-3 rounded-2xl mb-2 flex flex-col items-center justify-center gap-2 transition-colors border border-amber-200 dark:border-amber-800/50">
                 {loadingAi ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />} 
                 <span className="font-medium text-sm">✨ Ask AI for collection tips</span>
               </button>
            )}

            {aiInsight && (
              <div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl text-sm text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 mb-4 animate-fade-in">
                {aiInsight}
              </div>
            )}

            {totals.userBreakdown.map((u) => {
              if (u.total === 0 && !u.user.isHost) return null;
              const isMe = u.user.id === localUser.id;
              
              return (
                <div key={u.user.id} className={`p-4 rounded-2xl border ${isMe ? 'bg-indigo-50 border-indigo-100 dark:bg-indigo-900/20 dark:border-indigo-500/30' : 'bg-slate-50 border-slate-100 dark:bg-slate-800/50 dark:border-slate-700'}`}>
                  <div className="flex justify-between items-center mb-3">
                    <div className="flex items-center gap-2">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs shadow-sm ${u.user.color}`}>{u.user.name.charAt(0).toUpperCase()}</div>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white block leading-tight">{u.user.name} {isMe && '(You)'}</span>
                        {u.user.isHost && <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 px-1.5 py-0.5 rounded font-medium">HOST</span>}
                      </div>
                    </div>
                    <span className="font-bold text-lg text-slate-900 dark:text-white">{formatCurrency(u.total)}</span>
                  </div>
                  
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-col gap-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm text-slate-500 dark:text-slate-400 font-medium">Status:</span>
                      <span className={`text-sm font-bold flex items-center gap-1 ${u.user.hasPaid ? 'text-green-600 dark:text-green-400' : 'text-red-500 dark:text-red-400'}`}>
                        {u.user.hasPaid ? <><CheckCircle className="w-4 h-4" /> Paid</> : <><Circle className="w-4 h-4" /> Owes {sessionData.payToOption}</>}
                      </span>
                    </div>

                    {localUser.isHost && (
                      <button 
                        onClick={() => togglePaymentStatus(u.user.id)}
                        className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-colors mt-1 ${u.user.hasPaid ? 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300' : 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/40 dark:text-green-400 border border-green-200 dark:border-green-800'}`}
                      >
                        {u.user.hasPaid ? "Mark as Unpaid" : "Mark as Paid"}
                      </button>
                    )}

                    {isMe && !u.user.isHost && (
                      <div className="flex flex-col gap-2 mt-1">
                        {!u.user.hasPaid && (
                          <div className="flex gap-2">
                            <button onClick={() => handleNfcPayment(u.user.id)} className="flex-1 bg-slate-900 dark:bg-slate-700 text-white py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1 hover:bg-slate-800 transition-colors shadow-sm">
                              <SmartphoneNfc className="w-4 h-4" /> NFC Tap
                            </button>
                            {/* FIXED: Anchor tag forces mobile OS deep link instead of reloading page */}
                            <a 
                              href="instapay://" 
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => showToast("Opening Instapay...")}
                              className="flex-1 bg-purple-600 text-white py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-1 hover:bg-purple-700 transition-colors shadow-sm"
                            >
                              <Send className="w-4 h-4" /> Instapay
                            </a>
                          </div>
                        )}
                        <button 
                          onClick={() => togglePaymentStatus(u.user.id)}
                          className={`w-full py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-sm ${u.user.hasPaid ? 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-400' : 'bg-green-500 text-white hover:bg-green-600'}`}
                        >
                          {u.user.hasPaid ? "Undo (Mark Unpaid)" : "I Paid Manually"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-3">
             <button onClick={shareReceiptSummary} className="flex-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-300 dark:hover:bg-indigo-900/50 py-3.5 rounded-2xl font-semibold flex items-center justify-center gap-2 transition-colors">
              <Share className="w-5 h-5" /> Share Summary
            </button>
            <button onClick={() => setShowSummaryModal(false)} className="flex-1 bg-slate-900 dark:bg-slate-700 text-white py-3.5 rounded-2xl font-semibold transition-colors">
              Close
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderShareModal = () => {
    const url = getAppUrl(roomId);
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(url)}&color=4f46e5&bgcolor=ffffff`;

    return (
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in">
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full max-w-sm shadow-2xl relative">
          <button onClick={() => setShowShareModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-white bg-slate-100 dark:bg-slate-800 rounded-full p-2">
            <X className="w-5 h-5" />
          </button>
          
          <div className="text-center mt-4">
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-1">Invite Guests</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">Have them scan this code to join</p>
            
            <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-100 inline-block mb-6">
              <img src={qrUrl} alt="Room QR Code" className="w-48 h-48" />
            </div>

            <div className="flex flex-col items-center justify-center gap-1 mb-6 text-slate-600 dark:text-slate-300">
              <span className="text-sm font-medium">Or use code:</span>
              <span className="font-mono text-2xl font-black text-indigo-600 dark:text-indigo-400 tracking-widest">{roomId}</span>
            </div>

            <button onClick={shareLink} className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3.5 px-6 rounded-2xl transition-all active:scale-95 flex items-center justify-center gap-2">
              <Share2 className="w-5 h-5" /> Send Link
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl transition-transform transform translate-y-0">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><Settings className="w-6 h-6 text-indigo-500" /> Global Settings</h2>
          <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 p-2 rounded-full"><X className="w-5 h-5" /></button>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl border border-slate-100 dark:border-slate-700">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">Dark Mode</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">Toggle app theme</p>
            </div>
            <button onClick={() => setIsDark(!isDark)} className={`w-14 h-8 rounded-full flex items-center p-1 transition-colors ${isDark ? 'bg-indigo-500' : 'bg-slate-300'}`}>
              <div className={`bg-white w-6 h-6 rounded-full shadow-md transform transition-transform flex items-center justify-center ${isDark ? 'translate-x-6' : 'translate-x-0'}`}>
                {isDark ? <Moon className="w-3 h-3 text-indigo-500" /> : <Sun className="w-3 h-3 text-amber-500" />}
              </div>
            </button>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-2xl space-y-2 border border-slate-100 dark:border-slate-700">
             <p className="font-semibold text-slate-900 dark:text-white">Currency</p>
             <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm">
               <option value="EGP">Egyptian Pound (EGP)</option>
               <option value="USD">US Dollar (USD)</option>
               <option value="EUR">Euro (EUR)</option>
               <option value="GBP">British Pound (GBP)</option>
             </select>
          </div>

          <button onClick={startNewSession} className="w-full mt-4 bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 py-4 rounded-2xl font-bold flex items-center justify-center gap-2 transition-colors border border-red-100 dark:border-red-900/50">
            <RotateCcw className="w-5 h-5" /> Clear & Start New Session
          </button>
        </div>

        <footer className="mt-8 pt-5 border-t border-slate-100 dark:border-slate-800 text-center">
          <p className="text-[11px] uppercase tracking-widest text-slate-400 font-bold">Created by | Haytham El Sheikh</p>
        </footer>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 font-sans transition-colors duration-200 text-slate-900 dark:text-slate-100 selection:bg-indigo-200 dark:selection:bg-indigo-900 relative overflow-x-hidden">
      
      {toastMessage && (
        <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-[200] animate-fade-in pointer-events-none w-[90%] max-w-sm">
          <div className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-5 py-3.5 rounded-2xl shadow-2xl font-medium text-sm flex items-center gap-3">
             <Bell className="w-5 h-5 text-indigo-400 dark:text-indigo-600 flex-shrink-0" /> 
             <span className="flex-1 text-left leading-tight">{toastMessage}</span>
          </div>
        </div>
      )}

      <nav className="flex items-center justify-between px-6 py-4 bg-white/70 dark:bg-slate-950/70 backdrop-blur-md sticky top-0 z-40 border-b border-slate-200/50 dark:border-slate-800/50">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => { if(view === 'home') window.location.reload(); else setView('home'); }}>
          <div className="bg-indigo-600 p-1.5 rounded-xl shadow-sm"><ReceiptText className="w-5 h-5 text-white" /></div>
          <span className="font-bold text-xl tracking-tight text-slate-900 dark:text-white">SplitApp</span>
        </div>
        <button onClick={() => setShowSettings(true)} className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Settings className="w-5 h-5" />
        </button>
      </nav>

      <main className="w-full relative z-0">
        {view === 'home' && renderHome()}
        {view === 'scanning' && renderScanning()}
        {view === 'verifying' && renderVerifying()}
        {view === 'join' && renderJoin()}
        {view === 'live' && renderLive()}
      </main>

      {showSettings && renderSettings()}
      {showSummaryModal && renderSummaryModal()}
      {showShareModal && renderShareModal()}
    </div>
  );
}