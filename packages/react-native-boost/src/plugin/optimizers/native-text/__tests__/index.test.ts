import { createRequire } from 'node:module';
import path from 'node:path';
import { transformSync, type TransformCaller } from '@babel/core';
import { pluginTester } from 'babel-plugin-tester';
import { describe, expect, it } from 'vitest';
import { generateTestPlugin } from '../../../utils/generate-test-plugin';
import { formatTestResult } from '../../../utils/format-test-result';
import boostPlugin from '../../../index';
import { nativeTextOptimizer } from '..';

const reactNativePackageJson = createRequire(import.meta.url).resolve('react-native/package.json');

pluginTester({
  plugin: generateTestPlugin(nativeTextOptimizer),
  title: 'text',
  fixtures: path.resolve(import.meta.dirname, 'fixtures'),
  babelOptions: {
    plugins: ['@babel/plugin-syntax-jsx'],
  },
  formatResult: formatTestResult,
});

// The expo-router cases also pin that the `asChild` bail is independent of the ancestor assumption.
const unknownAncestorAssumptionFixtures = [
  'guard-in-jsx-attribute',
  'text-under-unknown-ancestor',
  'text-with-runtime-parent',
  'expo-router-link-as-child',
  'expo-router-link-as-child-false-static',
  'expo-router-link-alias-as-child',
  'expo-router-link-namespace-as-child',
  'expo-router-link-as-child-nested-view',
];

pluginTester({
  plugin: generateTestPlugin(nativeTextOptimizer, {
    assumptions: { unknownAncestorsDoNotRenderText: true },
  }),
  title: 'text unknown ancestor assumption',
  babelOptions: {
    plugins: ['@babel/plugin-syntax-jsx'],
  },
  formatResult: formatTestResult,
  tests: unknownAncestorAssumptionFixtures.map((name) => ({
    title: name,
    fixture: path.resolve(import.meta.dirname, `fixtures/${name}/code.js`),
    outputFixture: path.resolve(import.meta.dirname, `fixtures/${name}/dangerous-output.js`),
  })),
});

pluginTester({
  plugin: generateTestPlugin(nativeTextOptimizer, { integrations: { unistyles: 'on' } }),
  title: 'text unistyles',
  fixtures: path.resolve(import.meta.dirname, 'fixtures-unistyles'),
  babelOptions: {
    plugins: ['@babel/plugin-syntax-jsx'],
  },
  formatResult: formatTestResult,
});

pluginTester({
  plugin: generateTestPlugin(nativeTextOptimizer, { integrations: { unistyles: 'on' } }),
  title: 'text unistyles typescript',
  fixtures: path.resolve(import.meta.dirname, 'fixtures-unistyles-ts'),
  babelOptions: {
    plugins: ['@babel/plugin-syntax-jsx', ['@babel/plugin-syntax-typescript', { isTSX: true }]],
  },
  formatResult: formatTestResult,
});

pluginTester({
  plugin: generateTestPlugin(nativeTextOptimizer),
  title: 'text typescript',
  fixtures: path.resolve(import.meta.dirname, 'fixtures-typescript'),
  babelOptions: {
    plugins: ['@babel/plugin-syntax-jsx', ['@babel/plugin-syntax-typescript', { isTSX: true }]],
  },
  formatResult: formatTestResult,
});

const transformText = async (reactNativeMinor: number, platform?: 'ios'): Promise<string> =>
  formatTestResult(
    transformSync(
      `
        import { Text } from 'react-native';
        <Text>plain</Text>;
        <Text style={{ color: 'red' }}>static</Text>;
        <Text style={dynamicStyle}>dynamic</Text>;
      `,
      {
        configFile: false,
        babelrc: false,
        plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer, {}, platform, reactNativeMinor)],
      }
    )!.code!
  );

const transformSelectionColor = async (
  attribute: string,
  platform?: 'ios' | 'android',
  preamble = '',
  packageJson = reactNativePackageJson
): Promise<string> =>
  await formatTestResult(
    transformSync(`import { Text } from 'react-native'; ${preamble} <Text ${attribute}>hello</Text>;`, {
      configFile: false,
      babelrc: false,
      caller: { name: 'test', platform } as TransformCaller,
      plugins: [
        '@babel/plugin-syntax-jsx',
        [boostPlugin, { logLevel: 'silent', target: { reactNative: { packageJson } } }],
      ],
    })!.code!
  );

it('adds no Text ancestor helper on web, where the host is the Text of react-native-web', () => {
  const output = transformSync(`import { Text } from 'react-native'; <Text>{label} <Icon /></Text>;`, {
    configFile: false,
    babelrc: false,
    plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer, {}, 'web')],
  })!.code!;

  expect(output).toContain('NativeText');
  expect(output).not.toContain('TextAncestor');
});

