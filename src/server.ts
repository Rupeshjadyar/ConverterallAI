import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { CALCULATOR_USAGE, isCalculatorPath } from './app/data/calculator-usage';
import { calculatorDashboard } from './calculator-dashboard';
import { TOOL_ALIASES } from './app/data/tool-locales.data';
import { TTS_LANGUAGES } from './app/data/tts-languages.data';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/healthz', (_req, res) => res.set('Cache-Control', 'no-store').send('ok'));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
}, express.json());

for (const [alias, canonical] of Object.entries(TOOL_ALIASES)) {
  app.get(alias, (_req, res) => res.redirect(308, canonical));
}

// Keep the historical mixed-case compressor link SEO-safe on case-sensitive hosts.
app.get('/image-Compressor', (_req, res) =>
  res.redirect(308, '/image-processing/compressor')
);

const languageSlugs = new Set(TTS_LANGUAGES.map(language => language.slug));
app.get('/tts/:slug', (req, res, next) => {
  if (!languageSlugs.has(req.params.slug)) return next();
  res.redirect(308, `/audio-processing/tts/${req.params.slug}`);
});

app.get('/audio-processing/tts/:slug', (req, res, next) => {
  if (languageSlugs.has(req.params.slug)) return next();
  res.set('Cache-Control', 'no-store').status(404).type('text').send('Voice language not found.');
});

app.use(express.static(browserDistFolder, {
  index: false,
  redirect: false,
  setHeaders(res, file) {
    const fingerprinted = /[\\/][\w-]+-[A-Z0-9]{8}\.(?:js|css)$/.test(file);
    res.setHeader('Cache-Control', fingerprinted
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, s-maxage=300, must-revalidate');
  }
}));

/* ═══════════════════════════════════════════════════════════════
   MICROSOFT EDGE TTS ZERO-COST PROXY ENDPOINT (/api/tts)
   ═══════════════════════════════════════════════════════════════ */
app.options('/api/tts', (req: Request, res: Response) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.status(204).end();
});

app.post('/api/tts', async (req: Request, res: Response): Promise<void> => {
  res.header('Access-Control-Allow-Origin', '*');
  try {
    if (process.env['ENABLE_TTS_PROXY'] !== 'true') {
      res.status(503).json({ error: 'Hosted speech is unavailable. Use browser speech synthesis.' });
      return;
    }

    const { text, voice, rate, pitch } = req.body || {};
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Text parameter is required.' });
      return;
    }

    const selectedVoice = (voice || 'hi-IN-MadhurNeural').trim();
    const rateVal = rate || '+0%';
    const pitchVal = pitch || '+0Hz';

    const { spawn } = await import('node:child_process');
    const args = [
      '-m', 'edge_tts',
      '--text', text.trim(),
      '--voice', selectedVoice,
      `--rate=${rateVal}`,
      `--pitch=${pitchVal}`,
      '--write-media', '-'
    ];

    const child = spawn('python', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Disposition', 'attachment; filename="converted.mp3"');

    child.stdout.pipe(res);

    let errorBuffer = '';
    child.stderr.on('data', (d) => {
      errorBuffer += d.toString();
    });

    child.on('error', (err) => {
      console.error('TTS Spawn Error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to start TTS engine', details: err.message });
      }
    });

    child.on('close', (code) => {
      if (code !== 0 && !res.headersSent) {
        res.status(500).json({ error: 'TTS engine error', details: errorBuffer });
      }
    });
    return;
  } catch (err: any) {
    console.error('Server TTS Error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'TTS Synthesis failed', details: err.message });
    }
    return;
  }
});


/* ═══════════════════════════════════════════════════════════════
   REAL-TIME GLOBAL TELEMETRY & ANALYTICS BACKEND
   ═══════════════════════════════════════════════════════════════ */
const TELEMETRY_FILE = process.env['ANALYTICS_FILE'] || join(process.cwd(), 'analytics-live.json');

