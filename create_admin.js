const crypto = require('node:crypto');
let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error('create_admin.js requires Node.js >= 22.5.0 for built-in node:sqlite. Current version: ' + process.version);
  process.exit(1);
}
const path = require('node:path');

const [fullName, studentId, email, password] = process.argv.slice(2);
if (!fullName || !studentId || !email || !password || password.length < 6) {
  console.error('Usage: node create_admin.js "Name" "ADMIN001" "admin@example.com" "password123"');
  process.exit(1);
}
const db = new DatabaseSync(path.join(__dirname, 'trade_buddy.db'));
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(password, salt, 64).toString('hex');
db.prepare(`INSERT INTO users (full_name, student_id, email, password_hash, password_salt, role) VALUES (?, ?, ?, ?, ?, 'admin')`).run(fullName, studentId, email.toLowerCase(), hash, salt);
console.log(`Admin account created for ${email}.`);
