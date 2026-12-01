import { describe, it, expect, vi } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { act, create } from 'react-test-renderer';

// Mock the runtime's host COMPONENTS to the shared capturers, keeping the real runtime HELPERS
// (`processTextAccessibilityProps` / `processTextStyle`) under test. This is also what stops
// native-text.tsx / native-view.tsx from running their CJS `require('react-native')` (see §4.5 of
// the implementation plan), which would otherwise pull raw Flow source into node.
vi.mock('../../../runtime/components/native-text', async () => {
  const { NativeTextCapturer } = await import('./capture');
  return { NativeText: NativeTextCapturer };
});
vi.mock('../../../runtime/components/native-view', async () => {
  const { NativeViewCapturer } = await import('./capture');
  return { NativeView: NativeViewCapturer };
});
vi.mock('../../../runtime/components/native-image', async () => {
  const { NativeImageCapturer } = await import('./capture');
  return { NativeImage: NativeImageCapturer };
});
vi.mock('../../../runtime/components/native-activity-indicator', async () => {
  const { NativeActivityIndicatorCapturer } = await import('./capture');
  return {
    NativeActivityIndicator: NativeActivityIndicatorCapturer,
    LegacyNativeActivityIndicator: NativeActivityIndicatorCapturer,
  };
});

import { captureWrapper, captureWrapperHosts, compileWrapperCase } from './wrapper';
import { captureBoost, captureBoostHosts, compileBoostCase, boostUsesRuntimeSelectionColor } from './boost';
import { mounts, type Capture } from './capture';
import { reactNativeVersion } from './mocks/Platform';
import { normalize, normalizeImage } from './normalize';

const PLATFORMS = ['ios', 'android'] as const;
const REACT_NATIVE_MINOR = reactNativeVersion.minor;
const UNKNOWN_TEXT_WRAPPER_PREAMBLE = `
  import React from 'react';
  import RealText from 'react-native/Libraries/Text/Text';
  class UnknownTextWrapper extends React.Component {
    render() {
      return React.createElement(RealText, null, this.props.children);
    }
  }
`;

const STATIC_SELECTION_COLOR_CASES = [
  '<Text selectionColor="red">hello</Text>',
  '<Text selectionColor="transparent">hello</Text>',
  '<Text selectionColor="#f00">hello</Text>',
  '<Text selectionColor="#66339980">hello</Text>',
  '<Text selectionColor="rebeccapurple">hello</Text>',
  '<Text selectionColor="rgb(102, 51, 153)">hello</Text>',
  '<Text selectionColor="rgb(102 51 153 / 0.5)">hello</Text>',
  '<Text selectionColor="rgb(102, 51, 153, 0.5)">hello</Text>',
  '<Text selectionColor="rgba(102, 51, 153)">hello</Text>',
  '<Text selectionColor="hsl(270, 50%, 40%)">hello</Text>',
  '<Text selectionColor="hwb(270 20% 40% / 0.5)">hello</Text>',
  '<Text selectionColor={0x663399ff}>hello</Text>',
  '<Text selectionColor="invalid">hello</Text>',
  '<Text selectionColor={null}>hello</Text>',
  '<Text selectionColor>hello</Text>',
];

// `<Text>` cases use a primitive child (string, number, or template literal) so they render to
// NativeText (not NativeVirtualText).
const TEXT_CASES = [
  '<Text>hello</Text>',
  '<Text>{42}</Text>',
  '<Text>{`a${1}`}</Text>',
  '<Text aria-label="x">hello</Text>',
  '<Text accessibilityLabel="x">hello</Text>',
  '<Text accessible={false}>hello</Text>',
  '<Text disabled={true}>hello</Text>',
  '<Text accessibilityState={{ disabled: true }}>hello</Text>',
  '<Text numberOfLines={2}>hello</Text>',
  '<Text aria-busy={true}>hello</Text>',
  // `aria-hidden` → accessibilityElementsHidden (+ importantForAccessibility when strictly true); the
  // last case has both present, so `aria-hidden` must win over the explicit `accessibilityElementsHidden`.
  '<Text aria-hidden>hello</Text>',
  '<Text aria-hidden={true}>hello</Text>',
  '<Text aria-hidden={false}>hello</Text>',
  '<Text aria-hidden accessibilityElementsHidden={false}>hello</Text>',
  '<Text style={{ color: "red" }}>hello</Text>', // styled, no a11y: `accessible` default must survive the build-time style
  '<Text style={null} adjustsFontSizeToFit={false}>hello</Text>',
  // RN 0.85+ prepends `overflow: 'hidden'`, so the user's own overflow must win.
  '<Text style={{ overflow: "visible" }}>hello</Text>',
  '<Text style={{ color: "red" }} accessibilityLabel="x">hello</Text>',
  // Fully static styles are normalized at build time (object literal, no `processTextStyle`). Each
  // exercises a conversion the wrapper does at runtime; the flattened prop bags must still match.
  '<Text style={{ fontWeight: 700 }}>hello</Text>', // numeric fontWeight → string
  '<Text style={{ verticalAlign: "middle" }}>hello</Text>', // verticalAlign → textAlignVertical
  '<Text style={{ userSelect: "none", color: "red" }}>hello</Text>', // userSelect → selectable
  '<Text style={{ userSelect: "xyz", fontWeight: 400 }} selectable={true}>hello</Text>',
  '<Text style={[{ color: "red" }, { fontSize: 16 }]}>hello</Text>', // array merged (last wins)
  // `id` → `nativeID` build-time rename; `id` wins over an explicit `nativeID`.
  '<Text id="x">hello</Text>',
  '<Text id="x" nativeID="y">hello</Text>',
  '<Text nativeID="y">hello</Text>',
  // A dynamic `id` alongside `nativeID` still needs the wrapper.
  '<Text {...{ id: "x" }}>hello</Text>',
  '<Text id={dynamicId} nativeID="y">hello</Text>',
];

