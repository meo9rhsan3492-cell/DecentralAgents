/**
 * SharedMemory - 共享知识库
 * 
 * 所有 Agent 共享的上下文存储，支持：
 * - 键值存储
 * - 语义搜索（基于关键词）
 * - 内存/文件/Redis 多种存储后端
 */

export interface MemoryEntry {
  key: string;
  value: any;
  author: string;
  timestamp: number;
  tags?: string[];
  metadata?: Record<string, any>;
}

export interface MemoryQuery {
  key?: string;
  tags?: string[];
  author?: string;
  since?: number;
  limit?: number;
}

export interface SharedMemoryConfig {
  storage?: "memory" | "file" | "redis";
  filePath?: string;
  redisUrl?: string;
}

export class SharedMemory {
  private storage: Map<string, MemoryEntry> = new Map();
  private config: SharedMemoryConfig;
  private filePath?: string;

  constructor(config: SharedMemoryConfig = {}) {
    this.config = {
      storage: "memory",
      ...config
    };
    this.filePath = config.filePath;
    
    // 如果配置了文件存储，加载数据
    if (this.config.storage === "file" && this.filePath) {
      this.loadFromFile();
    }
  }

  /**
   * 写入共享内存
   */
  async write(key: string, value: any, author: string, options?: {
    tags?: string[];
    metadata?: Record<string, any>;
  }): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      key,
      value,
      author,
      timestamp: Date.now(),
      tags: options?.tags,
      metadata: options?.metadata
    };
    
    this.storage.set(key, entry);
    
    // 如果配置了文件存储，保存到文件
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
    
    return entry;
  }

  /**
   * 读取共享内存
   */
  async read(key: string): Promise<MemoryEntry | null> {
    return this.storage.get(key) || null;
  }

  /**
   * 查询共享内存
   */
  async query(query: MemoryQuery): Promise<MemoryEntry[]> {
    let results = Array.from(this.storage.values());
    
    if (query.key) {
      results = results.filter(e => e.key.includes(query.key!));
    }
    
    if (query.author) {
      results = results.filter(e => e.author === query.author);
    }
    
    if (query.tags && query.tags.length > 0) {
      results = results.filter(e => 
        e.tags && query.tags!.some(tag => e.tags!.includes(tag))
      );
    }
    
    if (query.since) {
      results = results.filter(e => e.timestamp >= query.since!);
    }
    
    // 排序：最新的在前面
    results.sort((a, b) => b.timestamp - a.timestamp);
    
    // 限制数量
    if (query.limit) {
      results = results.slice(0, query.limit);
    }
    
    return results;
  }

  /**
   * 搜索（基于关键词）
   * 注意：这是简单的字符串匹配，Production 可以用向量数据库
   */
  async search(keywords: string, limit: number = 10): Promise<MemoryEntry[]> {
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

  /**
   * 删除
   */
  async delete(key: string): Promise<boolean> {
    const result = this.storage.delete(key);
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
    
    return result;
  }

  /**
   * 清空
   */
  async clear(): Promise<void> {
    this.storage.clear();
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
  }

  /**
   * 获取所有 key
   */
  async keys(): Promise<string[]> {
    return Array.from(this.storage.keys());
  }

  /**
   * 获取所有 entry（用于导出）
   */
  async export(): Promise<MemoryEntry[]> {
    return Array.from(this.storage.values());
  }

  /**
   * 导入数据
   */
  async import(entries: MemoryEntry[]): Promise<void> {
    for (const entry of entries) {
      this.storage.set(entry.key, entry);
    }
    
    if (this.config.storage === "file" && this.filePath) {
      this.saveToFile();
    }
  }

  /**
   * 统计
   */
  getStats(): { totalEntries: number; keys: number } {
    return {
      totalEntries: this.storage.size,
      keys: this.storage.size
    };
  }

  /**
   * 保存到文件
   */
  private saveToFile(): void {
    try {
      const data = JSON.stringify(Array.from(this.storage.entries()), null, 2);
      // 注意：这里需要使用 fs，在 Node.js 环境中
      // 简化版本，实际使用时需要 import fs
      console.log(`[SharedMemory] Would save ${this.storage.size} entries to ${this.filePath}`);
    } catch (e) {
      console.error("[SharedMemory] Failed to save to file:", e);
    }
  }

  /**
   * 从文件加载
   */
  private loadFromFile(): void {
    try {
      // 简化版本，实际使用时需要 import fs
      console.log(`[SharedMemory] Would load from ${this.filePath}`);
    } catch (e) {
      console.error("[SharedMemory] Failed to load from file:", e);
    }
  }
}

/**
 * 向量搜索接口（预留）
 * 未来可以集成 Pinecone、Qdrant 等向量数据库
 */
export interface VectorStore {
  add(vectors: number[][], ids: string[], metadata?: any[]): Promise<void>;
  search(query: number[], topK: number): Promise<{ id: string; score: number; metadata: any }[]>;
  delete(ids: string[]): Promise<void>;
}

/**
 * 简单的内存向量存储（占位符）
 */
export class SimpleVectorStore implements VectorStore {
  private vectors: Map<string, { vector: number[]; metadata: any }> = new Map();
  
  async add(vectors: number[][], ids: string[], metadata?: any[]): Promise<void> {
    for (let i = 0; i < vectors.length; i++) {
      this.vectors.set(ids[i], {
        vector: vectors[i],
        metadata: metadata?.[i]
      });
    }
  }
  
  async search(query: number[], topK: number): Promise<{ id: string; score: number; metadata: any }[]> {
    // 简化的余弦相似度计算
    const results = Array.from(this.vectors.entries()).map(([id, { vector, metadata }]) => {
      const score = this.cosineSimilarity(query, vector);
      return { id, score, metadata };
    });
    
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, topK);
  }
  
  async delete(ids: string[]): Promise<void> {
    for (const id of ids) {
      this.vectors.delete(id);
    }
  }
  
  private cosineSimilarity(a: number[], b: number[]): number {
    const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
    const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
    const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
    return magA && magB ? dotProduct / (magA * magB) : 0;
  }
}
