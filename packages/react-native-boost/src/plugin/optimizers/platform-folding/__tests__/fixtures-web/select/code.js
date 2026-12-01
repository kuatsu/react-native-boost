import { Platform } from 'react-native';

const selected = Platform.select({ default: 'default', native: 'native', web: 'web' });
const fallback = Platform.select({ native: 'native', default: 'default' });
const nativeOnly = Platform.select({ native: 'native' });
const explicitUndefined = Platform.select({ web: undefined, default: 'default' });
const withSideEffect = Platform.select({ native: record(), default: 'default' });
