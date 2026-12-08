export const initFrontendObservability = () => { 
    window.addEventListener('error', (event) => { 
        console.error('[Observabilidad Client Error]:', { 
            message: event.message, 
            filename: event.filename, 
            lineno: event.lineno, 
            timestamp: new Date().toISOString(), 
        }); 
    }); 
    
    window.addEventListener('unhandledrejection', (event) => { 
        console.error('[Observabilidad Unhandled Promise Rejection]:', { 
            reason: event.reason, 
            timestamp: new Date().toISOString(), 
        }); 
    }); 
};