interface LiveAnalyticsStore {
  calculatorDays: Record<string, Record<string, number>>;
  totalVisitors: number;
  totalPageViews: number;
  totalToolExecutions: number;
  totalDataSavedMB: number;
  visitorSet: Record<string, boolean>;
  topCountries: Record<string, { code: string; name: string; flag: string; count: number }>;
  topTools: Record<string, { name: string; category: string; icon: string; count: number; route: string }>;
  weeklyTraffic: Record<string, { visitors: number; toolRuns: number; day: string; date: string }>;
  devices: { desktop: number; mobile: number; tablet: number };
  browsers: { chrome: number; safari: number; edge: number; firefox: number; other: number };
  recentActivities: Array<{
    id: string;
    title: string;
    country: string;
    flag: string;
    timestamp: string;
    category: string;
    details?: string;
  }>;
}

function getInitialStore(): LiveAnalyticsStore {
  return {
    totalVisitors: 0,
    totalPageViews: 0,
    totalToolExecutions: 0,
    totalDataSavedMB: 0,
    visitorSet: {},
    calculatorDays: {},
    topCountries: {},
    topTools: {},
    weeklyTraffic: {},
    devices: { desktop: 0, mobile: 0, tablet: 0 },
    browsers: { chrome: 0, safari: 0, edge: 0, firefox: 0, other: 0 },
    recentActivities: []
  };
}

let liveStore: LiveAnalyticsStore = getInitialStore();

// Load from disk if exists
try {
  if (existsSync(TELEMETRY_FILE)) {
    const raw = readFileSync(TELEMETRY_FILE, 'utf-8');
    liveStore = { ...getInitialStore(), ...JSON.parse(raw) };
  }
} catch (e) {
  console.warn('Could not read analytics-live.json', e);
}

function saveStore() {
  try {
    writeFileSync(TELEMETRY_FILE, JSON.stringify(liveStore, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save analytics-live.json', e);
  }
}

function getCountryFromCode(code: string): { name: string; flag: string } {
  if (!code || code.length !== 2) return { name: 'Unknown', flag: '🌐' };
  const upper = code.toUpperCase();
  const flag = upper.split('').map(c => String.fromCodePoint(127397 + c.charCodeAt(0))).join('');
  const names: Record<string, string> = {
    IN: 'India', US: 'United States', GB: 'United Kingdom', AE: 'United Arab Emirates',
    DE: 'Germany', CA: 'Canada', AU: 'Australia', FR: 'France', SA: 'Saudi Arabia',
    PK: 'Pakistan', BD: 'Bangladesh', BR: 'Brazil', ID: 'Indonesia', NG: 'Nigeria',
    RU: 'Russia', JP: 'Japan', CN: 'China', IT: 'Italy', ES: 'Spain', SG: 'Singapore'
  };
  return { name: names[upper] || upper, flag };
}

// GET Live Stats
app.get('/api/telemetry/stats', (req: Request, res: Response) => {
  const totalCountryHits = Object.values(liveStore.topCountries).reduce((a, b) => a + b.count, 0) || 1;
  const topCountriesList = Object.values(liveStore.topCountries)
    .map(c => ({
      ...c,
      percentage: +((c.count / totalCountryHits) * 100).toFixed(1)
    }))
    .sort((a, b) => b.count - a.count);

  const totalToolHits = Object.values(liveStore.topTools).reduce((a, b) => a + b.count, 0) || 1;
  const topToolsList = Object.values(liveStore.topTools)
    .map(t => ({
      ...t,
      percentage: +((t.count / totalToolHits) * 100).toFixed(1)
    }))
    .sort((a, b) => b.count - a.count);

  // Generate 7-day traffic format
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const weeklyTrafficList = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().split('T')[0];
    const dayName = days[d.getDay()];
    const dateStr = `${months[d.getMonth()]} ${d.getDate()}`;
    const dayData = liveStore.weeklyTraffic[key] || { visitors: 0, toolRuns: 0 };
    weeklyTrafficList.push({
      day: dayName,
      date: dateStr,
      visitors: dayData.visitors,
      toolRuns: dayData.toolRuns
    });
  }

  // Device percentage
  const totalDev = liveStore.devices.desktop + liveStore.devices.mobile + liveStore.devices.tablet || 1;
  const deviceBreakdown = {
    desktop: +((liveStore.devices.desktop / totalDev) * 100).toFixed(1),
    mobile: +((liveStore.devices.mobile / totalDev) * 100).toFixed(1),
    tablet: +((liveStore.devices.tablet / totalDev) * 100).toFixed(1)
  };

  // Browser percentage
  const totalBrowser = Object.values(liveStore.browsers).reduce((a, b) => a + b, 0) || 1;
  const browserBreakdown = {
    chrome: +((liveStore.browsers.chrome / totalBrowser) * 100).toFixed(1),
    safari: +((liveStore.browsers.safari / totalBrowser) * 100).toFixed(1),
    edge: +((liveStore.browsers.edge / totalBrowser) * 100).toFixed(1),
    firefox: +((liveStore.browsers.firefox / totalBrowser) * 100).toFixed(1),
    other: +((liveStore.browsers.other / totalBrowser) * 100).toFixed(1)
  };

  res.json({
    totalVisitors: liveStore.totalVisitors,
    totalPageViews: liveStore.totalPageViews,
    totalToolExecutions: liveStore.totalToolExecutions,
    totalDataSavedMB: liveStore.totalDataSavedMB,
    topCountries: topCountriesList.length > 0 ? topCountriesList : [{ code: 'IN', name: 'India', flag: '🇮🇳', count: 1, percentage: 100 }],
    topTools: topToolsList,
    weeklyTraffic: weeklyTrafficList,
    deviceBreakdown,
    browserBreakdown,
    recentActivities: liveStore.recentActivities
  });
});

const calculatorDate = (offset = 0) =>
  new Date(Date.now() + 330 * 60_000 + offset * 86_400_000).toISOString().slice(0, 10);

app.get('/admin/calculators', (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  const token = process.env['ADMIN_DASHBOARD_TOKEN'];
  if (!token) {
    res.sendStatus(404);
    return;
  }

  const supplied = Buffer.from(req.get('Authorization') || '');
  const expected = Buffer.from('Basic ' + Buffer.from('admin:' + token).toString('base64'));
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    res.set('WWW-Authenticate', 'Basic realm="ConverterAllAI Admin", charset="UTF-8"').sendStatus(401);
    return;
  }

  const today = calculatorDate();
  const rows = Object.entries(CALCULATOR_USAGE).map(([path, name]) => ({
    path,
    name,
    total: liveStore.topTools[name]?.route === path ? liveStore.topTools[name].count : 0,
    today: liveStore.calculatorDays[today]?.[path] ?? 0,
  }));
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = calculatorDate(index - 6);
    const count = Object.values(liveStore.calculatorDays[date] ?? {}).reduce((sum, value) => sum + value, 0);
    return { date, count };
  });
  res.type('html').send(calculatorDashboard(rows, days));
});

