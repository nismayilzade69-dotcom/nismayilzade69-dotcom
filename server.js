/**
 * MIA COIN — Full-Stack Multi-User Web3 Tap-to-Earn Server
 * Zero external dependencies: Built-in HTTP, REST API, RBAC, Persistent JSON DB & LAN IP Detection
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const MASTER_ADMIN_USER = 'admin';
const MASTER_ADMIN_PASS = 'Ahne2020_2008';

const VIRTUAL_STORE_PACKAGES = {
  overdrive_amp: { id: 'overdrive_amp', cost: 25000, tapBonus: 5, botBonus: 0, tapMult: 1 },
  quantum_core: { id: 'quantum_core', cost: 50000, tapBonus: 0, botBonus: 25, tapMult: 1 },
  whale_prestige: { id: 'whale_prestige', cost: 100000, tapBonus: 10, botBonus: 15, tapMult: 2 }
};

const DIGITAL_REWARD_TIERS = {
  cyber_crown: { id: 'cyber_crown', icon: '👑', cost: 25000 },
  holo_legend: { id: 'holo_legend', icon: '💠', cost: 50000 },
  mythic_whale: { id: 'mythic_whale', icon: '🐉', cost: 100000 }
};

const SEEDED_RIVALS = [
  { username: 'Satoshi_Prime', flag: 'jp', miaBalance: 642800, lifetimeEarned: 642800 },
  { username: 'CyberWhale_99', flag: 'us', miaBalance: 485200, lifetimeEarned: 485200 },
  { username: 'Valeria_Nexus', flag: 'es', miaBalance: 319400, lifetimeEarned: 319400 },
  { username: 'Lorenzo_Vault', flag: 'it', miaBalance: 248900, lifetimeEarned: 248900 },
  { username: 'Kaan_Cyber', flag: 'tr', miaBalance: 186500, lifetimeEarned: 186500 },
  { username: 'QuantumSterling', flag: 'en', miaBalance: 152400, lifetimeEarned: 152400 },
  { username: 'BerlinNode_X', flag: 'de', miaBalance: 112300, lifetimeEarned: 112300 },
  { username: 'SeoulHyperion', flag: 'kr', miaBalance: 84600, lifetimeEarned: 84600 },
  { username: 'Marina_Orbit', flag: 'br', miaBalance: 61200, lifetimeEarned: 61200 },
  { username: 'Apex_Merlion', flag: 'sg', miaBalance: 42500, lifetimeEarned: 42500 }
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

/* ============================================================================
   CRYPTO & AUTH HELPERS
   ============================================================================ */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, origHash] = stored.split(':');
  const testHash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(origHash, 'hex'), Buffer.from(testHash, 'hex'));
  } catch {
    return false;
  }
}

function signToken(userId, secret) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function defaultGameState() {
  return {
    totalTaps: 0,
    energy: 1000,
    upgrades: {
      multitap: 0,
      energyLimit: 0,
      rechargeSpeed: 0,
      cyberMagnet: 0,
      autoMiner: 0
    },
    dailyBoosters: {
      energyRefills: 3,
      turboBoosts: 3,
      nextResetAt: Date.now() + 24 * 3600 * 1000
    },
    claimedTasks: {},
    verifiedSocialTasks: {},
    dailyStreak: {
      dayIndex: 0,
      lastClaimDate: null
    },
    ownedPackages: {},
    highestLeagueIndex: 0,
    lastOnlineTimestamp: Date.now()
  };
}

/* ============================================================================
   PERSISTENT JSON DATABASE ENGINE
   ============================================================================ */
function loadOrCreateDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  let db = null;
  if (fs.existsSync(DB_PATH)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    } catch (err) {
      console.error('Warning: Could not parse db.json, creating fresh DB.', err.message);
    }
  }

  if (!db || typeof db !== 'object') {
    db = {
      jwtSecret: crypto.randomBytes(32).toString('hex'),
      users: [],
      redemptionRequests: [],
      promoCodes: [
        {
          code: 'MIAWELCOME',
          reward: 5000,
          maxUses: 500,
          usedBy: [],
          createdAt: Date.now()
        }
      ]
    };
  }

  if (!db.jwtSecret) db.jwtSecret = crypto.randomBytes(32).toString('hex');
  if (!Array.isArray(db.users)) db.users = [];
  if (!Array.isArray(db.redemptionRequests)) db.redemptionRequests = [];
  if (!Array.isArray(db.promoCodes)) db.promoCodes = [];

  // Ensure Master Admin account always exists with exact credentials
  let adminUser = db.users.find((u) => u.username.toLowerCase() === MASTER_ADMIN_USER);
  if (!adminUser) {
    adminUser = {
      id: 'usr_master_admin',
      username: MASTER_ADMIN_USER,
      email: 'admin@miacoin.local',
      passwordHash: hashPassword(MASTER_ADMIN_PASS),
      provider: 'local',
      avatar: '🛡️',
      flag: 'en',
      role: 'admin',
      banned: false,
      miaBalance: 50000,
      lifetimeEarned: 50000,
      referredBy: null,
      referrals: [],
      referralEarnedTotal: 0,
      redeemedPromos: [],
      gameState: defaultGameState(),
      createdAt: Date.now()
    };
    db.users.push(adminUser);
  } else {
    adminUser.role = 'admin';
    adminUser.banned = false;
    if (!verifyPassword(MASTER_ADMIN_PASS, adminUser.passwordHash)) {
      adminUser.passwordHash = hashPassword(MASTER_ADMIN_PASS);
    }
  }

  saveDatabase(db);
  return db;
}

function saveDatabase(db) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = DB_PATH + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.error('Failed to persist db.json:', err.message);
  }
}

const db = loadOrCreateDatabase();

/* ============================================================================
   USER SERIALIZATION & REFERRAL HELPERS
   ============================================================================ */
function serializeUserForClient(user) {
  // Hydrate referral list details from actual referred users
  const detailedReferrals = (user.referrals || []).map((refEntry) => {
    const child = db.users.find((u) => u.id === refEntry.userId);
    return {
      userId: refEntry.userId,
      username: child ? child.username : refEntry.username,
      flag: child ? (child.flag || 'en') : 'en',
      joinedAt: refEntry.joinedAt,
      earnedFromFriend: Math.floor(refEntry.earnedFromFriend || 5000)
    };
  });

  const userRedemptions = (db.redemptionRequests || [])
    .filter((r) => r.userId === user.id)
    .slice(0, 20);

  return {
    id: user.id,
    username: user.username,
    email: user.email || '',
    provider: user.provider || 'local',
    avatar: user.avatar || '',
    flag: user.flag || 'en',
    role: user.role || 'player',
    banned: Boolean(user.banned),
    miaBalance: Math.floor(user.miaBalance || 0),
    lifetimeEarned: Math.floor(user.lifetimeEarned || 0),
    referralEarnedTotal: Math.floor(user.referralEarnedTotal || 0),
    referrals: detailedReferrals,
    redeemedPromos: user.redeemedPromos || [],
    customBadge: user.customBadge || null,
    redemptions: userRedemptions,
    gameState: user.gameState || defaultGameState(),
    createdAt: user.createdAt
  };
}

function applyReferralOnRegistration(newUser, rawRefCode) {
  if (!rawRefCode || typeof rawRefCode !== 'string') return;
  const cleanCode = rawRefCode.trim().toLowerCase();
  if (!cleanCode || cleanCode === newUser.username.toLowerCase()) return;

  const referrer = db.users.find(
    (u) => u.username.toLowerCase() === cleanCode && u.id !== newUser.id
  );
  if (!referrer) return;

  newUser.referredBy = referrer.id;
  const bonus = 5000;
  referrer.miaBalance = Math.floor((referrer.miaBalance || 0) + bonus);
  referrer.lifetimeEarned = Math.floor((referrer.lifetimeEarned || 0) + bonus);
  referrer.referralEarnedTotal = Math.floor((referrer.referralEarnedTotal || 0) + bonus);

  if (!Array.isArray(referrer.referrals)) referrer.referrals = [];
  referrer.referrals.unshift({
    userId: newUser.id,
    username: newUser.username,
    joinedAt: Date.now(),
    earnedFromFriend: bonus
  });
}

