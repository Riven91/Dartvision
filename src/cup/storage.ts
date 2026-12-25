import type { Cup } from './model'
import { check } from './state'
type RecordCup = { cup: Cup; backup?: Cup; undo?: Cup }
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('dartvision-cups', 2)
    req.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) req.result.createObjectStore('cups')
      if (event.oldVersion < 2) req.result.createObjectStore('boards')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export async function all() {
  const db = await open()
  return new Promise<Cup[]>((resolve, reject) => {
    const req = db.transaction('cups').objectStore('cups').getAll()
    req.onsuccess = () => {
      const items: Cup[] = []
      for (const x of req.result as RecordCup[]) {
        try {
          items.push(check(x.cup))
        } catch {
          try {
            items.push({ ...check(x.backup!), revision: x.cup.revision })
            alert('Sicherung wiederhergestellt')
          } catch {
            alert('Beschädigter Turnierstand übersprungen')
          }
        }
      }
      resolve(items.sort((a, b) => b.started - a.started))
    }
    req.onerror = () => reject(req.error)
    db.close()
  })
}
export async function persist(c: Cup, action = '') {
  const db = await open()
  return new Promise<Cup>((resolve, reject) => {
    const tx = db.transaction(['cups', 'boards'], 'readwrite'),
      store = tx.objectStore('cups'),
      boards = tx.objectStore('boards'),
      lease = boards.get('main'),
      req = store.get(c.id)
    let next = c
    req.onsuccess = () => {
      const prev = req.result as RecordCup | undefined
      if ((prev?.cup.revision ?? 0) !== c.revision) {
        tx.abort()
        return
      }
      if (lease.result === c.id) boards.delete('main')
      if (action === 'delete') {
        store.delete(c.id)
        return
      }
      const source = action === 'undo' ? prev?.undo : action === 'restore' ? prev?.backup : c
      if (!source) {
        reject(Error('Keine Sicherung verfügbar'))
        tx.abort()
        return
      }
      next = { ...source, revision: c.revision + 1 }
      if (next.active && !next.active.pausedAt && next.status === 'Läuft') {
        if (lease.result && lease.result !== c.id) {
          reject(Error('Board belegt. Zuerst das laufende Match im anderen Turnier pausieren.'))
          tx.abort()
          return
        }
        boards.put(c.id, 'main')
      }
      store.put(
        {
          cup: next,
          backup: prev?.cup,
          undo:
            action === 'admin' || action === 'restore'
              ? prev?.cup
              : action === 'undo'
                ? undefined
                : prev?.undo,
        },
        c.id,
      )
    }
    tx.oncomplete = () => resolve(next)
    tx.onabort = () => reject(Error('Speicherfehler oder Änderung in anderem Tab. Bitte neu laden.'))
    db.close()
  })
}
