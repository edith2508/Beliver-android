import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { AppShell } from './components/layout/AppShell';
import { TodayBriefView } from './components/brief/TodayBriefView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { CANVAS_IDLE_HIBERNATE_MS, computeCanvasRetentionDecision } from './lib/sectionMemory';

const SyllabusView = lazy(() =>
  import('./components/syllabus/SyllabusView').then((m) => ({ default: m.SyllabusView }))
);
const ResourceLibraryView = lazy(() =>
  import('./components/resources/ResourceLibraryView').then((m) => ({ default: m.ResourceLibraryView }))
);
const CanvasStudyView = lazy(() =>
  import('./components/canvas/CanvasStudyView').then((m) => ({ default: m.CanvasStudyView }))
);
const NotesView = lazy(() =>
  import('./components/notes/NotesView').then((m) => ({ default: m.NotesView }))
);
const StudyStudioView = lazy(() =>
  import('./components/practice/StudyStudioView').then((m) => ({ default: m.StudyStudioView }))
);

function SectionLoadingFallback() {
  return (
    <div className="h-full w-full flex items-center justify-center text-xs font-medium text-slate-500 dark:text-slate-400">
      Loading workspace module...
    </div>
  );
}

function WorkspaceRouter() {
  const { loaded, activeSection, canvasWorkspace, pipYoutube } = useStudy();
  const [canvasMounted, setCanvasMounted] = useState(activeSection === 'canvas');
  const canvasHiddenSinceRef = useRef<number | null>(null);

  // Only bypass idle Canvas hibernation when the user explicitly locked a window Keep-Awake
  // or has an active Picture-in-Picture video session running. Otherwise release heavy Canvas
  // DOM & WebView memory gracefully after CANVAS_IDLE_HIBERNATE_MS while preserving saved state.
  const hasProtectedBackgroundCanvas =
    (canvasWorkspace.lockedTabIds || []).length > 0 || Boolean(pipYoutube);

  useEffect(() => {
    if (activeSection === 'canvas') {
      canvasHiddenSinceRef.current = null;
      setCanvasMounted(true);
      return;
    }
    if (!canvasMounted || hasProtectedBackgroundCanvas) return;

    if (canvasHiddenSinceRef.current === null) {
      canvasHiddenSinceRef.current = Date.now();
    }
    const decision = computeCanvasRetentionDecision({
      activeSection,
      hasMountedOnce: canvasMounted,
      hiddenSinceMs: canvasHiddenSinceRef.current,
      nowMs: Date.now(),
      hibernateAfterMs: CANVAS_IDLE_HIBERNATE_MS,
    });
    if (!decision.keepMounted) {
      setCanvasMounted(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setCanvasMounted(false);
    }, decision.remainingWarmMs);
    return () => window.clearTimeout(timer);
  }, [activeSection, canvasMounted, hasProtectedBackgroundCanvas]);

  if (!loaded) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-slate-955 text-slate-600 dark:text-slate-300 text-sm font-medium">
        Loading BELIVER study workspace...
      </div>
    );
  }

  return (
    <AppShell>
      {activeSection === 'brief' && (
        <div data-workspace-section="brief" className="h-full">
          <ErrorBoundary fallbackTitle="Today's Brief" resetKey="brief">
            <TodayBriefView />
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'syllabus' && (
        <div data-workspace-section="syllabus" className="h-full">
          <ErrorBoundary fallbackTitle="Syllabus Matrix" resetKey="syllabus">
            <Suspense fallback={<SectionLoadingFallback />}>
              <SyllabusView />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'resources' && (
        <div data-workspace-section="resources" className="h-full">
          <ErrorBoundary fallbackTitle="Resource Library" resetKey="resources">
            <Suspense fallback={<SectionLoadingFallback />}>
              <ResourceLibraryView />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      {canvasMounted && (
        <div
          data-workspace-section="canvas"
          aria-hidden={activeSection !== 'canvas'}
          className={activeSection === 'canvas' ? 'h-full' : 'hidden'}
        >
          <ErrorBoundary fallbackTitle="Canvas Studio" resetKey="canvas">
            <Suspense fallback={<SectionLoadingFallback />}>
              <CanvasStudyView />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'notes' && (
        <div data-workspace-section="notes" className="h-full">
          <ErrorBoundary fallbackTitle="Smart Notes" resetKey="notes">
            <Suspense fallback={<SectionLoadingFallback />}>
              <NotesView />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'practice' && (
        <div data-workspace-section="practice" className="h-full">
          <ErrorBoundary fallbackTitle="Study Studio" resetKey="practice">
            <Suspense fallback={<SectionLoadingFallback />}>
              <StudyStudioView />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary fallbackTitle="BELIVER Workspace">
      <StudyProvider>
        <WorkspaceRouter />
      </StudyProvider>
    </ErrorBoundary>
  );
}