// Runtime values of a child that Boost cannot classify at build time.
const UNKNOWN_CHILD_VALUES = [
  `'label'`,
  `''`,
  `42`,
  `0`,
  `null`,
  `undefined`,
  `false`,
  `['a', 'b']`,
  `['a', 'b', 'c', 'd']`,
  `<Text>inner</Text>`,
  `[<Text key="a">inner</Text>, 'tail']`,
  `<View><Text>boxed</Text></View>`,
];

// `Text` checks at most three children at runtime. With more children it always provides the context.
const UNKNOWN_CHILD_TEXTS = [
  ['<Text>{child.value}</Text>', 'guardTextAncestor'],
  ['<Text>label {child.value}</Text>', 'guardTextAncestor'],
  ['<Text>{child.value} and {child.value}</Text>', 'guardTextAncestor'],
  ['<Text>first {child.value} second {child.value}</Text>', 'provideTextAncestor'],
  ['<Text children={child.value} />', 'guardTextAncestor'],
  ['<Text key="k" numberOfLines={2} style={{ color: "red" }}>{child.value}</Text>', 'guardTextAncestor'],
] as const;

// Children that Boost classifies at build time, with the helper it must emit (none for primitives).
const BUILD_TIME_CHILD_PREAMBLE = `
  const flag = true;
  const data = { count: 2 };
  const percent = (value) => \`\${value}%\`;
  const render = () => <Text>rendered</Text>;
`;
const BUILD_TIME_CHILD_TEXTS: Array<[text: string, helper: string | undefined]> = [
  ['<Text>Hello <Text>World</Text></Text>', 'provideTextAncestor'],
  ['<Text>{flag ? <Text>yes</Text> : <Text>no</Text>}</Text>', 'provideTextAncestor'],
  ['<Text><View><Text>boxed</Text></View></Text>', 'provideTextAncestor'],
  ['<Text>{data.count + 1}</Text>', undefined],
  ['<Text>{data.count > 1 && "many"}</Text>', undefined],
  ['<Text>{!data.count}</Text>', undefined],
  ['<Text>{String(data.count)}</Text>', undefined],
  ['<Text>{percent(data.count)}</Text>', undefined],
  ['<Text>{null}</Text>', undefined],
  ['<Text>{data.count > 5 && <Text>many</Text>}</Text>', 'guardTextAncestor'],
  ['<Text>{data.count > 1 && <Text>many</Text>}</Text>', 'guardTextAncestor'],
  ['<Text>{render()}</Text>', 'guardTextAncestor'],
];

const describeHost = ({ which, insideText, props }: Capture) => ({ which, insideText, props: normalize(props) });
const textAncestorHelper = (code: string) => /\b(guardTextAncestor|provideTextAncestor)\b/.exec(code)?.[1];

// Text cases Boost is expected to bail on. Asserting the bail explicitly stops an unexpected bailout —
// a silent loss of optimization — from masquerading as a passing parity test.
const BAILED_TEXT_CASES = new Set(['<Text id={dynamicId} nativeID="y">hello</Text>']);

const ANIMATED_WRAPPER_REMOVAL_CASES = [
  '<Animated.View testID="card" style={[{ width: 12, opacity: 1 }, null, { opacity: 0.5 }]} />',
  '<Animated.Text style={[{ fontWeight: 700 }, { verticalAlign: "middle" }]}>hello</Animated.Text>',
];