function creditPassiveReferralCommission(user, positiveEarnedDelta) {
  if (!user.referredBy || positiveEarnedDelta <= 0) return;
  const referrer = db.users.find((u) => u.id === user.referredBy);
  if (!referrer || referrer.banned) return;

  const commission = Math.floor(positiveEarnedDelta * 0.10);
  if (commission <= 0) return;

  referrer.miaBalance = Math.floor((referrer.miaBalance || 0) + commission);
  referrer.lifetimeEarned = Math.floor((referrer.lifetimeEarned || 0) + commission);
  referrer.referralEarnedTotal = Math.floor((referrer.referralEarnedTotal || 0) + commission);

  if (Array.isArray(referrer.referrals)) {
    const rec = referrer.referrals.find((r) => r.userId === user.id);
    if (rec) {
      rec.earnedFromFriend = Math.floor((rec.earnedFromFriend || 5000) + commission);
    }
  }
}

/* ============================================================================
   HTTP JSON HELPERS & MIDDLEWARE
   ============================================================================ */
function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 256) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthenticatedUser(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token, db.jwtSecret);
  if (!decoded || !decoded.uid) return null;
  return db.users.find((u) => u.id === decoded.uid) || null;
}

function sanitizeUsername(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 24);
}

/* ============================================================================
   REST API ROUTER
   ============================================================================ */
