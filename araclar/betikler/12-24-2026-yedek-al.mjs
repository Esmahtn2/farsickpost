// Veritabanının tam yedeğini tek bir JSON dosyasına alır (bütün tablolar, bütün satırlar).
//
// Kullanım (PowerShell):
//   $env:DATABASE_URL = '<bağlantı adresi>'
//   node araclar/betikler/12-24-2026-yedek-al.mjs C:\yedekler\12-24-2026-iris-yedek.json
//
//  - Bağlantı adresi yalnızca ortam değişkeninden okunur ve hiçbir yere yazdırılmaz.
//  - Veritabanında hiçbir şeyi değiştirmez: salt okunur tek bir işlem (transaction) içinde çalışır,
//    böylece tablolar birbiriyle tutarlı tek bir andan alınır.
//  - Değerler metin olarak yazılır (zaman damgaları mikrosaniyesiyle), BYTEA sütunları base64 olur;
//    satırlar birincil anahtara göre sıralanır.
//  - Var olan bir dosyanın üzerine yazmaz.
//  - Ekrana yalnızca tablo başına satır sayısını yazar.
// Geri yükleme: araclar/betikler/12-24-2026-yedek-yukle.mjs
import { closeSync, openSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const YEDEK_BICIMI = 'sentbyiris-yedek';
const SAYFA = 500; // bir seferde okunan satır
const SAYFA_BYTEA = 20; // fotoğraf gibi büyük satırlarda

const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Geçerli şemadaki bütün tabloların adları. */
export async function tablolar(db) {
  const rows = await db.all(
    `SELECT c.relname AS name
     FROM pg_class c INNER JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema() AND c.relkind = 'r'
     ORDER BY c.relname`,
  );
  return rows.map((r) => r.name);
}

/** Tablonun sütunları: { name, type, identity } (hesaplanan sütunlar hariç). */
export async function sutunlar(db, table) {
  return db.all(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attidentity::text AS identity
     FROM pg_attribute a
     WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
     ORDER BY a.attnum`,
    [q(table)],
  );
}

async function anahtarSutunlari(db, table) {
  const rows = await db.all(
    `SELECT a.attname AS name
     FROM pg_index i
     INNER JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
     WHERE i.indrelid = $1::regclass AND i.indisprimary
     ORDER BY a.attnum`,
    [q(table)],
  );
  return rows.map((r) => r.name);
}

/**
 * db: get/all/run/tx arayüzü (server/db.js createDb). filePath: yazılacak JSON dosyası (var olmamalı).
 * Döner: { tabloAdı: satırSayısı }
 */
export async function yedekAl(db, filePath) {
  const fd = openSync(filePath, 'wx'); // var olan dosyanın üzerine yazılmaz
  const counts = {};
  try {
    await db.tx(async (t) => {
      await t.run('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const names = await tablolar(t);
      writeSync(fd, `{"format":${JSON.stringify(YEDEK_BICIMI)},"version":1,"createdAt":${JSON.stringify(new Date().toISOString())},"tables":[`);

      let firstTable = true;
      for (const name of names) {
        const cols = await sutunlar(t, name);
        const keys = await anahtarSutunlari(t, name);
        // Sıralama tablonun kendi sütununa göredir (src.), metne çevrilmiş çıktı sütununa göre değil: 7, 41'den önce gelir.
        const order = (keys.length ? keys : cols.map((c) => c.name)).map((k) => `src.${q(k)}`).join(', ');
        const select = cols
          .map((c) => (c.type === 'bytea' ? `encode(src.${q(c.name)}, 'base64') AS ${q(c.name)}` : `src.${q(c.name)}::text AS ${q(c.name)}`))
          .join(', ');
        const total = (await t.get(`SELECT COUNT(*)::int AS n FROM ${q(name)}`)).n;
        const page = cols.some((c) => c.type === 'bytea') ? SAYFA_BYTEA : SAYFA;

        writeSync(fd, `${firstTable ? '' : ','}\n{"name":${JSON.stringify(name)},"columns":${JSON.stringify(cols)},"rowCount":${total},"rows":[`);
        firstTable = false;

        let written = 0;
        for (let offset = 0; offset < total; offset += page) {
          const rows = await t.all(`SELECT ${select} FROM ${q(name)} AS src ORDER BY ${order} LIMIT $1 OFFSET $2`, [page, offset]);
          for (const row of rows) {
            writeSync(fd, `${written ? ',' : ''}\n${JSON.stringify(cols.map((c) => row[c.name]))}`);
            written += 1;
          }
        }
        if (written !== total) throw new Error(`${name}: ${total} satır beklenirken ${written} satır okundu.`);
        writeSync(fd, '\n]}');
        counts[name] = written;
      }
      writeSync(fd, '\n]}\n');
    });
  } finally {
    closeSync(fd);
  }
  return counts;
}

/** Bağlantı adresini hata iletisinden ayıklar. */
export function temizIleti(err, url) {
  let text = String(err?.message || err?.code || err);
  if (url) text = text.split(url).join('<DATABASE_URL>');
  return text.replace(/postgres(ql)?:\/\/\S+/gi, '<DATABASE_URL>');
}

/** Ortamdaki DATABASE_URL ile tek bağlantılı bir veri katmanı açar (tablo kurmaz). */
export async function ortamdanBaglan() {
  const url = (process.env.DATABASE_URL || '').trim();
  if (!url) throw new Error('DATABASE_URL ortam değişkeni tanımlı değil.');
  const { default: pg } = await import('pg');
  const { createDb, poolDriver } = await import('../../server/db.js');
  const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 });
  pool.on('error', () => {});
  return createDb(poolDriver(pool), { schema: false });
}

export function sayilariYaz(counts) {
  const width = Math.max(...Object.keys(counts).map((k) => k.length), 5);
  for (const [name, n] of Object.entries(counts)) console.log(`${name.padEnd(width)}  ${n}`);
  console.log(`${'TOPLAM'.padEnd(width)}  ${Object.values(counts).reduce((a, b) => a + b, 0)}`);
}

async function main() {
  const target = process.argv[2];
  if (!target) {
    console.error('Kullanım: node araclar/betikler/12-24-2026-yedek-al.mjs <yedek-dosyası.json>');
    process.exit(2);
  }
  let db = null;
  try {
    db = await ortamdanBaglan();
    const counts = await yedekAl(db, path.resolve(target));
    console.log(`Yedek alındı: ${path.resolve(target)}`);
    sayilariYaz(counts);
  } catch (err) {
    console.error('Yedek alınamadı:', err?.code === 'EEXIST' ? 'bu dosya zaten var; başka bir ad ver.' : temizIleti(err, process.env.DATABASE_URL));
    process.exitCode = 1;
  } finally {
    if (db) await db.close().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
