const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch (err) {
  console.error('Trade Buddy requires Node.js >= 22.5.0 for built-in node:sqlite support. Current version: ' + process.version);
  process.exit(1);
}

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'trade_buddy.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    student_id TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    trust_points INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT 'student',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL,
    listing_type TEXT NOT NULL,
    price TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    image_data TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    available_quantity INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    reserved_by INTEGER,
    reserved_at TEXT,
    completed_at TEXT,
    completion_type TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (reserved_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS activity_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    link TEXT,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL,
    listing_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, listing_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS deal_agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL,
    buyer_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price_at_deal TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    accepted_at TEXT,
    completed_at TEXT,
    cancelled_at TEXT,
    completion_type TEXT,
    FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
    FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS listing_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER NOT NULL,
    deal_id INTEGER NOT NULL,
    rater_id INTEGER NOT NULL,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (deal_id, rater_id),
    FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
    FOREIGN KEY (deal_id) REFERENCES deal_agreements(id) ON DELETE CASCADE,
    FOREIGN KEY (rater_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    listing_id INTEGER,
    reported_user_id INTEGER,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TEXT,
    resolved_by INTEGER,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE,
    FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
  );
`);

function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(row => row.name === column);
}
function addColumn(table, column, definition) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

// Safe migrations from the previous v2 project.
addColumn('users', 'role', "TEXT NOT NULL DEFAULT 'student'");
addColumn('users', 'account_status', "TEXT NOT NULL DEFAULT 'active'");
addColumn('users', 'warning_count', "INTEGER NOT NULL DEFAULT 0");
addColumn('users', 'suspended_until', "TEXT");
addColumn('users', 'ban_reason', "TEXT NOT NULL DEFAULT ''");
addColumn('listings', 'rental_period', "TEXT NOT NULL DEFAULT ''");
addColumn('listings', 'security_deposit', "TEXT NOT NULL DEFAULT ''");
addColumn('listings', 'quantity', 'INTEGER NOT NULL DEFAULT 1');
addColumn('listings', 'available_quantity', 'INTEGER NOT NULL DEFAULT 1');
addColumn('listings', 'image_data', 'TEXT');
addColumn('listings', 'reserved_by', 'INTEGER');
addColumn('listings', 'reserved_at', 'TEXT');
addColumn('listings', 'completed_at', 'TEXT');
addColumn('listings', 'completion_type', 'TEXT');
addColumn('deal_agreements', 'quantity', 'INTEGER NOT NULL DEFAULT 1');
addColumn('deal_agreements', 'price_at_deal', "TEXT NOT NULL DEFAULT ''");

// Old v2 databases had one deal per product. v3 allows multiple units, with one active deal per buyer/product.
db.exec(`
  UPDATE listings SET quantity = CASE WHEN quantity IS NULL OR quantity < 1 THEN 1 ELSE quantity END;
  UPDATE listings SET available_quantity = CASE
    WHEN available_quantity IS NULL OR available_quantity < 0 THEN quantity
    ELSE available_quantity
  END;
  UPDATE listings SET available_quantity = MAX(0, quantity - COALESCE((SELECT SUM(quantity) FROM deal_agreements d WHERE d.listing_id=listings.id AND d.status IN ('pending','accepted')),0))
    WHERE status IN ('active','reserved');
  UPDATE deal_agreements SET quantity = CASE WHEN quantity IS NULL OR quantity < 1 THEN 1 ELSE quantity END;
  UPDATE deal_agreements SET price_at_deal = COALESCE(NULLIF(price_at_deal,''), (SELECT price FROM listings WHERE listings.id = deal_agreements.listing_id));
  DROP INDEX IF EXISTS idx_one_active_deal_per_listing;
  DROP INDEX IF EXISTS idx_deals_listing;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_deal_per_listing_buyer
    ON deal_agreements(listing_id, buyer_id) WHERE status IN ('pending','accepted');
  CREATE INDEX IF NOT EXISTS idx_deals_listing_status ON deal_agreements(listing_id, status);
  CREATE INDEX IF NOT EXISTS idx_deals_buyer_status ON deal_agreements(buyer_id, status);
  CREATE INDEX IF NOT EXISTS idx_deals_seller_status ON deal_agreements(seller_id, status);
  CREATE INDEX IF NOT EXISTS idx_messages_receiver_read ON messages(receiver_id, read_at);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at);
  CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
  CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);
  CREATE INDEX IF NOT EXISTS idx_listing_ratings_listing ON listing_ratings(listing_id);
  CREATE INDEX IF NOT EXISTS idx_activity_user_created ON activity_history(user_id, created_at);
`);

function ensureSeed() {
  const count = Number(db.prepare('SELECT COUNT(*) AS count FROM listings').get().count || 0);
  if (count) return;
  const seed = db.prepare(`
    INSERT INTO listings (user_id, item_name, category, listing_type, price, location, description, quantity, available_quantity)
    VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const sample = [
    ['Scientific Calculator', 'Electronics', 'Sell', '₹450', 'Main Block', 'Good condition scientific calculator.', 1],
    ['DBMS Textbook', 'Books', 'Sell', '₹300', 'Library', 'Used DBMS textbook, clean pages.', 2],
    ['Campus Backpack', 'Campus Items', 'Trade', 'Trade preferred', 'Main Block', 'Looking for a similar-value student item.', 6]
  ];
  for (const item of sample) seed.run(...item, item[6]);
}
ensureSeed();

const authAttempts = new Map();
function checkAuthRateLimit(req, res) {
  const ip = req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 25;
  const list = (authAttempts.get(ip) || []).filter(t => now - t < windowMs);
  if (list.length >= maxAttempts) {
    res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Too many attempts. Please wait a few minutes and try again.' }));
    return false;
  }
  list.push(now);
  authAttempts.set(ip, list);
  return true;
}

function corsHeaders(req) {
  const origin = req.headers.origin || '';
  const isLocalOrigin = /^(https?:\/\/localhost(?::\d+)?|https?:\/\/127\.0\.0\.1(?::\d+)?)$/.test(origin);
  return isLocalOrigin ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  } : {};
}
function json(res, status, data, headers = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
  res.end(body);
}
function parseCookies(req) {
  const raw = req.headers.cookie || '';
  return raw.split(';').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return acc;
    acc[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    return acc;
  }, {});
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function createPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
function verifyPassword(password, salt, expectedHash) {
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(actual, expected);
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
  const expiresAt = expires.toISOString().slice(0, 19).replace('T',' ');
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(hashToken(token),userId,expiresAt);
  return {token,expires};
}
function checkSuspensionExpired(user) {
  if (user && user.account_status === 'suspended' && user.suspended_until) {
    const until = dateFromDb(user.suspended_until);
    if (!Number.isNaN(until.getTime()) && until.getTime() <= Date.now()) {
      db.prepare("UPDATE users SET account_status='active', suspended_until=NULL WHERE id=?").run(user.id);
      user.account_status = 'active';
      user.suspended_until = null;
    }
  }
  return user;
}
function currentUser(req) {
  const token = parseCookies(req).tb_session;
  if (!token) return null;
  const user = db.prepare(`SELECT u.id,u.full_name,u.student_id,u.email,u.role,u.account_status,u.warning_count,u.suspended_until,u.ban_reason,u.created_at
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>CURRENT_TIMESTAMP`).get(hashToken(token)) || null;
  if (!user) return null;
  checkSuspensionExpired(user);
  if (user.account_status === 'banned' || user.account_status === 'suspended') {
    db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));
    return null;
  }
  return user;
}
function requireUser(req,res) { const user=currentUser(req); if(!user){json(res,401,{error:'Login required.'});return null;} return user; }
function requireAdmin(req,res) { const user=requireUser(req,res); if(!user)return null; if(user.role!=='admin'){json(res,403,{error:'Admin access required.'});return null;} return user; }
async function body(req,maxBytes=8*1024*1024) {
  const len=Number(req.headers['content-length']||0); if(len>maxBytes)throw new Error('REQUEST_TOO_LARGE');
  const chunks=[]; let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw new Error('REQUEST_TOO_LARGE');chunks.push(chunk);}
  const raw=Buffer.concat(chunks).toString('utf8'); if(!raw)return {};
  try{return JSON.parse(raw);}catch{return null;}
}
function cleanText(value,max=500){return String(value??'').trim().slice(0,max);}
function formatPrice(value){const clean=cleanText(value,80);if(!clean||/^₹/.test(clean))return clean;return /^\d+(?:\.\d{1,2})?$/.test(clean)?`₹${clean}`:clean;}
function numericPrice(value){const clean=String(value||'').replace(/₹/g,'').replace(/,/g,'').trim();return /^\d+(?:\.\d+)?$/.test(clean)?Number(clean):null;}
function normalizeKey(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(err){try{db.exec('ROLLBACK');}catch{}throw err;}}
function activity(userId,action,details=''){db.prepare('INSERT INTO activity_history(user_id,action,details) VALUES(?,?,?)').run(userId,action,details);}
function notify(userId,type,title,bodyText,link=''){db.prepare('INSERT INTO notifications(user_id,type,title,body,link) VALUES(?,?,?,?,?)').run(userId,type,title,bodyText,link);}
function imageIsValid(data){if(data===null||data===undefined||data==='')return true;if(typeof data!=='string'||data.length>3200000)return false;return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(data);}
function listingRating(listingId){return db.prepare(`SELECT COALESCE(ROUND(AVG(rating),1),0) AS rating,COUNT(*) AS rating_count FROM listing_ratings WHERE listing_id=?`).get(listingId);}
function getActiveDeals(listingId){return db.prepare(`SELECT d.*,b.full_name AS buyer_name,b.student_id AS buyer_student_id,s.full_name AS seller_name
  FROM deal_agreements d JOIN users b ON b.id=d.buyer_id JOIN users s ON s.id=d.seller_id
  WHERE d.listing_id=? AND d.status IN ('pending','accepted') ORDER BY d.id DESC`).all(listingId);}