async function handleApiRequest(req, res, pathname) {
  try {
    // 1. POST /api/auth/register
    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const rawInput = String(body.username || '').trim();
      const email = String(body.email || (rawInput.includes('@') ? rawInput : '')).trim().toLowerCase();
      const baseUsername = sanitizeUsername(rawInput.includes('@') ? rawInput.split('@')[0] : rawInput);
      const password = String(body.password || '');
      const referralCode = String(body.referralCode || '').trim();
      const langFlag = ['en', 'es', 'it', 'tr'].includes(body.lang) ? body.lang : 'en';

      if (baseUsername.length < 3) {
        return sendJson(res, 400, { error: 'ERR_USERNAME_SHORT' });
      }
      if (password.length < 4) {
        return sendJson(res, 400, { error: 'ERR_PASSWORD_SHORT' });
      }

      const clash = db.users.find(
        (u) =>
          u.username.toLowerCase() === baseUsername.toLowerCase() ||
          (email && u.email && u.email.toLowerCase() === email)
      );
      if (clash) {
        return sendJson(res, 409, { error: 'ERR_USER_EXISTS' });
      }

      const newUser = {
        id: 'usr_' + crypto.randomBytes(8).toString('hex'),
        username: baseUsername,
        email,
        passwordHash: hashPassword(password),
        provider: 'local',
        avatar: baseUsername.charAt(0).toUpperCase(),
        flag: langFlag,
        role: 'player',
        banned: false,
        miaBalance: 0,
        lifetimeEarned: 0,
        referredBy: null,
        referrals: [],
        referralEarnedTotal: 0,
        redeemedPromos: [],
        gameState: defaultGameState(),
        createdAt: Date.now()
      };

      applyReferralOnRegistration(newUser, referralCode);
      db.users.push(newUser);
      saveDatabase(db);

      const token = signToken(newUser.id, db.jwtSecret);
      return sendJson(res, 201, { token, user: serializeUserForClient(newUser) });
    }

    // 2. POST /api/auth/login
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const identifier = String(body.identifier || body.username || '').trim().toLowerCase();
      const password = String(body.password || '');

      const user = db.users.find(
        (u) =>
          u.username.toLowerCase() === identifier ||
          (u.email && u.email.toLowerCase() === identifier)
      );

      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'ERR_INVALID_CREDENTIALS' });
      }
      if (user.banned) {
        return sendJson(res, 403, { error: 'ERR_ACCOUNT_BANNED' });
      }

      user.gameState = user.gameState || defaultGameState();
      saveDatabase(db);

      const token = signToken(user.id, db.jwtSecret);
      return sendJson(res, 200, { token, user: serializeUserForClient(user) });
    }

    // 3. POST /api/auth/google
    if (req.method === 'POST' && pathname === '/api/auth/google') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const displayName = String(body.name || '').trim();
      const referralCode = String(body.referralCode || '').trim();
      const langFlag = ['en', 'es', 'it', 'tr'].includes(body.lang) ? body.lang : 'en';

      if (!email || !email.includes('@')) {
        return sendJson(res, 400, { error: 'ERR_INVALID_EMAIL' });
      }

      let user = db.users.find((u) => u.email && u.email.toLowerCase() === email);

      if (user) {
        if (user.banned) {
          return sendJson(res, 403, { error: 'ERR_ACCOUNT_BANNED' });
        }
      } else {
        let baseHandle = sanitizeUsername(displayName || email.split('@')[0]);
        if (baseHandle.length < 3) baseHandle = 'player_' + Math.floor(100 + Math.random() * 900);

        let uniqueUsername = baseHandle;
        let suffix = 1;
        while (db.users.some((u) => u.username.toLowerCase() === uniqueUsername.toLowerCase())) {
          uniqueUsername = `${baseHandle}_${suffix++}`;
        }

        user = {
          id: 'usr_' + crypto.randomBytes(8).toString('hex'),
          username: uniqueUsername,
          email,
          passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
          provider: 'google',
          avatar: (displayName || uniqueUsername).charAt(0).toUpperCase(),
          flag: langFlag,
          role: 'player',
          banned: false,
          miaBalance: 0,
          lifetimeEarned: 0,
          referredBy: null,
          referrals: [],
          referralEarnedTotal: 0,
          redeemedPromos: [],
          gameState: defaultGameState(),
          createdAt: Date.now()
        };

        applyReferralOnRegistration(user, referralCode);
        db.users.push(user);
        saveDatabase(db);
      }

      const token = signToken(user.id, db.jwtSecret);
      return sendJson(res, 200, { token, user: serializeUserForClient(user) });
    }

    // Authenticated Endpoints Below
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return sendJson(res, 401, { error: 'ERR_UNAUTHORIZED' });
    }
    if (authUser.banned) {
      return sendJson(res, 403, { error: 'ERR_ACCOUNT_BANNED' });
    }

    // 4. GET /api/me
    if (req.method === 'GET' && pathname === '/api/me') {
      return sendJson(res, 200, { user: serializeUserForClient(authUser) });
    }

    // 5. POST /api/sync (Sync virtual gameplay deltas & upgrades)
    if (req.method === 'POST' && pathname === '/api/sync') {
      const body = await readJsonBody(req);
      const earnedDelta = Math.max(0, Math.min(250000, Math.floor(Number(body.earnedDelta) || 0)));
      const spentDelta = Math.max(0, Math.floor(Number(body.spentDelta) || 0));

      if (earnedDelta > 0) {
        authUser.miaBalance = Math.floor((authUser.miaBalance || 0) + earnedDelta);
        authUser.lifetimeEarned = Math.floor((authUser.lifetimeEarned || 0) + earnedDelta);
        creditPassiveReferralCommission(authUser, earnedDelta);
      }

      if (spentDelta > 0) {
        authUser.miaBalance = Math.max(0, Math.floor((authUser.miaBalance || 0) - spentDelta));
      }

      if (body.flag && ['en', 'es', 'it', 'tr'].includes(body.flag)) {
        authUser.flag = body.flag;
      }

      if (body.gameState && typeof body.gameState === 'object') {
        const gs = authUser.gameState || defaultGameState();
        authUser.gameState = {
          ...gs,
          totalTaps: Math.max(gs.totalTaps || 0, Math.floor(Number(body.gameState.totalTaps) || 0)),
          energy: Math.max(0, Math.floor(Number(body.gameState.energy) || 0)),
          upgrades: { ...gs.upgrades, ...(body.gameState.upgrades || {}) },
          dailyBoosters: { ...gs.dailyBoosters, ...(body.gameState.dailyBoosters || {}) },
          claimedTasks: { ...gs.claimedTasks, ...(body.gameState.claimedTasks || {}) },
          verifiedSocialTasks: { ...gs.verifiedSocialTasks, ...(body.gameState.verifiedSocialTasks || {}) },
          dailyStreak: { ...gs.dailyStreak, ...(body.gameState.dailyStreak || {}) },
          ownedPackages: { ...(gs.ownedPackages || {}), ...(body.gameState.ownedPackages || {}) },
          highestLeagueIndex: Math.max(gs.highestLeagueIndex || 0, Number(body.gameState.highestLeagueIndex) || 0),
          lastOnlineTimestamp: Date.now()
        };
      }

      saveDatabase(db);
      return sendJson(res, 200, { user: serializeUserForClient(authUser) });
    }

    // 6. POST /api/store/buy (Spend Virtual MIA Coins on Elite Virtual Packages)
    if (req.method === 'POST' && pathname === '/api/store/buy') {
      const body = await readJsonBody(req);
      const pkg = VIRTUAL_STORE_PACKAGES[body.packageId];
      if (!pkg) {
        return sendJson(res, 400, { error: 'ERR_INVALID_PACKAGE' });
      }

      authUser.gameState = authUser.gameState || defaultGameState();
      authUser.gameState.ownedPackages = authUser.gameState.ownedPackages || {};

      if (authUser.gameState.ownedPackages[pkg.id]) {
        return sendJson(res, 400, { error: 'ERR_ALREADY_OWNED' });
      }
      if ((authUser.miaBalance || 0) < pkg.cost) {
        return sendJson(res, 400, { error: 'ERR_INSUFFICIENT_MIA' });
      }

      authUser.miaBalance = Math.floor(authUser.miaBalance - pkg.cost);
      authUser.gameState.ownedPackages[pkg.id] = true;
      saveDatabase(db);

      return sendJson(res, 200, { user: serializeUserForClient(authUser) });
    }

    // 7. POST /api/promo/redeem (Redeem Admin-created Virtual Promo Code)
    if (req.method === 'POST' && pathname === '/api/promo/redeem') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim().toUpperCase();
      if (!code) {
        return sendJson(res, 400, { error: 'ERR_INVALID_PROMO' });
      }

      const promo = db.promoCodes.find((p) => p.code.toUpperCase() === code);
      if (!promo) {
        return sendJson(res, 404, { error: 'ERR_PROMO_NOT_FOUND' });
      }
      if (!Array.isArray(promo.usedBy)) promo.usedBy = [];
      if (promo.usedBy.includes(authUser.id)) {
        return sendJson(res, 400, { error: 'ERR_PROMO_ALREADY_USED' });
      }
      if (promo.usedBy.length >= promo.maxUses) {
        return sendJson(res, 400, { error: 'ERR_PROMO_DEPLETED' });
      }

      promo.usedBy.push(authUser.id);
      if (!Array.isArray(authUser.redeemedPromos)) authUser.redeemedPromos = [];
      authUser.redeemedPromos.unshift({
        code: promo.code,
        reward: promo.reward,
        redeemedAt: Date.now()
      });

      authUser.miaBalance = Math.floor((authUser.miaBalance || 0) + promo.reward);
      authUser.lifetimeEarned = Math.floor((authUser.lifetimeEarned || 0) + promo.reward);
      saveDatabase(db);

      return sendJson(res, 200, {
        reward: promo.reward,
        code: promo.code,
        user: serializeUserForClient(authUser)
      });
    }

    // 8. POST /api/redemptions/create (Redeem Virtual Milestone MIA for In-Game Digital Badge)
    if (req.method === 'POST' && pathname === '/api/redemptions/create') {
      const body = await readJsonBody(req);
      if (body.confirmed !== true) {
        return sendJson(res, 400, { error: 'ERR_CONFIRM_REQUIRED' });
      }

      const tier = DIGITAL_REWARD_TIERS[body.rewardId];
      if (!tier) {
        return sendJson(res, 400, { error: 'ERR_INVALID_REWARD' });
      }

      const cleanNote = String(body.profileNote || '')
        .replace(/[<>]/g, '')
        .trim()
        .slice(0, 36);
      if (cleanNote.length < 2) {
        return sendJson(res, 400, { error: 'ERR_NOTE_SHORT' });
      }

      if ((authUser.miaBalance || 0) < tier.cost) {
        return sendJson(res, 400, { error: 'ERR_INSUFFICIENT_MIA' });
      }

      authUser.miaBalance = Math.floor(authUser.miaBalance - tier.cost);
      const redemption = {
        id: 'rdm_' + crypto.randomBytes(6).toString('hex'),
        userId: authUser.id,
        username: authUser.username,
        rewardId: tier.id,
        rewardIcon: tier.icon,
        cost: tier.cost,
        profileNote: cleanNote,
        status: 'pending',
        createdAt: Date.now(),
        resolvedAt: null
      };

      if (!Array.isArray(db.redemptionRequests)) db.redemptionRequests = [];
      db.redemptionRequests.unshift(redemption);
      saveDatabase(db);

      return sendJson(res, 201, {
        redemption,
        user: serializeUserForClient(authUser)
      });
    }

    // 9. GET /api/leaderboard (Live Multi-User Virtual Leaderboard)
    if (req.method === 'GET' && pathname === '/api/leaderboard') {
      const realEntries = db.users
        .filter((u) => !u.banned && u.username !== MASTER_ADMIN_USER)
        .map((u) => ({
          id: u.id,
          username: u.username,
          flag: u.flag || 'en',
          miaBalance: Math.floor(u.miaBalance || 0),
          lifetimeEarned: Math.floor(u.lifetimeEarned || 0),
          customBadge: u.customBadge || null,
          isYou: u.id === authUser.id
        }));

      // Include admin in their own view if admin is playing in Game Arena
      if (authUser.username === MASTER_ADMIN_USER) {
        realEntries.push({
          id: authUser.id,
          username: authUser.username,
          flag: authUser.flag || 'en',
          miaBalance: Math.floor(authUser.miaBalance || 0),
          lifetimeEarned: Math.floor(authUser.lifetimeEarned || 0),
          customBadge: authUser.customBadge || null,
          isYou: true
        });
      }

      const rivalEntries = SEEDED_RIVALS.map((r) => ({
        id: 'rival_' + r.username,
        username: r.username,
        flag: r.flag,
        miaBalance: r.miaBalance,
        lifetimeEarned: r.lifetimeEarned,
        isYou: false
      }));

      const allSorted = [...realEntries, ...rivalEntries].sort(
        (a, b) => b.miaBalance - a.miaBalance || b.lifetimeEarned - a.lifetimeEarned
      );

      const myIndex = allSorted.findIndex((e) => e.isYou);
      return sendJson(res, 200, {
        top10: allSorted.slice(0, 10),
        yourRank: myIndex >= 0 ? myIndex + 1 : allSorted.length + 1,
        yourBalance: Math.floor(authUser.miaBalance || 0)
      });
    }

    /* ========================================================================
       ADMIN RBAC ENDPOINTS (Requires role === 'admin')
       ======================================================================== */
    if (pathname.startsWith('/api/admin/')) {
      if (authUser.role !== 'admin') {
        return sendJson(res, 403, { error: 'ERR_FORBIDDEN' });
      }

      if (req.method === 'GET' && pathname === '/api/admin/overview') {
        const usersList = db.users.map((u) => ({
          id: u.id,
          username: u.username,
          email: u.email || '—',
          provider: u.provider || 'local',
          role: u.role || 'player',
          banned: Boolean(u.banned),
          miaBalance: Math.floor(u.miaBalance || 0),
          lifetimeEarned: Math.floor(u.lifetimeEarned || 0),
          referralsCount: Array.isArray(u.referrals) ? u.referrals.length : 0,
          customBadge: u.customBadge || null,
          createdAt: u.createdAt
        }));

        const totalCirculatingMia = db.users.reduce((acc, u) => acc + Math.floor(u.miaBalance || 0), 0);
        const totalReferrals = db.users.reduce(
          (acc, u) => acc + (Array.isArray(u.referrals) ? u.referrals.length : 0),
          0
        );
        const pendingRedemptions = (db.redemptionRequests || []).filter((r) => r.status === 'pending').length;

        const promos = db.promoCodes.map((p) => ({
          code: p.code,
          reward: p.reward,
          maxUses: p.maxUses,
          usedCount: Array.isArray(p.usedBy) ? p.usedBy.length : 0,
          createdAt: p.createdAt
        }));

        return sendJson(res, 200, {
          analytics: {
            totalUsers: db.users.length,
            totalCirculatingMia,
            pendingRedemptions,
            totalReferrals,
            activePromos: db.promoCodes.length
          },
          redemptions: db.redemptionRequests || [],
          users: usersList,
          promoCodes: promos
        });
      }

      if (req.method === 'POST' && pathname === '/api/admin/redemptions/resolve') {
        const body = await readJsonBody(req);
        const reqItem = (db.redemptionRequests || []).find((r) => r.id === body.redemptionId);
        if (!reqItem) {
          return sendJson(res, 404, { error: 'ERR_REDEMPTION_NOT_FOUND' });
        }
        if (reqItem.status !== 'pending') {
          return sendJson(res, 400, { error: 'ERR_REDEMPTION_ALREADY_RESOLVED' });
        }

        const action = body.action === 'approve' ? 'approve' : body.action === 'reject' ? 'reject' : null;
        if (!action) {
          return sendJson(res, 400, { error: 'ERR_INVALID_ACTION' });
        }

        const targetUser = db.users.find((u) => u.id === reqItem.userId);
        if (action === 'approve') {
          reqItem.status = 'approved';
          reqItem.resolvedAt = Date.now();
          if (targetUser) {
            targetUser.customBadge = {
              rewardId: reqItem.rewardId,
              icon: reqItem.rewardIcon,
              title: reqItem.profileNote,
              approvedAt: Date.now()
            };
          }
        } else {
          reqItem.status = 'rejected';
          reqItem.resolvedAt = Date.now();
          if (targetUser) {
            targetUser.miaBalance = Math.floor((targetUser.miaBalance || 0) + reqItem.cost);
          }
        }

        saveDatabase(db);
        return sendJson(res, 200, { ok: true, redemption: reqItem });
      }

      if (req.method === 'POST' && pathname === '/api/admin/users/balance') {
        const body = await readJsonBody(req);
        const target = db.users.find((u) => u.id === body.userId);
        if (!target) return sendJson(res, 404, { error: 'ERR_USER_NOT_FOUND' });

        const amount = Math.floor(Number(body.amount) || 0);
        if (body.mode === 'set') {
          const cleanVal = Math.max(0, amount);
          if (cleanVal > target.miaBalance) {
            target.lifetimeEarned = Math.floor((target.lifetimeEarned || 0) + (cleanVal - target.miaBalance));
          }
          target.miaBalance = cleanVal;
        } else {
          // mode === 'delta'
          if (amount > 0) {
            target.miaBalance = Math.floor((target.miaBalance || 0) + amount);
            target.lifetimeEarned = Math.floor((target.lifetimeEarned || 0) + amount);
          } else if (amount < 0) {
            target.miaBalance = Math.max(0, Math.floor((target.miaBalance || 0) + amount));
          }
        }

        saveDatabase(db);
        return sendJson(res, 200, { ok: true, miaBalance: target.miaBalance });
      }

      if (req.method === 'POST' && pathname === '/api/admin/users/role') {
        const body = await readJsonBody(req);
        const target = db.users.find((u) => u.id === body.userId);
        if (!target) return sendJson(res, 404, { error: 'ERR_USER_NOT_FOUND' });
        if (target.username.toLowerCase() === MASTER_ADMIN_USER) {
          return sendJson(res, 400, { error: 'ERR_CANNOT_MODIFY_MASTER' });
        }

        target.role = body.role === 'admin' ? 'admin' : 'player';
        saveDatabase(db);
        return sendJson(res, 200, { ok: true, role: target.role });
      }

      if (req.method === 'POST' && pathname === '/api/admin/users/ban') {
        const body = await readJsonBody(req);
        const target = db.users.find((u) => u.id === body.userId);
        if (!target) return sendJson(res, 404, { error: 'ERR_USER_NOT_FOUND' });
        if (target.username.toLowerCase() === MASTER_ADMIN_USER) {
          return sendJson(res, 400, { error: 'ERR_CANNOT_MODIFY_MASTER' });
        }

        target.banned = Boolean(body.banned);
        saveDatabase(db);
        return sendJson(res, 200, { ok: true, banned: target.banned });
      }

      if (req.method === 'POST' && pathname === '/api/admin/promos/create') {
        const body = await readJsonBody(req);
        const code = String(body.code || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '')
          .slice(0, 24);
        const reward = Math.max(1, Math.floor(Number(body.reward) || 0));
        const maxUses = Math.max(1, Math.floor(Number(body.maxUses) || 1));

        if (code.length < 3) {
          return sendJson(res, 400, { error: 'ERR_INVALID_PROMO_CODE' });
        }
        if (db.promoCodes.some((p) => p.code.toUpperCase() === code)) {
          return sendJson(res, 409, { error: 'ERR_PROMO_EXISTS' });
        }

        db.promoCodes.unshift({
          code,
          reward,
          maxUses,
          usedBy: [],
          createdAt: Date.now()
        });
        saveDatabase(db);
        return sendJson(res, 201, { ok: true });
      }

      if (req.method === 'POST' && pathname === '/api/admin/promos/delete') {
        const body = await readJsonBody(req);
        const code = String(body.code || '').trim().toUpperCase();
        db.promoCodes = db.promoCodes.filter((p) => p.code.toUpperCase() !== code);
        saveDatabase(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: 'API route not found' });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Server error' });
  }
}

