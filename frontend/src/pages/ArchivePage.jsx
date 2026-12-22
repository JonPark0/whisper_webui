import { Workspace, useWorkspace } from '../components/layout/Workspace';
import { JobList } from '../components/JobList';

const PANES = { main: [{ id: 'archive', title: 'Archive' }] };

export default function ArchivePage() {
  const workspace = useWorkspace('archive', PANES);
  return (
    <Workspace workspace={workspace}>
      <JobList
        paneId="archive"
        title="Archive"
        note="Hidden from the queues until restored"
        mode="archive"
        emptyText="Nothing archived yet."
      />
    </Workspace>
  );
}
