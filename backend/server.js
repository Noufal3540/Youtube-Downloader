const express = require('express');
const bcrypt = require('bcryptjs');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const { spawn } = require('child_process');
const downloads = {}; // to track ongoing downloads


// Middlewares
app.use(express.json());
app.use(cors({
  origin: 'http://localhost:5173', // your frontend Vite app
  credentials: true
}));

// Temporary in-memory users array
let users = [];

// Register endpoint
app.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // 1. Validation
    if (!name || !email || !password) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    // 2. Check if user exists
    const existingUser = users.find(user => user.email === email);
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'User already exists' });
    }

    // 3. Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 4. Create user
    const newUser = {
      id: Date.now().toString(),
      name,
      email,
      password: hashedPassword
    };
    users.push(newUser);

    // 5. Respond
    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email
      }
    });

  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ success: false, message: 'Server error during registration' });
  }
});

// Login endpoint
app.post('/login', async (req, res) => {
    try {
      const { email, password } = req.body;
  
      // 1. Validation
      if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required' });
      }
  
      // 2. Find user
      const user = users.find(u => u.email === email);
      if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
  
      // 3. Compare password
      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
  
      // 4. Success
      res.json({
        success: true,
        message: 'Login successful',
        user: {
          id: user.id,
          name: user.name,
          email: user.email
        }
      });
  
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ success: false, message: 'Server error during login' });
    }
  });



    /* ---------- helpers ---------- */
function humanFileSize(bytes) {
    if (!bytes && bytes !== 0) return "";
    const thresh = 1024;
    if (Math.abs(bytes) < thresh) return bytes + " B";
    const units = ["KB", "MB", "GB", "TB"];
    let u = -1;
    do {
      bytes /= thresh;
      ++u;
    } while (Math.abs(bytes) >= thresh && u < units.length - 1);
    return bytes.toFixed(1) + " " + units[u];
  }
  
  function isYouTubeUrl(raw) {
    try {
      const u = new URL(raw);
      return /(^|\.)youtube\.com$/i.test(u.hostname) || /(^|\.)youtu\.be$/i.test(u.hostname);
    } catch {
      return false;
    }
  }
  
  /* ---------- /formats endpoint ---------- */
  /**
   * GET /formats?url=<youtube_url>
   * Returns:
   * {
   *   success: true,
   *   title: "...",
   *   formats: [{ id, ext, label, vcodec, acodec, filesize }, ...]
   * }
   */
  // Improved backend with better progress tracking and error handling

  app.get("/formats", (req, res) => {
    const url = req.query.url;
    if (!url) return res.status(400).json({ success: false, message: "Missing url query param" });
    if (!isYouTubeUrl(url)) return res.status(400).json({ success: false, message: "Only YouTube URLs are supported" });
  
    const probe = spawn("yt-dlp", ["-J", url]);
  
    let out = "";
    let err = "";
    
    // FIX 1: Add timeout to prevent hanging
    const timeout = setTimeout(() => {
      probe.kill();
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: "Request timeout - yt-dlp took too long to respond"
        });
      }
    }, 30000); // 30 seconds
  
    probe.stdout.on("data", (d) => (out += d.toString()));
    probe.stderr.on("data", (d) => (err += d.toString()));
  
    // FIX 2: Add error event handler
    probe.on("error", (error) => {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: "Failed to spawn yt-dlp process",
          error: error.message
        });
      }
    });
  
    probe.on("close", (code) => {
      clearTimeout(timeout);
      
      // FIX 3: Check if response already sent
      if (res.headersSent) return;
      
      if (code !== 0) {
        return res.status(500).json({
          success: false,
          message: "yt-dlp probe failed",
          error: err.slice(0, 2000),
        });
      }
  
      try {
        // FIX 4: Basic validation before parsing
        if (!out.trim()) {
          return res.status(500).json({
            success: false,
            message: "Empty response from yt-dlp"
          });
        }
  
        const info = JSON.parse(out);
        const formatsRaw = Array.isArray(info.formats) ? info.formats : [];
  
        const formats = [];
        const seen = new Set();
  
        // Top synthetic option: mp3 extraction
        formats.push({
          id: "mp3",
          ext: "mp3",
          label: "MP3 — extract audio (ffmpeg required)",
          vcodec: "none",
          acodec: "mp3",
          filesize: null,
        });
  
        for (const f of formatsRaw) {
          if (!f.format_id || seen.has(String(f.format_id))) continue;
          seen.add(String(f.format_id));
  
          let label = "";
          if (f.vcodec === "none") {
            label = `${f.ext} — audio ${f.abr ? f.abr + "kbps" : ""} ${f.filesize ? "• " + humanFileSize(f.filesize) : ""}`;
          } else {
            label = `${f.ext} — ${f.height ? f.height + "p" : "video"} ${f.fps ? "• " + f.fps + "fps" : ""} ${f.filesize ? "• " + humanFileSize(f.filesize) : ""}`;
          }
  
          formats.push({
            id: String(f.format_id),
            ext: f.ext,
            label,
            vcodec: f.vcodec,
            acodec: f.acodec,
            filesize: f.filesize || null,
          });
        }
  
        res.json({
          success: true,
          title: info.title || "download",
          formats,
        });
      } catch (e) {
        return res.status(500).json({
          success: false,
          message: "Failed to parse yt-dlp output",
          error: e.message
        });
      }
    });
  });

