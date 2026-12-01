import { createContext, useContext } from 'react';

export const StageTransitionContext = createContext({ libraryArrival: false, instant: false, arrivalComplete: true,
  sourceArrival: false, sourceComplete: true, configArrival: false,
  prepareConfigNavigation: undefined, settleConfigMotion: undefined });
export const useStageTransition = () => useContext(StageTransitionContext);
