import { useEffect, useRef, useState } from 'react';
import { apiService } from '../services/api';
import { useDebounced, useJobs, useNow } from '../hooks/useJobs';
import { downloadBlob, errorText, jobTitle, stem } from '../lib/format';
import { BulkBar } from './BulkBar';
import { JobItem } from './JobItem';
import { InlineError } from './ui/Feedback';
import { SearchField } from './ui/Field';
import { Pagination } from './ui/Pagination';
import { useConfirm } from './ui/Sheet';
import { Pane } from './layout/Workspace';

const PAGE_SIZE = 10;

/**
 * A searchable, paginated list of jobs in a pane of its own. The selection is
 * kept across pages and dropped when the search changes.
 * mode: 'active' (Archive action) | 'archive' (Restore action).
 */
export const JobList = ({ paneId, title, note, jobType, mode = 'active', emptyText, onRefetchReady, runningCount = 0 }) => {
  const confirm = useConfirm();
  const now = useNow();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState(null);
  const [picked, setPicked] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const q = useDebounced(search.trim());

  // A new search hides rows, so never leave hidden ones selected.
  useEffect(() => { setPage(1); setPicked([]); }, [q]);

  const filters = { archived: mode === 'archive' ? 1 : 0, ...(jobType ? { job_type: jobType } : {}), ...(q ? { q } : {}) };
  const { jobs, total, pageCount, loading, error, refetch } = useJobs(filters, { page, pageSize: PAGE_SIZE });

  useEffect(() => { onRefetchReady?.(refetch); }, [onRefetchReady, refetch]);
  // The page can change during a bulk action; always refresh the current one.
  const latestRefetch = useRef(refetch);
  useEffect(() => { latestRefetch.current = refetch; }, [refetch]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  // Jobs keep running while selected: prefer the polled copy over the picked one.
  const selection = picked.map((p) => jobs.find((j) => j.id === p.id) || p);
  const isPicked = (job) => picked.some((p) => p.id === job.id);
  const unpick = (ids) => setPicked((prev) => prev.filter((p) => !ids.includes(p.id)));
  const toggle = (job) => (isPicked(job) ? unpick([job.id]) : setPicked((prev) => [...prev, job]));
  const togglePage = (on) => {
    unpick(jobs.map((j) => j.id));
    if (on) setPicked((prev) => [...prev, ...jobs]);
  };

  // One request per job; what fails stays selected so it can be retried.
  const runBulk = async (targets, fn, failure) => {
    setActionError(null);
    setBulkBusy(true);
    const failed = [];
    for (const job of targets) {
      try {
        await fn(job.id);
        unpick([job.id]);
      } catch (err) {
        if (err?.response?.status === 404) unpick([job.id]); // already deleted elsewhere
        else failed.push(`#${job.id}: ${errorText(err, failure)}`);
      }
    }
    if (failed.length) setActionError(failed.join('; '));
    setBulkBusy(false);
    latestRefetch.current();
  };

  // Like the row action, only finished jobs can be archived.
  const movable = mode === 'archive' ? selection : selection.filter((j) => j.status === 'completed');
  const moveWord = mode === 'archive' ? 'Restore' : 'Archive';
  const move = {
    label: movable.length && movable.length < selection.length ? `${moveWord} ${movable.length} finished` : moveWord,
    disabled: movable.length === 0,
    onClick: () => (mode === 'archive'
      ? runBulk(movable, apiService.unarchiveJob, 'could not be restored')
      : runBulk(movable, apiService.archiveJob, 'could not be archived')),
  };
  const deletePicked = async () => {
    const n = selection.length;
    const ok = await confirm({
      title: `Delete ${n} ${n === 1 ? 'job' : 'jobs'}?`,
      body: 'The selected jobs, on every page, and their transcript files are deleted permanently. This cannot be undone.',
      confirmLabel: 'Delete',
    });
    if (ok) runBulk(selection, apiService.deleteJob, 'could not be deleted');
  };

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
      ? { onRestore: (job) => run(async () => { await apiService.unarchiveJob(job.id); unpick([job.id]); }, 'Could not restore the job') }
      : { onArchive: (job) => run(async () => { await apiService.archiveJob(job.id); unpick([job.id]); }, 'Could not archive the job') }),
    onDelete: async (job) => {
      const ok = await confirm({
        title: `Delete job #${job.id}?`,
        body: job.status === 'completed'
          ? 'The transcript file is deleted permanently. This cannot be undone.'
          : 'The job is removed from the list. This cannot be undone.',
        confirmLabel: 'Delete',
      });
      if (ok) run(async () => { await apiService.deleteJob(job.id); unpick([job.id]); }, 'Could not delete the job');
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
      {(jobs.length > 0 || picked.length > 0) && (
        <BulkBar
          count={picked.length}
          onPage={{ selected: jobs.filter(isPicked).length, total: jobs.length }}
          busy={bulkBusy}
          onTogglePage={togglePage}
          onClear={() => setPicked([])}
          move={move}
          onDelete={deletePicked}
        />
      )}
      <ul className="app-rows">
        {jobs.map((job) => (
          <JobItem
            key={job.id}
            job={job}
            now={now}
            jobsAhead={job.status === 'pending' ? jobsAhead(job) : undefined}
            selected={isPicked(job)}
            onToggle={toggle}
            selectDisabled={bulkBusy}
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