const VIEW_CASES = [
  '<View testID="v" />',
  '<View accessibilityRole="button" />',
  '<View accessibilityValue={{ now: 5 }} />',
  '<View pointerEvents="none" />',
  // `style` is an identity pass-through (the wrapper does no style work) → Boost optimizes and must
  // match the wrapper byte-for-byte across shapes.
  '<View style={{ width: 1 }} />',
  '<View style={[{ width: 1 }, { height: 2 }]} />',
  '<View style={{ width: 1 }} testID="v" pointerEvents="none" collapsable={false} />',
  // props the wrapper passes through untouched now optimize instead of bailing.
  '<View accessible />',
  '<View accessibilityLabel="x" />',
  '<View nativeID="x" />',
  '<View accessibilityState={{ disabled: true }} />',
  '<View accessible accessibilityLabel="x" testID="v" />',
  // `id` → `nativeID`; `id` wins over an explicit `nativeID`.
  '<View id="x" />',
  '<View id="x" nativeID="y" />',
  // ARIA cluster + `tabIndex` translated/aggregated to native props.
  '<View aria-label="x" />',
  '<View aria-label="x" accessibilityLabel="y" />', // collision: aria-label overwrites accessibilityLabel
  '<View aria-labelledby="a, b" />',
  '<View aria-live="off" />',
  '<View aria-live="polite" />',
  '<View aria-hidden={true} />',
  '<View aria-hidden={false} />',
  '<View tabIndex={0} />',
  '<View tabIndex={1} />',
  '<View aria-busy={true} />',
  '<View aria-checked={true} aria-disabled={false} aria-expanded={true} aria-selected={false} />',
  '<View accessibilityState={{ busy: true }} aria-disabled={true} />',
  '<View aria-valuenow={5} aria-valuemax={10} aria-valuemin={0} aria-valuetext="50%" />',
  '<View accessibilityValue={{ now: 1 }} aria-valuenow={5} />',
  '<View aria-hidden={true} aria-label="hello" tabIndex={0} aria-valuenow={5} aria-live="polite" />',
  '<View {...{ id: "x" }} />',
  '<View id={dynamicId} nativeID="y" />',
];

// View cases Boost is expected to bail on. Asserting the bail explicitly stops an unexpected bailout —
// a silent loss of optimization — from masquerading as a passing parity test.
const BAILED_VIEW_CASES = new Set(['<View id={dynamicId} nativeID="y" />']);

const ACTIVITY_INDICATOR_CASES: Array<[string, string?]> = [
  ['<ActivityIndicator />'],
  ['<ActivityIndicator animating={false} />'],
  ['<ActivityIndicator animating={null} color={null} hidesWhenStopped={null} size={null} />'],
  ['<ActivityIndicator color="red" hidesWhenStopped={false} />'],
  ['<ActivityIndicator size="large" />'],
  ['<ActivityIndicator size={24} />'],
  ['<ActivityIndicator style={{ margin: 4 }} />'],
  ['<ActivityIndicator onLayout={() => {}} testID="spinner" accessibilityLabel="Loading" />'],
  ['<ActivityIndicator key="spinner" size="small" style={false} />'],
  [
    '<ActivityIndicator animating={animating} color={color} hidesWhenStopped={hides} size={size} style={style} />',
    'const animating = undefined; const color = undefined; const hides = undefined; const size = 28; const style = { margin: 3 };',
  ],
  ['<ActivityIndicator {...{ size: "large" }} />'],
  ['<ActivityIndicator>child</ActivityIndicator>'],
];

const BAILED_ACTIVITY_INDICATOR_CASES = new Set(['<ActivityIndicator>child</ActivityIndicator>']);

const IMAGE_CASES = [
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16, headers: { Authorization: "Bearer object" } }} />',
  '<Image source={{ uri: "", width: 16, height: 16 }} referrerPolicy="origin" />',
  '<Image source={{ uri: "logo.png" }} width={16} height={16} />',
  '<Image src="https://example.com/logo.png" width={16} height={16} />',
  '<Image src="https://example.com/src.png" source={{ uri: "source.png", width: 16, height: 16 }} width={20} />',
  '<Image srcSet="logo.png 1x, logo@2x.png 2x" />',
  '<Image src="logo.png" srcSet="logo@2x.png 2x, logo@3x.png 3x" width={16} height={8} />',
  '<Image srcSet="logo.png, logo@1.5x.png 1.5x" crossOrigin="use-credentials" referrerPolicy="origin" />',
  '<Image source={{ uri: "fallback.png" }} srcSet="logo.png 1x" />',
  '<Image source={[{ uri: "logo.png", width: 16, height: 16 }, { uri: "logo@2x.png", width: 32, height: 32, scale: 2 }]} style={{ width: 16, height: 16 }} />',
  '<Image source={[{ uri: "logo.png", width: 16, height: 16, headers: { Authorization: "Bearer first" } }, { uri: "logo@2x.png", width: 32, height: 32, scale: 2, headers: { Authorization: "Bearer second" } }]} style={{ width: 16, height: 16 }} />',
  '<Image source={{ uri: "logo.png", width: null, height: 16 }} width={20} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} resizeMode={null} style={{ resizeMode: "contain" }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} resizeMode="" style={{ resizeMode: "contain" }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} resizeMode="contain" style={{ objectFit: "fill" }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} tintColor={null} style={{ tintColor: "red" }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} crossOrigin="use-credentials" referrerPolicy="origin" />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} alt="Logo" />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} alt={null} aria-label="Logo" />',
  '<Image source={{ uri: "logo.png" }} aria-labelledby="label" accessibilityLabelledBy="fallback" />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} accessible={null} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-label="Logo" accessibilityLabel="Fallback" />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-hidden={true} accessible={true} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-busy={true} accessibilityState={{ selected: true }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} {...{ alt: "Logo" }} />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} {...{ source: { uri: "override.png" } }} />',
];

