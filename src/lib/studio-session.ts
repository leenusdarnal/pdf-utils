/**
 * In-memory handoff for the active PDF when Studio opens a dedicated route.
 * The File is never persisted or sent to a server.
 */
let studioFile: File | null = null;

export function setStudioFile(file: File | null): void {
  studioFile = file;
}

export function getStudioFile(): File | null {
  return studioFile;
}

export function clearStudioFile(): void {
  studioFile = null;
}
