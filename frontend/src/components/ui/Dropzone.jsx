import { useEffect, useRef, useState } from 'react';
import { Progress } from './Feedback';

export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.wma'];

const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');

// Palnarium Tools "DropZone": a band between two rules. The band is a button
// (Enter/Space opens the picker); drops are accepted on the whole page.
export const Dropzone = ({ onFiles, uploads = [], maxSizeLabel = '500 MB' }) => {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const uploading = uploads.find((u) => u.progress < 100);

  const accept = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length) onFiles(files);
  };
  const acceptRef = useRef(accept);
  useEffect(() => { acceptRef.current = accept; });

  useEffect(() => {
    const over = (e) => { if (hasFiles(e)) { e.preventDefault(); setDragOver(true); } };
    // relatedTarget is null only when the pointer leaves the window
    const leave = (e) => { if (!e.relatedTarget) setDragOver(false); };
    const drop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragOver(false);
      acceptRef.current(e.dataTransfer.files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      <button type="button" className={`pt-drop ${dragOver ? 'is-over' : ''}`} onClick={() => inputRef.current?.click()}>
        {uploading && !dragOver ? (
          <Progress value={uploading.progress} label={`Uploading ${uploading.name}`}>
            Uploading {uploading.name}
            {uploads.length > 1 && ` · ${uploads.indexOf(uploading) + 1} of ${uploads.length}`}
            {` · ${Math.round(uploading.progress)}%`}
          </Progress>
        ) : (
          <>
            <span className="text-ink">{dragOver ? 'Release to upload' : 'Drop audio files here, or browse'}</span>
            {!dragOver && <span>MP3, WAV, FLAC, AAC, OGG, M4A, WMA · up to {maxSizeLabel}</span>}
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={AUDIO_EXTENSIONS.join(',')}
        className="hidden"
        onChange={(e) => { accept(e.target.files); e.target.value = ''; }}
      />
    </>
  );
};
