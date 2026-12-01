import { transformSync, type TransformCaller } from '@babel/core';
import * as React from 'react';
import compiler from 'babel-plugin-react-compiler';
import boostPlugin from '../../index'; // src/plugin/index.ts — the full Boost plugin
import { RUNTIME_MODULE_NAME } from '../../utils/constants';
import { renderAndCaptureAll, type Capture } from './capture';
import { writeAndImportFresh } from './generated';
import { setPlatformOS, type PlatformOS } from './mocks/Platform';

interface BoostBailed {
  optimized: false;
}

interface BoostOptimized {
  optimized: true;
  which: string;
  props: Record<string, unknown>;
}

/**
 * Transform a JSX body with the full Boost plugin under the given platform (mirroring how Metro builds
 * per platform, so the plugin inlines build-time defaults exactly as in production). The generated
 * component is rendered at the test root, so that runtime parent is safe unless a test says otherwise.
 */
function transformBoostCase(
  os: PlatformOS,
  jsxBody: string,
  preamble = '',
  runtimeParentIsSafe = true,
  compile = false
): string {
  setPlatformOS(os);
  const source =
    `import { ActivityIndicator, Animated, Image, Text, View } from 'react-native';\n${preamble}\n` +
    `export default function Case(){ return ${jsxBody}; }`;
  const out = transformSync(source, {
    configFile: false,
    babelrc: false,
    filename: 'boost-case.jsx',
    caller: { name: 'metro', platform: os } as TransformCaller,
    presets: [['@babel/preset-react', { runtime: 'automatic' }]],
    plugins: [
      ...(compile ? [compiler] : []),
      [
        boostPlugin,
        {
          logLevel: 'silent',
          assumptions: { unknownAncestorsDoNotRenderText: runtimeParentIsSafe },
          optimizations: { 'animated-wrapper-removal': 'on' },
        },
      ],
    ],
  });
  return out!.code!;
}

export function boostUsesRuntimeSelectionColor(os: PlatformOS, jsxBody: string, preamble = ''): boolean {
  return transformBoostCase(os, jsxBody, preamble).includes('processSelectionColor');
}

/** Compile a JSX body with Boost. Gives the generated code and its component, for tests that render more than once. */
export async function compileBoostCase(
  os: PlatformOS,
  jsxBody: string
): Promise<{ code: string; Case: React.ComponentType }> {
  const code = transformBoostCase(os, jsxBody);
  const generated = await writeAndImportFresh('boost', code);
  return { code, Case: generated.default };
}

/**
 * Transform a JSX body with Boost and render the result with the REAL runtime helpers (the components
 * are mocked to the shared capturers by the test). Returns `{ optimized: false }` when Boost bailed —
 * it then defers to the wrapper, so the case is equivalent by construction and the test skips it.
 */
export async function captureBoost(
  os: PlatformOS,
  jsxBody: string,
  preamble = ''
): Promise<BoostBailed | BoostOptimized> {
  const result = await captureBoostHosts(os, jsxBody, preamble);
  if (!result.optimized) return result;
  if (result.hosts.length !== 1) throw new Error(`Expected one Boost host, received ${result.hosts.length}`);
  const { which, props } = result.hosts[0];
  return { optimized: true, which, props };
}

export async function captureBoostHosts(
  os: PlatformOS,
  jsxBody: string,
  preamble = '',
  runtimeParentIsSafe = true,
  compile = false
): Promise<BoostBailed | { optimized: true; code: string; hosts: Capture[] }> {
  const code = transformBoostCase(os, jsxBody, preamble, runtimeParentIsSafe, compile);
  if (!code.includes(RUNTIME_MODULE_NAME)) return { optimized: false };

  const mod = await writeAndImportFresh('boost', code);
  return { optimized: true, code, hosts: renderAndCaptureAll(React.createElement(mod.default)) };
}