function streamThrough(url, format, req, res, downloadId) {
  if (!url) return res.status(400).end("Missing url");
  if (!isYouTubeUrl(url)) return res.status(400).end("Only YouTube URLs are supported");

  // Initialize download tracking
  downloads[downloadId] = { 
    downloadedBytes: 0, 
    totalBytes: null,
    finished: false, 
    error: null,
    startTime: Date.now()
  };

  // Probe for metadata first
  // In your probe section, add timeout:
const probe = spawn("yt-dlp", ["-J", "--socket-timeout", "10", url]);
  let meta = "";
  let metaErr = "";

  probe.stdout.on("data", (d) => (meta += d.toString()));
  probe.stderr.on("data", (d) => (metaErr += d.toString()));

  probe.on("close", (probeCode) => {
    if (probeCode !== 0) {
      downloads[downloadId].error = "Failed to fetch video metadata";
      downloads[downloadId].finished = true;
      return res.status(500).end("Failed to fetch video metadata");
    }

    let safeTitle = "download";
    let estimatedSize = null;

    try {
      const info = JSON.parse(meta || "{}");
      safeTitle = (info.title || "download").replace(/[\/\\?%*:|"<>]/g, "_").slice(0, 120);
      
      // Try to get file size estimate from format info
      if (info.formats && Array.isArray(info.formats)) {
        const targetFormat = info.formats.find(f => f.format_id === format);
        if (targetFormat && targetFormat.filesize) {
          estimatedSize = targetFormat.filesize;
          downloads[downloadId].totalBytes = estimatedSize;
        }
      }

      if (info && info.formats) {
        let targetFormat = null;
        
        if (format === "mp3") {
          // For mp3, find best audio format
          targetFormat = info.formats.find(f => 
            f.vcodec === "none" && f.acodec && f.filesize
          ) || info.formats.find(f => f.vcodec === "none" && f.filesize);
        } else {
          // For video, find the exact format requested
          targetFormat = info.formats.find(f => f.format_id === format);
        }
        
        if (targetFormat && targetFormat.filesize) {
          downloads[downloadId].totalBytes = targetFormat.filesize;
          console.log(`Found file size: ${targetFormat.filesize} bytes`);
        }
      }
    } catch (err) {
      console.warn("Failed to parse metadata:", err);
    }

    

    // Determine spawn arguments
    let args = [];
    let ext = "mp4";
    let mime = "application/octet-stream";

    if (format === "mp3") {
      args = ["-x", "--audio-format", "mp3", "-f", "bestaudio", "-o", "-", 
             "--no-playlist", "--quiet", "--no-warnings", url];
      ext = "mp3";
      mime = "audio/mpeg";
    } else {
      args = ["-f", format, "-o", "-", "--no-playlist", "--quiet", "--no-warnings", url];
      ext = "mp4";
      mime = "video/mp4";
    }

    // Set response headers
    res.setHeader("Content-Type", mime);
    const filename = `${safeTitle}.${ext}`;
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);

    // Spawn download process
    const child = spawn("yt-dlp", args, { stdio: ["ignore", "pipe", "pipe"] });
    
    let downloadedBytes = 0;
    let stderrOutput = "";

    // Track download progress
    child.stdout.on("data", (chunk) => {
      downloadedBytes += chunk.length;
      downloads[downloadId].downloadedBytes = downloadedBytes;
      
      // If we have total bytes, we can calculate percentage
      if (downloads[downloadId].totalBytes) {
        downloads[downloadId].progress = Math.floor(
          (downloadedBytes / downloads[downloadId].totalBytes) * 100
        );
      }
    });

    // Capture any errors from stderr
    child.stderr.on("data", (data) => {
      stderrOutput += data.toString();
    });

    // Pipe download stream to response
    child.stdout.pipe(res);

    // Cleanup function
    const cleanup = (error = null) => {
      if (error) {
        downloads[downloadId].error = error;
      }
      downloads[downloadId].finished = true;
      
      try { child.kill("SIGTERM"); } catch (e) {}
      try { child.stdout.destroy(); } catch (e) {}
      try { child.stderr.destroy(); } catch (e) {}
      
      // Auto-cleanup after 30 seconds
      setTimeout(() => {
        delete downloads[downloadId];
      }, 30000);
    };

    // Handle client disconnect
    req.on("aborted", () => cleanup("Download cancelled by client"));
    res.on("close", () => cleanup());

    // Handle process errors
    child.on("error", (err) => {
      console.error("yt-dlp spawn error:", err);
      cleanup(`Process error: ${err.message}`);
      if (!res.headersSent) {
        res.status(500).end("Download process failed");
      }
    });

    // Handle process completion
    child.on("close", (code) => {
      if (code !== 0) {
        const errorMsg = `yt-dlp failed with code ${code}`;
        console.error(errorMsg, "stderr:", stderrOutput.slice(0, 500));
        cleanup(errorMsg);
        if (!res.headersSent) {
          res.status(500).end("Download failed");
        }
      } else {
        // Successful completion
        downloads[downloadId].progress = 100;
        cleanup();
      }
    });
  });
}

app.get("/download", (req, res) => {
  const url = req.query.url;
  const format = req.query.format || "mp3";
  const downloadId = req.query.downloadId;

  if (!downloadId) {
    return res.status(400).end("Missing downloadId");
  }

  streamThrough(url, format, req, res, downloadId);
});

app.get("/progress", (req, res) => {
  const downloadId = req.query.downloadId;
  if (!downloadId) return res.status(400).end("Missing downloadId");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");

  const sendUpdate = () => {
    const download = downloads[downloadId];
    if (!download) {
      res.write(`event: done\ndata: {"finished": true}\n\n`);
      return false;
    }

    const data = {
      downloadedBytes: download.downloadedBytes,
      totalBytes: download.totalBytes,
      progress: download.progress || 0,
      finished: download.finished,
      error: download.error,
      elapsedTime: Date.now() - download.startTime
    };

    res.write(`data: ${JSON.stringify(data)}\n\n`);

    if (download.finished || download.error) {
      res.write(`event: done\ndata: ${JSON.stringify(data)}\n\n`);
      return false;
    }

    return true;
  };

  // Send initial update
  if (!sendUpdate()) {
    res.end();
    return;
  }

  // Send updates every second
  const interval = setInterval(() => {
    if (!sendUpdate()) {
      clearInterval(interval);
      res.end();
    }
  }, 1000);

  // Cleanup on client disconnect
  req.on("close", () => {
    clearInterval(interval);
  });
});
  

// Start server
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
});
