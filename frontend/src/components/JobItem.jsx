import { InlineError, Progress } from './ui/Feedback';
import { Word, WordLink } from './ui/Word';
import { formatClock, formatSpan, jobTitle, parseUtc, relativeTime } from '../lib/format';

// The state in words, built only from what the API knows about the job.
const statusFor = (job, jobsAhead) => {
  switch (job.status) {
    case 'processing':
      return `Processing · ${Math.round(job.progress)}%${job.stage_message ? ` · ${job.stage_message}` : ''}`;
    case 'pending':
      if (jobsAhead == null) return 'Queued';
      return jobsAhead === 0 ? 'Queued · next up' : `Queued · ${jobsAhead} ahead`;
    case 'completed': {
      const start = parseUtc(job.started_at);
      const end = parseUtc(job.completed_at);
      if (!start || !end) return 'Done';
      const took = (end - start) / 1000;
      // Wall time includes Gemini clean-up when enabled, so only quote a
      // realtime factor for plain transcription jobs.
      const speed = job.audio_duration && took > 0 && !job.auto_enhance
        ? ` · ${Math.round(job.audio_duration / took)}× realtime`
        : '';
      return `Done in ${formatSpan(took)}${speed}`;
    }
    default:
      return '';
  }
};

const metaFor = (job, now) =>
  [
    job.audio_duration ? formatClock(job.audio_duration) : null,
    job.job_type === 'transcribe' && job.enable_timestamp ? 'Timestamps' : null,
    job.auto_enhance ? 'Gemini clean-up' : null,
    job.translate_to ? `→ ${job.translate_to}` : null,
    `#${job.id}`,
    relativeTime(job.created_at, now),
  ]
    .filter(Boolean)
    .join(' · ');

export const JobItem = ({ job, jobsAhead, now, onDownload, onArchive, onRestore, onDelete, selected, onToggle, selectDisabled }) => {
  const done = job.status === 'completed';
  const name = jobTitle(job);
  return (
    <li className="app-pick" aria-label={name}>
      <label className="app-pick__box pt-check">
        <input type="checkbox" checked={selected} disabled={selectDisabled} onChange={() => onToggle(job)} aria-label={`Select ${name} #${job.id}`} />
      </label>
      <div className="app-job">
        <div className="app-job__top">
          <h3 className="app-job__name" title={name}>{name}</h3>
          <div className="app-job__acts">
            {done && <WordLink to={`/jobs/${job.id}`}>View</WordLink>}
            {done && onDownload && <Word onClick={() => onDownload(job)}>Download</Word>}
            {done && onArchive && <Word quiet onClick={() => onArchive(job)}>Archive</Word>}
            {onRestore && <Word quiet onClick={() => onRestore(job)}>Restore</Word>}
            {onDelete && <Word quiet onClick={() => onDelete(job)}>Delete</Word>}
          </div>
        </div>
        {job.status === 'failed' && (
          <InlineError className="pt-caption">{job.error_message || 'Failed without an error message'}</InlineError>
        )}
        {job.status === 'processing' && (
          <Progress value={job.progress} label={`${name} progress`}>{statusFor(job, jobsAhead)}</Progress>
        )}
        <div className="pt-caption pt-tnum flex flex-wrap gap-x-4">
          {(done || job.status === 'pending') && <span>{statusFor(job, jobsAhead)}</span>}
          <span className="pt-quiet">{metaFor(job, now)}</span>
        </div>
      </div>
    </li>
  );
};
