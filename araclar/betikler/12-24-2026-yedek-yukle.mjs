// 12-24-2026-yedek-al.mjs ile alınan yedeği BOŞ bir veritabanına yükler (ör. sunucu değişiminde).
//
// Kullanım (PowerShell):
//   $env:DATABASE_URL = '<YENİ, boş veritabanının bağlantı adresi>'
//   node araclar/betikler/12-24-2026-yedek-yukle.mjs C:\yedekler\12-24-2026-iris-yedek.json
//
//  - Bağlantı adresi yalnızca ortam değişkeninden okunur ve hiçbir yere yazdırılmaz.
//  - Hedefte tablolar yoksa kurar (yalnızca CREATE TABLE IF NOT EXISTS).
//  - Hedefteki herhangi bir tabloda tek satır bile varsa HİÇBİR ŞEY yapmadan durur: var olan veri ezilmez.
//  - Bütün yükleme tek işlemdir: bir satır bile eksik kalırsa tamamı geri alınır, hedef boş kalır.
//  - Kimlik sayaçlarını (id) yükledikten sonra ileri alır: yeni kayıtların numarası eskilerle çakışmaz.
//  - Sonunda tablo başına satır sayısını yazar; dosyadaki sayıdan farklı bir tablo varsa hata koduyla çıkar.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureSchema as ensureAppSchema } from '../../server/db.js';
import { ensureSchema as ensureWaitlistSchema } from '../../server/waitlist.js';
import { YEDEK_BICIMI, ortamdanBaglan, sutunlar, tablolar, temizIleti } from './12-24-2026-yedek-al.mjs';

const MAX_PARAMS = 1000; // tek INSERT'teki en çok değer

const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Yabancı anahtarlara göre sıralar: önce başvurulan tablo (ör. users), sonra ona bağlı olanlar. */
async function yuklemeSirasi(db, names) {
  const links = await db.all(
    `SELECT child.relname AS child, parent.relname AS parent
     FROM pg_constraint k
     INNER JOIN pg_class child ON child.oid = k.conrelid
     INNER JOIN pg_class parent ON parent.oid = k.confrelid
     INNER JOIN pg_namespace n ON n.oid = k.connamespace
     WHERE k.contype = 'f' AND n.nspname = current_schema()`,
  );
  const waiting = new Set(names);
  const ordered = [];
  while (waiting.size) {
    const ready = [...waiting].filter(
      (name) => !links.some((l) => l.child === name && l.parent !== name && waiting.has(l.parent)),
    );
    if (ready.length === 0) throw new Error('Tablolar arasındaki bağlar döngü içeriyor; yükleme sırası kurulamadı.');
    for (const name of ready.sort()) {
      ordered.push(name);
      waiting.delete(name);
    }
  }
  return ordered;
}

/**
 * db: get/all/run/tx/exec arayüzü (server/db.js createDb). filePath: yedek dosyası.
 * Döner: { ok, counts: { tablo: { beklenen, yuklenen } } }. ok false ise hiçbir şey yüklenmemiştir.
 */