// POST Telemetry Event
app.post(['/api/telemetry/event', '/api/calculator-usage'], (req: Request, res: Response) => {
  try {
    const { type, visitorId, path, toolName, category, details, countryCode, countryName, flag, device, browser } = req.body || {};

    if ((req.path === '/api/calculator-usage' && category !== 'calculator') ||
        (category === 'calculator' && (type !== 'tool' || !isCalculatorPath(path) || toolName !== CALCULATOR_USAGE[path]))) {
      res.sendStatus(400);
      return;
    }

    // 1. Detect Country
    const cfCountry = (req.headers['cf-ipcountry'] || req.headers['x-country-code'] || countryCode || 'IN') as string;
    const countryInfo = getCountryFromCode(cfCountry);
    const resolvedCountryName = countryName || countryInfo.name;
    const resolvedFlag = flag || countryInfo.flag;

    // 2. Track Unique Visitor
    if (visitorId && !liveStore.visitorSet[visitorId]) {
      liveStore.visitorSet[visitorId] = true;
      liveStore.totalVisitors += 1;
    }

    // 3. Track Date Key
    const todayKey = new Date().toISOString().split('T')[0];
    if (!liveStore.weeklyTraffic[todayKey]) {
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const now = new Date();
      liveStore.weeklyTraffic[todayKey] = {
        visitors: 0,
        toolRuns: 0,
        day: days[now.getDay()],
        date: `${months[now.getMonth()]} ${now.getDate()}`
      };
    }

    // 4. Update Country Stats
    if (!liveStore.topCountries[cfCountry]) {
      liveStore.topCountries[cfCountry] = {
        code: cfCountry,
        name: resolvedCountryName,
        flag: resolvedFlag,
        count: 0
      };
    }
    liveStore.topCountries[cfCountry].count += 1;

    // 5. Update Device / Browser
    if (device === 'mobile') liveStore.devices.mobile += 1;
    else if (device === 'tablet') liveStore.devices.tablet += 1;
    else liveStore.devices.desktop += 1;

    if (browser === 'safari') liveStore.browsers.safari += 1;
    else if (browser === 'edge') liveStore.browsers.edge += 1;
    else if (browser === 'firefox') liveStore.browsers.firefox += 1;
    else if (browser === 'chrome') liveStore.browsers.chrome += 1;
    else liveStore.browsers.other += 1;

    if (type === 'visit') {
      liveStore.totalPageViews += 1;
      liveStore.weeklyTraffic[todayKey].visitors += 1;

      liveStore.recentActivities.unshift({
        id: Date.now().toString(),
        title: `Visited ${path || 'Homepage'}`,
        country: resolvedCountryName,
        flag: resolvedFlag,
        timestamp: new Date().toISOString(),
        category: 'visit',
        details: 'Direct Visitor Access'
      });
    } else if (type === 'tool' && toolName) {
      liveStore.totalToolExecutions += 1;
      liveStore.totalDataSavedMB += 2;
      liveStore.weeklyTraffic[todayKey].toolRuns += 1;

      const cat = category || 'tool';
      const icon = cat === 'pdf' ? '📄' : cat === 'image' ? '🖼️' : cat === 'audio' ? '🎙️' : '🧮';
      if (!liveStore.topTools[toolName]) {
        liveStore.topTools[toolName] = {
          name: toolName,
          category: cat,
          icon,
          count: 0,
          route: path || '/'
        };
      }
      liveStore.topTools[toolName].count += 1;

      if (cat === 'calculator' && isCalculatorPath(path)) {
        const day = calculatorDate();
        const counts = liveStore.calculatorDays[day] ??= {};
        counts[path] = (counts[path] ?? 0) + 1;
        const cutoff = calculatorDate(-6);
        for (const date of Object.keys(liveStore.calculatorDays)) {
          if (date < cutoff) delete liveStore.calculatorDays[date];
        }
      }

      liveStore.recentActivities.unshift({
        id: Date.now().toString(),
        title: `Executed ${toolName}`,
        country: resolvedCountryName,
        flag: resolvedFlag,
        timestamp: new Date().toISOString(),
        category: 'tool',
        details: details || 'Client-Side WASM processing'
      });
    }

    // Keep recent activities capped at 30
    if (liveStore.recentActivities.length > 30) {
      liveStore.recentActivities = liveStore.recentActivities.slice(0, 30);
    }

    saveStore();
    res.json({ success: true });
  } catch (err) {
    console.error('Error recording telemetry', err);
    res.status(500).json({ error: 'Failed to record event' });
  }
});

