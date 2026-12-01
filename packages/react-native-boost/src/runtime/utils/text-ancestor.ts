import { jsx } from 'react/jsx-runtime';
import type { ReactElement, ReactNode } from 'react';
import * as reactNativeModule from 'react-native';
import { NativeText } from '../components/native-text';

type TextElement = ReactElement<{ children?: ReactNode }>;

const { Text, unstable_TextAncestorContext: TextAncestorContext } = reactNativeModule;

// Without a native host (for example on web), `NativeText` is `Text`, which provides the context itself.
const hostProvidesContext = TextAncestorContext == null || NativeText === Text;

/**
 * Gives the children of an optimized `Text` the Text ancestor context that the `Text` wrapper provides.
 *
 * @remarks
 * The plugin emits this when a child is known to be a React element at build time.
 */
export function provideTextAncestor(element: TextElement): ReactElement {
  if (hostProvidesContext) return element;
  return jsx(TextAncestorContext, { value: true, children: element }, element.key ?? undefined);
}

/**
 * Applies {@link provideTextAncestor} only when the `Text` wrapper would provide the context.
 *
 * @remarks
 * The plugin emits this when it cannot prove at build time that the children are primitives. The check
 * mirrors the one in React Native's `Text`, so the host mounts and remounts exactly as with the wrapper.
 */
export function guardTextAncestor(element: TextElement): ReactElement {
  const { children } = element.props;
  if (children == null) return element;
  if (Array.isArray(children) && children.length <= 3) {
    for (let index = 0; index < children.length; index++) {
      const child = children[index];
      if (child != null && typeof child === 'object') return provideTextAncestor(element);
    }
    return element;
  }
  return typeof children === 'object' ? provideTextAncestor(element) : element;
}
