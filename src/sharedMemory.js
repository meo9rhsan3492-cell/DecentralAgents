/**
 * SharedMemory - 共享知识库
 */

class SharedMemory {
  constructor(config = {}) {
    this.storage = new Map();
    this.config = { storage: "memory", ...config };
    this.filePath = config.filePath;
  }

  async write(key, value, author, options = {}) {
    const entry = {
      key,
      value,
      author,
      timestamp: Date.now(),
      tags: options.tags,
      metadata: options.metadata
    };
    
    this.storage.set(key, entry);
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
    
    return entry;
  }

  async read(key) {
    return this.storage.get(key) || null;
  }

  async query(query = {}) {
    let results = Array.from(this.storage.values());
    
    if (query.key) {
      results = results.filter(e => e.key.includes(query.key));
    }
    
    if (query.author) {
      results = results.filter(e => e.author === query.author);
    }
    
    if (query.tags && query.tags.length > 0) {
      results = results.filter(e => 
        e.tags && query.tags.some(tag => e.tags.includes(tag))
      );
    }
    
    if (query.since) {
      results = results.filter(e => e.timestamp >= query.since);
    }
    
    results.sort((a, b) => b.timestamp - a.timestamp);
    
    if (query.limit) {
      results = results.slice(0, query.limit);
    }
    
    return results;
  }

  async search(keywords, limit = 10) {
    const results = Array.from(this.storage.values())
      .filter(e => {
        const text = JSON.stringify(e.value).toLowerCase();
        const key = e.key.toLowerCase();
        const kw = keywords.toLowerCase();
        return key.includes(kw) || text.includes(kw);
      })
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, limit);
    
    return results;
  }

  async delete(key) {
    const result = this.storage.delete(key);
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
    
    return result;
  }

  async clear() {
    this.storage.clear();
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
  }

  async keys() {
    return Array.from(this.storage.keys());
  }

  async export() {
    return Array.from(this.storage.values());
  }

  async import(entries) {
    for (const entry of entries) {
      this.storage.set(entry.key, entry);
    }
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
  }

  getStats() {
    return { totalEntries: this.storage.size, keys: this.storage.size };
  }

  saveToFile() {
    try {
      console.log(`[SharedMemory] Would save ${this.storage.size} entries to ${this.filePath}`);
    } catch (e) {
      console.error("[SharedMemory] Failed to save to file:", e);
    }
  }

  loadFromFile() {
    try {
      console.log(`[SharedMemory] Would load from ${this.filePath}`);
    } catch (e) {
      console.error("[SharedMemory] Failed to load from file:", e);
    }
  }
}

module.exports = { SharedMemory };
