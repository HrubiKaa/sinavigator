import type { Day, TrackPoint } from '../core/track/types';

/** What the recorder needs from a storage. The mobile app can bring its own version later. */
export type TrackStore = {
  saveDay(day: Day): Promise<void>;
  getDay(id: string): Promise<Day | undefined>;
  listDays(): Promise<Day[]>;
  addPoint(dayId: string, point: TrackPoint): Promise<void>;
  getPoints(dayId: string): Promise<TrackPoint[]>;
};

const done = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

export async function openStore(): Promise<TrackStore> {
  const open = indexedDB.open('sinavigator', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('days', { keyPath: 'id' });
    open.result.createObjectStore('points', { autoIncrement: true }).createIndex('day', 'day');
  };
  const db = await done(open);
  return {
    async saveDay(day) {
      const tx = db.transaction('days', 'readwrite');
      tx.objectStore('days').put(day);
      await committed(tx);
    },
    getDay: (id) => done(db.transaction('days').objectStore('days').get(id) as IDBRequest<Day | undefined>),
    listDays: () => done(db.transaction('days').objectStore('days').getAll() as IDBRequest<Day[]>),
    async addPoint(day, p) {
      const tx = db.transaction('points', 'readwrite');
      tx.objectStore('points').add({ day, ...p });
      await committed(tx);
    },
    async getPoints(day) {
      const rows = (await done(db.transaction('points').objectStore('points').index('day').getAll(day))) as (TrackPoint & { day: string })[];
      return rows.map(({ t, lat, lon, alt, acc, speed }) => ({ t, lat, lon, alt, acc, speed })).sort((a, b) => a.t - b.t);
    },
  };
}