const BAILED_IMAGE_CASES = new Set([
  '<Image source={{ uri: "fallback.png" }} srcSet="logo.png 1x" />',
  '<Image source={{ uri: "logo.png", width: 16, height: 16 }} {...{ source: { uri: "override.png" } }} />',
]);

const DYNAMIC_IMAGE_CASES: Array<[string, string]> = [
  ['<Image source={asset} />', 'const asset = { uri: "asset.png", width: 11, height: 12 };'],
  ['<Image source={require("./asset.png")} />', 'const require = () => ({ uri: "asset.png", width: 11, height: 12 });'],
  [
    '<Image src={url} width={16} height={8} crossOrigin={crossOrigin} referrerPolicy={policy} />',
    'const url = "https://example.com/logo.png"; const crossOrigin = "use-credentials"; const policy = "origin";',
  ],
  [
    '<Image source={{ uri: "logo.png" }} style={imageStyle} resizeMode={mode} tintColor={tint} />',
    'const imageStyle = [{ width: 16, height: 8 }, { objectFit: "fill", tintColor: "red" }]; const mode = ""; const tint = undefined;',
  ],
];

const getFirstImageSource = (props: Record<string, unknown>) => {
  const source = props.source;
  if (!Array.isArray(source)) throw new TypeError('expected Image source to be normalized to an array');
  return source[0] as Record<string, unknown>;
};

const IMAGE_PROP_ASSERTIONS = new Map<string, (props: Record<string, unknown>, os: (typeof PLATFORMS)[number]) => void>(
  [
    [
      '<Image source={{ uri: "logo.png" }} width={16} height={16} />',
      (props) => expect(normalize(props).style).toMatchObject({ width: 16, height: 16 }),
    ],
    [
      '<Image src="https://example.com/logo.png" width={16} height={16} />',
      (props) => expect(getFirstImageSource(props)).toMatchObject({ width: 16, height: 16 }),
    ],
    [
      '<Image srcSet="logo.png 1x, logo@2x.png 2x" />',
      (props) =>
        expect(props.source).toMatchObject([
          { uri: 'logo.png', scale: 1 },
          { uri: 'logo@2x.png', scale: 2 },
        ]),
    ],
    [
      '<Image src="logo.png" srcSet="logo@2x.png 2x, logo@3x.png 3x" width={16} height={8} />',
      (props) =>
        expect(props.source).toMatchObject([
          { uri: 'logo@2x.png', scale: 2, width: 16, height: 8 },
          { uri: 'logo@3x.png', scale: 3, width: 16, height: 8 },
          { uri: 'logo.png', scale: 1, width: 16, height: 8 },
        ]),
    ],
    [
      '<Image srcSet="logo.png, logo@1.5x.png 1.5x" crossOrigin="use-credentials" referrerPolicy="origin" />',
      (props) => {
        expect(getFirstImageSource(props)).toMatchObject({ uri: 'logo.png', scale: 1 });
        expect(getFirstImageSource(props).headers).toEqual({
          'Access-Control-Allow-Credentials': 'true',
          'Referrer-Policy': 'origin',
        });
      },
    ],
    [
      '<Image source={{ uri: "logo.png", width: 16, height: 16 }} crossOrigin="use-credentials" referrerPolicy="origin" />',
      (props) =>
        expect(getFirstImageSource(props).headers).toEqual({
          'Access-Control-Allow-Credentials': 'true',
          'Referrer-Policy': 'origin',
        }),
    ],
    [
      '<Image source={{ uri: "logo.png", width: 16, height: 16 }} alt="Logo" />',
      (props) => expect(props).toMatchObject({ accessibilityLabel: 'Logo', accessible: true }),
    ],
    [
      '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-label="Logo" accessibilityLabel="Fallback" />',
      (props) => expect(props.accessibilityLabel).toBe('Logo'),
    ],
    [
      '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-hidden={true} accessible={true} />',
      (props, os) => {
        if (os === 'android') expect(props.importantForAccessibility).toBe('no-hide-descendants');
      },
    ],
    [
      '<Image source={{ uri: "logo.png", width: 16, height: 16 }} aria-busy={true} accessibilityState={{ selected: true }} />',
      (props, os) => {
        if (os === 'android' || REACT_NATIVE_MINOR >= 88)
          expect(normalize(props).accessibilityState).toEqual({ selected: true, busy: true });
        else expect(props.accessibilityState).toEqual({ selected: true });
      },
    ],
  ]
);

