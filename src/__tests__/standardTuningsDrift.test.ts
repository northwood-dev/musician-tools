import { instrumentStandardTunings } from '../constants/instrumentTypes';

// #306 guard: the back end folds an explicit standard tuning to "no tuning set", so its
// standard per instrument must stay the same as the front end's (the menu's empty choice).
test('the back end knows exactly the front end\'s standard tuning per instrument', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { STANDARD_TUNINGS } = require('../../backend/constants/standardTunings');
  expect(STANDARD_TUNINGS).toEqual(instrumentStandardTunings);
});
