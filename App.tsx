import React from 'react';
import { SnakeCanvas } from './components/SnakeCanvas';

const App: React.FC = () => {
  return (
    <div className="w-screen h-screen relative bg-slate-900 overflow-hidden flex items-center justify-center">
      <SnakeCanvas />
    </div>
  );
};

export default App;