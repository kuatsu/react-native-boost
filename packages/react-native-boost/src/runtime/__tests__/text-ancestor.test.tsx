import { createElement, type ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const Host = (_props: { children?: ReactNode }) => null;
const Text = () => null;

vi.mock('../components/native-text', () => ({ NativeText: Host }));

afterEach(() => {
  vi.doUnmock('react-native');
  vi.resetModules();
});

it('keeps the key of the Text on the provider, so React matches it among its siblings', async () => {
  const { createContext } = await import('react');
  const TextAncestorContext = createContext(false);
  vi.doMock('react-native', () => ({ Text, unstable_TextAncestorContext: TextAncestorContext }));
  const { guardTextAncestor, provideTextAncestor } = await import('../utils/text-ancestor');
  const element = createElement(Host, { key: 'row' }, createElement('span'));
  const provider = guardTextAncestor(element);

  expect(provider.type).toBe(TextAncestorContext);
  expect(provider.key).toBe('row');
  expect(provider.props).toEqual({ value: true, children: element });
  expect(provideTextAncestor(createElement(Host)).key).toBeNull();
});

it.each([
  ['the context is not exported', { Text, unstable_TextAncestorContext: undefined }],
  ['the host is the Text wrapper', { Text: Host, unstable_TextAncestorContext: {} }],
])('returns the element when %s', async (_name, reactNative) => {
  vi.doMock('react-native', () => reactNative);
  const { provideTextAncestor } = await import('../utils/text-ancestor');
  const element = createElement(Host, null, createElement('span'));

  expect(provideTextAncestor(element)).toBe(element);
});
