type Handler = (data: any) => void;

/** Tiny event bus used by systems and level scripts. */
export class Events {
  private map = new Map<string, Set<Handler>>();
  on(name: string, fn: Handler) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name)!.add(fn);
    return () => this.map.get(name)?.delete(fn);
  }
  emit(name: string, data?: any) {
    this.map.get(name)?.forEach((fn) => fn(data));
  }
  clear() {
    this.map.clear();
  }
}
