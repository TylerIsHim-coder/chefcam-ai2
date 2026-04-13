/**
 * Simple JSON file persistence (no SQLite install). Serialized writes with a queue.
 */

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const DB_PATH =
  process.env.DATA_PATH || path.join(__dirname, 'data', 'chefcam-users.json');

let writeChain = Promise.resolve();

function readDbSync() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return { users: {} };
    if (!p.users || typeof p.users !== 'object') p.users = {};
    return p;
  } catch {
    return { users: {} };
  }
}

function writeDbSync(db) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const tmp = `${DB_PATH}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_PATH);
}

/** @param {(db: { users: Record<string, unknown> }) => void} mutator */
function withDb(mutator) {
  writeChain = writeChain.then(() => {
    const db = readDbSync();
    mutator(db);
    writeDbSync(db);
  });
  return writeChain;
}

/** @param {Record<string, unknown>} db @param {string} userId */
function defaultUser() {
  return {
    profile: { displayName: null, calorieGoal: 750 },
    streak: { streak: 0, lastScanDateKey: '' },
    scans: [],
    nutrition: {
      current: {
        dateKey: '',
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
      },
      history: {},
    },
    favorites: [],
    pantryStapleIds: [],
  };
}

/** Read-only: does not create a row on disk. */
function getUser(db, userId) {
  if (!userId || typeof userId !== 'string') return null;
  return db.users[userId] || null;
}

function ensureUser(db, userId) {
  if (!userId || typeof userId !== 'string') return null;
  if (!db.users[userId]) {
    db.users[userId] = defaultUser();
  }
  return db.users[userId];
}

module.exports = {
  readDbSync,
  withDb,
  ensureUser,
  getUser,
  DB_PATH,
};
