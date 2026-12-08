import React, { useEffect, useRef, useState } from 'react';
import { StudyProvider, useStudy } from './context/StudyContext';
import { AppShell } from './components/layout/AppShell';
import { TodayBriefView } from './components/brief/TodayBriefView';
import { SyllabusView } from './components/syllabus/SyllabusView';
import { ResourceLibraryView } from './components/resources/ResourceLibraryView';
import { CanvasStudyView } from './components/canvas/CanvasStudyView';
import { NotesView } from './components/notes/NotesView';
import { StudyStudioView } from './components/practice/StudyStudioView';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AndroidPreviewStage } from './components/android/AndroidPreviewStage';
import { isNativeAndroid, shouldShowAndroidPreviewStage } from './lib/androidBridge';
import { CANVAS_IDLE_HIBERNATE_MS, computeCanvasRetentionDecision } from './lib/sectionMemory';

function WorkspaceRouter() {
  const { loaded, activeSection, canvasWorkspace } = useStudy();
  const [canvasMounted, setCanvasMounted] = useState(activeSection === 'canvas');
  const canvasHiddenSinceRef = useRef<number | null>(null);
  const hasPersistentDocOrDriveTabs = canvasWorkspace.tabs.some(
    (t) => t.kind === 'doc' || t.kind === 'web' || t.kind === 'youtube'
  );

  // Adaptive low-power Canvas lifecycle: keep warm while Drive/Doc/Video sessions are open so links & positions never refresh
  useEffect(() => {
    if (activeSection === 'canvas') {
      canvasHiddenSinceRef.current = null;
      setCanvasMounted(true);
      return;
    }
    if (!canvasMounted || hasPersistentDocOrDriveTabs) return;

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
  }, [activeSection, canvasMounted, hasPersistentDocOrDriveTabs]);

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
            <SyllabusView />
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'resources' && (
        <div data-workspace-section="resources" className="h-full">
          <ErrorBoundary fallbackTitle="Resource Library" resetKey="resources">
            <ResourceLibraryView />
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
            <CanvasStudyView />
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'notes' && (
        <div data-workspace-section="notes" className="h-full">
          <ErrorBoundary fallbackTitle="Smart Notes" resetKey="notes">
            <NotesView />
          </ErrorBoundary>
        </div>
      )}
      {activeSection === 'practice' && (
        <div data-workspace-section="practice" className="h-full">
          <ErrorBoundary fallbackTitle="Study Studio" resetKey="practice">
            <StudyStudioView />
          </ErrorBoundary>
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  const [showDeviceStage, setShowDeviceStage] = useState(() => {
    if (typeof window === 'undefined') return false;
    return shouldShowAndroidPreviewStage({
      isNativeAndroidApp: isNativeAndroid(),
      search: window.location.search,
      windowName: window.name,
      viewportWidth: window.innerWidth,
    });
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setShowDeviceStage(
        shouldShowAndroidPreviewStage({
          isNativeAndroidApp: isNativeAndroid(),
          search: window.location.search,
          windowName: window.name,
          viewportWidth: window.innerWidth,
        })
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (showDeviceStage) {
    return (
      <ErrorBoundary fallbackTitle="BELIVER Android Preview">
        <AndroidPreviewStage />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary fallbackTitle="BELIVER Workspace">
      <StudyProvider>
        <WorkspaceRouter />
      </StudyProvider>
    </ErrorBoundary>
  );
}
