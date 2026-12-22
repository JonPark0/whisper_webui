import { useEffect, useState } from 'react';
import { apiService } from '../services/api';
import { useDebounced, useJobs, useNow } from '../hooks/useJobs';
import { downloadBlob, errorText, jobTitle, stem } from '../lib/format';
import { JobItem } from './JobItem';
import { InlineError } from './ui/Feedback';
import { SearchField } from './ui/Field';
import { Pagination } from './ui/Pagination';
import { useConfirm } from './ui/Sheet';
import { Pane } from './layout/Workspace';

const PAGE_SIZE = 10;

/**
 * A searchable, paginated list of jobs in a pane of its own.
 * mode: 'active' (Archive action) | 'archive' (Restore action).
 */
export const JobList = ({ paneId, title, note, jobType, mode = 'active', emptyText, onRefetchReady, runningCount = 0 }) => {
  const confirm = useConfirm();
  const now = useNow();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState(null);
  const q = useDebounced(search.trim());

  useEffect(() => { setPage(1); }, [q]);

  const filters = { archived: mode === 'archive' ? 1 : 0, ...(jobType ? { job_type: jobType } : {}), ...(q ? { q } : {}) };
  const { jobs, total, pageCount, loading, error, refetch } = useJobs(filters, { page, pageSize: PAGE_SIZE });

  useEffect(() => { onRefetchReady?.(refetch); }, [onRefetchReady, refetch]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const run = async (fn, failure) => {
    setActionError(null);
    try {
      await fn();
      refetch();
    } catch (err) {
      setActionError(errorText(err, failure));
    }
  };

  // Queue position for pending jobs: running jobs plus older pending jobs on
  // this page (the list is newest-first).
  const pendingOldestFirst = jobs.filter((j) => j.status === 'pending').map((j) => j.id).sort((a, b) => a - b);
  const jobsAhead = (job) => runningCount + pendingOldestFirst.indexOf(job.id);

  const handlers = {
    onDownload: (job) => run(async () => {
      const blob = await apiService.downloadResult(job.id);
      downloadBlob(blob, `${stem(jobTitle(job)).replace(' — clean-up', '_clean-up')}.md`);
    }, 'Download failed'),
    ...(mode === 'archive'
      ? { onRestore: (job) => run(() => apiService.unarchiveJob(job.id), 'Could not restore the job') }
      : { onArchive: (job) => run(() => apiService.archiveJob(job.id), 'Could not archive the job') }),
    onDelete: async (job) => {
      const ok = await confirm({
        title: `Delete job #${job.id}?`,
        body: job.status === 'completed'
          ? 'The transcript file is deleted permanently. This cannot be undone.'
          : 'The job is removed from the list. This cannot be undone.',
        confirmLabel: 'Delete',
      });
      if (ok) run(() => apiService.deleteJob(job.id), 'Could not delete the job');
    },
  };

  return (
    <Pane
      id={paneId}
      title={title}
      note={note}
      actions={<SearchField value={search} onChange={setSearch} label={`Search ${title.toLowerCase()}`} />}
      busy={loading}
      flush
    >
      {actionError && <InlineError className="px-4 py-3" onDismiss={() => setActionError(null)}>{actionError}</InlineError>}
      {error && <InlineError className="px-4 py-3">Could not load jobs: {error}</InlineError>}
      <ul className="app-rows">
        {jobs.map((job) => (
          <JobItem
            key={job.id}
            job={job}
            now={now}
            jobsAhead={job.status === 'pending' ? jobsAhead(job) : undefined}
            {...handlers}
          />
        ))}
      </ul>
      {!loading && !error && jobs.length === 0 && (
        <p className="pt-quiet m-0 p-4">{q ? `No jobs match “${q}”.` : emptyText}</p>
      )}
      <Pagination page={page} pageCount={pageCount} onChange={setPage} />
      <p className="sr-only" aria-live="polite">{total} jobs</p>
    </Pane>
  );
};