function getPartyDeal(listingId,buyerId,sellerId){return db.prepare(`SELECT d.*,b.full_name AS buyer_name,b.student_id AS buyer_student_id,s.full_name AS seller_name
  FROM deal_agreements d JOIN users b ON b.id=d.buyer_id JOIN users s ON s.id=d.seller_id
  WHERE d.listing_id=? AND d.buyer_id=? AND d.seller_id=? AND d.status IN ('pending','accepted') ORDER BY d.id DESC LIMIT 1`).get(listingId,buyerId,sellerId)||null;}
function activeDealUnits(listingId){const row=db.prepare("SELECT COALESCE(SUM(quantity),0) AS units FROM deal_agreements WHERE listing_id=? AND status IN ('pending','accepted')").get(listingId);return Number(row.units||0);}
function syncListingStatus(listingId){
  const listing=db.prepare('SELECT status,available_quantity FROM listings WHERE id=?').get(listingId); if(!listing||['removed','completed'].includes(listing.status))return;
  const next=Number(listing.available_quantity)>0?'active':'reserved';
  db.prepare('UPDATE listings SET status=? WHERE id=?').run(next,listingId);
}
function safeDealPrice(value){return numericPrice(value)===null?null:numericPrice(value);}
function toDealAmount(price,quantity){const n=safeDealPrice(price);return n===null?null:n*Number(quantity||1);}
function dateFromDb(value){const raw=String(value||'');return new Date(raw.includes('T')?raw+'Z':raw.replace(' ','T')+'Z');}
function dateKeyUTC(d){return d.toISOString().slice(0,10);}
function monthKeyUTC(d){return d.toISOString().slice(0,7);}

