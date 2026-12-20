// Each save is an immutable slot. A fork never replaces its source, even across tabs.
function transaction(mode, operation) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('mosaic-simulator', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('slots', { keyPath: 'id', autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('slots', mode);
        tx.onabort = () => reject(tx.error ?? Error('Save transaction aborted.'));
        const request = operation(tx.objectStore('slots'));
        tx.oncomplete = () => resolve(request.result);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export const listSlots = () => transaction('readonly', (store) => store.getAll());
export const addSlot = (name, archive) => transaction('readwrite', (store) => store.add({ name, archive }));