export async function yedekYukle(db, filePath) {
  const backup = JSON.parse(readFileSync(filePath, 'utf8'));
  if (backup?.format !== YEDEK_BICIMI || backup.version !== 1 || !Array.isArray(backup.tables)) {
    throw new Error('Bu dosya bir sentbyiris yedeği değil ya da sürümü tanınmıyor.');
  }
  for (const table of backup.tables) {
    if (!Array.isArray(table.rows) || table.rows.length !== table.rowCount) {
      throw new Error(`${table.name}: dosya eksik (rowCount ${table.rowCount}, satır ${table.rows?.length}).`);
    }
  }

  // Hedefte tablolar yoksa kurulur (var olana dokunulmaz).
  await ensureAppSchema(db);
  await ensureWaitlistSchema({ query: (sql, params) => db.run(sql, params) });

  const counts = {};
  let ok = true;
  const MISMATCH = Symbol('sayı tutmadı');

  try {
    await db.tx(async (t) => {
      // Aynı anda ikinci bir yükleme başlamasın.
      await t.run('SELECT pg_advisory_xact_lock(742600125)');

      const existing = await tablolar(t);
      const unknown = backup.tables.map((x) => x.name).filter((name) => !existing.includes(name));
      if (unknown.length) throw new Error(`Hedef veritabanında olmayan tablo(lar): ${unknown.join(', ')}`);
      for (const name of existing) {
        if (await t.get(`SELECT 1 AS x FROM ${q(name)} LIMIT 1`)) {
          throw new Error(`Hedef veritabanı boş değil ("${name}" tablosunda kayıt var). Var olan veri ezilmesin diye yükleme yapılmadı.`);
        }
      }

      const byName = new Map(backup.tables.map((x) => [x.name, x]));
      for (const name of await yuklemeSirasi(t, [...byName.keys()])) {
        const table = byName.get(name);
        const target = await sutunlar(t, name);
        const cols = table.columns.map((c) => {
          const found = target.find((x) => x.name === c.name);
          if (!found) throw new Error(`${name}: hedefte "${c.name}" sütunu yok.`);
          return found;
        });
        const overriding = target.some((c) => c.identity) ? ' OVERRIDING SYSTEM VALUE' : '';
        const perStatement = Math.max(1, Math.floor(MAX_PARAMS / Math.max(1, cols.length)));

        for (let i = 0; i < table.rows.length; i += perStatement) {
          const chunk = table.rows.slice(i, i + perStatement);
          const params = [];
          const tuples = chunk.map((row) => {
            if (!Array.isArray(row) || row.length !== cols.length) throw new Error(`${name}: bozuk satır.`);
            const cells = cols.map((c, k) => {
              params.push(row[k]);
              return c.type === 'bytea' ? `decode($${params.length}, 'base64')` : `$${params.length}::${c.type}`;
            });
            return `(${cells.join(', ')})`;
          });
          await t.run(
            `INSERT INTO ${q(name)} (${cols.map((c) => q(c.name)).join(', ')})${overriding} VALUES ${tuples.join(', ')}`,
            params,
          );
        }

        // Kimlik sayaçları: sıradaki numara yüklenen en büyük numaradan sonra gelsin.
        for (const c of target.filter((x) => x.identity)) {
          const max = (await t.get(`SELECT MAX(${q(c.name)})::text AS m FROM ${q(name)}`)).m;
          if (max !== null) {
            await t.run('SELECT setval(pg_get_serial_sequence($1, $2), $3::bigint, true)', [q(name), c.name, max]);
          }
        }

        const loaded = (await t.get(`SELECT COUNT(*)::int AS n FROM ${q(name)}`)).n;
        counts[name] = { beklenen: table.rowCount, yuklenen: loaded };
        if (loaded !== table.rowCount) ok = false;
      }

      // Tek bir tablo bile eksikse işlem geri alınır: yarım yüklenmiş veritabanı bırakılmaz.
      if (!ok) throw MISMATCH;
    });
  } catch (err) {
    if (err !== MISMATCH) throw err;
  }
  return { ok, counts };
}

async function main() {
  const source = process.argv[2];
  if (!source) {
    console.error('Kullanım: node araclar/betikler/12-24-2026-yedek-yukle.mjs <yedek-dosyası.json>');
    process.exit(2);
  }
  let db = null;
  try {
    db = await ortamdanBaglan();
    const { ok, counts } = await yedekYukle(db, path.resolve(source));
    const width = Math.max(...Object.keys(counts).map((k) => k.length), 5);
    console.log(`${'tablo'.padEnd(width)}  dosyada  yüklenen`);
    for (const [name, c] of Object.entries(counts)) {
      console.log(`${name.padEnd(width)}  ${String(c.beklenen).padStart(7)}  ${String(c.yuklenen).padStart(8)}${c.beklenen === c.yuklenen ? '' : '   <-- FARKLI'}`);
    }
    if (ok) console.log('Yükleme tamam: bütün tablolar dosyadaki sayılarla aynı.');
    else {
      console.error('Sayılar tutmadı: yükleme geri alındı, hedef veritabanına hiçbir şey yazılmadı.');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error('Yedek yüklenemedi:', temizIleti(err, process.env.DATABASE_URL));
    process.exitCode = 1;
  } finally {
    if (db) await db.close().catch(() => {});
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
