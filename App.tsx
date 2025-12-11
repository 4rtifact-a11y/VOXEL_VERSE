/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useRef, useEffect } from 'react';
import { generateImage, generateVoxelScene, IMAGE_SYSTEM_PROMPT, VoxelSettings } from './services/gemini';
import { extractHtmlFromText, hideBodyText } from './utils/html';

type AppStatus = 'idle' | 'generating_image' | 'generating_voxels' | 'error';

// Available aspect ratios
const ASPECT_RATIOS = ["1:1", "3:4", "4:3", "16:9", "9:16"];

// Allowed file types
const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif'
];

const SAMPLE_PROMPTS = [
    "A tree house under the sea",
    "A cyberpunk street food stall", 
    "An ancient temple floating in the sky",
    "A cozy winter cabin with smoke",
    "A futuristic mars rover",
    "A dragon guarding gold"
];

interface Example {
  img: string;
  html: string;
}

const EXAMPLES: Example[] = [
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example1.png', html: '/examples/example1.html' },
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example2.png', html: '/examples/example2.html' },
  { img: 'https://www.gstatic.com/aistudio/starter-apps/image_to_voxel/example3.png', html: '/examples/example3.html' },
];

const App: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  
  // Main View State
  const [imageData, setImageData] = useState<string | null>(null);
  const [voxelCode, setVoxelCode] = useState<string | null>(null);
  
  // User Content Persistence
  const [userContent, setUserContent] = useState<{
      image: string;
      voxel: string | null;
      prompt: string;
  } | null>(null);

  // Settings
  const [status, setStatus] = useState<AppStatus>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [useOptimization, setUseOptimization] = useState(true);
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [viewMode, setViewMode] = useState<'image' | 'voxel'>('image');
  
  // Voxel Customization State
  const [voxelSettings, setVoxelSettings] = useState<VoxelSettings>({
      density: 'medium',
      complexity: 'balanced',
      material: 'standard',
      animation: 'subtle'
  });
  
  // Streaming Thoughts State
  const [thinkingText, setThinkingText] = useState<string | null>(null);
  
  const [loadedThumbnails, setLoadedThumbnails] = useState<Record<string, string>>({});

  // UI States
  const [isDragging, setIsDragging] = useState(false);
  const [isViewerVisible, setIsViewerVisible] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Rotate placeholders
  useEffect(() => {
    const interval = setInterval(() => {
        setPlaceholderIndex((prev) => (prev + 1) % SAMPLE_PROMPTS.length);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Load thumbnails
  useEffect(() => {
    const createdUrls: string[] = [];
    const loadThumbnails = async () => {
      const loaded: Record<string, string> = {};
      await Promise.all(EXAMPLES.map(async (ex) => {
        try {
          const response = await fetch(ex.img);
          if (response.ok) {
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            createdUrls.push(url);
            loaded[ex.img] = url;
          }
        } catch (e) {
          console.error("Failed to load thumbnail:", ex.img, e);
        }
      }));
      setLoadedThumbnails(loaded);
    };
    loadThumbnails();

    return () => {
        createdUrls.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  const handleError = (err: any) => {
    setStatus('error');
    setErrorMsg(err.message || 'An unexpected error occurred.');
    console.error(err);
  };

  const handleImageGenerate = async () => {
    if (!prompt.trim()) return;
    
    setStatus('generating_image');
    setErrorMsg('');
    setImageData(null);
    setVoxelCode(null);
    setThinkingText(null);
    setViewMode('image');
    setIsViewerVisible(true);

    try {
      const imageUrl = await generateImage(prompt, aspectRatio, useOptimization);
      
      const newUserContent = {
          image: imageUrl,
          voxel: null,
          prompt: prompt
      };
      setUserContent(newUserContent);
      
      setImageData(imageUrl);
      setVoxelCode(null);
      setStatus('idle');
    } catch (err) {
      handleError(err);
    }
  };

  const processFile = (file: File) => {
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      handleError(new Error("Invalid file type. Please upload PNG, JPEG, WEBP, HEIC, or HEIF."));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      const newUserContent = {
          image: result,
          voxel: null,
          prompt: ''
      };
      setUserContent(newUserContent);

      setImageData(result);
      setVoxelCode(null);
      setViewMode('image');
      setStatus('idle');
      setErrorMsg('');
      setIsViewerVisible(true);
    };
    reader.onerror = () => handleError(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
        processFile(file);
    }
  };

  const handleExampleClick = async (example: Example) => {
    if (status !== 'idle' && status !== 'error') return;
    
    setErrorMsg('');
    setThinkingText(null);
    setIsViewerVisible(true);
    
    try {
      const imgResponse = await fetch(example.img);
      if (!imgResponse.ok) throw new Error(`Failed to load example image: ${imgResponse.statusText}`);
      const imgBlob = await imgResponse.blob();
      
      const base64Img = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(imgBlob);
      });

      let htmlText = '';
      try {
        const htmlResponse = await fetch(example.html);
        if (htmlResponse.ok) {
            const rawText = await htmlResponse.text();
            htmlText = hideBodyText(extractHtmlFromText(rawText));
        } else {
            console.warn("HTML file not found, using placeholder");
            htmlText = `<html><body><p>${example.html} not found.</p></body></html>`;
        }
      } catch (e) {
          console.warn("Failed to fetch HTML", e);
          htmlText = "<html><body>Error loading example scene.</body></html>";
      }

      setImageData(base64Img);
      setVoxelCode(htmlText);
      setViewMode('voxel');
      setStatus('idle');

    } catch (err) {
      handleError(err);
    }
  };

  const handleVoxelize = async () => {
    if (!imageData) return;
    setStatus('generating_voxels');
    setErrorMsg('');
    setThinkingText(null);
    setIsViewerVisible(true);
    
    let thoughtBuffer = "";

    try {
      const codeRaw = await generateVoxelScene(imageData, voxelSettings, (thoughtFragment) => {
          thoughtBuffer += thoughtFragment;
          const matches = thoughtBuffer.match(/\*\*([^*]+)\*\*/g);
          if (matches && matches.length > 0) {
              const lastMatch = matches[matches.length - 1];
              const header = lastMatch.replace(/\*\*/g, '').trim();
              setThinkingText(prev => prev === header ? prev : header);
          }
      });
      
      const code = hideBodyText(codeRaw);
      setVoxelCode(code);
      
      setUserContent(prev => prev ? ({...prev, voxel: code}) : null);
      
      setViewMode('voxel');
      setStatus('idle');
      setThinkingText(null);
    } catch (err) {
      handleError(err);
    }
  };

  const handleDownload = () => {
    if (viewMode === 'image' && imageData) {
      const a = document.createElement('a');
      a.href = imageData;
      const ext = imageData.includes('image/jpeg') ? 'jpg' : 'png';
      a.download = `voxelize-image-${Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else if (viewMode === 'voxel' && voxelCode) {
      const a = document.createElement('a');
      a.href = `data:text/html;charset=utf-8,${encodeURIComponent(voxelCode)}`;
      a.download = `voxel-scene-${Date.now()}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const isLoading = status !== 'idle' && status !== 'error';

  return (
    <div className="min-h-screen flex flex-col font-['Inter'] bg-[#050505] text-white overflow-hidden">
      <style>
        {`
          .loading-dots::after { content: ''; animation: dots 2s steps(4, end) infinite; }
          @keyframes dots { 0%, 20% { content: ''; } 40% { content: '.'; } 60% { content: '..'; } 80% { content: '...'; } }
          
          /* Custom Scrollbar */
          .custom-scrollbar::-webkit-scrollbar { width: 4px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.2); border-radius: 4px; }
          .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.4); }

          /* Voxel Logo Effect */
          .logo-font { font-family: 'Righteous', sans-serif; }
          .voxel-text {
            text-shadow: 
                2px 2px 0px #4c1d95, 
                4px 4px 0px #5b21b6,
                6px 6px 0px #6d28d9;
            transform: skew(-2deg);
          }
        `}
      </style>

      {/* Top Bar / Header */}
      <header className="flex-shrink-0 h-16 border-b border-gray-900 bg-[#0a0a0a] flex items-center justify-between px-6 z-30">
        <div className="flex items-center gap-4">
             {/* Awesome Logo */}
             <div className="relative group cursor-pointer select-none">
                 <h1 className="logo-font text-3xl text-white tracking-wider voxel-text transition-transform group-hover:scale-105 duration-300">
                     VOXEL<span className="text-purple-400">VERSE</span>
                 </h1>
             </div>
        </div>

        {/* Examples / History Bar */}
        <div className="flex items-center gap-3 overflow-x-auto custom-scrollbar max-w-[50vw] pb-1">
             <span className="text-xs font-bold text-gray-600 uppercase tracking-widest mr-2 flex-shrink-0">Presets</span>
             {EXAMPLES.map((ex, idx) => (
                <button
                    key={idx}
                    onClick={() => handleExampleClick(ex)}
                    disabled={isLoading}
                    className="w-10 h-10 rounded-lg border border-gray-800 bg-gray-900 overflow-hidden hover:border-purple-500 hover:scale-110 transition-all flex-shrink-0"
                    title={`Load Preset ${idx + 1}`}
                >
                    {loadedThumbnails[ex.img] ? (
                        <img src={loadedThumbnails[ex.img]} alt="Preset" className="w-full h-full object-cover opacity-70 hover:opacity-100" />
                    ) : <div className="w-full h-full bg-gray-800" />}
                </button>
            ))}
             {userContent && (
                 <button
                    onClick={() => {
                        setImageData(userContent.image);
                        setVoxelCode(userContent.voxel);
                        setViewMode(userContent.voxel ? 'voxel' : 'image');
                    }}
                    className="w-10 h-10 rounded-lg border border-blue-600 bg-gray-900 overflow-hidden hover:scale-110 transition-all flex-shrink-0 ml-2 shadow-[0_0_10px_rgba(37,99,235,0.3)]"
                    title="My Generation"
                 >
                     <img src={userContent.image} alt="Mine" className="w-full h-full object-cover" />
                 </button>
             )}
        </div>
      </header>

      {/* Main Workspace Layout */}
      <main className="flex-grow flex flex-col lg:flex-row h-[calc(100vh-4rem)] relative">
        
        {/* Left/Top: Hero Viewer (Occupies max space) */}
        <section className="flex-grow bg-[#000] relative flex items-center justify-center p-4 lg:p-8 overflow-hidden">
             
             {/* Background Grid Pattern */}
             <div className="absolute inset-0 opacity-10 pointer-events-none" style={{
                 backgroundImage: 'radial-gradient(circle, #333 1px, transparent 1px)',
                 backgroundSize: '20px 20px'
             }}></div>

             <div className={`relative w-full h-full max-w-5xl max-h-full flex items-center justify-center transition-all duration-500 rounded-3xl overflow-hidden border border-gray-800 bg-[#080808] shadow-2xl ${isLoading ? 'border-purple-500/50 shadow-[0_0_50px_rgba(168,85,247,0.1)]' : ''}`}>
                
                {/* Empty State */}
                {!imageData && !isLoading && !status.includes('error') && (
                    <div className="text-center space-y-4 max-w-md px-6">
                        <div className="w-20 h-20 bg-gray-900 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-inner border border-gray-800">
                             <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor" className="w-10 h-10 text-gray-700"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" /></svg>
                        </div>
                        <h3 className="text-2xl font-bold text-gray-300">Start Creating</h3>
                        <p className="text-gray-500">Generate an image from a prompt, upload your own, or select a preset to begin your voxel journey.</p>
                    </div>
                )}

                {/* Loading State Overlay */}
                {isLoading && (
                     <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-20 flex flex-col items-center justify-center p-8 text-center">
                         <div className="w-16 h-16 border-4 border-purple-500/30 border-t-purple-500 rounded-full animate-spin mb-6"></div>
                         <h2 className="text-3xl font-bold text-white mb-2 logo-font tracking-wide">
                            {status === 'generating_image' ? 'IMAGINING...' : 'VOXELIZING...'}
                         </h2>
                         <p className="text-purple-300/70 text-sm font-mono animate-pulse max-w-lg truncate">
                             {thinkingText || (status === 'generating_image' ? 'Creating source image' : 'Analyzing geometry & structure')}
                         </p>
                     </div>
                )}

                {/* Content */}
                {imageData && viewMode === 'image' && <img src={imageData} alt="Source" className="w-full h-full object-contain" />}
                {voxelCode && viewMode === 'voxel' && <iframe title="Voxel Scene" srcDoc={voxelCode} className="w-full h-full border-0" sandbox="allow-scripts allow-same-origin allow-popups" />}

                {/* View Toggles (Floating) */}
                {(imageData || voxelCode) && (
                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-gray-900/90 backdrop-blur-xl border border-gray-700 rounded-full p-1 flex gap-1 shadow-xl z-10">
                        {imageData && (
                            <button 
                                onClick={() => setViewMode('image')}
                                className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all ${viewMode === 'image' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}
                            >
                                Source
                            </button>
                        )}
                        {voxelCode && (
                            <button 
                                onClick={() => setViewMode('voxel')}
                                className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all ${viewMode === 'voxel' ? 'bg-purple-600 text-white shadow-lg' : 'text-gray-400 hover:text-white'}`}
                            >
                                Voxel Scene
                            </button>
                        )}
                         <div className="w-px bg-gray-700 mx-1"></div>
                         <button onClick={handleDownload} className="px-3 py-2 text-gray-400 hover:text-white transition-colors" title="Download">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
                         </button>
                    </div>
                )}
             </div>
        </section>

        {/* Right/Bottom: Controls Panel */}
        <aside className="w-full lg:w-[400px] flex-shrink-0 bg-[#0a0a0a] border-l border-gray-900 flex flex-col overflow-y-auto custom-scrollbar z-20">
            <div className="p-6 space-y-8">
                
                {/* 1. Source Generator */}
                <div className="space-y-4">
                     <div className="flex items-center justify-between">
                         <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest">1. Source Image</h3>
                         <div className="h-px bg-gray-800 flex-grow ml-4"></div>
                     </div>
                     
                     {/* Upload / Drag Area */}
                     <div 
                        onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop} onClick={() => fileInputRef.current?.click()}
                        className={`w-full h-24 border border-dashed rounded-xl flex items-center justify-center cursor-pointer transition-all group ${isDragging ? 'border-purple-500 bg-purple-900/10' : 'border-gray-800 bg-gray-900/50 hover:bg-gray-900 hover:border-gray-600'}`}
                     >
                         <input type="file" accept={ALLOWED_MIME_TYPES.join(',')} ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                         <div className="flex flex-col items-center gap-1">
                             <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 text-gray-500 group-hover:text-purple-400 transition-colors"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" /></svg>
                             <span className="text-xs text-gray-500 font-medium">Upload or Drop Image</span>
                         </div>
                     </div>

                     <div className="text-center text-xs text-gray-600 font-bold uppercase tracking-wider">- OR -</div>

                     {/* Prompt Input */}
                     <div className="space-y-3">
                         <div className="relative">
                            <textarea 
                                value={prompt} 
                                onChange={(e) => setPrompt(e.target.value)} 
                                placeholder={SAMPLE_PROMPTS[placeholderIndex]} 
                                rows={3}
                                className="w-full p-4 text-sm bg-gray-900 border border-gray-800 rounded-xl focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all resize-none placeholder-gray-600"
                            />
                         </div>
                         <div className="flex gap-2">
                             <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value)} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-xs text-gray-300 focus:outline-none focus:border-purple-500">
                                 {ASPECT_RATIOS.map(r => <option key={r} value={r}>{r}</option>)}
                             </select>
                             <button 
                                onClick={handleImageGenerate} 
                                disabled={!prompt.trim() || isLoading}
                                className="flex-grow bg-white text-black text-xs font-bold uppercase tracking-wide rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                             >
                                 Generate Image
                             </button>
                         </div>
                     </div>
                </div>

                {/* 2. Voxel Engine Settings */}
                <div className="space-y-5 animate-in slide-in-from-right-2 duration-500 delay-100">
                     <div className="flex items-center justify-between">
                         <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest">2. Voxel Engine</h3>
                         <div className="h-px bg-gray-800 flex-grow ml-4"></div>
                     </div>

                     {/* Density & Material Grid */}
                     <div className="grid grid-cols-2 gap-4">
                         <div className="space-y-2">
                             <label className="text-[10px] font-bold text-gray-500 uppercase">Density</label>
                             <div className="flex flex-col gap-1 bg-gray-900 p-1 rounded-lg">
                                {(['low', 'medium', 'high'] as const).map(d => (
                                    <button 
                                        key={d} 
                                        onClick={() => setVoxelSettings({...voxelSettings, density: d})}
                                        className={`text-[10px] font-bold uppercase py-1.5 rounded-md transition-all ${voxelSettings.density === d ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300'}`}
                                    >
                                        {d}
                                    </button>
                                ))}
                             </div>
                         </div>
                         <div className="space-y-2">
                             <label className="text-[10px] font-bold text-gray-500 uppercase">Style</label>
                             <div className="flex flex-col gap-1 bg-gray-900 p-1 rounded-lg">
                                {(['standard', 'neon', 'glass', 'metallic'] as const).map(m => (
                                    <button 
                                        key={m} 
                                        onClick={() => setVoxelSettings({...voxelSettings, material: m})}
                                        className={`text-[10px] font-bold uppercase py-1.5 rounded-md transition-all ${voxelSettings.material === m ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300'}`}
                                    >
                                        {m}
                                    </button>
                                ))}
                             </div>
                         </div>
                     </div>

                     {/* Animation Controls */}
                     <div className="space-y-2">
                         <label className="text-[10px] font-bold text-gray-500 uppercase">Animation Level</label>
                         <div className="flex gap-2 bg-gray-900 p-1 rounded-lg">
                             {(['static', 'subtle', 'active'] as const).map(a => (
                                 <button
                                     key={a}
                                     onClick={() => setVoxelSettings({...voxelSettings, animation: a})}
                                     className={`flex-1 py-2 rounded-md text-[10px] font-bold uppercase transition-all flex items-center justify-center gap-1 ${voxelSettings.animation === a ? 'bg-purple-900/50 text-purple-300 border border-purple-500/30' : 'text-gray-500 hover:text-gray-300'}`}
                                 >
                                     {a === 'active' && <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span>}
                                     {a}
                                 </button>
                             ))}
                         </div>
                     </div>

                     {/* Complexity Slider (Simulated with buttons) */}
                     <div className="space-y-2">
                        <label className="text-[10px] font-bold text-gray-500 uppercase">Geometry Detail</label>
                        <div className="w-full h-8 bg-gray-900 rounded-lg relative flex p-1">
                            {(['simple', 'balanced', 'intricate'] as const).map((c, i) => (
                                <button
                                    key={c}
                                    onClick={() => setVoxelSettings({...voxelSettings, complexity: c})}
                                    className={`flex-1 z-10 text-[10px] font-bold uppercase transition-colors ${voxelSettings.complexity === c ? 'text-white' : 'text-gray-600'}`}
                                >
                                    {c}
                                </button>
                            ))}
                            <div 
                                className="absolute top-1 bottom-1 bg-gray-700 rounded-md transition-all duration-300 ease-out"
                                style={{
                                    left: voxelSettings.complexity === 'simple' ? '4px' : voxelSettings.complexity === 'balanced' ? '33.3%' : '66.6%',
                                    width: 'calc(33.3% - 5px)'
                                }}
                            ></div>
                        </div>
                     </div>
                </div>

                {/* Generate Button */}
                <button
                    onClick={handleVoxelize}
                    disabled={!imageData || isLoading}
                    className={`w-full py-4 rounded-xl font-black uppercase tracking-widest text-sm transition-all shadow-lg hover:shadow-purple-900/20 active:scale-95 flex items-center justify-center gap-2
                        ${!imageData ? 'bg-gray-800 text-gray-600 cursor-not-allowed' : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-purple-500/20'}
                    `}
                >
                    {isLoading && status === 'generating_voxels' ? (
                        <>
                           <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                           Processing
                        </>
                    ) : (
                        <>
                           Voxelize Scene <span className="text-lg leading-none">✦</span>
                        </>
                    )}
                </button>

                 {errorMsg && (
                    <div className="p-3 rounded-lg bg-red-900/20 border border-red-900/50 text-red-400 text-xs font-medium">
                        {errorMsg}
                    </div>
                )}
            </div>
        </aside>

      </main>
    </div>
  );
};

export default App;