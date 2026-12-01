// Рекорды долины: по каждому виду — три лучших трофея охотников этого сервера (GET /records). Свои лучшие трофеи
// игра отправляет туда при входе в долину и после каждого трофея (POST /records): базы на бесплатном плане нет,
// и после сна сервера рекорды собираются заново из того, что пришлют охотники.
import { ANIMAL_BY_ID } from '../shared/data.js';
import { medalOf } from '../shared/logic.js';

export const recs = { list: {}, at: 0, ok: false, busy: false };
const hooks = new Set();
/** Подписка на обновление рекордов (стена трофеев на кордоне, журнал). */
export const onRecords = (fn) => hooks.add(fn);
/** Свои лучшие трофеи — по виду: вес трофея с лучшей оценкой и сама оценка. */
export function myBest(profile) {
  return Object.entries(profile.journal || {})
    .filter(([sp, j]) => j && j.n && j.best && ANIMAL_BY_ID[sp])
    .map(([sp, j]) => ({ sp, w: j.bw || j.best, score: j.score || 0, medal: medalOf(j.score || 0) }));
}
/** Отправить свои лучшие (если есть имя) и получить таблицу. Без сети — тихо остаётся прежняя. */
export async function syncRecords(profile, send = true) {
  if (recs.busy) return recs;
  recs.busy = true;
  try {
    const name = (profile.name || '').trim();
    const list = send && name ? myBest(profile) : [];
    const r = await fetch('records', list.length ? { method: 'POST', body: JSON.stringify({ name, list }) } : { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    recs.list = j && typeof j.list === 'object' ? j.list : {};
    recs.at = (j && j.at) || 0;
    recs.ok = true;
  } catch {
    recs.ok = false;
  } finally {
    recs.busy = false;
  }
  for (const f of hooks) f(recs);
  return recs;
}