const DYNAMIC_IMAGE_PROP_ASSERTIONS = new Map<string, (props: Record<string, unknown>) => void>([
  [
    '<Image src={url} width={16} height={8} crossOrigin={crossOrigin} referrerPolicy={policy} />',
    (props) => {
      expect(getFirstImageSource(props)).toMatchObject({
        width: 16,
        height: 8,
        headers: {
          'Access-Control-Allow-Credentials': 'true',
          'Referrer-Policy': 'origin',
        },
      });
    },
  ],
]);

describe('Image parity normalization', () => {
  it('ignores duplicate source aliases only on RN 0.85 and earlier', () => {
    const source = [{ uri: 'logo.png' }];
    expect(normalizeImage({ src: source, source }, 85)).toEqual({ source });
    expect(normalizeImage({ src: source, source }, 86)).toEqual({ src: source, source });
  });
});

describe('differential parity', () => {
  describe.each(PLATFORMS)('Platform.OS=%s', (os) => {
    it.each(TEXT_CASES)('Text: %s', async (jsx) => {
      const boost = await captureBoost(os, jsx);
      expect(boost.optimized).toBe(!BAILED_TEXT_CASES.has(jsx));
      if (!boost.optimized) return; // bailed → defers to the wrapper, equivalent by construction
      const wrapper = await captureWrapper(os, jsx);
      expect(boost.which).toEqual(wrapper.which); // same native host kind
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it.each(ANIMATED_WRAPPER_REMOVAL_CASES)('Animated wrapper removal: %s', async (jsx) => {
      const boost = await captureBoostHosts(os, `<View>${jsx}</View>`);
      if (!boost.optimized) throw new Error('expected animated wrapper removal case to optimize');
      expect(boost.hosts).toHaveLength(2);
      const wrapper = await captureWrapper(os, jsx);
      expect(boost.hosts[1].which).toEqual(wrapper.which);
      expect(normalize(boost.hosts[1].props)).toEqual(normalize(wrapper.props));
    });

    it.each(ACTIVITY_INDICATOR_CASES)('ActivityIndicator: %s', async (jsx, preamble = '') => {
      const boost = await captureBoostHosts(os, jsx, preamble);
      expect(boost.optimized).toBe(!BAILED_ACTIVITY_INDICATOR_CASES.has(jsx));
      if (!boost.optimized) return;

      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      expect(boost.hosts.map((host) => host.which)).toEqual(['NativeView', 'NativeActivityIndicator']);
      expect(boost.hosts.map((host) => host.which)).toEqual(wrapper.map((host) => host.which));
      if (jsx.includes('onLayout')) {
        expect(typeof boost.hosts[0].props.onLayout).toBe('function');
        expect(typeof wrapper[0].props.onLayout).toBe('function');
        expect(boost.hosts[1].props.onLayout).toBeUndefined();
        expect(wrapper[1].props.onLayout).toBeUndefined();
      }
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it.each(IMAGE_CASES)('Image: %s', async (jsx) => {
      const boost = await captureBoost(os, jsx);
      expect(boost.optimized).toBe(!BAILED_IMAGE_CASES.has(jsx));
      if (!boost.optimized) return; // bailed → defers to the wrapper, equivalent by construction
      const wrapper = await captureWrapper(os, jsx);
      expect(boost.which).toEqual(wrapper.which);
      expect(normalizeImage(boost.props, REACT_NATIVE_MINOR)).toEqual(
        normalizeImage(wrapper.props, REACT_NATIVE_MINOR)
      );
      IMAGE_PROP_ASSERTIONS.get(jsx)?.(boost.props, os);
    });

    it.each(DYNAMIC_IMAGE_CASES)('Image dynamic: %s', async (jsx, preamble) => {
      const boost = await captureBoost(os, jsx, preamble);
      if (!boost.optimized) throw new Error('expected Image dynamic case to optimize');
      const wrapper = await captureWrapper(os, jsx, preamble);
      expect(boost.which).toEqual(wrapper.which);
      expect(normalizeImage(boost.props, REACT_NATIVE_MINOR)).toEqual(
        normalizeImage(wrapper.props, REACT_NATIVE_MINOR)
      );
      DYNAMIC_IMAGE_PROP_ASSERTIONS.get(jsx)?.(boost.props);
    });

    it.each([
      [false, 'logo.png'],
      [true, 'logo.png'],
      [false, ''],
      [true, ''],
    ] as const)('Image: preserves source headers and collisions (dynamic=%s, uri=%s)', async (dynamic, uri) => {
      for (const headers of [
        'null',
        '{}',
        '{ Authorization: "Bearer token", "Referrer-Policy": "no-referrer", "Access-Control-Allow-Credentials": "false" }',
      ]) {
        const source = `{ uri: ${JSON.stringify(uri)}, width: 16, height: 8, headers: ${headers} }`;
        const preamble = dynamic ? `const source = ${source};` : '';
        const jsx = `<Image source={${dynamic ? 'source' : source}} crossOrigin="use-credentials" referrerPolicy="origin" />`;
        const boost = await captureBoost(os, jsx, preamble);
        if (!boost.optimized) throw new Error('Image headers must optimize');
        const wrapper = await captureWrapper(os, jsx, preamble);
        expect(boost.props.source).toStrictEqual(wrapper.props.source);
        expect(boost.props.headers).toStrictEqual(wrapper.props.headers);
        expect(normalizeImage(boost.props, REACT_NATIVE_MINOR)).toEqual(
          normalizeImage(wrapper.props, REACT_NATIVE_MINOR)
        );
      }
    });

    it.each([false, true])('Image: preserves native dimensions (dynamic=%s)', async (dynamic) => {
      for (const source of [
        '{ uri: "logo.png", width: 16, height: 8 }',
        '[{ uri: "logo.png", width: 16, height: 8 }]',
        '[{ uri: "logo.png" }, { uri: "large.png", scale: 2 }]',
      ]) {
        const preamble = dynamic ? `const source = ${source};` : '';
        const jsx = `<Image source={${dynamic ? 'source' : source}} width={20} height={10} />`;
        const boost = await captureBoost(os, jsx, preamble);
        if (!boost.optimized) throw new Error('Image dimensions must optimize');
        const wrapper = await captureWrapper(os, jsx, preamble);
        for (const key of ['width', 'height']) {
          expect(Object.hasOwn(boost.props, key)).toBe(Object.hasOwn(wrapper.props, key));
          expect(boost.props[key]).toBe(wrapper.props[key]);
        }
        expect(normalizeImage(boost.props, REACT_NATIVE_MINOR)).toEqual(
          normalizeImage(wrapper.props, REACT_NATIVE_MINOR)
        );
      }
    });

    it.each(STATIC_SELECTION_COLOR_CASES)('Text: precomputes selectionColor: %s', async (jsx) => {
      expect(boostUsesRuntimeSelectionColor(os, jsx)).toBe(false);
      const boost = await captureBoost(os, jsx);
      if (!boost.optimized) throw new Error('expected static Text selectionColor case to optimize');
      const wrapper = await captureWrapper(os, jsx);
      expect(boost.which).toBe(wrapper.which);
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it('Text: dynamic selectionColor uses runtime processing', async () => {
      const jsx = '<Text selectionColor={accent}>hello</Text>';
      const preamble = 'const accent = getAccent(); function getAccent() { return "red"; }';
      expect(boostUsesRuntimeSelectionColor(os, jsx, preamble)).toBe(true);
      const boost = await captureBoost(os, jsx, preamble);
      if (!boost.optimized) throw new Error('expected Text dynamic selectionColor case to optimize');
      const wrapper = await captureWrapper(os, jsx, preamble);
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it('Text: mixed dynamic style preserves userSelect flatten order', async () => {
      const jsx = '<Text style={[dynamicStyle, { userSelect: "text" }]} selectable={true}>hello</Text>';
      const preamble = 'const dynamicStyle = { userSelect: "none" };';
      const boost = await captureBoost(os, jsx, preamble);
      if (!boost.optimized) throw new Error('expected Text mixed style case to optimize');
      const wrapper = await captureWrapper(os, jsx, preamble);
      expect(boost.which).toEqual(wrapper.which);
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it('Text: invalid userSelect clobbers selectable with shadowed undefined', async () => {
      const jsx = '<Text style={{ userSelect: "xyz" }} selectable={true}>hello</Text>';
      const preamble = 'const undefined = true;';
      const boost = await captureBoost(os, jsx, preamble);
      if (!boost.optimized) throw new Error('expected Text shadowed undefined case to optimize');
      const wrapper = await captureWrapper(os, jsx, preamble);
      expect(boost.which).toEqual(wrapper.which);
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it('Text: static userSelect overrides selectable from a later spread', async () => {
      const jsx =
        '<Text aria-disabled={_b0} style={{ verticalAlign: "middle", fontWeight: 400, userSelect: "none", width: 10 }} selectionColor={"blue"} {..._s0}>hello</Text>';
      const preamble = 'const _b0 = false;\nconst _s0 = { selectable: true };';
      const boost = await captureBoost(os, jsx, preamble);
      if (!boost.optimized) throw new Error('expected Text static userSelect spread case to optimize');
      const wrapper = await captureWrapper(os, jsx, preamble);
      expect(boost.which).toEqual(wrapper.which);
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    it.each(VIEW_CASES)('View: %s', async (jsx) => {
      const boost = await captureBoost(os, jsx);
      expect(boost.optimized).toBe(!BAILED_VIEW_CASES.has(jsx));
      if (!boost.optimized) return; // bailed → defers to the wrapper, equivalent by construction
      const wrapper = await captureWrapper(os, jsx);
      expect(boost.which).toEqual(wrapper.which); // same native host kind
      expect(normalize(boost.props)).toEqual(normalize(wrapper.props));
    });

    // The inner hosts prove that the descendants of an optimized `Text` read the wrapper's Text context.
    describe.each([false, true])('Text children (compiler: %s)', (compile) => {
      const expectParity = async (text: string, helper: string | undefined, preamble: string) => {
        const jsx = `<View>${text}</View>`;
        const wrapper = await captureWrapperHosts(os, jsx, preamble);
        const boost = await captureBoostHosts(os, jsx, preamble, false, compile);
        if (!boost.optimized) throw new Error('expected the View to optimize');
        expect(boost.code).toContain('_NativeText');
        expect(textAncestorHelper(boost.code)).toBe(helper);
        expect(boost.hosts.map((host) => describeHost(host))).toEqual(wrapper.map((host) => describeHost(host)));
      };

      describe.each(UNKNOWN_CHILD_VALUES)('unknown child %s', (value) => {
        it.each(UNKNOWN_CHILD_TEXTS)('%s', (text, helper) =>
          expectParity(text, helper, `const child = { value: ${value} };`)
        );
      });

      it.each(BUILD_TIME_CHILD_TEXTS)('build-time child %s', (text, helper) =>
        expectParity(text, helper, BUILD_TIME_CHILD_PREAMBLE)
      );
    });

    it('Text returned by a renderer defers when mounted under Text', async () => {
      const jsx = '<Text>{renderBreak()}</Text>';
      const preamble = String.raw`const renderBreak = () => <Text>{'\n'}</Text>;`;
      const hosts = await captureWrapperHosts(os, jsx, preamble);
      expect(hosts.map((host) => host.which)).toEqual(['NativeText', 'NativeVirtualText']);

      const boost = await captureBoostHosts(os, jsx, preamble, false);
      expect(boost.optimized).toBe(false);
    });

    it('keeps a nested Text virtual through a transparent component', async () => {
      const jsx = '<RealText><Label /></RealText>';
      const preamble = `
        import RealText from 'react-native/Libraries/Text/Text';
        // Keep the wrapper later so the analyzer sees its untransformed JSX.
        const Label = () => <Passthrough><Text>label</Text></Passthrough>;
        const Passthrough = ({ children }) => <>{children}</>;
      `;
      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      expect(wrapper.map((host) => host.which)).toEqual(['NativeText', 'NativeVirtualText']);

      const boost = await captureBoostHosts(os, jsx, preamble, false);
      expect(boost.optimized).toBe(false);
    });

    it.each(['RealText', 'RealView'])('preserves root View context under %s', async (parent) => {
      const jsx = `<${parent}><Box><Label /></Box></${parent}>`;
      const preamble = `
        import RealText from 'react-native/Libraries/Text/Text';
        import RealView from 'react-native/Libraries/Components/View/View';
        const Box = ({ children }) => <View aria-label="box" style={{ flex: 1 }}>{children}</View>;
        const Label = () => <RealText>label</RealText>;
      `;
      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      expect(wrapper.map((host) => host.which)).toEqual([
        parent === 'RealText' ? 'NativeText' : 'NativeView',
        'NativeView',
        'NativeText',
      ]);

      const boost = await captureBoostHosts(os, jsx, preamble, false);
      if (!boost.optimized) throw new Error('expected a context-preserving View');
      expect(boost.hosts.map((host) => host.which)).toEqual(wrapper.map((host) => host.which));
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it.each([
      ['Text', true],
      ['Text', false],
      ['View', true],
      ['View', false],
    ])('preserves View context under %s with conditional Text: %s', async (parent, inline) => {
      const jsx = `<${parent}><Parent inline={${inline}}><View aria-label="box"><Text>label</Text></View></Parent></${parent}>`;
      const preamble = `function Parent({children, inline}) {
        if (inline) return <Text>{children}</Text>;
        return children;
      }`;
      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      const boost = await captureBoostHosts(os, jsx, preamble, false);
      expect(boost.optimized).toBe(true);
      if (!boost.optimized) throw new Error('expected a context-preserving View');
      expect(boost.hosts.map((host) => host.which)).toEqual(wrapper.map((host) => host.which));
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
      expect(wrapper.at(-1)?.which).toBe('NativeText');
    });

    it.each([
      '<View><View aria-label="box"><Text>label</Text></View></View>',
      '<Text><View aria-label="box"><Text>label</Text></View></Text>',
      '<Text><Box><Text>label</Text></Box></Text>',
      '<View><Inspect><View aria-label="original"><Text>label</Text></View></Inspect></View>',
    ])('preserves hosts and props with React Compiler: %s', async (jsx) => {
      const preamble = `
        import React from 'react';
        function Box({children}) { return <View>{children}</View>; }
        function Inspect({children}) { return React.cloneElement(children, {'aria-label': children.type.displayName}); }
      `;
      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      const boost = await captureBoostHosts(os, jsx, preamble, false, true);
      if (!boost.optimized) throw new Error('expected an optimized outer View');
      expect(boost.hosts.map((host) => host.which)).toEqual(wrapper.map((host) => host.which));
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it.each([false, true])('evaluates spread helpers once, in place (compiler: %s)', async (compile) => {
      const calls: string[] = [];
      vi.stubGlobal('recordSpreadCall', (value: string) => {
        calls.push(value);
        return value;
      });
      try {
        const jsx = '<View testID={recordSpreadCall("first")} {...getProps()} nativeID={recordSpreadCall("last")} />';
        const preamble = `function getProps() { recordSpreadCall('spread'); const props = {testID: 'cell'}; props.nativeID = 'from-spread'; return props; }`;
        const wrapper = await captureWrapperHosts(os, jsx, preamble);
        expect(calls).toEqual(['first', 'spread', 'last']);
        calls.length = 0;
        const boost = await captureBoostHosts(os, jsx, preamble, false, compile);
        if (!boost.optimized) throw new Error('expected a proved spread');
        expect(calls).toEqual(['first', 'spread', 'last']);
        expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
      } finally {
        Reflect.deleteProperty(globalThis, 'recordSpreadCall');
      }
    });

    it.each([false, true])('preserves spread-provided children under Text (compiler: %s)', async (compile) => {
      const jsx = '<Text><View {...getProps()} /></Text>';
      const preamble = `function getProps() { return {children: <Text>cell</Text>}; }`;
      const wrapper = await captureWrapperHosts(os, jsx, preamble);
      const boost = await captureBoostHosts(os, jsx, preamble, false, compile);
      if (!boost.optimized) throw new Error('expected a context-preserving View');
      expect(boost.hosts.map((host) => host.which)).toEqual(['NativeText', 'NativeView', 'NativeText']);
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it('preserves View context directly under Text', async () => {
      const jsx = '<Text><View aria-label="box"><Text>label</Text></View></Text>';
      const wrapper = await captureWrapperHosts(os, jsx);
      const boost = await captureBoostHosts(os, jsx, '', false);
      expect(boost.optimized).toBe(true);
      if (!boost.optimized) throw new Error('expected a context-preserving View');
      expect(boost.hosts.map((host) => host.which)).toEqual(['NativeText', 'NativeView', 'NativeText']);
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it('optimizes ActivityIndicator when an unknown ancestor provides Text context', async () => {
      const jsx = '<UnknownTextWrapper><ActivityIndicator /></UnknownTextWrapper>';
      const wrapper = await captureWrapperHosts(os, jsx, UNKNOWN_TEXT_WRAPPER_PREAMBLE);
      const boost = await captureBoostHosts(os, jsx, UNKNOWN_TEXT_WRAPPER_PREAMBLE, false);
      if (!boost.optimized) throw new Error('expected ActivityIndicator to optimize');
      expect(boost.hosts.map((host) => host.which)).toEqual(wrapper.map((host) => host.which));
      expect(boost.hosts.map((host) => normalize(host.props))).toEqual(wrapper.map((host) => normalize(host.props)));
    });

    it('keeps Image under an unknown ancestor that could inject props', async () => {
      const jsx =
        '<UnknownTextWrapper><Image source={{ uri: "logo.png", width: 16, height: 16 }} /></UnknownTextWrapper>';
      const boost = await captureBoostHosts(os, jsx, UNKNOWN_TEXT_WRAPPER_PREAMBLE, false);
      expect(boost.optimized).toBe(false);
    });
  });
});

// `Text` returns its host with or without a context provider around it, so the host remounts when a
// child changes between a primitive and an object. The guard must add the provider at the same position.
it.each(PLATFORMS)('remounts a guarded Text host exactly when the wrapper does (%s)', async (os) => {
  const jsx = '<View><Text>{globalThis.textChild}</Text></View>';
  const children = ['label', createElement('span'), 'again', null, ['a', 'b'], ['a', 'b', 'c', 'd'], 7];
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const warning = vi.spyOn(console, 'error').mockImplementation(() => {});

  const countTextMounts = async (Case: ComponentType) => {
    mounts.length = 0;
    const counts: number[] = [];
    let renderer: ReturnType<typeof create> | undefined;
    for (const child of children) {
      vi.stubGlobal('textChild', child);
      await act(() => {
        if (renderer) renderer.update(createElement(Case));
        else renderer = create(createElement(Case));
      });
      counts.push(mounts.filter((which) => which === 'NativeText').length);
    }
    await act(() => renderer!.unmount());
    return counts;
  };

  try {
    const boost = await compileBoostCase(os, jsx);
    expect(textAncestorHelper(boost.code)).toBe('guardTextAncestor');
    const wrapper = await countTextMounts(await compileWrapperCase(os, jsx));
    expect(wrapper).toEqual([1, 2, 3, 3, 3, 4, 5]);
    expect(await countTextMounts(boost.Case)).toEqual(wrapper);
  } finally {
    warning.mockRestore();
    vi.unstubAllGlobals();
  }
});
