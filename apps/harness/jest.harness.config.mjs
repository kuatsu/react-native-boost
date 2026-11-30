const mode = process.env.HARNESS_MODE ?? 'default';
// Both Unistyles setups must pass the same tests.
const suite = mode.startsWith('unistyles') ? 'unistyles' : mode;

export default {
  preset: 'react-native-harness',
  testMatch: ['<rootDir>/src/components.harness.tsx', `<rootDir>/src/${suite}.harness.tsx`],
};
