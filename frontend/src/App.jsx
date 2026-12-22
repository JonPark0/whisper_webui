import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { TranscribePage } from './pages/TranscribePage';
import { EnhancePage } from './pages/EnhancePage';
import ArchivePage from './pages/ArchivePage';
import { TranscriptPage } from './pages/TranscriptPage';
import { Toolbar } from './components/layout/Toolbar';
import { ConfirmProvider } from './components/ui/Sheet';

function App() {
  return (
    <Router>
      <ConfirmProvider>
        <div className="app-shell">
          <Toolbar />
          <Routes>
            <Route path="/" element={<TranscribePage />} />
            <Route path="/enhance" element={<EnhancePage />} />
            <Route path="/archive" element={<ArchivePage />} />
            <Route path="/jobs/:jobId" element={<TranscriptPage />} />
          </Routes>
        </div>
      </ConfirmProvider>
    </Router>
  );
}

export default App;
