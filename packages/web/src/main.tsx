import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { startRealtimeSync, useEditorStore } from './store/editorStore';
import './index.css';

startRealtimeSync();
void useEditorStore.getState().loadProject();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
