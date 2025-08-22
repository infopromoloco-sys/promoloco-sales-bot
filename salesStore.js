// salesStore.js
// This module manages persistence of daily sales data to a JSON file. It
// provides helper functions to upsert new sales entries, retrieve the top
// performers for a given day, and periodically clean up old data. The file
// format is a simple object keyed by date strings (YYYY-MM-DD) where each
// value is another object keyed by user ID containing sales count, revenue
// and timestamp of the message that produced that entry.

import { promises as fs } from 'fs';
import path from 'path';

// Location of the JSON store on disk. When running on Railway the working
// directory is the repository root so we resolve relative to this module.
const DATA_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'data');
const FILE_PATH = path.join(DATA_DIR, 'sales.json');

// In-memory representation of the sales store. Loaded on demand.
let store = null;

/**
 * Ensure the data directory and JSON file exist. If the JSON file does not
 * exist, it will be created with an empty object.
 */
async function ensureDataFile() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.access(FILE_PATH);
  } catch (err) {
    // If the file doesn't exist, write an empty object
    await fs.writeFile(FILE_PATH, '{}', 'utf8');
  }
}

/**
 * Load the JSON store into memory. This function is idempotent.
 */
async function loadStore() {
  if (store !== null) return;
  await ensureDataFile();
  const raw = await fs.readFile(FILE_PATH, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    // Validate that the root is an object
    if (typeof parsed === 'object' && parsed !== null) {
      store = parsed;
    } else {
      store = {};
    }
  } catch (e) {
    // In case of parse errors, start with an empty store
    console.warn('Failed to parse sales.json, starting fresh');
    store = {};
  }
}

/**
 * Persist the in-memory store to disk. The operation is debounced by
 * scheduling writes only when necessary.
 */
async function saveStore() {
  if (store === null) return;
  try {
    await fs.writeFile(FILE_PATH, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving sales data:', err);
  }
}

/**
 * Compute the local date key (YYYY-MM-DD) from a timestamp using the
 * configured timezone. If tz is not provided, it falls back to
 * process.env.TZ or 'America/Toronto'.
 *
 * @param {number|Date} ts Timestamp or Date object
 * @param {string} [tz] Optional timezone
 * @returns {string} Date key in YYYY-MM-DD format
 */
export function getLocalDateKey(ts = Date.now(), tz) {
  const date = ts instanceof Date ? ts : new Date(ts);
  const timeZone = tz || process.env.TZ || 'America/Toronto';
  // Use the locale 'en-CA' which yields ISO-like formatting (YYYY-MM-DD)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find(p => p.type === 'year').value;
  const month = parts.find(p => p.type === 'month').value;
  const day = parts.find(p => p.type === 'day').value;
  return `${year}-${month}-${day}`;
}

/**
 * Upsert a sales entry for a specific user on a given date. If an entry
 * already exists for that user and day, we only replace it if the new
 * revenue is higher or, in case of equal revenue, if the new timestamp
 * is more recent. This method persists the change to disk.
 *
 * @param {string} userId Discord user ID
 * @param {number} sales Number of sales
 * @param {number} revenue Revenue amount
 * @param {number} ts Unix timestamp (milliseconds since epoch)
 */
export async function upsertSale(userId, sales, revenue, ts) {
  await loadStore();
  const dateKey = getLocalDateKey(ts);
  if (!store[dateKey]) {
    store[dateKey] = {};
  }
  const existing = store[dateKey][userId];
  if (!existing || revenue > existing.revenue || (revenue === existing.revenue && ts > existing.ts)) {
    store[dateKey][userId] = { sales, revenue, ts };
    await saveStore();
  }
}

/**
 * Retrieve all sales entries for the current day. Returns an object keyed
 * by user ID. If no data exists for today, returns an empty object.
 */
export async function getTodayAll() {
  await loadStore();
  const today = getLocalDateKey(Date.now());
  return store[today] || {};
}

/**
 * Get the top N performers for a given date. Sorting is by revenue
 * descending, and then by timestamp descending in case of a tie.
 *
 * @param {string} dateKey YYYY-MM-DD date string
 * @param {number} [n=3] Number of performers to return
 * @returns {Array<{ userId: string, sales: number, revenue: number, ts: number }>} Sorted top performers
 */
export async function getTopNForDate(dateKey, n = 3) {
  await loadStore();
  const dayData = store[dateKey] || {};
  const entries = Object.entries(dayData).map(([userId, record]) => ({ userId, ...record }));
  entries.sort((a, b) => {
    if (b.revenue !== a.revenue) {
      return b.revenue - a.revenue;
    }
    return b.ts - a.ts;
  });
  return entries.slice(0, n);
}

/**
 * Return the top N performers for today.
 *
 * @param {number} [n=3]
 */
export async function getTodayTopN(n = 3) {
  const dateKey = getLocalDateKey(Date.now());
  return getTopNForDate(dateKey, n);
}

/**
 * Compute the total revenue for all users on a given date. It sums the
 * revenue of each user's best entry.
 *
 * @param {string} dateKey YYYY-MM-DD date string
 * @returns {number}
 */
export async function getTotalRevenueForDate(dateKey) {
  await loadStore();
  const dayData = store[dateKey] || {};
  let total = 0;
  for (const rec of Object.values(dayData)) {
    total += rec.revenue;
  }
  return total;
}

/**
 * Remove entries older than the specified retention period (in days). This
 * cleanup should be called periodically, e.g. once per day before
 * scheduling the leaderboard post.
 *
 * @param {number} retentionDays Number of days to retain
 */
export async function cleanup(retentionDays = 14) {
  await loadStore();
  const now = Date.now();
  const timeZone = process.env.TZ || 'America/Toronto';
  // Calculate the cutoff date (retentionDays days ago)
  const cutoffDate = new Date(now - retentionDays * 24 * 60 * 60 * 1000);
  const cutoffKey = getLocalDateKey(cutoffDate, timeZone);
  const keys = Object.keys(store);
  let modified = false;
  for (const key of keys) {
    if (key < cutoffKey) {
      delete store[key];
      modified = true;
    }
  }
  if (modified) {
    await saveStore();
  }
}