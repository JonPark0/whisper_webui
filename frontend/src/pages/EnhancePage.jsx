import { useCallback, useEffect, useRef, useState } from 'react';
import { apiService } from '../services/api';
import { useEngineInfo } from '../hooks/useEngineInfo';
import { useDebounced, useJobs, useNow } from '../hooks/useJobs';
import { errorText, formatClock, jobTitle, relativeTime } from '../lib/format';
import { Pane, Workspace, useWorkspace } from '../components/layout/Workspace';
import { JobList } from '../components/JobList';
import { GEMINI_MISSING, TRANSLATION_OPTIONS } from '../components/TranscribeOptions';
import { ErrorList } from '../components/ui/Feedback';
import { SearchField, SelectField, TextArea } from '../components/ui/Field';
import { Pagination } from '../components/ui/Pagination';
import { Word } from '../components/ui/Word';

const PAGE_SIZE = 8;

const PANES = {
  side: [{ id: 'transcripts', title: 'Transcripts' }, { id: 'options', title: 'Options' }],
  main: [{ id: 'queue', title: 'Queue' }],
};

export const EnhancePage = () => {
  const workspace = useWorkspace('enhance', PANES);
  const engineInfo = useEngineInfo();
  const now = useNow();
  const [selected, setSelected] = useState([]);
  const [translateTo, setTranslateTo] = useState('');
  const [prompt, setPrompt] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState([]);
  const refetchQueue = useRef(null);
  const onRefetchReady = useCallback((fn) => { refetchQueue.current = fn; }, []);
  const q = useDebounced(search.trim());
  useEffect(() => { setPage(1); }, [q]);

  const { jobs, total, pageCount, loading } = useJobs(
    { job_type: 'transcribe', status: 'completed', archived: 0, ...(q ? { q } : {}) },
    { page, pageSize: PAGE_SIZE, interval: 10000 }
  );
  const enhancerUnavailable = engineInfo?.enhancer_configured === false;

  const toggle = (id) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async () => {
    setSubmitting(true);
    const failed = [];
    for (const id of selected) {
      try {
        await apiService.createEnhanceJob(id, {
          translate_to: translateTo || null,
          enhancement_prompt: prompt.trim() || null,
        });
        setSelected((prev) => prev.filter((x) => x !== id));
      } catch (err) {
        failed.push(`#${id}: ${errorText(err, 'could not be queued')}`);
      }
    }
    setErrors(failed);
    setSubmitting(false);
    refetchQueue.current?.();
    workspace.show(failed.length ? 'transcripts' : 'queue');
  };

  return (
    <Workspace
      workspace={workspace}
      sideContent={
        <>
          <Pane
            id="transcripts"
            title="Transcripts"
            actions={<SearchField value={search} onChange={setSearch} label="Search transcripts" />}
            busy={loading}
            flush
          >
            <ErrorList errors={errors} onDismiss={() => setErrors([])} className="pt-caption px-4 py-3" />
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="sr-only">Transcripts to clean up</legend>
              <ul className="app-rows">
                {jobs.map((job) => (
                  <li key={job.id}>
                    <label className="app-row pt-check cursor-pointer !h-auto py-1.5">
                      <input type="checkbox" checked={selected.includes(job.id)} onChange={() => toggle(job.id)} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="app-name" title={jobTitle(job)}>{jobTitle(job)}</span>
                        <span className="pt-quiet pt-tnum">
                          {[job.audio_duration ? formatClock(job.audio_duration) : null, job.enable_timestamp ? 'Timestamps' : null,
                            job.auto_enhance ? 'already cleaned up' : null, `#${job.id}`, relativeTime(job.completed_at, now)]
                            .filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
            {!loading && jobs.length === 0 && (
              <p className="pt-quiet m-0 p-4">{q ? `No transcripts match “${q}”.` : 'No finished transcripts yet.'}</p>
            )}
            <Pagination page={page} pageCount={pageCount} onChange={setPage} />
            <p className="sr-only" aria-live="polite">{total} transcripts</p>
          </Pane>
          <Pane id="options" title="Options">
            <div className="flex flex-col gap-6">
              {enhancerUnavailable && <p className="pt-hint">{GEMINI_MISSING}</p>}
              <SelectField
                label="Translate to"
                help="Gemini translates the cleaned-up transcript."
                value={translateTo}
                onChange={(e) => setTranslateTo(e.target.value)}
                options={TRANSLATION_OPTIONS}
              />
              <TextArea
                label="Extra instructions (optional)"
                help="Added to the default clean-up instructions."
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>
          </Pane>
        </>
      }
      foot={
        <>
          <span className="pt-caption pt-quiet pt-tnum">
            {selected.length ? `${selected.length} selected` : 'Select transcripts to clean up'}
          </span>
          <Word onClick={submit} disabled={!selected.length || enhancerUnavailable || submitting} aria-busy={submitting || undefined}>
            {submitting ? 'Adding…' : 'Clean Up'}
          </Word>
        </>
      }
    >
      <JobList paneId="queue" title="Queue" jobType="enhance" emptyText="No clean-up jobs yet." onRefetchReady={onRefetchReady} />
    </Workspace>
  );
};
