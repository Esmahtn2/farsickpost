import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { encryptAddress } from './crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;

  mkdirSync(UPLOADS_DIR, { recursive: true });
  const dbPath = (process.env.DB_PATH || '').trim() || path.join(DATA_DIR, 'iris.sqlite');
  mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  migrate(db);
  if (process.env.NODE_ENV !== 'production') {
    seedDemoMessengers(db);
  }

  dbInstance = db;
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL DEFAULT '',
      handle TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'TR',
      languages TEXT NOT NULL DEFAULT 'TR, EN',
      bio TEXT NOT NULL DEFAULT '',
      tastes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resting')),
      match_scope TEXT NOT NULL DEFAULT 'any' CHECK (match_scope IN ('domestic', 'any')),
      salon_public INTEGER NOT NULL DEFAULT 1,
      receive_credits INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS addresses (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      encrypted_payload TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS magic_tokens (
      token_hash TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'traveling' CHECK (status IN ('traveling', 'stamped', 'expired')),
      prompt_tr TEXT NOT NULL DEFAULT '',
      prompt_en TEXT NOT NULL DEFAULT '',
      thank_you_note TEXT NOT NULL DEFAULT '',
      photo_path TEXT,
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      stamped_at TEXT,
      expired_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_cards_sender_status ON cards(sender_id, status);
    CREATE INDEX IF NOT EXISTS idx_cards_recipient_status ON cards(recipient_id, status);
    CREATE INDEX IF NOT EXISTS idx_cards_pair ON cards(sender_id, recipient_id);

    CREATE TABLE IF NOT EXISTS card_favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, card_id)
    );
  `);

  // Eski veritabanı varsa eksik sütunları güvenle ekle.
  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (!cols.some((col) => col.name === 'password_hash')) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''");
  }
  if (!cols.some((col) => col.name === 'salon_public')) {
    db.exec('ALTER TABLE users ADD COLUMN salon_public INTEGER NOT NULL DEFAULT 1');
  }
}

// Yerel geliştirme ve demo ortamında veritabanı boşsa ilk zarfı hemen
// çekebilmek için 4 örnek haberci eklenir (üretimde çalışmaz).
function seedDemoMessengers(db) {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;

  const demos = [
    {
      email: 'defne@demo.sentbyiris.local',
      handle: 'defne-izmir',
      display_name: 'Defne',
      city: 'İzmir',
      country: 'TR',
      languages: 'TR, EN',
      bio: 'Sabah vapurlarında defterine küçük deniz eskizleri çizen bir mimar.',
      tastes: 'Suluboya manzaralar, eski liman fotoğrafları, tek satırlık şiirler.',
      address: {
        recipientName: 'Defne Karaca',
        line1: 'Kıbrıs Şehitleri Cad. No: 42 (Örnek Posta Kutusu 14)',
        line2: 'Alsancak',
        postalCode: '35220',
        city: 'İzmir',
        country: 'Türkiye',
      },
    },
    {
      email: 'kerem@demo.sentbyiris.local',
      handle: 'kerem-eskisehir',
      display_name: 'Kerem',
      city: 'Eskişehir',
      country: 'TR',
      languages: 'TR',
      bio: 'Sahaflardan eski pul ve kartpostal biriktiriyorum.',
      tastes: 'El çizimi illüstrasyonlar, tren istasyonları, sonbahar renkleri.',
      address: {
        recipientName: 'Kerem Yıldız',
        line1: 'Odunpazarı PTT Posta Kutusu 27 (Örnek Adres)',
        line2: '',
        postalCode: '26030',
        city: 'Eskişehir',
        country: 'Türkiye',
      },
    },
    {
      email: 'clara@demo.sentbyiris.local',
      handle: 'clara-lisboa',
      display_name: 'Clara',
      city: 'Lisbon',
      country: 'PT',
      languages: 'EN, PT',
      bio: 'Bookbinder who collects quiet street scenes and handwritten recipes.',
      tastes: 'Botanical prints, indigo ink, small stories from your neighbourhood.',
      address: {
        recipientName: 'Clara Mendes',
        line1: 'Rua das Flores 18, Apt 3B (Sample Address)',
        line2: 'Chiado',
        postalCode: '1200-195',
        city: 'Lisbon',
        country: 'Portugal',
      },
    },
    {
      email: 'seda@demo.sentbyiris.local',
      handle: 'seda-istanbul',
      display_name: 'Seda',
      city: 'İstanbul',
      country: 'TR',
      languages: 'TR, EN, FR',
      bio: 'Kuzguncuk’ta bir seramik atölyesinde çalışıyorum, mektup kokusunu seviyorum.',
      tastes: 'Müzeler, kedi çizimleri, gökyüzü ve bulut çalışmaları.',
      address: {
        recipientName: 'Seda Alkan',
        line1: 'İcadiye Cad. No: 71 (Örnek Adres)',
        line2: 'Kuzguncuk / Üsküdar',
        postalCode: '34674',
        city: 'İstanbul',
        country: 'Türkiye',
      },
    },
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (email, handle, display_name, city, country, languages, bio, tastes, status, match_scope, receive_credits, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 'any', 2, 1)
  `);
  const insertAddress = db.prepare(`
    INSERT INTO addresses (user_id, encrypted_payload) VALUES (?, ?)
  `);

  for (const d of demos) {
    const result = insertUser.run(
      d.email,
      d.handle,
      d.display_name,
      d.city,
      d.country,
      d.languages,
      d.bio,
      d.tastes,
    );
    insertAddress.run(result.lastInsertRowid, encryptAddress(d.address));
  }
}
