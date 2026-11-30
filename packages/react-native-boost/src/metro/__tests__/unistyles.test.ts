import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { withBoostConfig } from '..';

const require = createRequire(import.meta.url);
const packageRoot = path.resolve(import.meta.dirname, '../../..');
// As a dependency of this package, Unistyles would enable Unistyles mode in every other test.
const harnessRequire = createRequire(path.resolve(packageRoot, '../../apps/harness/package.json'));
const { withUnistylesConfig } = harnessRequire('react-native-unistyles/metro');
const unistylesRoot = fs.realpathSync(path.dirname(harnessRequire.resolve('react-native-unistyles/package.json')));
const unistylesComponents = path.join(unistylesRoot, 'src/components/native/index.ts');
const reactNativeIndex = path.join(
  path.dirname(fs.realpathSync(require.resolve('react-native/package.json'))),
  'index.js'
);
const runtime = path.join(packageRoot, 'src/runtime/index.ts');
const application = path.join(packageRoot, 'Screen.tsx');
const options = {
  crossFileAncestorResolution: false,
  integrations: { unistyles: 'on' },
  logLevel: 'silent',
} as const;

afterEach(() => {
  delete process.env.UNISTYLES_METRO;
});

type Context = ReturnType<typeof createContext>;
type Config = {
  projectRoot: string;
  transformer: { babelTransformerPath: string };
  resolver?: { resolveRequest: (context: Context, name: string, platform: string) => { filePath: string } };
};

function config(): Config {
  return {
    projectRoot: packageRoot,
    transformer: { babelTransformerPath: require.resolve('metro-babel-transformer') },
  };
}

function createContext(originModulePath: string, reactNative = reactNativeIndex) {
  const resolveRequest = vi.fn((_context: { originModulePath: string }, name: string) => ({
    type: 'sourceFile',
    filePath: name === 'react-native' ? reactNative : name,
  }));
  return { originModulePath, resolveRequest };
}

it('keeps React Native for the Boost runtime under the Unistyles Metro integration', () => {
  const { resolveRequest } = withBoostConfig(withUnistylesConfig(config()), options).resolver;

  expect(resolveRequest(createContext(runtime), 'react-native', 'ios').filePath).toBe(reactNativeIndex);
  expect(resolveRequest(createContext(application), 'react-native', 'ios').filePath).toBe(unistylesComponents);
  expect(resolveRequest(createContext(runtime), 'react-native', 'web').filePath).toBe(unistylesComponents);
});

it('keeps a React Native outside node_modules for the Boost runtime', () => {
  const linkedReactNative = path.join(packageRoot, 'linked/react-native/index.js');
  const { resolveRequest } = withBoostConfig(withUnistylesConfig(config()), options).resolver;

  expect(resolveRequest(createContext(runtime, linkedReactNative), 'react-native', 'ios').filePath).toBe(
    linkedReactNative
  );
});

it('requires the correct Metro wrapper order', () => {
  const { resolveRequest } = withUnistylesConfig(withBoostConfig(config(), options)).resolver;

  expect(() => resolveRequest(createContext(runtime), 'react-native', 'ios')).toThrow('after withUnistylesConfig');
});

it('does not change the resolution without the Unistyles Metro integration', () => {
  const context = createContext(runtime);

  withBoostConfig(config(), options).resolver?.resolveRequest(context, 'react-native', 'ios');

  expect(context.resolveRequest).toHaveBeenCalledWith(context, 'react-native', 'ios');
});
