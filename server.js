const express = require('express');
const path = require('path');
const fs = require('fs');
const { execSync, spawn } = require('child_process');
const cron = require('node-cron');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Paths
const DB_PATH = path.join(__dirname, 'db', 'data.json');
const SCREENSHOTS_DIR = path.join(__dirname, 'screenshots');
const TEMP_DIR = path.join(__dirname, 'temp');

// Ensure directories exist
[path.join(__dirname, 'db'), SCREENSHOTS_DIR, TEMP_DIR].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Database helpers
function readDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = { videos: {}, screenshots: [], lastChecked: null };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/screenshots', express.static(SCREENSHOTS_DIR));

// --- YouTube + Screenshot Logic ---

const CHANNEL_URL = 'https://www.youtube.com/@CroShy';
const SCREENSHOTS_PER_VIDEO = 25;

function getVideoDuration(videoPath) {
  try {
    const out = execSync(
      `ffprobe -v quiet -print_format json -show_format "${videoPath}"`,
      { encoding: 'utf8' }
    );
    const info = JSON.parse(out);
    return parseFloat(info.format.duration);
  } catch (e) {
    return 600; // fallback 10 min
  }
}

function extractScreenshots(videoId, videoPath, title, videoDate) {
  return new Promise((resolve) => {
    const db = readDB();
    if (db.videos[videoId]) {
      console.log(`[SKIP] ${videoId} already processed`);
      return resolve(false);
    }

    const duration = getVideoDuration(videoPath);
    const margin = duration * 0.05; // skip first/last 5%
    const usableDuration = duration - margin * 2;
    const timestamps = [];

    for (let i = 0; i < SCREENSHOTS_PER_VIDEO; i++) {
      const t = margin + Math.random() * usableDuration;
      timestamps.push(t);
    }
    timestamps.sort((a, b) => a - b);

    const videoDir = path.join(SCREENSHOTS_DIR, videoId);
    if (!fs.existsSync(videoDir)) fs.mkdirSync(videoDir, { recursive: true });

    const newScreenshots = [];
    let done = 0;

    timestamps.forEach((ts, idx) => {
      const outPath = path.join(videoDir, `shot_${idx + 1}.jpg`);
      const seconds = Math.floor(ts);
      const ms = Math.floor((ts - seconds) * 1000);
      const timeStr = new Date(ts * 1000).toISOString().substr(11, 8) + `.${ms}`;

      try {
        execSync(
          `ffmpeg -ss ${timeStr} -i "${videoPath}" -frames:v 1 -q:v 2 "${outPath}" -y 2>/dev/null`,
          { timeout: 30000 }
        );
        if (fs.existsSync(outPath)) {
          newScreenshots.push({
            id: `${videoId}_${idx + 1}`,
            videoId,
            videoTitle: title,
            videoDate: videoDate || 'Unknown',
            filename: `shot_${idx + 1}.jpg`,
            path: `/screenshots/${videoId}/shot_${idx + 1}.jpg`,
            timestamp: ts,
            capturedAt: new Date().toISOString()
          });
        }
      } catch (e) {
        console.error(`Frame ${idx + 1} error:`, e.message);
      }

      done++;
      if (done === SCREENSHOTS_PER_VIDEO) {
        // Save to DB
        db.videos[videoId] = {
          id: videoId,
          title,
          date: videoDate,
          processedAt: new Date().toISOString(),
          screenshotCount: newScreenshots.length
        };
        db.screenshots = [...db.screenshots, ...newScreenshots];
        writeDB(db);
        console.log(`[DONE] ${videoId}: ${newScreenshots.length} screenshots saved`);
        resolve(true);
      }
    });
  });
}

