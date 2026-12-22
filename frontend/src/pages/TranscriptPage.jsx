import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiService } from '../services/api';
import { useEngineInfo } from '../hooks/useEngineInfo';
import {
  downloadBlob, errorText, formatClock, formatDate, formatSpan, jobTitle, parseUtc, stem,
} from '../lib/format';
import { contentBody, parseSegments, toPlainText, toSrt } from '../lib/transcript';
import { TranscriptSegment } from '../components/TranscriptSegment';
import { Pane, Workspace, useWorkspace } from '../components/layout/Workspace';
import { InlineError, Progress } from '../components/ui/Feedback';
import { SearchField } from '../components/ui/Field';
import { Icon } from '../components/ui/Icon';
import { Word, WordLink } from '../components/ui/Word';

const SPEEDS = [1, 1.25, 1.5, 2];
const MANUAL_SCROLL_PAUSE_MS = 4000;

const PANES = {
  side: [{ id: 'details', title: 'Details' }, { id: 'export', title: 'Export' }],
  main: [{ id: 'transcript', title: 'Transcript' }],
  initial: 'transcript',
};
const STATUS = { pending: 'Queued', processing: 'Processing', completed: 'Done', failed: 'Failed' };

// Its own route, so a transcript can be bookmarked and shared.
export const TranscriptPage = () => {
  const { jobId } = useParams();
  const workspace = useWorkspace('transcript', PANES);
  const engineInfo = useEngineInfo();
  const [job, setJob] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const audioRef = useRef(null);
  const segmentRefs = useRef({});
  const lastManualScroll = useRef(0);

  // Load the job; keep polling until it finishes, then load the transcript.
  useEffect(() => {
    let cancelled = false;
    let timer;
    const load = async () => {
      try {
        const j = await apiService.getJob(jobId);
        if (cancelled) return;
        setJob(j);
        if (j.status === 'completed') {
          const r = await apiService.getJobResult(jobId);
          if (!cancelled) setResult(r);
        } else if (j.status !== 'failed') {
          timer = setTimeout(load, 3000);
        }
      } catch (err) {
        if (!cancelled) setError(errorText(err, 'Could not load this job'));
      }
    };
    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [jobId]);

  const segments = useMemo(() => (result ? parseSegments(result.content) : []), [result]);
  const matches = useMemo(
    () => (query ? segments.filter((s) => s.text.toLowerCase().includes(query.toLowerCase())) : []),
    [segments, query]
  );
  const activeId = segments.find((s) => time >= s.start && time < Math.max(s.end, s.start + 1))?.id;

  // Follow playback, unless the reader scrolled on their own recently.
  useEffect(() => {
    const onScroll = () => { lastManualScroll.current = Date.now(); };
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('touchmove', onScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', onScroll);
      window.removeEventListener('touchmove', onScroll);
    };
  }, []);
  useEffect(() => {
    if (activeId == null || !playing) return;
    if (Date.now() - lastManualScroll.current < MANUAL_SCROLL_PAUSE_MS) return;
    segmentRefs.current[activeId]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeId, playing]);

  useEffect(() => { setMatchIndex(0); }, [query]);
  const nextMatch = () => {
    if (!matches.length) return;
    const m = matches[matchIndex % matches.length];
    segmentRefs.current[m.id]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setMatchIndex((i) => i + 1);
  };

  const seek = (seconds) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    setTime(seconds);
    audio.play().catch(() => {});
  };
  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };
  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const title = job ? jobTitle(job) : '';
  const base = stem(title).replace(' — clean-up', '_clean-up');
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(toPlainText(result.content, segments));
      setNotice({ text: 'Transcript copied to the clipboard.' });
    } catch {
      setNotice({ error: true, text: 'The browser blocked clipboard access.' });
    }
  };
  const downloadMd = async () => {
    try {
      downloadBlob(await apiService.downloadResult(jobId), `${base}.md`);
    } catch (err) {
      setNotice({ error: true, text: errorText(err, 'Download failed') });
    }
  };
  const downloadText = (text, ext, type) => downloadBlob(new Blob([text], { type }), `${base}.${ext}`);
  const cleanUp = async () => {
    try {
      await apiService.createEnhanceJob(Number(jobId), {});
      setNotice({ text: 'Clean-up queued. Follow it on the Enhance page.', link: '/enhance' });
    } catch (err) {
      setNotice({ error: true, text: errorText(err, 'Could not queue the clean-up') });
    }
  };

  const started = parseUtc(job?.started_at);
  const finished = parseUtc(job?.completed_at);
  const enhance = job?.job_type === 'enhance';
  const hasPlayer = job?.job_type === 'transcribe' && segments.length > 0;
  const canCleanUp = job?.job_type === 'transcribe' && engineInfo?.enhancer_configured;

  const facts = job ? [
    ['File', title],
    ['Status', STATUS[job.status] || job.status],
    ['Length', job.audio_duration ? formatClock(job.audio_duration) : null],
    ['Made by', enhance ? 'Gemini clean-up' : engineInfo?.engine],
    ['Lines', segments.length || null],
    [enhance ? 'Cleaned up' : 'Transcribed', finished && job.status === 'completed' ? formatDate(job.completed_at) : null],
    ['Took', started && finished ? formatSpan((finished - started) / 1000) : null],
  ].filter(([, value]) => value != null && value !== '') : [];

  const player = hasPlayer && (
    <div className="app-player">
      <Word onClick={togglePlay} icon={<Icon name={playing ? 'pause' : 'play'} />}>{playing ? 'Pause' : 'Play'}</Word>
      <span className="app-player__seek">
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Seek"
          aria-valuetext={formatClock(time)}
          className="pt-slider"
        />
      </span>
      <span className="pt-caption pt-tnum">{formatClock(time)} / {formatClock(duration)}</span>
      <Word onClick={cycleSpeed} title="Playback speed" className="pt-tnum">
        {`${Number.isInteger(speed) ? speed.toFixed(1) : speed}×`}
      </Word>
      <audio
        ref={audioRef}
        src={result.audio_url}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </div>
  );

  return (
    <Workspace
      workspace={workspace}
      sideContent={
        <>
          <Pane id="details" title="Details">
            <dl className="app-facts pt-tnum">
              {facts.map(([label, value]) => [<dt key={label}>{label}</dt>, <dd key={`${label}-v`}>{value}</dd>])}
            </dl>
          </Pane>
          <Pane id="export" title="Export">
            {result ? (
              <div className="flex flex-col items-start gap-2">
                <Word onClick={copyText}>Copy Text</Word>
                <Word onClick={downloadMd}>Download .md</Word>
                {segments.length > 0 && <Word onClick={() => downloadText(toSrt(segments), 'srt', 'application/x-subrip')}>Download .srt</Word>}
                <Word onClick={() => downloadText(toPlainText(result.content, segments), 'txt', 'text/plain')}>Download .txt</Word>
                {canCleanUp && <Word onClick={cleanUp}>Clean Up with Gemini</Word>}
                {notice && (notice.error ? (
                  <InlineError className="pt-caption" onDismiss={() => setNotice(null)}>{notice.text}</InlineError>
                ) : (
                  <p className="pt-caption m-0 flex flex-wrap items-baseline gap-x-4" role="status">
                    <span>{notice.text}</span>
                    {notice.link && <WordLink to={notice.link}>Open</WordLink>}
                    <Word quiet onClick={() => setNotice(null)}>Dismiss</Word>
                  </p>
                ))}
              </div>
            ) : (
              <p className="pt-hint">Available once the transcript is done.</p>
            )}
          </Pane>
        </>
      }
    >
      <Pane
        id="transcript"
        title="Transcript"
        heading={
          <>
            <WordLink quiet to={enhance ? '/enhance' : '/'}>Back</WordLink>
            <h2 className="pt-pane__title pt-mono min-w-0 truncate" title={title}>{title || 'Transcript'}</h2>
          </>
        }
        note={query ? `${matches.length} match${matches.length === 1 ? '' : 'es'} · Enter for next` : undefined}
        actions={hasPlayer && (
          <form className="contents" onSubmit={(e) => { e.preventDefault(); nextMatch(); }}>
            <SearchField value={query} onChange={setQuery} placeholder="Find" label="Find in transcript" />
          </form>
        )}
        bar={player}
        flush={segments.length > 0}
      >
        {error && <InlineError>{error}</InlineError>}
        {!error && !job && <p className="pt-quiet m-0">Loading…</p>}
        {job?.status === 'completed' && !result && !error && (
          <p className="pt-quiet m-0" aria-live="polite">Loading the transcript…</p>
        )}
        {job?.status === 'failed' && <InlineError>{job.error_message || 'Failed without an error message'}</InlineError>}
        {(job?.status === 'pending' || job?.status === 'processing') && (
          <Progress value={job.progress} label="Job progress">
            {job.status === 'pending' ? 'Queued' : `Processing · ${Math.round(job.progress)}%${job.stage_message ? ` · ${job.stage_message}` : ''}`}
          </Progress>
        )}
        {segments.map((seg) => (
          <TranscriptSegment
            key={seg.id}
            ref={(el) => { segmentRefs.current[seg.id] = el; }}
            segment={seg}
            active={seg.id === activeId}
            query={query}
            onSeek={seek}
          />
        ))}
        {result && segments.length === 0 && (
          <article className="app-prose">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{contentBody(result.content)}</ReactMarkdown>
          </article>
        )}
      </Pane>
    </Workspace>
  );
};
