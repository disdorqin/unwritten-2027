// The frozen tavern JSON receipt was signed from a Windows checkout. Git
// normalizes text blobs to LF; reconstruct only that capture's line endings.
export const frozenTavernBytes = text => Buffer.from(text.replace(/\r?\n/g, '\r\n'), 'utf8');
