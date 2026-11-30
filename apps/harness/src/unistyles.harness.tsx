import { Text, View, type LayoutChangeEvent } from 'react-native';
import { describe, expect, it, render, waitFor } from 'react-native-harness';
import { StyleSheet, UnistylesRuntime } from 'react-native-unistyles';
import { screen } from '@react-native-harness/ui';
import { expectOptimizedMount, wrappers, type Tree } from './support';

const themes = { light: { accent: 'tomato', unit: 24 }, dark: { accent: 'gold', unit: 32 } };

type Themes = typeof themes;

/* oxlint-disable no-empty-object-type */
declare module 'react-native-unistyles' {
  export interface UnistylesThemes extends Themes {}
}
/* oxlint-enable no-empty-object-type */

StyleSheet.configure({ themes, settings: { initialTheme: 'light' } });

const styles = StyleSheet.create((theme) => ({
  box: { width: 48, height: 48, backgroundColor: theme.accent },
  text: { fontSize: 18, color: theme.accent },
}));

const variantSheet = StyleSheet.create((theme) => ({
  box: { height: 48, variants: { size: { large: { width: theme.unit * 4 } } } },
  text: { color: theme.accent, variants: { size: { large: { fontSize: theme.unit } } } },
}));

const opacity = 0.5;

const cases: Record<string, Tree> = {
  'Text': (
    <View>
      <Text testID="target" style={styles.text}>
        Hello
      </Text>
    </View>
  ),
  'Text with a style array': (
    <View>
      <Text testID="target" numberOfLines={1} style={[styles.text, { opacity }]}>
        Hello
      </Text>
    </View>
  ),
  'View': (
    <View>
      <View testID="target" style={styles.box} />
    </View>
  ),
  'View with a style array': (
    <View>
      <View testID="target" accessibilityLabel="Target" style={[styles.box, { opacity }]} />
    </View>
  ),
};

const plainCases: Record<string, Tree> = {
  Text: (
    <View>
      <Text testID="target">Hello</Text>
    </View>
  ),
  View: (
    <View>
      <View testID="target" />
    </View>
  ),
};

describe('components without Unistyles styles optimized by Boost', () => {
  for (const [name, tree] of Object.entries(plainCases)) {
    it(`mounts ${name} on a raw host`, async () => {
      // A component here means Unistyles replaced the host in the runtime of Boost.
      expect(typeof tree.props.children.type).toBe('string');
      await expectOptimizedMount(tree);
    });
  }
});

describe('components with Unistyles styles optimized by Boost', () => {
  for (const [name, tree] of Object.entries(cases)) {
    it(`mounts ${name}`, () => expectOptimizedMount(tree));
  }
});

function Variants(props: { inspect: (tree: Tree) => void; onLayout: (event: LayoutChangeEvent) => void }) {
  const variantStyles = variantSheet.useVariants({ size: 'large' });
  const tree = (
    <View>
      <View testID="target" onLayout={props.onLayout} style={variantStyles.box}>
        <Text style={variantStyles.text}>Hello</Text>
      </View>
    </View>
  );
  props.inspect(tree);
  return tree;
}

describe('components with Unistyles variants optimized by Boost', () => {
  it('follows a theme change without a render', async () => {
    let tree: Tree | undefined;
    let renders = 0;
    const widths: number[] = [];
    await render(
      <Variants
        inspect={(value) => {
          tree = value;
          renders++;
        }}
        onLayout={(event) => widths.push(event.nativeEvent.layout.width)}
      />
    );
    await screen.findByTestId('target');
    const target = tree!.props.children as Tree;
    expect(wrappers).not.toContain(target.type);
    expect(wrappers).not.toContain(target.props.children.type);
    await waitFor(() => expect(widths.at(-1)).toBe(96));
    const rendersBeforeChange = renders;

    try {
      UnistylesRuntime.setTheme('dark');
      await waitFor(() => expect(widths.at(-1)).toBe(128));
      expect(renders).toBe(rendersBeforeChange);
    } finally {
      UnistylesRuntime.setTheme('light');
    }
  });
});
