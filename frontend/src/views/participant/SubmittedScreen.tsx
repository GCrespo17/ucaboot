import React from 'react'; 
import './SubmittedScreen.css'; 

interface OptionData { 
  id: string; 
  label?: string; 
} 

interface SubmittedScreenProps { 
  selectedOption?: string; 
  options?: Array<OptionData | string>; 
}

const optionStyles: Record<string, { label: string; shapeClass: string }> = {
    'A': { label: '▲', shapeClass: 'badge-triangle' },
    'B': { label: '◆', shapeClass: 'badge-hexagon' },
    'C': { label: '●', shapeClass: 'badge-circle' },
    'D': { label: '■', shapeClass: 'badge-square' },
};

const INDEX_TO_KEY = ['A', 'B', 'C', 'D'];

export const SubmittedScreen: React.FC<SubmittedScreenProps> = ({ selectedOption, options = [], }) => {

  let letterKey = selectedOption ? selectedOption.toUpperCase() : '';
  
    if (selectedOption && options.length > 0) { 
      const foundIndex = options.findIndex((opt) => { 
        if (typeof opt === 'string') return opt === selectedOption; 
        return opt.id === selectedOption; 
      }); 
      
      if (foundIndex >= 0 && foundIndex < INDEX_TO_KEY.length) { 
        letterKey = INDEX_TO_KEY[foundIndex]; 
      } 
    } 
    
    const currentOptionStyle = optionStyles[letterKey] || { 
      label: selectedOption || '', 
      shapeClass: 'badge-default', 
    }; 
    
    const optionClassKey = letterKey.toLowerCase();
  
    return (
    <div className="submitted-container">
      <div className="submitted-card">
        <div className={`spinner option-${optionClassKey}`}></div>
        <h2>¡Respuesta Registrada!</h2>
        <p>Esperando a que termine el tiempo de los demás participantes...</p>
        
        {selectedOption && (
          <div className={`selected-badge ${currentOptionStyle.shapeClass} option-${optionClassKey}`}>
            Opción seleccionada: <strong>{currentOptionStyle.label}</strong>
          </div>
        )}
      </div>
    </div>
  );
};