// POST Reset Stats
app.post('/api/telemetry/reset', (req: Request, res: Response) => {
  const token = process.env['TELEMETRY_RESET_TOKEN'];
  const supplied = Buffer.from(req.get('Authorization') || '');
  const expected = Buffer.from(`Bearer ${token}`);
  if (!token || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    res.sendStatus(403);
    return;
  }

  liveStore = getInitialStore();
  saveStore();
  res.json({ success: true, message: 'Analytics reset successfully' });
});

app.use('/api', (_req, res) => res.sendStatus(404));

/* Handle all other requests by rendering the Angular application. */
app.use((req: Request, res: Response, next: NextFunction) => {
  angularApp
    .handle(req)
    .then((response) => {
      if (!response) return next();
      const publiclyCacheable = response.status === 200 &&
        response.headers.get('Content-Type')?.includes('text/html') &&
        !response.headers.has('Set-Cookie') &&
        !req.get('Authorization') &&
        !/^\/(?:admin|analytics|dashboard)(?:\/|$)/i.test(req.path);
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', publiclyCacheable
        ? 'public, max-age=0, s-maxage=300, must-revalidate'
        : 'no-store');
      return writeResponseToNodeResponse(new globalThis.Response(response.body, {
        status: response.status, statusText: response.statusText, headers,
      }), res);
    })
    .catch(next);
});

/* Start the server if this module is the main entry point or PM2. */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error?: Error) => {
    if (error) {
      throw error;
    }
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/* Request handler – used by Angular CLI or Firebase. */
export const reqHandler = createNodeRequestHandler(app);
