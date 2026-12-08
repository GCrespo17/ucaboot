import React from 'react';
import type { QuestionOption } from '../../model/participant/participantReducer';
import './QuestionScreen.css'; 

interface QuestionScreenProps { 
    options?: QuestionOption[];
    onSelectOption: (optionId: string) => void; 
} 

const DEFAULT_OPTIONS: QuestionOption[] = [
  { id: 'A', color: 'red', shape: 'triangle' },
  { id: 'B', color: 'blue', shape: 'diamond' },
  { id: 'C', color: 'yellow', shape: 'circle' },
  { id: 'D', color: 'green', shape: 'square' },
];

const SHAPE_SYMBOLS: Record<QuestionOption['shape'], string> = {
  triangle: '▲',
  diamond: '◆',
  circle: '●',
  square: '■',
};

export const QuestionScreen: React.FC<QuestionScreenProps> = ({ options, onSelectOption }) => {
  const renderedOptions = options && options.length > 0 ? options : DEFAULT_OPTIONS;

  const handleTap = (optionId: string) => {
    // Feedback háptico en móviles
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(50);
    }
    onSelectOption(optionId);
  };

  return (
    <div className="question-container">
      <div className="question-header">
        <span className="question-badge">¡Elige tu respuesta!</span>
      </div>

      <div className="options-grid">
        {renderedOptions.map((option) => (
          <button
            key={option.id}
            className={`btn-option option-${option.color}`}
            onClick={() => handleTap(option.id)}
          >
            <span className={`shape ${option.shape}`}>{SHAPE_SYMBOLS[option.shape]}</span>
          </button>
        ))}
      </div>
    </div>
  );
};