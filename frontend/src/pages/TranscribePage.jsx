import { useCallback, useRef, useState } from 'react';
import { apiService } from '../services/api';
import { useEngineInfo } from '../hooks/useEngineInfo';
import { useStats } from '../hooks/useJobs';
import { displayName, errorText, formatBytes, formatClock, formatSpan } from '../lib/format';
import { Pane, Workspace, useWorkspace } from '../components/layout/Workspace';
import { JobList } from '../components/JobList';
import { TranscribeOptions, DEFAULT_TRANSCRIBE_OPTIONS } from '../components/TranscribeOptions';
import { AUDIO_EXTENSIONS, Dropzone } from '../components/ui/Dropzone';
import { ErrorList } from '../components/ui/Feedback';
import { Word } from '../components/ui/Word';

const PANES = {
  side: [{ id: 'audio', title: 'Audio' }, { id: 'options', title: 'Options' }],
  main: [{ id: 'queue', title: 'Queue' }],
};

const statsNote = (stats) =>
  stats && [
    `${stats.running} running`,
    `${stats.queued} queued`,
    `${stats.done_today} done today`,
    stats.audio_seconds_today > 0 ? `${formatSpan(stats.audio_seconds_today)} of audio` : null,
  ].filter(Boolean).join(' · ');

export const TranscribePage = () => {
  const workspace = useWorkspace('transcribe', PANES);
  const engineInfo = useEngineInfo();
  const { stats, refetch: refetchStats } = useStats();
  const [ready, setReady] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [options, setOptions] = useState(DEFAULT_TRANSCRIBE_OPTIONS);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState([]);
  const refetchQueue = useRef(null);
  const onRefetchReady = useCallback((fn) => { refetchQueue.current = fn; }, []);

  const handleFiles = async (files) => {
    const valid = files.filter((f) => AUDIO_EXTENSIONS.includes(`.${f.name.split('.').pop().toLowerCase()}`));
    const rejected = files.filter((f) => !valid.includes(f));
    const newErrors = rejected.map((f) => `${f.name}: unsupported format`);
    setUploads(valid.map((f) => ({ name: f.name, progress: 0 })));

    for (const file of valid) {
      try {
        const result = await apiService.uploadAudio(file, (progress) =>
          setUploads((prev) => prev.map((u) => (u.name === file.name ? { ...u, progress } : u)))
        );
        setReady((prev) => (prev.some((r) => r.filename === result.filename) ? prev : [...prev, result]));
      } catch (err) {
        newErrors.push(`${file.name}: ${errorText(err, 'upload failed')}`);
      } finally {
        setUploads((prev) => prev.map((u) => (u.name === file.name ? { ...u, progress: 100 } : u)));
      }
    }
    setUploads([]);
    setErrors(newErrors);
  };

  const submitAll = async () => {
    setSubmitting(true);
    const failed = [];
    let queued = 0;
    for (const file of ready) {
      try {
        await apiService.createTranscribeJob(file.filename, {
          ...options,
          translate_to: options.translate_to || null,
          enhancement_prompt: options.enhancement_prompt.trim() || null,
          start_time: null,
          end_time: null,
        });
        queued += 1;
        setReady((prev) => prev.filter((r) => r.filename !== file.filename));
      } catch (err) {
        failed.push(`${displayName(file.filename)}: ${errorText(err, 'could not be queued')}`);
      }
    }
    setErrors(failed);
    setSubmitting(false);
    refetchQueue.current?.();
    refetchStats();
    // Errors show in the Audio pane; otherwise bring the queue into view.
    if (failed.length) workspace.show('audio');
    else if (queued) workspace.show('queue');
  };

  const totalSeconds = ready.reduce((sum, r) => sum + (r.duration || 0), 0);

  return (
    <Workspace
      workspace={workspace}
      sideContent={
        <>
          <Pane id="audio" title="Audio" grow="45%" flush>
            <div className="p-4 flex flex-col gap-4">
              <Dropzone onFiles={handleFiles} uploads={uploads} />
              <ErrorList errors={errors} onDismiss={() => setErrors([])} className="pt-caption" />
            </div>
            {ready.length > 0 && (
              <ul aria-label="Ready to queue" className="app-rows">
                {ready.map((file) => (
                  <li key={file.filename} className="app-row">
                    <span className="app-name" title={displayName(file.filename)}>{displayName(file.filename)}</span>
                    <span className="pt-quiet pt-tnum">
                      {[file.duration != null ? formatClock(file.duration) : null, formatBytes(file.size)].filter(Boolean).join(' · ')}
                    </span>
                    <Word quiet onClick={() => setReady((prev) => prev.filter((r) => r.filename !== file.filename))}>
                      Remove
                    </Word>
                  </li>
                ))}
              </ul>
            )}
          </Pane>
          <Pane id="options" title="Options" note="Apply to every file" grow="55%">
            <TranscribeOptions value={options} onChange={setOptions} engineInfo={engineInfo} />
          </Pane>
        </>
      }
      foot={
        <>
          <span className="pt-caption pt-quiet pt-tnum">
            {ready.length
              ? `${ready.length} file${ready.length === 1 ? '' : 's'}${totalSeconds ? ` · ${formatSpan(totalSeconds)}` : ''}`
              : 'No files yet'}
          </span>
          <Word onClick={submitAll} disabled={!ready.length || submitting} aria-busy={submitting || undefined}>
            {submitting ? 'Adding…' : 'Add to Queue'}
          </Word>
        </>
      }
    >
      <JobList
        paneId="queue"
        title="Queue"
        note={statsNote(stats)}
        jobType="transcribe"
        emptyText="Nothing queued yet. Added files show up here with live progress."
        onRefetchReady={onRefetchReady}
        runningCount={stats?.running ?? 0}
      />
    </Workspace>
  );
};
