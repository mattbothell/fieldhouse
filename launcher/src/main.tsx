import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startFocusEngine } from './focus';
import './styles.css';

startFocusEngine();
createRoot(document.getElementById('root')!).render(<App />);