async function api(req,res,pathname,searchParams,cors={}){
  const respond=(status,data,headers={})=>json(res,status,data,{...cors,...headers});

  if(req.method==='GET'&&pathname==='/api/me'){const user=currentUser(req);const warnings=user?db.prepare("SELECT id,title,body,created_at,read_at FROM notifications WHERE user_id=? AND type='warning' ORDER BY created_at DESC,id DESC LIMIT 5").all(user.id):[];return respond(200,{authenticated:Boolean(user),user,warnings});}

  if(req.method==='POST'&&pathname==='/api/register'){
    if(!checkAuthRateLimit(req,res))return;
    const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});
    const fullName=cleanText(data.fullName,100),studentId=cleanText(data.studentId,50),email=cleanText(data.email,150).toLowerCase(),password=String(data.password||'');
    if(!fullName||!studentId||!email||password.length<6)return respond(400,{error:'Enter name, student ID, email and a password of at least 6 characters.'});
    if(!/^\S+@\S+\.\S+$/.test(email))return respond(400,{error:'Enter a valid email address.'});
    try{const {salt,hash}=createPassword(password);const result=db.prepare('INSERT INTO users(full_name,student_id,email,password_hash,password_salt) VALUES(?,?,?,?,?)').run(fullName,studentId,email,hash,salt);const userId=Number(result.lastInsertRowid);activity(userId,'Account created','Student account registered.');const session=createSession(userId);return respond(201,{message:'Account created.',user:db.prepare('SELECT id,full_name,student_id,email,role,account_status,warning_count,suspended_until,ban_reason,created_at FROM users WHERE id=?').get(userId)},{'Set-Cookie':`tb_session=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`});}
    catch(err){if(String(err.message).includes('UNIQUE'))return respond(409,{error:'An account with that student ID or email already exists.'});console.error(err);return respond(500,{error:'Could not create the account.'});}
  }

  if(req.method==='POST'&&pathname==='/api/login'){
    if(!checkAuthRateLimit(req,res))return;
    const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const email=cleanText(data.email,150).toLowerCase(),password=String(data.password||'');const user=db.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE').get(email);
    if(!user||!verifyPassword(password,user.password_salt,user.password_hash))return respond(401,{error:'Incorrect email or password.'});
    checkSuspensionExpired(user);
    if(user.account_status==='banned')return respond(403,{error:`Your account has been banned by Trade Buddy administration.${user.ban_reason?' Reason: '+user.ban_reason:''}`});
    if(user.account_status==='suspended')return respond(403,{error:`Your account is suspended until ${user.suspended_until||'further notice'}.${user.ban_reason?' Reason: '+user.ban_reason:''}`});
    const session=createSession(user.id);activity(user.id,'Login','Student logged in.');return respond(200,{message:'Logged in.',user:{id:user.id,full_name:user.full_name,student_id:user.student_id,email:user.email,role:user.role,account_status:user.account_status||'active',warning_count:Number(user.warning_count||0),created_at:user.created_at}},{'Set-Cookie':`tb_session=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`});
  }
  if(req.method==='POST'&&pathname==='/api/logout'){const token=parseCookies(req).tb_session;if(token)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));return respond(200,{message:'Logged out.'},{'Set-Cookie':'tb_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'});}

  if(req.method==='PATCH'&&pathname==='/api/me'){
    const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const fullName=cleanText(data.fullName,100),studentId=cleanText(data.studentId,50),email=cleanText(data.email,150).toLowerCase();
    if(!fullName||!studentId||!email)return respond(400,{error:'Name, student ID and email are required.'});if(!/^\S+@\S+\.\S+$/.test(email))return respond(400,{error:'Enter a valid email address.'});
    try{db.prepare('UPDATE users SET full_name=?,student_id=?,email=? WHERE id=?').run(fullName,studentId,email,user.id);activity(user.id,'Profile updated','Account profile information updated.');return respond(200,{message:'Profile updated.'});}
    catch(err){if(String(err.message).includes('UNIQUE'))return respond(409,{error:'That student ID or email is already used by another account.'});return respond(500,{error:'Could not update the profile.'});}
  }
  if(req.method==='POST'&&pathname==='/api/change-password'){
    const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const currentPassword=String(data.currentPassword||''),newPassword=String(data.newPassword||'');const row=db.prepare('SELECT password_hash,password_salt FROM users WHERE id=?').get(user.id);
    if(!verifyPassword(currentPassword,row.password_salt,row.password_hash))return respond(400,{error:'Current password is incorrect.'});if(newPassword.length<6)return respond(400,{error:'New password must be at least 6 characters.'});const {salt,hash}=createPassword(newPassword);db.prepare('UPDATE users SET password_hash=?,password_salt=? WHERE id=?').run(hash,salt,user.id);activity(user.id,'Password changed','Student password changed.');return respond(200,{message:'Password changed successfully.'});
  }

  const publicUserMatch=pathname.match(/^\/api\/users\/(\d+)$/);
  if(req.method==='GET'&&publicUserMatch){
    const viewer=currentUser(req);
    const targetId=Number(publicUserMatch[1]);
    const target=db.prepare('SELECT id,full_name,student_id,email,role,account_status,warning_count,suspended_until,ban_reason,created_at FROM users WHERE id=?').get(targetId);
    if(!target)return respond(404,{error:'Student profile not found.'});
    const isAdminViewer=Boolean(viewer&&viewer.role==='admin');
    const isSelf=Boolean(viewer&&viewer.id===targetId);
    const publicUser={
      id:target.id,
      full_name:target.full_name,
      student_id:target.student_id,
      role:target.role,
      created_at:target.created_at,
      ...(isAdminViewer||isSelf?{email:target.email,account_status:target.account_status||'active',warning_count:Number(target.warning_count||0),suspended_until:target.suspended_until,ban_reason:target.ban_reason||''}:{})
    };
    const activeListings=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,l.created_at,l.user_id AS seller_id,COALESCE(u.full_name,'Trade Buddy') AS seller_name
      FROM listings l LEFT JOIN users u ON u.id=l.user_id WHERE l.user_id=? AND l.status IN ('active','reserved') ORDER BY l.created_at DESC,l.id DESC`).all(targetId);
    return respond(200,{user:publicUser,listings:activeListings,isAdminViewer,isSelf});
  }

  if(req.method==='GET'&&pathname==='/api/listings'){
    const user=currentUser(req);const view=cleanText(searchParams.get('view')||'browse',20);const search=`%${cleanText(searchParams.get('search')||'',100).toLowerCase()}%`,category=cleanText(searchParams.get('category')||'',50),listingType=cleanText(searchParams.get('listingType')||'',30),location=`%${cleanText(searchParams.get('location')||'',100).toLowerCase()}%`;const minPrice=Number(searchParams.get('minPrice')||0),maxPrice=Number(searchParams.get('maxPrice')||0);
    let sql=`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,l.created_at,l.user_id AS seller_id,COALESCE(u.full_name,'Trade Buddy') AS seller_name,u.student_id AS seller_student_id,
      COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,
      COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count,
      (SELECT COUNT(*) FROM deal_agreements d WHERE d.listing_id=l.id AND d.status IN ('pending','accepted')) AS active_deal_count,
      (SELECT COALESCE(SUM(quantity),0) FROM deal_agreements d WHERE d.listing_id=l.id AND d.status IN ('pending','accepted')) AS reserved_units
      FROM listings l LEFT JOIN users u ON u.id=l.user_id WHERE l.status IN ('active','reserved')
      AND (LOWER(l.item_name) LIKE ? OR LOWER(l.category) LIKE ? OR LOWER(l.description) LIKE ?)
      AND (?='' OR l.category=?) AND (?='' OR l.listing_type=?) AND (?='' OR LOWER(l.location) LIKE ?)`;
    const params=[search,search,search,category,category,listingType,listingType,location==='%%'?'':location,location==='%%'?'%':location];
    if(minPrice>0){sql+=` AND REPLACE(REPLACE(l.price,'₹',''),',','') GLOB '[0-9]*' AND CAST(REPLACE(REPLACE(l.price,'₹',''),',','') AS REAL)>=?`;params.push(minPrice);}if(maxPrice>0){sql+=` AND REPLACE(REPLACE(l.price,'₹',''),',','') GLOB '[0-9]*' AND CAST(REPLACE(REPLACE(l.price,'₹',''),',','') AS REAL)<=?`;params.push(maxPrice);}sql+=' ORDER BY l.created_at DESC,l.id DESC';
    let rows=db.prepare(sql).all(...params);
    if(view==='browse'){
      const groups=new Map();
      for(const row of rows){const key=`${normalizeKey(row.item_name)}|${normalizeKey(row.category)}`;const current=groups.get(key);const a=numericPrice(row.price),b=current&&numericPrice(current.price);if(!current||(a!==null&&(b===null||a<b))||(a===b&&row.id>current.id))groups.set(key,row);}rows=[...groups.values()].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
    }
    rows=rows.map(row=>{const hasActive=Boolean(user&&db.prepare("SELECT id FROM deal_agreements WHERE listing_id=? AND buyer_id=? AND status IN ('pending','accepted') LIMIT 1").get(row.id,user.id));return {...row,is_seller:Boolean(user&&row.seller_id===user.id),has_active_deal_for_user:hasActive,can_contact:Boolean(user&&row.seller_id&&row.seller_id!==user.id&&(Number(row.available_quantity)>0||hasActive))};});
    return respond(200,{listings:rows});
  }

  const listingMatch=pathname.match(/^\/api\/listings\/(\d+)$/);
  if(req.method==='GET'&&listingMatch){
    const listingId=Number(listingMatch[1]),user=currentUser(req);const listing=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,l.created_at,l.user_id AS seller_id,COALESCE(u.full_name,'Trade Buddy') AS seller_name,u.student_id AS seller_student_id,
      COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count
      FROM listings l LEFT JOIN users u ON u.id=l.user_id WHERE l.id=?`).get(listingId);
    if(!listing)return respond(404,{error:'Listing not found.'});
    const deals=getActiveDeals(listingId);const isSeller=Boolean(user&&user.id===listing.seller_id);const buyerDeal=user&&!isSeller?db.prepare("SELECT * FROM deal_agreements WHERE listing_id=? AND buyer_id=? AND status IN ('pending','accepted') ORDER BY id DESC LIMIT 1").get(listingId,user.id)||null:null;
    const conversationRow=user&&!isSeller?db.prepare('SELECT id FROM messages WHERE listing_id=? AND ((sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?)) LIMIT 1').get(listingId,user.id,listing.seller_id,listing.seller_id,user.id):null;
    const sellerDealCount=isSeller?deals.length:0;const canContact=Boolean(user&&listing.seller_id&&user.id!==listing.seller_id&&(Number(listing.available_quantity)>0||buyerDeal));
    return respond(200,{listing,deals,currentUserId:user?.id||null,isSeller,canContact,buyerDeal,existingConversation:Boolean(conversationRow),sellerDealCount,conversationUrl:buyerDeal?`messages.html?listingId=${listingId}&userId=${listing.seller_id}`:(conversationRow&&user?`messages.html?listingId=${listingId}&userId=${listing.seller_id}`:'')});
  }

  if(req.method==='PATCH'&&listingMatch){
    const user=requireUser(req,res);if(!user)return;const listingId=Number(listingMatch[1]);const listing=db.prepare('SELECT * FROM listings WHERE id=?').get(listingId);if(!listing)return respond(404,{error:'Listing not found.'});if(listing.user_id!==user.id)return respond(403,{error:'Only the student who created this listing can edit it.'});if(['completed','removed'].includes(listing.status))return respond(400,{error:'Completed or removed listings cannot be edited.'});
    const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const itemName=cleanText(data.itemName,100),category=cleanText(data.category,50),listingType=cleanText(data.listingType,30),price=formatPrice(data.price),location=cleanText(data.location,100),description=cleanText(data.description,700),imageData=data.imageData===undefined?listing.image_data:data.imageData;const quantity=Math.max(1,Math.floor(Number(data.quantity||listing.quantity)));const rentalPeriod=listingType==='Rent'?cleanText(data.rentalPeriod||listing.rental_period||'Per Week',40):'';const securityDeposit=listingType==='Rent'?formatPrice(data.securityDeposit===undefined?listing.security_deposit:data.securityDeposit):'';
    if(!itemName||!category||!listingType||!price||!location||!description||!Number.isFinite(quantity))return respond(400,{error:'Please fill every listing field correctly.'});if(!imageIsValid(imageData))return respond(400,{error:'Product image is invalid or too large. Use PNG, JPG, WEBP or GIF under about 2.5 MB.'});
    try{
      transaction(()=>{
        const fresh=db.prepare('SELECT quantity,available_quantity,status FROM listings WHERE id=?').get(listingId);
        if(!fresh||['completed','removed'].includes(fresh.status))throw new Error('UNAVAILABLE');
        const reservedUnits=Number(fresh.quantity)-Number(fresh.available_quantity);
        if(quantity<reservedUnits)throw new Error(`RESERVED:${reservedUnits}`);
        const newAvailable=quantity-reservedUnits;
        db.prepare('UPDATE listings SET item_name=?,category=?,listing_type=?,price=?,location=?,description=?,image_data=?,quantity=?,available_quantity=?,rental_period=?,security_deposit=? WHERE id=?').run(itemName,category,listingType,price,location,description,imageData||null,quantity,newAvailable,rentalPeriod,securityDeposit,listingId);
        syncListingStatus(listingId);
      });
    }catch(err){
      if(err.message==='UNAVAILABLE')return respond(400,{error:'Completed or removed listings cannot be edited.'});
      if(String(err.message).startsWith('RESERVED:'))return respond(400,{error:`Quantity cannot be lower than ${err.message.split(':')[1]}, because those units are already reserved.`});
      throw err;
    }
    activity(user.id,'Listing updated',`Updated ${itemName}.`);return respond(200,{message:'Listing updated.'});
  }

  if(req.method==='DELETE'&&listingMatch){
    const user=requireUser(req,res);if(!user)return;const listingId=Number(listingMatch[1]);const listing=db.prepare('SELECT id,item_name,user_id,status FROM listings WHERE id=?').get(listingId);if(!listing)return respond(404,{error:'Listing not found.'});if(listing.user_id!==user.id)return respond(403,{error:'Only the student who created this listing can remove it.'});if(listing.status==='completed')return respond(400,{error:'A completed transaction cannot be removed from history.'});if(listing.status==='removed')return respond(400,{error:'This listing has already been removed.'});
    transaction(()=>{const deals=getActiveDeals(listingId);for(const deal of deals){db.prepare("UPDATE deal_agreements SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE id=?").run(deal.id);notify(deal.buyer_id,'deal-cancelled','Product removed',`${listing.item_name} was removed by the seller. This deal is cancelled.`,`contact.html?id=${listingId}`);}db.prepare("UPDATE listings SET status='removed',reserved_by=NULL,reserved_at=NULL WHERE id=?").run(listingId);});activity(user.id,'Listing removed',`Removed ${listing.item_name}.`);return respond(200,{message:'Listing removed.'});
  }

  if(req.method==='POST'&&pathname==='/api/listings'){
    const user=requireUser(req,res);if(!user)return;if(user.role==='admin')return respond(403,{error:'Admin accounts are for moderation only and cannot create student listings.'});const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const itemName=cleanText(data.itemName,100),category=cleanText(data.category,50),listingType=cleanText(data.listingType,30),price=formatPrice(data.price),location=cleanText(data.location,100),description=cleanText(data.description,700),imageData=data.imageData||null,quantity=Math.max(1,Math.floor(Number(data.quantity||1)));
    const rentalPeriod=listingType==='Rent'?cleanText(data.rentalPeriod||'Per Week',40):'';
    const securityDeposit=listingType==='Rent'?formatPrice(data.securityDeposit||''):'';
    if(!itemName||!category||!listingType||!price||!location||!description||!Number.isFinite(quantity))return respond(400,{error:'Please fill every listing field correctly.'});if(!imageIsValid(imageData))return respond(400,{error:'Product image is invalid or too large. Use PNG, JPG, WEBP or GIF under about 2.5 MB.'});
    const result=db.prepare('INSERT INTO listings(user_id,item_name,category,listing_type,price,location,description,image_data,quantity,available_quantity,rental_period,security_deposit) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(user.id,itemName,category,listingType,price,location,description,imageData,quantity,quantity,rentalPeriod,securityDeposit);activity(user.id,'Listing created',`Posted ${itemName} (${quantity} unit${quantity===1?'':'s'}).`);return respond(201,{message:'Listing created.',id:Number(result.lastInsertRowid)});
  }

  const completeMatch=pathname.match(/^\/api\/listings\/(\d+)\/complete$/);
  if(req.method==='POST'&&completeMatch){
    const user=requireUser(req,res);if(!user)return;const listingId=Number(completeMatch[1]);const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const completionType=cleanText(data.completionType,20);if(!['sold','traded','rented'].includes(completionType))return respond(400,{error:'Choose Sold, Traded or Rented.'});
    try{
      const result=transaction(()=>{
        const listing=db.prepare('SELECT * FROM listings WHERE id=?').get(listingId);
        if(!listing)throw new Error('NOT_FOUND');
        if(listing.user_id!==user.id)throw new Error('FORBIDDEN');
        if(['removed','completed'].includes(listing.status))throw new Error('ALREADY_DONE');
        const avail=Number(listing.available_quantity||0);
        if(avail<=0)throw new Error('NO_AVAILABLE');
        const rawQty=data.quantity===undefined||data.quantity===null||data.quantity===''?avail:Number(data.quantity);
        const qty=Math.floor(rawQty);
        if(!Number.isFinite(qty)||qty<1||qty>avail)throw new Error(`BAD_QTY:${avail}`);
        const remaining=avail-qty;
        const activeCount=Number(db.prepare("SELECT COUNT(*) AS count FROM deal_agreements WHERE listing_id=? AND status IN ('pending','accepted')").get(listingId).count||0);
        const nextStatus=remaining>0?'active':(activeCount>0?'reserved':'completed');
        db.prepare("UPDATE listings SET available_quantity=?,status=?,completed_at=CASE WHEN ?='completed' THEN CURRENT_TIMESTAMP ELSE completed_at END,completion_type=? WHERE id=?").run(remaining,nextStatus,nextStatus,completionType,listingId);
        activity(user.id,`Marked ${completionType}`,`${qty} unit${qty===1?'':'s'} of ${listing.item_name} marked ${completionType} (${remaining} remaining).`);
        return {itemName:listing.item_name,qty,remaining,nextStatus};
      });
      return respond(200,{message:`Marked ${result.qty} unit${result.qty===1?'':'s'} as ${completionType}. ${result.remaining>0?result.remaining+' unit(s) still available.':'Listing is now completed.'}`,remaining:result.remaining,status:result.nextStatus});
    }catch(err){
      if(err.message==='NOT_FOUND')return respond(404,{error:'Listing not found.'});
      if(err.message==='FORBIDDEN')return respond(403,{error:'Only the seller can complete this listing.'});
      if(err.message==='ALREADY_DONE')return respond(400,{error:'This listing is already completed or removed.'});
      if(err.message==='NO_AVAILABLE')return respond(409,{error:'All remaining units are currently reserved in active deals. Use the deal conversation to complete them.'});
      if(String(err.message).startsWith('BAD_QTY:'))return respond(400,{error:`Enter a quantity between 1 and ${err.message.split(':')[1]}.`});
      throw err;
    }
  }

  if(req.method==='POST'&&pathname==='/api/messages'){
    const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const listingId=Number(data.listingId),message=cleanText(data.message,1000);if(!Number.isInteger(listingId)||listingId<=0||!message)return respond(400,{error:'Select a listing and enter a message.'});const listing=db.prepare('SELECT id,item_name,user_id AS seller_id,status,available_quantity FROM listings WHERE id=?').get(listingId);if(!listing||!listing.seller_id)return respond(404,{error:'This listing is not available for contact.'});if(listing.seller_id===user.id)return respond(400,{error:'You cannot message yourself about your own listing.'});const buyerDeal=db.prepare("SELECT id FROM deal_agreements WHERE listing_id=? AND buyer_id=? AND status IN ('pending','accepted') LIMIT 1").get(listingId,user.id);if(Number(listing.available_quantity)<=0&&!buyerDeal)return respond(409,{error:'This product is fully reserved. It is not accepting new buyers or bids.'});
    db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(listingId,user.id,listing.seller_id,message);notify(listing.seller_id,'message','New seller contact',`${user.full_name} messaged you about ${listing.item_name}.`,`messages.html?listingId=${listingId}&userId=${user.id}`);activity(user.id,'Message sent',`Message sent about ${listing.item_name}.`);activity(listing.seller_id,'New message',`${user.full_name} contacted you about ${listing.item_name}.`);return respond(201,{message:'Your message has been sent to the seller.'});
  }

  if(req.method==='POST'&&pathname==='/api/messages/reply'){
    const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const listingId=Number(data.listingId),receiverId=Number(data.receiverId),message=cleanText(data.message,1000);if(!Number.isInteger(listingId)||!Number.isInteger(receiverId)||receiverId<=0||!message)return respond(400,{error:'Enter a reply message.'});if(receiverId===user.id)return respond(400,{error:'You cannot reply to yourself.'});const listing=db.prepare('SELECT id,item_name,user_id AS seller_id,status FROM listings WHERE id=?').get(listingId);if(!listing)return respond(404,{error:'Product not found.'});const relationship=db.prepare(`SELECT 1 FROM messages WHERE listing_id=? AND ((sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?)) LIMIT 1`).get(listingId,user.id,receiverId,receiverId,user.id);const deal=listing.seller_id?getPartyDeal(listingId,user.id===listing.seller_id?receiverId:user.id,listing.seller_id):null; if(!relationship&&!deal)return respond(403,{error:'You can only reply inside an existing conversation about this product.'});
    db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(listingId,user.id,receiverId,message);notify(receiverId,'message','New message',`${user.full_name} replied about ${listing.item_name}.`,`messages.html?listingId=${listingId}&userId=${user.id}`);activity(user.id,'Message reply sent',`Replied about ${listing.item_name}.`);return respond(201,{message:'Reply sent.'});
  }

  const conversationMatch=pathname.match(/^\/api\/messages\/conversation\/(\d+)\/(\d+)$/);
  if(req.method==='GET'&&conversationMatch){
    const user=requireUser(req,res);if(!user)return;const listingId=Number(conversationMatch[1]),otherUserId=Number(conversationMatch[2]);if(otherUserId===user.id)return respond(400,{error:'Invalid conversation.'});const listing=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.status,l.user_id AS seller_id,u.full_name AS seller_name,u.student_id AS seller_student_id,COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count FROM listings l LEFT JOIN users u ON u.id=l.user_id WHERE l.id=?`).get(listingId);if(!listing)return respond(404,{error:'Product not found.'});const otherUser=db.prepare('SELECT id,full_name,student_id FROM users WHERE id=?').get(otherUserId);if(!otherUser)return respond(404,{error:'Student account not found.'});
    const sellerId=listing.seller_id;const buyerId=user.id===sellerId?otherUserId:user.id;const deal=(sellerId&&buyerId&&buyerId!==sellerId)?db.prepare('SELECT d.*,b.full_name AS buyer_name,b.student_id AS buyer_student_id FROM deal_agreements d JOIN users b ON b.id=d.buyer_id WHERE d.listing_id=? AND d.buyer_id=? AND d.seller_id=? AND d.status IN (\'pending\',\'accepted\') ORDER BY d.id DESC LIMIT 1').get(listingId,buyerId,sellerId)||null:null;
    const messages=db.prepare(`SELECT id,listing_id,sender_id,receiver_id,message,read_at,created_at FROM messages WHERE listing_id=? AND ((sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?)) ORDER BY created_at ASC,id ASC`).all(listingId,user.id,otherUserId,otherUserId,user.id);
    if(!messages.length&&!deal)return respond(404,{error:'Conversation not found.'});db.prepare('UPDATE messages SET read_at=CURRENT_TIMESTAMP WHERE listing_id=? AND sender_id=? AND receiver_id=? AND read_at IS NULL').run(listingId,otherUserId,user.id);
    const isSeller=user.id===sellerId;const canRequestDeal=!isSeller&&Number(listing.available_quantity)>0&&!deal;const canAcceptDeal=isSeller&&deal?.status==='pending';const canDeclineDeal=isSeller&&deal?.status==='pending';const canCancelDeal=!isSeller&&deal?.status==='pending';const canReleaseDeal=isSeller&&deal?.status==='accepted';const canCompleteDeal=isSeller&&deal?.status==='accepted';
    const latestCompletedDeal=db.prepare("SELECT d.* FROM deal_agreements d WHERE d.listing_id=? AND d.buyer_id=? AND d.seller_id=? AND d.status='completed' ORDER BY d.completed_at DESC,d.id DESC LIMIT 1").get(listingId,buyerId,sellerId)||null;
    const myRating=latestCompletedDeal&&user.id===buyerId?db.prepare('SELECT id,rating,comment FROM listing_ratings WHERE deal_id=? AND rater_id=?').get(latestCompletedDeal.id,user.id)||null:null;
    return respond(200,{listing,otherUser,messages,currentUserId:user.id,deal,canRequestDeal,canAcceptDeal,canDeclineDeal,canCancelDeal,canReleaseDeal,canCompleteDeal,latestCompletedDeal,myRating});
  }

  if(req.method==='POST'&&pathname==='/api/deals/request'){
    const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const listingId=Number(data.listingId),requestedQuantity=Math.max(1,Math.floor(Number(data.quantity||1)));if(!Number.isFinite(requestedQuantity)||requestedQuantity<1)return respond(400,{error:'Choose a valid quantity.'});
    try{const result=transaction(()=>{const listing=db.prepare('SELECT l.*,l.user_id AS seller_id FROM listings l WHERE l.id=?').get(listingId);if(!listing||!listing.seller_id)throw new Error('NOT_FOUND');if(listing.seller_id===user.id)throw new Error('SELF');if(['removed','completed'].includes(listing.status))throw new Error('UNAVAILABLE');if(Number(listing.available_quantity)<requestedQuantity)throw new Error('OUT_OF_STOCK');const existing=db.prepare("SELECT id FROM deal_agreements WHERE listing_id=? AND buyer_id=? AND status IN ('pending','accepted') LIMIT 1").get(listingId,user.id);if(existing)throw new Error('ALREADY_RESERVED');
      const dealResult=db.prepare(`INSERT INTO deal_agreements(listing_id,buyer_id,seller_id,quantity,price_at_deal,status) VALUES(?,?,?, ?,?,'pending')`).run(listingId,user.id,listing.seller_id,requestedQuantity,listing.price);const dealId=Number(dealResult.lastInsertRowid);const updated=db.prepare("UPDATE listings SET available_quantity=available_quantity-? WHERE id=? AND status IN ('active','reserved') AND available_quantity>=?").run(requestedQuantity,listingId,requestedQuantity);if(updated.changes!==1)throw new Error('OUT_OF_STOCK');syncListingStatus(listingId);db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(listingId,user.id,listing.seller_id,`Deal request: I would like to reserve ${requestedQuantity} unit${requestedQuantity===1?'':'s'} of ${listing.item_name}.`);notify(listing.seller_id,'deal-request','Deal request received',`${user.full_name} requested ${requestedQuantity} unit${requestedQuantity===1?'':'s'} of ${listing.item_name}. Review and accept/reject it in the conversation.`,`messages.html?listingId=${listingId}&userId=${user.id}`);activity(user.id,'Deal requested',`Requested ${requestedQuantity} unit${requestedQuantity===1?'':'s'} of ${listing.item_name}.`);activity(listing.seller_id,'Deal request received',`${user.full_name} requested ${requestedQuantity} unit${requestedQuantity===1?'':'s'} of ${listing.item_name}.`);return {dealId,sellerId:listing.seller_id};});return respond(200,{message:'Deal requested. The requested quantity is reserved while the seller decides.',dealId:result.dealId,sellerId:result.sellerId});}
    catch(err){const map={NOT_FOUND:['Product not found.',404],SELF:['You cannot make a deal request for your own product.',400],UNAVAILABLE:['This product is not available for a new deal.',409],OUT_OF_STOCK:['Not enough quantity is available. Another student may have reserved the remaining stock first.',409],ALREADY_RESERVED:['You already have an active deal request for this product.',409]};if(map[err.message])return respond(map[err.message][1],{error:map[err.message][0]});if(String(err.message).includes('UNIQUE'))return respond(409,{error:'You already have an active deal for this product.'});throw err;}
  }

  const dealActionMatch=pathname.match(/^\/api\/deals\/(\d+)\/(accept|decline|cancel|release|complete)$/);
  if(req.method==='POST'&&dealActionMatch){
    const user=requireUser(req,res);if(!user)return;const dealId=Number(dealActionMatch[1]),action=dealActionMatch[2];const deal=db.prepare(`SELECT d.*,l.item_name,l.status AS listing_status,l.available_quantity,l.quantity AS listing_quantity FROM deal_agreements d JOIN listings l ON l.id=d.listing_id WHERE d.id=?`).get(dealId);if(!deal)return respond(404,{error:'Deal not found.'});const isSeller=deal.seller_id===user.id,isBuyer=deal.buyer_id===user.id;if(!isSeller&&!isBuyer)return respond(403,{error:'You are not part of this deal.'});
    if(action==='accept'){
      if(!isSeller||deal.status!=='pending')return respond(400,{error:'Only the seller can accept a pending deal.'});transaction(()=>{db.prepare("UPDATE deal_agreements SET status='accepted',accepted_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").run(dealId);});db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(deal.listing_id,user.id,deal.buyer_id,`Deal accepted for ${deal.quantity} unit${deal.quantity===1?'':'s'}.`);notify(deal.buyer_id,'deal-accepted','Deal accepted',`${deal.item_name} is reserved for you. The seller accepted the deal.`,`messages.html?listingId=${deal.listing_id}&userId=${deal.seller_id}`);activity(user.id,'Deal accepted',`Accepted ${deal.item_name}.`);return respond(200,{message:'Deal accepted. The requested quantity remains reserved.'});
    }
    if(action==='decline'){
      if(!isSeller||deal.status!=='pending')return respond(400,{error:'Only the seller can reject a pending deal.'});transaction(()=>{db.prepare("UPDATE deal_agreements SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").run(dealId);db.prepare("UPDATE listings SET available_quantity=MIN(quantity,available_quantity+?),status='active',reserved_by=NULL,reserved_at=NULL WHERE id=?").run(deal.quantity,deal.listing_id);});db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(deal.listing_id,user.id,deal.buyer_id,`Deal rejected. The ${deal.quantity} reserved unit${deal.quantity===1?'':'s'} are available again.`);notify(deal.buyer_id,'deal-declined','Deal rejected',`${user.full_name} rejected your deal for ${deal.item_name}. The reserved quantity has been released and the conversation contains the seller’s message.`,`messages.html?listingId=${deal.listing_id}&userId=${deal.seller_id}`);activity(user.id,'Deal declined',`Rejected ${deal.item_name}.`);return respond(200,{message:'Deal rejected. Quantity is available again.'});
    }
    if(action==='cancel'){
      if(!isBuyer||deal.status!=='pending')return respond(400,{error:'Only the buyer can cancel a pending deal request.'});transaction(()=>{db.prepare("UPDATE deal_agreements SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").run(dealId);db.prepare("UPDATE listings SET available_quantity=MIN(quantity,available_quantity+?),status='active',reserved_by=NULL,reserved_at=NULL WHERE id=?").run(deal.quantity,deal.listing_id);});notify(deal.seller_id,'deal-cancelled','Deal request cancelled',`${user.full_name} cancelled the request for ${deal.item_name}.`,`messages.html?listingId=${deal.listing_id}&userId=${user.id}`);activity(user.id,'Deal request cancelled',`Cancelled ${deal.item_name}.`);return respond(200,{message:'Deal request cancelled.'});
    }
    if(action==='release'){
      if(!isSeller||deal.status!=='accepted')return respond(400,{error:'Only the seller can release an accepted reservation.'});transaction(()=>{db.prepare("UPDATE deal_agreements SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE id=? AND status='accepted'").run(dealId);db.prepare("UPDATE listings SET available_quantity=MIN(quantity,available_quantity+?),status='active',reserved_by=NULL,reserved_at=NULL WHERE id=?").run(deal.quantity,deal.listing_id);});notify(deal.buyer_id,'deal-released','Reservation released',`${user.full_name} released your reservation for ${deal.item_name}. The quantity is available again and the seller’s message is in your conversation.`,`messages.html?listingId=${deal.listing_id}&userId=${deal.seller_id}`);activity(user.id,'Deal released',`Released ${deal.item_name}.`);return respond(200,{message:'Reservation released. The quantity is available again.'});
    }
    if(action==='complete'){
      if(!isSeller||deal.status!=='accepted')return respond(400,{error:'Only the seller can complete an accepted deal.'});const reqData=await body(req);const completionType=cleanText(reqData?.completionType||'',20);if(!['sold','traded','rented'].includes(completionType))return respond(400,{error:'Choose Sold, Traded or Rented.'});transaction(()=>{db.prepare("UPDATE deal_agreements SET status='completed',completed_at=CURRENT_TIMESTAMP,completion_type=? WHERE id=? AND status='accepted'").run(completionType,dealId);const listing=db.prepare('SELECT quantity,available_quantity FROM listings WHERE id=?').get(deal.listing_id);const activeDeals=Number(db.prepare("SELECT COUNT(*) AS count FROM deal_agreements WHERE listing_id=? AND status IN ('pending','accepted')").get(deal.listing_id).count||0);const nextStatus=Number(listing.available_quantity)>0?'active':(activeDeals>0?'reserved':'completed');db.prepare("UPDATE listings SET status=?,completed_at=CASE WHEN ?='completed' THEN CURRENT_TIMESTAMP ELSE completed_at END,completion_type=CASE WHEN ?='completed' THEN ? ELSE completion_type END WHERE id=?").run(nextStatus,nextStatus,nextStatus,completionType,deal.listing_id);});db.prepare('INSERT INTO messages(listing_id,sender_id,receiver_id,message) VALUES(?,?,?,?)').run(deal.listing_id,user.id,deal.buyer_id,`Transaction completed as ${completionType}.`);notify(deal.buyer_id,'deal-completed','Transaction completed',`${deal.item_name} was marked ${completionType}. You can now rate this product in your conversation.`,`messages.html?listingId=${deal.listing_id}&userId=${deal.seller_id}`);activity(user.id,'Transaction completed',`${deal.item_name} marked ${completionType}.`);activity(deal.buyer_id,'Transaction completed',`${deal.item_name} marked ${completionType}.`);return respond(200,{message:`Product marked ${completionType}.`});
    }
  }

  const ratingMatch=pathname.match(/^\/api\/deals\/(\d+)\/rating$/);
  if(req.method==='POST'&&ratingMatch){
    const user=requireUser(req,res);if(!user)return;const dealId=Number(ratingMatch[1]),data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const rating=Number(data.rating),comment=cleanText(data.comment,300);if(!Number.isInteger(rating)||rating<1||rating>5)return respond(400,{error:'Rating must be between 1 and 5 stars.'});const deal=db.prepare("SELECT d.*,l.item_name,l.quantity AS listed_quantity FROM deal_agreements d JOIN listings l ON l.id=d.listing_id WHERE d.id=? AND d.status='completed'").get(dealId);if(!deal||deal.buyer_id!==user.id)return respond(403,{error:'Only the buyer of a completed deal can rate the product.'});if(db.prepare('SELECT id FROM listing_ratings WHERE listing_id=? AND rater_id=? LIMIT 1').get(deal.listing_id,user.id))return respond(409,{error:'You have already rated this product.'});try{db.prepare('INSERT INTO listing_ratings(listing_id,deal_id,rater_id,rating,comment) VALUES(?,?,?,?,?)').run(deal.listing_id,dealId,user.id,rating,comment);}catch(err){if(String(err.message).includes('UNIQUE'))return respond(409,{error:'You have already rated this product.'});throw err;}notify(deal.seller_id,'rating','New product rating',`${user.full_name} rated the product ${deal.item_name} ${rating}/5.`,`messages.html?listingId=${deal.listing_id}&userId=${deal.buyer_id}`);activity(user.id,'Product rating submitted',`Rated ${deal.item_name} ${rating}/5.`);return respond(201,{message:'Product rating submitted.'});
  }

  if(req.method==='GET'&&pathname==='/api/favorites'){const user=requireUser(req,res);if(!user)return;const rows=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count FROM favorites f JOIN listings l ON l.id=f.listing_id WHERE f.user_id=? ORDER BY f.created_at DESC`).all(user.id);return respond(200,{favorites:rows});}
  const favoriteMatch=pathname.match(/^\/api\/favorites\/(\d+)$/);
  if(favoriteMatch&&req.method==='POST'){const user=requireUser(req,res);if(!user)return;const listingId=Number(favoriteMatch[1]);const listing=db.prepare('SELECT id,status FROM listings WHERE id=?').get(listingId);if(!listing)return respond(404,{error:'Listing not found.'});db.prepare('INSERT OR IGNORE INTO favorites(user_id,listing_id) VALUES(?,?)').run(user.id,listingId);activity(user.id,'Product saved',`Saved listing #${listingId}.`);return respond(200,{message:'Product saved.'});}
  if(favoriteMatch&&req.method==='DELETE'){const user=requireUser(req,res);if(!user)return;db.prepare('DELETE FROM favorites WHERE user_id=? AND listing_id=?').run(user.id,Number(favoriteMatch[1]));return respond(200,{message:'Product removed from saved items.'});}

  if(req.method==='POST'&&pathname==='/api/reports'){const user=requireUser(req,res);if(!user)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const listingId=data.listingId?Number(data.listingId):null,reportedUserId=data.reportedUserId?Number(data.reportedUserId):null,reason=cleanText(data.reason,80),details=cleanText(data.details,500);if(!reason||(!listingId&&!reportedUserId))return respond(400,{error:'Choose what you are reporting and provide a reason.'});if(reportedUserId===user.id)return respond(400,{error:'You cannot report your own account.'});db.prepare('INSERT INTO reports(reporter_id,listing_id,reported_user_id,reason,details) VALUES(?,?,?,?,?)').run(user.id,listingId,reportedUserId,reason,details);for(const a of db.prepare("SELECT id FROM users WHERE role='admin'").all())notify(a.id,'report','New report','A student submitted a marketplace report.','admin.html');activity(user.id,'Report submitted',reason);return respond(201,{message:'Report submitted to Trade Buddy administration.'});}

  if(req.method==='GET'&&pathname==='/api/notifications/unread-count'){const user=requireUser(req,res);if(!user)return;const row=db.prepare('SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND read_at IS NULL').get(user.id);return respond(200,{count:Number(row.count||0)});}
  if(req.method==='GET'&&pathname==='/api/notifications'){const user=requireUser(req,res);if(!user)return;return respond(200,{notifications:db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 80').all(user.id)});}
  const notificationMatch=pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if(req.method==='POST'&&notificationMatch){const user=requireUser(req,res);if(!user)return;db.prepare('UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE id=? AND user_id=?').run(Number(notificationMatch[1]),user.id);return respond(200,{message:'Notification marked read.'});}
  if(req.method==='POST'&&pathname==='/api/notifications/read-all'){const user=requireUser(req,res);if(!user)return;db.prepare('UPDATE notifications SET read_at=CURRENT_TIMESTAMP WHERE user_id=? AND read_at IS NULL').run(user.id);return respond(200,{message:'Notifications marked read.'});}

  if(req.method==='GET'&&pathname==='/api/profile'){
    const user=requireUser(req,res);if(!user)return;
    const profileUser=db.prepare('SELECT id,full_name,student_id,email,role,account_status,warning_count,suspended_until,ban_reason,created_at FROM users WHERE id=?').get(user.id);
    const listings=db.prepare(`SELECT l.*,COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count FROM listings l WHERE l.user_id=? ORDER BY l.created_at DESC,l.id DESC`).all(user.id);
    const deals=db.prepare(`SELECT d.*,l.item_name,l.price,l.category,b.full_name AS buyer_name,b.student_id AS buyer_student_id FROM deal_agreements d JOIN listings l ON l.id=d.listing_id JOIN users b ON b.id=d.buyer_id WHERE d.seller_id=? AND d.status IN ('pending','accepted') ORDER BY d.created_at DESC,d.id DESC`).all(user.id);
    const history=db.prepare('SELECT id,action,details,created_at FROM activity_history WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 80').all(user.id);
    const stats=db.prepare(`SELECT COUNT(*) AS total_listings,SUM(CASE WHEN status IN ('active','reserved') THEN 1 ELSE 0 END) AS active_listings,SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed_listings,(SELECT COUNT(*) FROM favorites WHERE user_id=?) AS saved_items,(SELECT COUNT(*) FROM notifications WHERE user_id=? AND read_at IS NULL) AS unread_notifications FROM listings WHERE user_id=?`).get(user.id,user.id,user.id);
    const messages=db.prepare(`SELECT m.id,m.listing_id,m.sender_id,m.receiver_id,m.message,m.read_at,m.created_at,l.item_name,l.status AS listing_status,s.full_name AS sender_name,r.full_name AS receiver_name FROM messages m JOIN listings l ON l.id=m.listing_id JOIN users s ON s.id=m.sender_id JOIN users r ON r.id=m.receiver_id WHERE m.sender_id=? OR m.receiver_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT 120`).all(user.id,user.id);
    const notifications=db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 12').all(user.id);
    const favorites=db.prepare(`SELECT l.id,l.item_name,l.category,l.price,l.location,l.status,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit FROM favorites f JOIN listings l ON l.id=f.listing_id WHERE f.user_id=? ORDER BY f.created_at DESC LIMIT 20`).all(user.id);
    const transactions=db.prepare(`SELECT d.*,l.item_name,l.price,l.category,l.image_data,b.full_name AS buyer_name,s.full_name AS seller_name FROM deal_agreements d JOIN listings l ON l.id=d.listing_id JOIN users b ON b.id=d.buyer_id JOIN users s ON s.id=d.seller_id WHERE d.buyer_id=? OR d.seller_id=? ORDER BY COALESCE(d.completed_at,d.created_at) DESC,d.id DESC LIMIT 80`).all(user.id,user.id);
    return respond(200,{user:profileUser,listings,deals,history,stats,messages,notifications,favorites,transactions});
  }

  if(req.method==='GET'&&pathname==='/api/recommendations'){
    const user=currentUser(req);const mode=cleanText(searchParams.get('mode')||'trending',20);let all=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.description,l.image_data,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,l.created_at,l.user_id AS seller_id,COALESCE(u.full_name,'Trade Buddy') AS seller_name,COALESCE((SELECT ROUND(AVG(rating),1) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating,COALESCE((SELECT COUNT(*) FROM listing_ratings WHERE listing_id=l.id),0) AS product_rating_count,(SELECT COUNT(*) FROM favorites WHERE listing_id=l.id) AS favorite_count,(SELECT COALESCE(SUM(quantity),0) FROM deal_agreements WHERE listing_id=l.id AND status='completed') AS units_sold FROM listings l LEFT JOIN users u ON u.id=l.user_id WHERE l.status='active' AND l.available_quantity>0 ORDER BY l.created_at DESC`).all();
    if(user)all=all.filter(x=>x.seller_id!==user.id);
    const purchaseHistory=user?db.prepare(`SELECT d.quantity,l.item_name,l.category FROM deal_agreements d JOIN listings l ON l.id=d.listing_id WHERE d.buyer_id=? AND d.status='completed' ORDER BY d.completed_at DESC`).all(user.id):[];
    const categoryCounts={};const tokens={};for(const p of purchaseHistory){categoryCounts[p.category]=(categoryCounts[p.category]||0)+Number(p.quantity||1);for(const token of normalizeKey(p.item_name).split(' ')){if(token.length>2)tokens[token]=(tokens[token]||0)+Number(p.quantity||1);}}
    const mapBest=(rows,cheapest)=>{const groups=new Map();for(const row of rows){const key=`${normalizeKey(row.item_name)}|${normalizeKey(row.category)}`;const cur=groups.get(key);const a=numericPrice(row.price),b=cur&&numericPrice(cur.price);if(!cur||(a!==null&&b!==null&&(cheapest?a<b:a>b))||(a!==null&&b===null&&!cheapest)||(a===b&&row.id>cur.id))groups.set(key,row);}return [...groups.values()];};
    let items=mapBest(all,mode==='recommended');
    items=items.map(row=>{const cat=categoryCounts[row.category]||0;let tokenScore=0;for(const token of normalizeKey(row.item_name).split(' '))tokenScore+=tokens[token]||0;const trendingScore=Number(row.favorite_count||0)*2+Number(row.units_sold||0)*5+Math.max(0,30-Math.floor((Date.now()-dateFromDb(row.created_at).getTime())/(86400000)));const recommendationScore=cat*6+tokenScore*3+(numericPrice(row.price)!==null?Math.max(0,1000-numericPrice(row.price))/1000:0)+trendingScore/50;return {...row,score:mode==='recommended'?recommendationScore:trendingScore,reason:mode==='recommended'?(cat||tokenScore?'Based on your purchase history':'Trending for students'):'Trending on campus'};});
    items.sort((a,b)=>b.score-a.score);return respond(200,{items:items.slice(0,12),hasPurchaseHistory:purchaseHistory.length>0});
  }

  if(req.method==='GET'&&pathname==='/api/analytics'){
    const user=currentUser(req);const period=['week','month','year'].includes(searchParams.get('period'))?searchParams.get('period'):'month';
    if(!user)return respond(200,{period,totalSpent:0,purchases:0,totalSales:0,breakdown:[],itemBreakdown:[],requiresLogin:true});
    const days=period==='week'?7:period==='month'?30:365;const purchases=db.prepare(`SELECT d.quantity,d.price_at_deal,l.item_name,l.category,d.completed_at FROM deal_agreements d JOIN listings l ON l.id=d.listing_id WHERE d.buyer_id=? AND d.status='completed' AND d.completed_at>=datetime('now','-${days-1} days') ORDER BY d.completed_at ASC`).all(user.id);const sales=db.prepare(`SELECT d.quantity,d.price_at_deal,l.item_name,l.category,d.completed_at FROM deal_agreements d JOIN listings l ON l.id=d.listing_id WHERE d.seller_id=? AND d.status='completed' AND d.completed_at>=datetime('now','-${days-1} days') ORDER BY d.completed_at ASC`).all(user.id);
    const spendItems={};let totalSpent=0;for(const p of purchases){const amount=toDealAmount(p.price_at_deal,p.quantity);if(amount!==null){totalSpent+=amount;const key=p.item_name;spendItems[key]=(spendItems[key]||0)+amount;}}
    let totalSales=0;for(const s of sales){const amount=toDealAmount(s.price_at_deal,s.quantity);if(amount!==null)totalSales+=amount;}
    const timeline={};for(const p of purchases){const amount=toDealAmount(p.price_at_deal,p.quantity);if(amount===null)continue;const d=dateFromDb(p.completed_at);const key=period==='year'?monthKeyUTC(d):dateKeyUTC(d);timeline[key]=(timeline[key]||0)+amount;}
    const breakdown=Object.entries(timeline).map(([label,amount])=>({label,amount}));const itemBreakdown=Object.entries(spendItems).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([item,amount])=>({item,amount}));
    return respond(200,{period,totalSpent,purchases:purchases.length,totalSales,breakdown,itemBreakdown});
  }

  if(req.method==='GET'&&pathname==='/api/admin/summary'){const admin=requireAdmin(req,res);if(!admin)return;const users=Number(db.prepare("SELECT COUNT(*) AS count FROM users WHERE role!='admin'").get().count||0),listings=Number(db.prepare("SELECT COUNT(*) AS count FROM listings WHERE status IN ('active','reserved')").get().count||0),completed=Number(db.prepare("SELECT COUNT(*) AS count FROM listings WHERE status='completed'").get().count||0),openReports=Number(db.prepare("SELECT COUNT(*) AS count FROM reports WHERE status='open'").get().count||0),restricted=Number(db.prepare("SELECT COUNT(*) AS count FROM users WHERE account_status IN ('suspended','banned')").get().count||0),warned=Number(db.prepare("SELECT COUNT(*) AS count FROM users WHERE account_status='warned'").get().count||0),rentals=Number(db.prepare("SELECT COUNT(*) AS count FROM listings WHERE listing_type='Rent' AND status IN ('active','reserved')").get().count||0);return respond(200,{users,listings,completed,openReports,restricted,warned,rentals});}
  if(req.method==='GET'&&pathname==='/api/admin/reports'){const admin=requireAdmin(req,res);if(!admin)return;const reports=db.prepare(`SELECT r.*,rep.full_name AS reporter_name,lu.full_name AS reported_user_name,l.item_name FROM reports r JOIN users rep ON rep.id=r.reporter_id LEFT JOIN users lu ON lu.id=r.reported_user_id LEFT JOIN listings l ON l.id=r.listing_id ORDER BY CASE WHEN r.status='open' THEN 0 ELSE 1 END,r.created_at DESC`).all();return respond(200,{reports});}
  const adminReportMatch=pathname.match(/^\/api\/admin\/reports\/(\d+)$/);
  if(req.method==='POST'&&adminReportMatch){const admin=requireAdmin(req,res);if(!admin)return;const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});const status=data.status==='dismissed'?'dismissed':'resolved';db.prepare('UPDATE reports SET status=?,resolved_at=CURRENT_TIMESTAMP,resolved_by=? WHERE id=?').run(status,admin.id,Number(adminReportMatch[1]));return respond(200,{message:`Report ${status}.`});}
  const adminRemoveListingMatch=pathname.match(/^\/api\/admin\/listings\/(\d+)\/remove$/);
  if(req.method==='POST'&&adminRemoveListingMatch){const admin=requireAdmin(req,res);if(!admin)return;const listingId=Number(adminRemoveListingMatch[1]);const listing=db.prepare('SELECT id,item_name,user_id,status FROM listings WHERE id=?').get(listingId);if(!listing)return respond(404,{error:'Listing not found.'});transaction(()=>{for(const deal of getActiveDeals(listingId)){db.prepare("UPDATE deal_agreements SET status='cancelled',cancelled_at=CURRENT_TIMESTAMP WHERE id=?").run(deal.id);notify(deal.buyer_id,'deal-cancelled','Listing removed by admin',`${listing.item_name} was removed by administration. This deal is cancelled.`,`contact.html?id=${listingId}`);}db.prepare("UPDATE listings SET status='removed',reserved_by=NULL,reserved_at=NULL WHERE id=?").run(listingId);if(listing.user_id)notify(listing.user_id,'moderation','Listing removed',`Your listing ${listing.item_name} was removed by Trade Buddy administration.`,'profile.html');});activity(admin.id,'Admin removed listing',`Removed listing #${listingId} (${listing.item_name}).`);return respond(200,{message:'Listing removed by admin.'});}
  const adminModerateMatch=pathname.match(/^\/api\/admin\/users\/(\d+)\/moderate$/);
  if(req.method==='POST'&&adminModerateMatch){
    const admin=requireAdmin(req,res);if(!admin)return;
    const targetId=Number(adminModerateMatch[1]);
    if(targetId===admin.id)return respond(400,{error:'You cannot moderate your own admin account.'});
    const target=db.prepare('SELECT id,full_name,role,account_status,warning_count FROM users WHERE id=?').get(targetId);
    if(!target)return respond(404,{error:'User not found.'});
    if(target.role==='admin')return respond(403,{error:'Admin accounts cannot be moderated here.'});
    const data=await body(req);if(!data)return respond(400,{error:'Invalid request.'});
    const action=cleanText(data.action,20);
    const reason=cleanText(data.reason||'Policy violation',300);
    const days=Math.max(1,Math.min(365,Math.floor(Number(data.days||7))));
    if(!['warn','suspend','ban','restore'].includes(action))return respond(400,{error:'Choose warn, suspend, ban, or restore.'});
    if(action==='warn'){
      db.prepare("UPDATE users SET account_status='warned', warning_count=warning_count+1, ban_reason=? WHERE id=?").run(reason,targetId);
      notify(targetId,'warning','Account Warning',`Administration issued a warning on your account: ${reason}`,'profile.html');
      activity(admin.id,'Admin warned user',`Warned ${target.full_name}: ${reason}`);
      return respond(200,{message:`Warning sent to ${target.full_name}.`});
    }
    if(action==='suspend'){
      const until=new Date(Date.now()+days*86400000).toISOString().slice(0,19).replace('T',' ');
      transaction(()=>{
        db.prepare("UPDATE users SET account_status='suspended', suspended_until=?, ban_reason=? WHERE id=?").run(until,reason,targetId);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(targetId);
      });
      notify(targetId,'warning','Account Suspended',`Your account was suspended for ${days} day(s): ${reason}`,'login.html');
      activity(admin.id,'Admin suspended user',`Suspended ${target.full_name} for ${days}d: ${reason}`);
      return respond(200,{message:`${target.full_name} suspended for ${days} day(s).`});
    }
    if(action==='ban'){
      transaction(()=>{
        db.prepare("UPDATE users SET account_status='banned', suspended_until=NULL, ban_reason=? WHERE id=?").run(reason,targetId);
        db.prepare('DELETE FROM sessions WHERE user_id=?').run(targetId);
        db.prepare("UPDATE listings SET status='removed' WHERE user_id=? AND status IN ('active','reserved')").run(targetId);
      });
      activity(admin.id,'Admin banned user',`Banned ${target.full_name}: ${reason}`);
      return respond(200,{message:`${target.full_name} has been banned and active listings removed.`});
    }
    db.prepare("UPDATE users SET account_status='active', suspended_until=NULL, ban_reason='' WHERE id=?").run(targetId);
    notify(targetId,'info','Account Restored','Your Trade Buddy account has been restored to active status.','profile.html');
    activity(admin.id,'Admin restored user',`Restored ${target.full_name} to active.`);
    return respond(200,{message:`${target.full_name} restored to active status.`});
  }
  if(req.method==='GET'&&pathname==='/api/admin/listings'){
    const admin=requireAdmin(req,res);if(!admin)return;
    const listings=db.prepare(`SELECT l.id,l.item_name,l.category,l.listing_type,l.price,l.location,l.quantity,l.available_quantity,l.rental_period,l.security_deposit,l.status,l.created_at,COALESCE(u.full_name,'Trade Buddy') AS seller_name,u.email AS seller_email FROM listings l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC,l.id DESC LIMIT 150`).all();
    return respond(200,{listings});
  }
  if(req.method==='GET'&&pathname==='/api/admin/audit'){
    const admin=requireAdmin(req,res);if(!admin)return;
    const logs=db.prepare(`SELECT a.id,a.action,a.details,a.created_at,COALESCE(u.full_name,'System') AS user_name,u.role AS user_role FROM activity_history a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC,a.id DESC LIMIT 120`).all();
    return respond(200,{logs});
  }
  if(req.method==='GET'&&pathname==='/api/admin/users'){const admin=requireAdmin(req,res);if(!admin)return;const users=db.prepare("SELECT id,full_name,student_id,email,role,account_status,warning_count,suspended_until,ban_reason,created_at FROM users WHERE role!='admin' ORDER BY created_at DESC").all();return respond(200,{users});}

  return respond(404,{error:'API route not found.'});
}

const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const ALLOWED_HTML=new Set(['/index.html','/admin.html','/browse.html','/contact.html','/favorites.html','/login.html','/messages.html','/notifications.html','/profile.html','/recommendations.html','/register.html','/settings.html','/trade.html','/user.html']);
const ALLOWED_STATIC_EXT=new Set(['.js','.css']);
function serveStatic(req,res,pathname){
  const safePath=path.posix.normalize(decodeURIComponent(pathname||'/'));
  if(safePath.includes('..')||safePath.includes('\0')){res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Forbidden');}
  const requested=safePath==='/'?'/index.html':safePath;
  const isAllowedHtml=ALLOWED_HTML.has(requested);
  const isAllowedAsset=requested.startsWith('/react/')&&ALLOWED_STATIC_EXT.has(path.extname(requested).toLowerCase());
  const isSpaRoute=!path.extname(requested)&&!requested.startsWith('/react/');
  if(!isAllowedHtml&&!isAllowedAsset&&!isSpaRoute){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Not found');}
  const target=isSpaRoute?'/index.html':requested;
  const filePath=path.resolve(ROOT,'.'+target);
  if(!filePath.startsWith(ROOT+path.sep)){res.writeHead(403,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Forbidden');}
  fs.stat(filePath,(err,stat)=>{
    if(err||!stat.isFile()){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Page not found');}
    res.writeHead(200,{'Content-Type':MIME[path.extname(filePath).toLowerCase()]||'application/octet-stream','X-Content-Type-Options':'nosniff'});
    fs.createReadStream(filePath).pipe(res);
  });
}

const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,`http://${req.headers.host||'localhost'}`);if(url.pathname.startsWith('/api/')){const cors=corsHeaders(req);if(req.method==='OPTIONS'){res.writeHead(204,cors);return res.end();}try{return await api(req,res,url.pathname,url.searchParams,cors);}catch(err){if(err.message==='REQUEST_TOO_LARGE')return json(res,413,{error:'Request is too large. Product images are automatically resized in the browser.'},{...cors});console.error(err);return json(res,500,{error:'Something went wrong on the server.'},{...cors});}}return serveStatic(req,res,url.pathname);}catch(err){console.error(err);res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});res.end('Internal server error');}});
server.listen(PORT,()=>console.log(`Trade Buddy running at http://localhost:${PORT}`));
