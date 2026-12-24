import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { encryptAddress } from './crypto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.join(ROOT, 'data');
// UPLOADS_DIR ortam değişkeni, denemelerde yüklemeleri proje dışına yönlendirmek içindir.
export const UPLOADS_DIR = (process.env.UPLOADS_DIR || '').trim() || path.join(DATA_DIR, 'uploads');

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;

  mkdirSync(UPLOADS_DIR, { recursive: true });
  const dbPath = (process.env.DB_PATH || '').trim() || path.join(DATA_DIR, 'iris.sqlite');
  mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;'); // kilitliyse 5 sn bekle, hemen hata verme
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
      travel_city TEXT NOT NULL DEFAULT '',
      travel_country TEXT NOT NULL DEFAULT '',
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
      origin_city TEXT NOT NULL DEFAULT '',
      origin_country TEXT NOT NULL DEFAULT '',
      theme_slug TEXT NOT NULL DEFAULT '',
      prompt_tr TEXT NOT NULL DEFAULT '',
      prompt_en TEXT NOT NULL DEFAULT '',
      thank_you_note TEXT NOT NULL DEFAULT '',
      photo_path TEXT,
      sent_at TEXT NOT NULL DEFAULT (datetime('now')),
      posted_at TEXT,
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

    CREATE TABLE IF NOT EXISTS card_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (reporter_id, card_id)
    );
  `);

  // Eski veritabanı varsa eksik sütunları güvenle ekle.
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('password_hash')) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.includes('salon_public')) {
    db.exec('ALTER TABLE users ADD COLUMN salon_public INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.includes('travel_city')) {
    db.exec("ALTER TABLE users ADD COLUMN travel_city TEXT NOT NULL DEFAULT ''");
  }
  if (!userCols.includes('travel_country')) {
    db.exec("ALTER TABLE users ADD COLUMN travel_country TEXT NOT NULL DEFAULT ''");
  }

  // Hesabı 90 günlük hareketsizlik kuralı dinlenmeye aldıysa o an; üye kendi seçtiyse ya da
  // hesap aktifse boş. Kendi seçimiyle dinlenen (veya bu sütundan önceki) kayıtlar geri alınmaz.
  if (!userCols.includes('auto_rested_at')) {
    db.exec('ALTER TABLE users ADD COLUMN auto_rested_at TEXT');
  }

  // Mektup arkadaşlığı (isteğe bağlı): açık mı, onay zamanı, diller ve düzeyleri, uzunluk, tempo.
  if (!userCols.includes('penpal_open')) {
    db.exec('ALTER TABLE users ADD COLUMN penpal_open INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.includes('penpal_consent_at')) {
    db.exec('ALTER TABLE users ADD COLUMN penpal_consent_at TEXT');
  }
  if (!userCols.includes('penpal_languages')) {
    db.exec("ALTER TABLE users ADD COLUMN penpal_languages TEXT NOT NULL DEFAULT '[]'");
  }
  if (!userCols.includes('penpal_length')) {
    db.exec("ALTER TABLE users ADD COLUMN penpal_length TEXT NOT NULL DEFAULT 'medium'");
  }
  if (!userCols.includes('penpal_pace')) {
    db.exec("ALTER TABLE users ADD COLUMN penpal_pace TEXT NOT NULL DEFAULT 'any'");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS user_stamps (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      stamp_id TEXT NOT NULL,
      earned_at TEXT NOT NULL DEFAULT (datetime('now')),
      seen_at TEXT,
      PRIMARY KEY (user_id, stamp_id)
    );

    CREATE TABLE IF NOT EXISTS penpal_suggestions (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      week_key TEXT NOT NULL,
      suggested_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, week_key, suggested_id)
    );

    CREATE TABLE IF NOT EXISTS penpal_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'passed', 'expired', 'withdrawn')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_penpal_requests_to ON penpal_requests(to_id, status);
    CREATE INDEX IF NOT EXISTS idx_penpal_requests_from ON penpal_requests(from_id, status);

    CREATE TABLE IF NOT EXISTS penpal_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_id INTEGER REFERENCES penpal_requests(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      closed_at TEXT,
      closed_by INTEGER
    );

    CREATE TABLE IF NOT EXISTS penpal_blocks (
      blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (blocker_id, blocked_id)
    );

    CREATE TABLE IF NOT EXISTS penpal_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reported_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const cardCols = db.prepare('PRAGMA table_info(cards)').all().map((c) => c.name);
  if (!cardCols.includes('origin_city')) {
    db.exec("ALTER TABLE cards ADD COLUMN origin_city TEXT NOT NULL DEFAULT ''");
  }
  if (!cardCols.includes('origin_country')) {
    db.exec("ALTER TABLE cards ADD COLUMN origin_country TEXT NOT NULL DEFAULT ''");
  }
  // Fotoğrafı kimin eklediği (gönderen ya da alıcı). Boşsa eski kayıt: alıcı eklemiştir.
  if (!cardCols.includes('photo_by')) {
    db.exec('ALTER TABLE cards ADD COLUMN photo_by INTEGER');
  }
  if (!cardCols.includes('theme_slug')) {
    db.exec("ALTER TABLE cards ADD COLUMN theme_slug TEXT NOT NULL DEFAULT ''");
  }
  // Gönderenin "postaladım" dediği an. Boşsa kart çekilmiş ama henüz postalanmamıştır.
  // Sütun eklenirken eski kartlar çekildikleri gün postalanmış sayılır; yeni 20 gün kuralı onlara işlemez.
  if (!cardCols.includes('posted_at')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('ALTER TABLE cards ADD COLUMN posted_at TEXT');
      db.exec('UPDATE cards SET posted_at = sent_at');
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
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
