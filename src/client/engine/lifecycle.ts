/** LIFO ownership scope for resources attached to one engine host. */
export class CleanupScope {
  private readonly stack: Array<() => void> = [];
  private closed = false;

  add(cleanup: () => void): () => void {
    if (this.closed) {
      cleanup();
      return () => undefined;
    }
    let active = true;
    this.stack.push(() => {
      if (!active) return;
      active = false;
      cleanup();
    });
    return () => { active = false; };
  }

  dispose(): unknown[] {
    if (this.closed) return [];
    this.closed = true;
    const errors: unknown[] = [];
    while (this.stack.length) {
      try { this.stack.pop()?.(); } catch (error) { errors.push(error); }
    }
    return errors;
  }
}
