import { createContext, useContext } from 'react';

export const StageTransitionContext = createContext({ libraryArrival: false, instant: false, arrivalComplete: true });
export const useStageTransition = () => useContext(StageTransitionContext);
