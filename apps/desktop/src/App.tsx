import { useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { LayoutShell } from './app/LayoutShell';
import { WelcomeDashboard } from './features/dashboard/WelcomeDashboard';
import { NewProjectWizard } from './features/wizard/NewProjectWizard';
import {
  Circuit2DView,
  FirmwareEditorView,
  Lab3DView,
  SimulationDebuggerView,
} from './features/workspace/WorkspaceViews';
import { AppSettingsView, ProjectSettingsView } from './features/settings/SettingsViews';
import {
  AboutDocsView,
  AiAssistantView,
  ComponentLibraryView,
  HardwareManagerView,
} from './features/catalog/SecondaryViews';
import { useStudioStore } from './stores/useStudioStore';

export function App() {
  const bootstrap = useStudioStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  return (
    <HashRouter>
      <Routes>
        <Route element={<LayoutShell />}>
          <Route index element={<WelcomeDashboard />} />
          <Route path="new-project" element={<NewProjectWizard />} />
          <Route path="lab-3d" element={<Lab3DView />} />
          <Route path="circuit-2d" element={<Circuit2DView />} />
          <Route path="firmware" element={<FirmwareEditorView />} />
          <Route path="simulation" element={<SimulationDebuggerView />} />
          <Route path="components" element={<ComponentLibraryView />} />
          <Route path="ai-assistant" element={<AiAssistantView />} />
          <Route path="project-settings" element={<ProjectSettingsView />} />
          <Route path="app-settings" element={<AppSettingsView />} />
          <Route path="hardware-manager" element={<HardwareManagerView />} />
          <Route path="about" element={<AboutDocsView />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}

export default App;
