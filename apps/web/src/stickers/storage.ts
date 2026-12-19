import type { Job } from './model';

// Independent recovery slot. Wait for transaction completion before showing Saved.
export function recovery(job?: Job): Promise<Job | undefined> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('charm-photo-stickers',1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('drafts',job ? 'readwrite' : 'readonly');
      const store = tx.objectStore('drafts');
      const read = job ? undefined : store.get('current');
      if (job) store.put(job,'current');
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
