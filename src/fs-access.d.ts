// Browser API bits TypeScript's DOM lib doesn't declare yet: File System Access, Document Picture-in-Picture.
interface Window {
  documentPictureInPicture?: { requestWindow(options?: { width?: number; height?: number }): Promise<Window> };
  showDirectoryPicker(options?: { id?: string; mode?: 'read' | 'readwrite' }): Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker(options?: {
    suggestedName?: string;
    types?: { description?: string; accept: Record<string, string[]> }[];
  }): Promise<FileSystemFileHandle>;
}
