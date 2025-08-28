// DownloadPage.jsx
import { useEffect, useRef, useState } from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

export default function DownloadPage() {
  const [url, setUrl] = useState("");
  const [formats, setFormats] = useState([]); // array of { id, label, ext, ... }
  const [title, setTitle] = useState("");
  const [selectedFormat, setSelectedFormat] = useState("mp3");
  const [loading, setLoading] = useState(false);
  const [formatsLoading, setFormatsLoading] = useState(false);
  const fetchControllerRef = useRef(null);
  const iframeRef = useRef(null);
  const evtRef = useRef(null); // holds the EventSource
  const fallbackTimerRef = useRef(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null)
 // percent

  useEffect(() => {
    return () => {
      if (evtRef.current) {
        try { evtRef.current.close(); } catch {}
        evtRef.current = null;
      }
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
    };
  }, []);

  const fetchFormats = async () => {
    if (!url) {
      alert("Please paste a YouTube URL first.");
      return;
    }
    setFormatsLoading(true);
    setFormats([]);
    setTitle("");
    
    try {
      const encoded = encodeURIComponent(url);
      
      // FIX 1: Add timeout with AbortController
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      
      const res = await fetch(`http://localhost:3000/formats?url=${encoded}`, {
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Formats request failed (status ${res.status})`);
      }
      
      const body = await res.json();
      if (!body.success) throw new Error(body.message || "Failed to get formats");
      
      setFormats(body.formats || []);
      setTitle(body.title || "");
      
      // FIX 2: Cleaner default selection (your original logic was actually safe)
      const formats = body.formats || [];
      const hasMp3 = formats.some((f) => f.id === "mp3");
      setSelectedFormat(hasMp3 ? "mp3" : (formats[0]?.id || "mp3"));
      
    } catch (err) {
      console.error(err);
      
      // FIX 3: Better timeout error handling
      if (err.name === 'AbortError') {
        alert("Request timed out. Please try again.");
      } else {
        alert("Could not fetch formats: " + err.message);
      }
    } finally {
      setFormatsLoading(false);
    }
  };

  const handleDownload = (e) => {
    e?.preventDefault?.();
    
    if (!url) {
      alert("Paste a YouTube link first.");
      return;
    }
  
    // Generate unique download ID
    const downloadId = uuidv4();
    const downloadUrl = `http://localhost:3000/download?url=${encodeURIComponent(url)}&format=${encodeURIComponent(selectedFormat)}&downloadId=${encodeURIComponent(downloadId)}`;
  
    // Reset UI state
    setLoading(true);
    setProgress(0);
    setError(null); // Assuming you have error state
  
    // Clean up any previous connections
    if (evtRef.current) {
      try { evtRef.current.close(); } catch {}
      evtRef.current = null;
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  
    // Setup Server-Sent Events for progress tracking
    try {
      const sseUrl = `http://localhost:3000/progress?downloadId=${encodeURIComponent(downloadId)}`;
      const evt = new EventSource(sseUrl);
      evtRef.current = evt;
  
      evt.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          console.log("Progress update:", payload);
  
          // Update progress - now supports both byte-based and percentage-based progress
          if (payload.totalBytes && payload.downloadedBytes) {
            const percent = Math.floor((payload.downloadedBytes / payload.totalBytes) * 100);
            const downloadedMB = (payload.downloadedBytes / (1024 * 1024)).toFixed(1);
            const totalMB = (payload.totalBytes / (1024 * 1024)).toFixed(1);
            
            setProgress(percent);
            // If you have a separate state for size info:
            setSizeInfo(`${downloadedMB} MB / ${totalMB} MB`);
          } else if (payload.downloadedBytes) {
            // Fallback when total is unknown
            const downloadedMB = (payload.downloadedBytes / (1024 * 1024)).toFixed(1);
            setSizeInfo(`${downloadedMB} MB downloaded`);
            setProgress(`${downloadedMB} MB`); // or keep as string
          }
  
          // Handle errors
          if (payload.error) {
            setError(payload.error);
            setLoading(false);
            try { evt.close(); } catch {}
            evtRef.current = null;
            return;
          }
  
          // Handle completion
          if (payload.finished) {
            setLoading(false);
            if (typeof setProgress === 'function') setProgress(100);
            try { evt.close(); } catch {}
            evtRef.current = null;
            
            if (fallbackTimerRef.current) {
              clearTimeout(fallbackTimerRef.current);
              fallbackTimerRef.current = null;
            }
          }
        } catch (err) {
          console.error("Failed to parse SSE payload:", err);
        }
      };
  
      // Handle explicit 'done' event from server
      evt.addEventListener("done", (ev) => {
        console.log("Download completed (done event)");
        setLoading(false);
        
        try {
          const payload = JSON.parse(ev.data);
          if (payload.error) {
            setError(payload.error);
          } else if (typeof setProgress === 'function') {
            setProgress(100);
          }
        } catch (e) {
          // Ignore parsing errors for done event
        }
  
        try { evt.close(); } catch {}
        evtRef.current = null;
        
        if (fallbackTimerRef.current) {
          clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
      });
  
      evt.onerror = (err) => {
        console.warn("SSE connection error:", err);
        // Don't immediately fail - network hiccups are common
        // The fallback timer will handle persistent failures
      };
  
      evt.onopen = () => {
        console.log("SSE connection established");
      };
  
    } catch (sseErr) {
      console.warn("Could not establish SSE connection:", sseErr);
      setError("Could not establish progress tracking. Download will continue without progress updates.");
      // Continue with download even if progress tracking fails
    }
  
    // Trigger download using hidden iframe
    const triggerDownload = () => {
      if (iframeRef.current) {
        iframeRef.current.src = downloadUrl;
      } else {
        // Fallback: create temporary iframe
        const tempIframe = document.createElement("iframe");
        tempIframe.style.display = "none";
        tempIframe.style.width = "0";
        tempIframe.style.height = "0";
        tempIframe.style.border = "0";
        
        // Handle iframe load events
        tempIframe.onload = () => {
          console.log("Download iframe loaded");
        };
        
        tempIframe.onerror = (err) => {
          console.error("Download iframe error:", err);
          setError("Failed to start download");
          setLoading(false);
        };
        
        tempIframe.src = downloadUrl;
        document.body.appendChild(tempIframe);
        
        // Cleanup iframe after download
        setTimeout(() => {
          try { 
            if (tempIframe.parentNode) {
              tempIframe.parentNode.removeChild(tempIframe);
            }
          } catch (e) {
            console.warn("Failed to cleanup iframe:", e);
          }
        }, 60000); // 1 minute cleanup
      }
    };
  
    // Start download
    triggerDownload();
  
    // Safety fallback: if no completion signal within 5 minutes, assume something went wrong
    fallbackTimerRef.current = setTimeout(() => {
      console.warn("Download timeout reached, cleaning up");
      setLoading(false);
      
      if (evtRef.current) {
        try { evtRef.current.close(); } catch {}
        evtRef.current = null;
      }
      
      fallbackTimerRef.current = null;
      
      // Don't show error if progress was being made
      if (progress === 0 || progress === "0 MB") {
        setError("Download timed out. Please try again.");
      }
    }, 5 * 60 * 1000); // 5 minutes
  };
  
  // Optional: Add a cancel download function
  const cancelDownload = () => {
    setLoading(false);
    setProgress(0);
    
    if (evtRef.current) {
      try { evtRef.current.close(); } catch {}
      evtRef.current = null;
    }
    
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    
    console.log("Download cancelled by user");
  };


  

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <Card className="w-full max-w-3xl p-8 shadow-lg">
        <CardHeader>
          <CardTitle className="text-center text-2xl font-bold">Download from YouTube</CardTitle>
        </CardHeader>

        <CardContent>
          <form className="space-y-4" onSubmit={handleDownload}>
            <div className="flex gap-2">
              <Input
                type="text"
                placeholder="Paste YouTube link here..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="flex-1"
              />
              <Button type="button" onClick={fetchFormats} disabled={formatsLoading}>
                {formatsLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Scanning...
                  </>
                ) : (
                  "Fetch formats"
                )}
              </Button>
            </div>

            {title && <div className="text-sm text-muted-foreground">Detected: <strong>{title}</strong></div>}

            <div className="flex gap-2 items-center">
              <div className="flex-1">
                <Select value={selectedFormat} onValueChange={(v) => setSelectedFormat(v || "mp3")}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select format" />
                  </SelectTrigger>
                  <SelectContent>
                    {formats.length === 0 ? (
                      <>
                        {/* default fallback options */}
                        <SelectItem value="mp3">MP3 — extract audio (default)</SelectItem>
                        <SelectItem value="mp4-720">MP4 720p (example)</SelectItem>
                        <SelectItem value="mp4-360">MP4 360p (example)</SelectItem>
                      </>
                    ) : (
                      formats.map((f) => (
                        <SelectItem key={f.id} value={f.id}>
                          {f.label}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="min-w-[140px]" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Starting...
                  </>
                ) : (
                  "Download"
                )}
              </Button>
              {loading && (
                  <div className="w-full bg-gray-200 rounded-full h-2 mt-4">
                      <div
                          className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                          style={{ width: `${progress}%` }}
                      />
                  </div>
              )}

            </div>
          </form>
          <p className="mt-4 text-sm text-muted-foreground">
            Note: the browser will show the Save/Downloads dialog according to user settings. Audio extraction requires <code>ffmpeg</code> on the server.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