function downloadAndProcess(videoId, title, date) {
  return new Promise((resolve, reject) => {
    const tempPath = path.join(TEMP_DIR, `${videoId}.mp4`);

    const ytdl = spawn('yt-dlp', [
      '--no-check-certificate',
      '--format', 'bestvideo[height<=720][ext=mp4]/best[height<=720]/best',
      '--output', tempPath,
      '--no-playlist',
      `https://www.youtube.com/watch?v=${videoId}`
    ]);

    ytdl.stdout.on('data', d => process.stdout.write(d));
    ytdl.stderr.on('data', d => process.stderr.write(d));

    ytdl.on('close', async (code) => {
      if (code !== 0 && !fs.existsSync(tempPath)) {
        return reject(new Error(`yt-dlp failed for ${videoId}`));
      }
      try {
        await extractScreenshots(videoId, tempPath, title, date);
        // Cleanup temp video
        if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        resolve();
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function fetchChannelVideos() {
  console.log('[FETCH] Checking for new videos on @CroShy...');
  const db = readDB();

  return new Promise((resolve) => {
    let output = '';
    const ytdl = spawn('yt-dlp', [
      '--no-check-certificate',
      '--flat-playlist',
      '--print', '%(id)s|%(title)s|%(upload_date)s|%(duration)s',
      CHANNEL_URL
    ]);

    ytdl.stdout.on('data', d => { output += d.toString(); });
    ytdl.stderr.on('data', d => process.stderr.write(d));

    ytdl.on('close', async () => {
      const lines = output.trim().split('\n').filter(Boolean);
      const newVideos = [];

      for (const line of lines) {
        const [id, title, date, duration] = line.split('|');
        if (id && !db.videos[id]) {
          newVideos.push({ id, title, date, duration });
        }
      }

      console.log(`[FETCH] Found ${newVideos.length} new videos to process`);
      db.lastChecked = new Date().toISOString();
      writeDB(db);

      for (const v of newVideos) {
        try {
          console.log(`[PROCESS] ${v.title} (${v.id})`);
          await downloadAndProcess(v.id, v.title, v.date);
        } catch (e) {
          console.error(`[ERROR] ${v.id}:`, e.message);
        }
      }

      resolve(newVideos.length);
    });
  });
}

// --- API Routes ---

app.get('/api/status', (req, res) => {
  const db = readDB();
  res.json({
    totalVideos: Object.keys(db.videos).length,
    totalScreenshots: db.screenshots.length,
    lastChecked: db.lastChecked
  });
});

app.get('/api/screenshots', (req, res) => {
  const db = readDB();
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 50;
  const videoId = req.query.videoId;

  let shots = [...db.screenshots].reverse(); // newest first
  if (videoId) shots = shots.filter(s => s.videoId === videoId);

  const total = shots.length;
  const paginated = shots.slice((page - 1) * limit, page * limit);

  res.json({ total, page, limit, screenshots: paginated });
});

app.get('/api/videos', (req, res) => {
  const db = readDB();
  const videos = Object.values(db.videos)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  res.json(videos);
});

app.post('/api/fetch', async (req, res) => {
  res.json({ message: 'Fetch started in background' });
  fetchChannelVideos().catch(console.error);
});

app.get('/api/random-screenshots', (req, res) => {
  const db = readDB();
  const count = parseInt(req.query.count) || 12;
  const shots = [...db.screenshots];
  // Fisher-Yates shuffle
  for (let i = shots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shots[i], shots[j]] = [shots[j], shots[i]];
  }
  res.json(shots.slice(0, count));
});

// Serve frontend
app.get('/{*path}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// --- Cron: check every 30 minutes ---
cron.schedule('*/30 * * * *', () => {
  fetchChannelVideos().catch(console.error);
});

app.listen(PORT, () => {
  console.log(`\n🎮 CroShy Site running at http://localhost:${PORT}`);
  console.log(`📸 Screenshots stored in: ${SCREENSHOTS_DIR}`);
  console.log(`🔄 Auto-checking YouTube every 30 minutes\n`);
  // Initial fetch on startup
  setTimeout(() => fetchChannelVideos().catch(console.error), 3000);
});