describe('selectionColor', () => {
  it.each([
    ['ios', 'selectionColor={4284887961}'],
    ['android', 'selectionColor={-10079335}'],
  ] as const)('precomputes literal colors for %s', async (platform, expected) => {
    const output = await transformSelectionColor('selectionColor="rebeccapurple"', platform);

    expect(output).toContain(expected);
    expect(output).not.toContain('processSelectionColor');
  });

  it('precomputes constant colors', async () => {
    const output = await transformSelectionColor(
      'selectionColor={accent}',
      'ios',
      'const base = "rebeccapurple"; const accent = base;'
    );

    expect(output).toContain('selectionColor={4284887961}');
    expect(output).not.toContain('processSelectionColor');
  });

  it('uses runtime processing for dynamic colors', async () => {
    const output = await transformSelectionColor('selectionColor={accent}', 'ios', 'const accent = getAccent();');

    expect(output).toContain('processSelectionColor');
    expect(output).toContain('_processSelectionColor(accent)');
  });

  it('uses runtime processing when the platform is unknown', async () => {
    const output = await transformSelectionColor('selectionColor="red"');

    expect(output).toContain('processSelectionColor');
    expect(output).toContain("_processSelectionColor('red')");
  });

  it('uses runtime processing when the target parser cannot be resolved', async () => {
    const output = await transformSelectionColor('selectionColor="red"', 'ios', '', 'missing-package.json');

    expect(output).toContain('processSelectionColor');
    expect(output).toContain("_processSelectionColor('red')");
  });

  it('omits a statically invalid color', async () => {
    const output = await transformSelectionColor('selectionColor="invalid"', 'ios');

    expect(output).not.toContain('selectionColor');
    expect(output).not.toContain('processSelectionColor');
  });
});

describe('web Text styles', () => {
  it('keeps native style normalization in the runtime when the platform is unknown', async () => {
    const output = await formatTestResult(
      transformSync(
        `import { Text } from 'react-native'; <Text style={{fontWeight: 400, userSelect: 'text'}}>label</Text>;`,
        {
          configFile: false,
          babelrc: false,
          plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer)],
        }
      )!.code!
    );
    expect(output).toContain('processTextStyle');
    expect(output).toContain('fontWeight: 400');
    expect(output).toContain("userSelect: 'text'");
    expect(output).not.toContain('selectable=');
  });

  it('leaves authored styles and selectable to the web wrapper', async () => {
    const output = await formatTestResult(
      transformSync(
        `
      import { Text } from 'react-native';
      <Text selectable={false} style={[{ fontWeight: 400, userSelect: 'text' }, { verticalAlign: 'middle' }]}>label</Text>;
    `,
        {
          configFile: false,
          babelrc: false,
          plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer, {}, 'web', 87)],
        }
      )!.code!
    );
    expect(output).toContain('selectable={false}');
    expect(output).toContain('fontWeight: 400');
    expect(output).toContain("userSelect: 'text'");
    expect(output).toContain("verticalAlign: 'middle'");
    expect(output).not.toContain('processTextStyle');
    expect(output).not.toContain('textAlignVertical');
    expect(output).not.toContain('getDefaultTextStyle');
  });
});

describe('Text caller-state mutation timing', () => {
  it.each(['disabled={null}', 'disabled={false} aria-busy={true}'])(
    'keeps safe shared-state cases optimized: %s',
    (attributes) => {
      const output = transformSync(
        `import { Text } from 'react-native'; const state = {disabled:true}; <Text accessibilityState={state} ${attributes}>label</Text>;`,
        {
          configFile: false,
          babelrc: false,
          plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer, {}, 'ios', 87)],
        }
      )!.code!;
      expect(output).toContain('processTextAccessibilityProps');
    }
  );

  it.each([83, 84, 85, 86, 87])('keeps shared conflicting state in the wrapper from RN 0.85 (target 0.%i)', (minor) => {
    const output = transformSync(
      `import { Text } from 'react-native'; const state = {disabled:true}; <Text accessibilityState={state} disabled={false}>label</Text>;`,
      {
        configFile: false,
        babelrc: false,
        plugins: ['@babel/plugin-syntax-jsx', generateTestPlugin(nativeTextOptimizer, {}, 'ios', minor)],
      }
    )!.code!;
    expect(output.includes('react-native-boost/runtime')).toBe(minor < 85);
  });
});

describe('text version defaults', () => {
  it('omits the default overflow style before RN 0.85', async () => {
    const output = await transformText(84, 'ios');

    expect(output).not.toContain('getDefaultTextStyle');
    expect(output).not.toContain('textDefaultOverflowStyle');
    expect(output).not.toContain("overflow: 'hidden'");
    expect(output).toContain('processTextStyle(dynamicStyle, false)');
  });

  it('uses the default overflow style from RN 0.85', async () => {
    const output = await transformText(85, 'ios');

    expect(output).not.toContain('getDefaultTextStyle');
    expect(output).toContain('textDefaultOverflowStyle as _textDefaultOverflowStyle');
    expect(output).toContain('style={[_textDefaultOverflowStyle, void 0]}');
    expect(output).toContain('processTextStyle(dynamicStyle, true)');
  });

  it('keeps the runtime fallback when the platform is unknown', async () => {
    const output = await transformText(85);

    expect(output).toContain('getDefaultTextStyle');
    expect(output).not.toContain('textDefaultOverflowStyle');
    expect(output).toContain('processTextStyle(dynamicStyle)');
  });
});
