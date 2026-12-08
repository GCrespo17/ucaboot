import React from 'react';
import './QuestionScreen.css'; 

interface OptionData { 
  id: string; 
  label?: string; 
}

interface QuestionScreenProps { 
    onSelectOption: (optionId: string) => void; 
    options?: Array<OptionData | string>;
} 

export const QuestionScreen: React.FC<QuestionScreenProps> = ({ onSelectOption, options = [],}) => {
  const handleTap = (optionId: string) => {
    // Feedback háptico en móviles
    if (typeof window !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(50);
    }
    onSelectOption(optionId);
    console.log(`Opción seleccionada: ${optionId}`);
  };

  const getOptionId = (index: number, fallback: string): string => { 
    if (!options || !options[index]) return fallback; 
    const item = options[index]; 
    if (typeof item === 'string') return item; 
    return item.id || item.label || fallback; 
  }; 
  
  const idRed = getOptionId(0, 'A'); 
  const idBlue = getOptionId(1, 'B'); 
  const idYellow = getOptionId(2, 'C'); 
  const idGreen = getOptionId(3, 'D');

  return (
    <div className="question-container">
      <div className="question-header">
        <span className="question-badge">¡Elige tu respuesta!</span>
      </div>

      <div className="options-grid">
        <button
          className="btn-option option-red"
          onClick={() => handleTap(idRed)}
        >
          <span className="shape triangle">▲</span>
        </button>

        <button
          className="btn-option option-blue"
          onClick={() => handleTap(idBlue)}
        >
          <span className="shape diamond">◆</span>
        </button>

        <button
          className="btn-option option-yellow"
          onClick={() => handleTap(idYellow)}
        >
          <span className="shape circle">●</span>
        </button>

        <button
          className="btn-option option-green"
          onClick={() => handleTap(idGreen)}
        >
          <span className="shape square">■</span>
        </button>
      </div>
    </div>
  );
};