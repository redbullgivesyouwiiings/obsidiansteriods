/**
 * Storage module for Obsidian Steroids
 * LocalStorage-based persistence with JSON export/import
 */
(function () {
  'use strict';

  const PREFIX = 'obsidian-steroids-';
  const DATA_VERSION = 1;
  const KNOWN_KEYS = ['nodes', 'connections', 'settings', 'customColors'];

  class Storage {
    constructor() {
      this.prefix = PREFIX;
      this.version = DATA_VERSION;
    }

    // ── Core CRUD ──────────────────────────────────────────────

    /**
     * Save data to localStorage under the prefixed key.
     * @param {string} key
     * @param {*} data - Will be JSON-serialized
     * @returns {boolean} true on success
     */
    save(key, data) {
      try {
        const payload = JSON.stringify({
          version: this.version,
          timestamp: Date.now(),
          data: data,
        });
        localStorage.setItem(this.prefix + key, payload);
        return true;
      } catch (err) {
        if (this._isQuotaError(err)) {
          console.error('[Storage] Quota exceeded while saving "' + key + '".');
        } else {
          console.error('[Storage] Error saving "' + key + '":', err);
        }
        return false;
      }
    }

    /**
     * Load data from localStorage.
     * @param {string} key
     * @returns {*} The stored data, or null if missing / corrupt
     */
    load(key) {
      try {
        const raw = localStorage.getItem(this.prefix + key);
        if (raw === null) return null;
        const parsed = JSON.parse(raw);
        // Future: run migrations based on parsed.version
        return parsed.data;
      } catch (err) {
        console.error('[Storage] Error loading "' + key + '":', err);
        return null;
      }
    }

    /**
     * Remove a single key from localStorage.
     * @param {string} key
     */
    remove(key) {
      localStorage.removeItem(this.prefix + key);
    }

    /**
     * Clear all app data (only keys with our prefix).
     */
    clear() {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(this.prefix)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) {
        localStorage.removeItem(k);
      });
    }

    // ── Export / Import ────────────────────────────────────────

    /**
     * Export all app data as a plain object.
     * @returns {object}
     */
    exportAll() {
      var out = {
        version: this.version,
        exportedAt: new Date().toISOString(),
      };
      var self = this;
      KNOWN_KEYS.forEach(function (key) {
        out[key] = self.load(key);
      });
      return out;
    }

    /**
     * Import data from a JSON object. Validates structure before writing.
     * @param {object} jsonData
     * @returns {{success: boolean, error?: string}}
     */
    importAll(jsonData) {
      if (!jsonData || typeof jsonData !== 'object') {
        return { success: false, error: 'Invalid data: expected an object.' };
      }
      if (typeof jsonData.version !== 'number') {
        return { success: false, error: 'Missing or invalid version field.' };
      }
      if (jsonData.version > this.version) {
        return {
          success: false,
          error:
            'Data version (' +
            jsonData.version +
            ') is newer than supported (' +
            this.version +
            '). Please update the app.',
        };
      }

      var self = this;
      var failed = [];
      KNOWN_KEYS.forEach(function (key) {
        if (jsonData[key] !== undefined) {
          var ok = self.save(key, jsonData[key]);
          if (!ok) failed.push(key);
        }
      });

      if (failed.length > 0) {
        return {
          success: false,
          error: 'Failed to save keys: ' + failed.join(', '),
        };
      }
      return { success: true };
    }

    /**
     * Trigger a browser download of all app data as a .json file.
     */
    exportToFile() {
      var data = this.exportAll();
      var json = JSON.stringify(data, null, 2);
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);

      var a = document.createElement('a');
      a.href = url;
      a.download =
        'obsidian-steroids-backup-' +
        new Date().toISOString().slice(0, 10) +
        '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    /**
     * Read a File object, parse JSON, and import via importAll.
     * @param {File} file
     * @returns {Promise<{success: boolean, error?: string}>}
     */
    importFromFile(file) {
      var self = this;
      return new Promise(function (resolve) {
        if (!file) {
          resolve({ success: false, error: 'No file provided.' });
          return;
        }
        var reader = new FileReader();
        reader.onload = function (e) {
          try {
            var jsonData = JSON.parse(e.target.result);
            var result = self.importAll(jsonData);
            resolve(result);
          } catch (err) {
            resolve({
              success: false,
              error: 'Invalid JSON file: ' + err.message,
            });
          }
        };
        reader.onerror = function () {
          resolve({ success: false, error: 'Could not read file.' });
        };
        reader.readAsText(file);
      });
    }

    // ── Utilities ──────────────────────────────────────────────

    /**
     * Returns an object with bytes used by this app and an estimate of total available.
     * @returns {{used: number, total: number, percentage: number}}
     */
    getStorageUsage() {
      var used = 0;
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key && key.startsWith(this.prefix)) {
          var val = localStorage.getItem(key) || '';
          // Each char is roughly 2 bytes in JS strings stored in localStorage
          used += (key.length + val.length) * 2;
        }
      }
      // Most browsers allow ~5 MB for localStorage
      var total = 5 * 1024 * 1024;
      return {
        used: used,
        total: total,
        percentage: total > 0 ? Math.round((used / total) * 10000) / 100 : 0,
      };
    }

    /** @private */
    _isQuotaError(err) {
      return (
        err instanceof DOMException &&
        (err.code === 22 ||
          err.code === 1014 ||
          err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
      );
    }
  }

  // Attach to namespace
  window.ObsidianSteroids = window.ObsidianSteroids || {};
  window.ObsidianSteroids.Storage = Storage;
})();