/* ============================================================================
   NETWORK / WI-FI LAN IP DETECTION & HTTP SERVER
   ============================================================================ */
function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!Array.isArray(addrs)) continue;

    for (const net of addrs) {
      const isIPv4 = net.family === 'IPv4' || net.family === 4;
      if (!isIPv4 || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue;

      const lowerName = name.toLowerCase();
      const lowerMac = (net.mac || '').toLowerCase();

      const isVirtual =
        /virtual|vbox|vmware|vethernet|wsl|hyper-v|docker|loopback|tailscale|zerotier|hamachi|vpn/i.test(lowerName) ||
        lowerMac.startsWith('0a:00:27') ||
        lowerMac.startsWith('00:05:69') ||
        lowerMac.startsWith('00:0c:29') ||
        lowerMac.startsWith('00:50:56') ||
        net.address === '192.168.56.1';

      const isWifi = /wi-?fi|wlan|wireless|airport/i.test(lowerName);
      const isPrivate192 = net.address.startsWith('192.168.');

      let priority = 10;
      if (isWifi) priority += 50;
      if (isPrivate192) priority += 15;
      if (isVirtual) priority -= 100;

      candidates.push({ name, address: net.address, isWifi, isVirtual, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  if (pathname.startsWith('/api/')) {
    handleApiRequest(req, res, pathname);
    return;
  }

  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(ROOT, relPath));

  if (!filePath.startsWith(ROOT) || filePath.startsWith(DATA_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[ERROR] Port ${PORT} is already in use. Try: PORT=3001 node server.js\n`);
  } else {
    console.error('\n[ERROR] Server error:', err.message);
  }
  process.exit(1);
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    const lanList = getLanAddresses();
    const primaryLan = lanList.find((item) => !item.isVirtual) || lanList[0] || null;

    console.log('\n======================================================');
    console.log('  🪙  MIA COIN — Multi-User Full-Stack Server Live!');
    console.log('======================================================');
    console.log(`  ➜  Local:   http://localhost:${PORT}`);
    if (primaryLan) {
      console.log(`  ➜  Network: http://${primaryLan.address}:${PORT}  (${primaryLan.name})`);
    } else {
      console.log('  ➜  Network: No active Wi-Fi / LAN IPv4 detected');
    }
    console.log('======================================================\n');
  });
}

module.exports = { server, getLanAddresses, db };
