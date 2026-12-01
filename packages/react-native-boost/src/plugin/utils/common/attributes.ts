import { NodePath, types as t } from '@babel/core';
import { getCallReturnKeys } from '../returned-props';
import { ACCESSIBILITY_PROPERTIES } from '../constants';
import { USER_SELECT_STYLE_TO_SELECTABLE_PROP, VERTICAL_ALIGN_TO_TEXT_ALIGN_VERTICAL } from '../constants';

// A key that matches this can be emitted as a bare `t.identifier`; anything else (e.g. `aria-label`)
// must become a string-literal property key.
const VALID_JS_IDENTIFIER = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;

/**
 * Checks if the JSX element has a blacklisted property.
 *
 * @param path - The path to the JSXOpeningElement.
 * @param blacklist - The set of blacklisted properties.
 * @returns true if the JSX element has a blacklisted property.
 */
export const hasBlacklistedProperty = (path: NodePath<t.JSXOpeningElement>, blacklist: Set<string>): boolean => {
  return path.node.attributes.some((attribute) => {
    // Check direct attributes (e.g., onPress={handler})
    if (t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name) && blacklist.has(attribute.name.name)) {
      return true;
    }

    if (t.isJSXSpreadAttribute(attribute)) return spreadMayContainProperty(path, attribute.argument, blacklist);

    // For other attribute types, assume no blacklisting
    return false;
  });
};

/**
 * Like {@link hasBlacklistedProperty}, but only inspects spread attributes — direct attributes are
 * ignored. Callers that can rewrite a direct attribute (e.g. the `id` → `nativeID` rename) handle it
 * separately, but still need the conservative spread bail: an unresolvable spread, or a resolvable
 * spread whose object contains a guarded key, could smuggle the prop through untranslated. The spread
 * guard accepts proved helper returns; the Text/Image blacklist checks still reject those calls.
 *
 * @param path - The path to the JSXOpeningElement.
 * @param keys - The set of guarded keys.
 * @returns true if any spread attribute could contribute one of `keys`.
 */
export const hasBlacklistedPropertyInSpread = (path: NodePath<t.JSXOpeningElement>, keys: Set<string>): boolean =>
  path.node.attributes.some((attribute) => {
    if (!t.isJSXSpreadAttribute(attribute)) return false;
    if (!t.isCallExpression(attribute.argument)) return spreadMayContainProperty(path, attribute.argument, keys);
    const returnedKeys = getCallReturnKeys(path, attribute.argument);
    return returnedKeys === null || returnedKeys.some((key) => keys.has(key));
  });

function spreadMayContainProperty(
  path: NodePath<t.JSXOpeningElement>,
  argument: t.Expression,
  keys: Set<string>
): boolean {
  if (!t.isIdentifier(argument)) return true;
  const binding = path.scope.getBinding(argument.name);
  if (
    !binding?.constant ||
    !binding.path.isVariableDeclarator() ||
    !t.isObjectExpression(binding.path.node.init) ||
    binding.referencePaths.some((reference) => !reference.parentPath?.isJSXSpreadAttribute())
  ) {
    return true;
  }
  return binding.path.node.init.properties.some(
    (property) =>
      !t.isObjectProperty(property) ||
      property.computed ||
      (t.isIdentifier(property.key)
        ? keys.has(property.key.name)
        : t.isStringLiteral(property.key)
          ? keys.has(property.key.value)
          : true)
  );
}

/**
 * Mirrors the `Text` wrapper's `id ?? nativeID` precedence: renames a direct `id` JSX attribute to
 * `nativeID`, and when both are present drops the explicit `nativeID` so `id` wins. Only direct
 * attributes are touched — `id`/`nativeID` arriving via a spread are left for the caller's bailout
 * logic (see {@link hasBlacklistedPropertyInSpread}). The ambiguous "both present and `id` is not
 * statically non-null" case is expected to have already bailed (see {@link hasAmbiguousIdNativeID}).
 * Mutates `path.node.attributes` in place. (The `View` optimizer emits its rename last instead, to
 * win over a pass-through spread, so it does not use this helper.)
 */
export const renameIdToNativeID = (path: NodePath<t.JSXOpeningElement>): void => {
  let idAttribute: t.JSXAttribute | undefined;
  let nativeIdAttribute: t.JSXAttribute | undefined;

  for (const attribute of path.node.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) continue;
    if (attribute.name.name === 'id') idAttribute = attribute;
    else if (attribute.name.name === 'nativeID') nativeIdAttribute = attribute;
  }

  // A lone `nativeID` is already the native key — nothing to do.
  if (!idAttribute) return;

  idAttribute.name = t.jsxIdentifier('nativeID');
  if (nativeIdAttribute) {
    path.node.attributes = path.node.attributes.filter((attribute) => attribute !== nativeIdAttribute);
  }
};

/**
 * Returns true when both a direct `id` and a direct `nativeID` attribute are present and the `id`
 * value is not statically provable to be non-null. The wrapper precedence is `id ?? nativeID`, so a
 * runtime-null `id` falls back to `nativeID`; a static rename cannot replicate that fallback, so the
 * caller must bail. When only `id` is present the rename is always safe (a null `id` yields
 * `nativeID={null}`, equivalent to omitted for the native host), so this guards the both-present
 * intersection only.
 */
export const hasAmbiguousIdNativeID = (path: NodePath<t.JSXOpeningElement>): boolean => {
  let idAttribute: t.JSXAttribute | undefined;
  let hasNativeId = false;

  for (const attribute of path.node.attributes) {
    if (!t.isJSXAttribute(attribute) || !t.isJSXIdentifier(attribute.name)) continue;
    if (attribute.name.name === 'id') idAttribute = attribute;
    else if (attribute.name.name === 'nativeID') hasNativeId = true;
  }

  if (!idAttribute || !hasNativeId) return false;

  return !isStaticallyNonNullValue(idAttribute.value);
};

/**
 * Whether a JSX attribute value is statically provable to be non-null (and non-undefined). A shorthand
 * boolean attribute (no value), a string literal, or an expression container wrapping a string/number/
 * boolean/bigint/template literal qualifies. Anything that could evaluate to `null`/`undefined` at
 * runtime (identifiers, member/call expressions, `null`, `undefined`) does not.
 */
const isStaticallyNonNullValue = (value: t.JSXAttribute['value']): boolean => {
  if (!value) return true; // shorthand attribute → boolean `true`
  if (t.isStringLiteral(value)) return true;
  if (t.isJSXExpressionContainer(value)) {
    const { expression } = value;
    return (
      t.isStringLiteral(expression) ||
      t.isNumericLiteral(expression) ||
      t.isBooleanLiteral(expression) ||
      t.isBigIntLiteral(expression) ||
      t.isTemplateLiteral(expression)
    );
  }
  return false;
};

/**
 * Adds a default property to a JSX element if it's not already defined. It avoids adding a default
 * if it cannot statically determine whether the property is already set.
 *
 * @param path - The path to the JSXOpeningElement.
 * @param key - The property key.
 * @param value - The default value expression.
 */
export const addDefaultProperty = (path: NodePath<t.JSXOpeningElement>, key: string, value: t.Expression) => {
  let propertyIsFound = false;
  let hasUnresolvableSpread = false;

  for (const attribute of path.node.attributes) {
    if (t.isJSXAttribute(attribute) && attribute.name.name === key) {
      propertyIsFound = true;
      break;
    }

    if (t.isJSXSpreadAttribute(attribute)) {
      if (t.isObjectExpression(attribute.argument)) {
        const propertyInSpread = attribute.argument.properties.some(
          (p) =>
            (t.isObjectProperty(p) && t.isIdentifier(p.key) && p.key.name === key) ||
            (t.isObjectProperty(p) && t.isStringLiteral(p.key) && p.key.value === key)
        );
        if (propertyInSpread) {
          propertyIsFound = true;
          break;
        }
      } else if (t.isIdentifier(attribute.argument)) {
        const binding = path.scope.getBinding(attribute.argument.name);
        if (
          binding?.path.node &&
          t.isVariableDeclarator(binding.path.node) &&
          t.isObjectExpression(binding.path.node.init)
        ) {
          const propertyInSpread = binding.path.node.init.properties.some(
            (p) =>
              (t.isObjectProperty(p) && t.isIdentifier(p.key) && p.key.name === key) ||
              (t.isObjectProperty(p) && t.isStringLiteral(p.key) && p.key.value === key)
          );
          if (propertyInSpread) {
            propertyIsFound = true;
            break;
          }
        } else {
          hasUnresolvableSpread = true;
          break;
        }
      } else {
        hasUnresolvableSpread = true;
        break;
      }
    }
  }

  if (!propertyIsFound && !hasUnresolvableSpread) {
    path.node.attributes.push(t.jsxAttribute(t.jsxIdentifier(key), t.jsxExpressionContainer(value)));
  }
};

/**
 * Builds a JSX attribute. Strings with line breaks stay in containers to avoid JSX whitespace normalization.
 */
export function makeAttribute(name: string, value: t.Expression): t.JSXAttribute {
  return t.jsxAttribute(
    t.jsxIdentifier(name),
    t.isStringLiteral(value) && !/[\r\n]/.test(value.value) ? value : t.jsxExpressionContainer(value)
  );
}

/**
 * Builds an `ObjectProperty` from a single plain JSX attribute. A shorthand attribute (or empty
 * expression container) resolves to boolean `true`. A key that is not a valid JS identifier (e.g.
 * `aria-label`) becomes a string-literal property key.
 */
const buildObjectPropertyFromAttribute = (attribute: t.JSXAttribute): t.ObjectProperty => {
  const key = attribute.name.name;
  let value: t.Expression;
  if (!attribute.value) {
    value = t.booleanLiteral(true);
  } else if (t.isStringLiteral(attribute.value)) {
    value = attribute.value;
  } else if (t.isJSXExpressionContainer(attribute.value)) {
    value = t.isJSXEmptyExpression(attribute.value.expression) ? t.booleanLiteral(true) : attribute.value.expression;
  } else {
    value = t.nullLiteral();
  }

  const keyNode =
    typeof key === 'string' && VALID_JS_IDENTIFIER.test(key) ? t.identifier(key) : t.stringLiteral(key.toString());

  return t.objectProperty(keyNode, value);
};

/**
 * Builds an object expression from JSX attributes while preserving spread order.
 *
 * @param attributes - The attributes to build the expression from.
 * @returns An object expression containing direct properties and spread elements.
 */
export const buildPropertiesFromAttributes = (
  attributes: (t.JSXAttribute | t.JSXSpreadAttribute)[]
): t.ObjectExpression =>
  t.objectExpression(
    attributes.map((attribute) =>
      t.isJSXSpreadAttribute(attribute)
        ? t.spreadElement(attribute.argument)
        : buildObjectPropertyFromAttribute(attribute)
    )
  );

/**
 * Checks if the JSX element has an accessibility property.
 *
 * @param path - The NodePath for the JSXOpeningElement, used for scope lookup.
 * @param attributes - The attributes to check.
 * @returns true if the JSX element has an accessibility property.
 */
export const hasAccessibilityProperty = (
  path: NodePath<t.JSXOpeningElement>,
  attributes: (t.JSXAttribute | t.JSXSpreadAttribute)[]
): boolean => {
  for (const attribute of attributes) {
    if (t.isJSXAttribute(attribute)) {
      const key = attribute.name.name;
      if (typeof key === 'string' && ACCESSIBILITY_PROPERTIES.has(key)) {
        return true;
      }
    } else if (t.isJSXSpreadAttribute(attribute)) {
      if (t.isObjectExpression(attribute.argument)) {
        for (const property of attribute.argument.properties) {
          if (
            t.isObjectProperty(property) &&
            t.isIdentifier(property.key) &&
            ACCESSIBILITY_PROPERTIES.has(property.key.name)
          ) {
            return true;
          }
        }
      } else if (t.isIdentifier(attribute.argument)) {
        const binding = path.scope.getBinding(attribute.argument.name);
        if (binding && t.isVariableDeclarator(binding.path.node)) {
          const declarator = binding.path.node as t.VariableDeclarator;
          if (declarator.init && t.isObjectExpression(declarator.init)) {
            for (const property of declarator.init.properties) {
              if (
                t.isObjectProperty(property) &&
                t.isIdentifier(property.key) &&
                ACCESSIBILITY_PROPERTIES.has(property.key.name)
              ) {
                return true;
              }
            }
            continue;
          }
        }
        return true;
      } else {
        return true;
      }
    }
  }
  return false;
};

/**
 * Extracts the `style` attribute from a JSX attributes list.
 *
 * @returns An object containing the attribute node itself (if found) and the expression inside
 */
export function extractStyleAttribute(attributes: Array<t.JSXAttribute | t.JSXSpreadAttribute>): {
  styleAttribute?: t.JSXAttribute;
  styleExpr?: t.Expression;
} {
  for (const attribute of attributes) {
    if (t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name: 'style' })) {
      if (t.isStringLiteral(attribute.value)) return { styleAttribute: attribute, styleExpr: attribute.value };
      if (
        attribute.value &&
        t.isJSXExpressionContainer(attribute.value) &&
        !t.isJSXEmptyExpression(attribute.value.expression)
      ) {
        return {
          styleAttribute: attribute,
          styleExpr: attribute.value.expression,
        };
      }
      return { styleAttribute: attribute };
    }
  }
  return {};
}

/**
 * Extracts a direct `selectionColor` JSX attribute and its expression. A string literal, a non-empty
 * expression container, or a valueless attribute yields both values. An empty expression container is
 * left unchanged because React already resolves it to `undefined`.
 *
 * @returns The attribute node and its color expression when extractable; otherwise an empty object.
 */
export function extractSelectionColor(attributes: Array<t.JSXAttribute | t.JSXSpreadAttribute>): {
  selectionColorAttribute?: t.JSXAttribute;
  selectionColorExpr?: t.Expression;
} {
  for (const attribute of attributes) {
    if (t.isJSXAttribute(attribute) && t.isJSXIdentifier(attribute.name, { name: 'selectionColor' })) {
      const value = attribute.value;
      if (t.isStringLiteral(value)) {
        return { selectionColorAttribute: attribute, selectionColorExpr: value };
      }
      if (t.isJSXExpressionContainer(value) && !t.isJSXEmptyExpression(value.expression)) {
        return { selectionColorAttribute: attribute, selectionColorExpr: value.expression };
      }
      if (value === null) {
        return { selectionColorAttribute: attribute, selectionColorExpr: t.booleanLiteral(true) };
      }
      return {};
    }
  }
  return {};
}

type SelectableExtraction = { value: boolean | undefined };

/** Reads the final static userSelect without removing values observed by style preprocessors. */
export function extractStaticTextSelectable(styleExpr: t.Expression): SelectableExtraction | undefined {
  const value = tryFlattenStaticStyle(styleExpr, false)?.get('userSelect');
  if (!value || t.isNullLiteral(value)) return undefined;
  return { value: t.isStringLiteral(value) ? USER_SELECT_STYLE_TO_SELECTABLE_PROP[value.value] : undefined };
}

/**
 * Whether a node is a fully static literal tree — a value the plugin can resolve and reproduce at
 * build time without evaluating anything at runtime. Primitives (string/number/boolean/null and a
 * unary-minus numeric) qualify, as do object/array literals whose every leaf is itself such a tree.
 * Anything that could only be known at runtime (identifiers, member/call/template/conditional/logical
 * expressions, spreads, computed keys, getters/setters/methods) makes the whole tree non-static.
 *
 * Used by {@link tryBuildStaticTextStyle} to decide whether a `style` value can be normalized at
 * build time. Nested object/array values (e.g. `transform`, `shadowOffset`) are carried verbatim —
 * they are not flattened, only validated as static.
 */
export const isStaticLiteralTree = (node: t.Node): boolean => {
  if (t.isStringLiteral(node) || t.isNumericLiteral(node) || t.isBooleanLiteral(node) || t.isNullLiteral(node)) {
    return true;
  }

  if (t.isUnaryExpression(node) && node.operator === '-' && t.isNumericLiteral(node.argument)) {
    return true;
  }

  if (t.isObjectExpression(node)) {
    return node.properties.every(
      (property) =>
        t.isObjectProperty(property) &&
        !property.computed &&
        (t.isIdentifier(property.key) || t.isStringLiteral(property.key)) &&
        t.isExpression(property.value) &&
        isStaticLiteralTree(property.value)
    );
  }

  if (t.isArrayExpression(node)) {
    // A hole (`[1, , 2]`) yields `null`; treat its presence as non-static and bail.
    return node.elements.every((element) => element != null && isStaticLiteralTree(element));
  }

  return false;
};

const staticPropertyName = (property: t.ObjectProperty): string =>
  t.isIdentifier(property.key) ? property.key.name : (property.key as t.StringLiteral).value;

/**
 * Whether an array element of a `style` value flattens to a falsy result at runtime and therefore
 * contributes nothing, matching `StyleSheet.flatten`'s `if (computedStyle)` skip. Limited to the
 * literal forms that provably flatten to falsy (`null` / `false` / `undefined` / `0`); any other
 * primitive literal element is left for the caller to bail on rather than guessing.
 */
const isSkippableFalsyElement = (element: t.Expression | t.SpreadElement, allowUndefined = true): boolean =>
  t.isNullLiteral(element) ||
  (t.isBooleanLiteral(element) && element.value === false) ||
  (allowUndefined && t.isIdentifier(element, { name: 'undefined' })) ||
  (t.isNumericLiteral(element) && element.value === 0);

/** Flattens a static object or array style with last-key-wins semantics. */
export function tryFlattenStaticStyle(
  styleExpression: t.Expression,
  allowUndefined = true
): Map<string, t.Expression> | undefined {
  if (!t.isObjectExpression(styleExpression) && !t.isArrayExpression(styleExpression)) return undefined;

  const flattened = new Map<string, t.Expression>();
  const collect = (expression: t.Expression | t.SpreadElement | null): boolean => {
    if (expression === null) return true;
    if (t.isArrayExpression(expression)) return expression.elements.every(collect);
    if (isSkippableFalsyElement(expression, allowUndefined)) return true;
    if (!t.isObjectExpression(expression) || !isStaticLiteralTree(expression)) return false;

    for (const property of expression.properties) {
      if (!t.isObjectProperty(property) || !t.isExpression(property.value)) return false;
      const name = staticPropertyName(property);
      if (name === '__proto__') return false;
      flattened.set(name, t.cloneNode(property.value, true));
    }
    return true;
  };

  return collect(styleExpression) ? flattened : undefined;
}

/** Appends RN's overrides to a static style, preserving renderer traversal and reset keys. */
export function tryBuildStaticTextStyle(styleExpr: t.Expression): t.Expression | undefined {
  const merged = tryFlattenStaticStyle(styleExpr, false);
  if (!merged) return undefined;
  const overrides: t.ObjectProperty[] = [];
  const fontWeight = merged.get('fontWeight');
  if (t.isNumericLiteral(fontWeight)) {
    overrides.push(t.objectProperty(t.identifier('fontWeight'), t.stringLiteral(String(fontWeight.value))));
  } else if (t.isUnaryExpression(fontWeight)) {
    return undefined;
  }
  const userSelect = merged.get('userSelect');
  if (userSelect && !t.isNullLiteral(userSelect)) {
    overrides.push(t.objectProperty(t.identifier('userSelect'), t.unaryExpression('void', t.numericLiteral(0))));
  }
  const verticalAlign = merged.get('verticalAlign');
  if (verticalAlign && !t.isNullLiteral(verticalAlign)) {
    const mapped = t.isStringLiteral(verticalAlign)
      ? VERTICAL_ALIGN_TO_TEXT_ALIGN_VERTICAL[verticalAlign.value]
      : undefined;
    overrides.push(
      t.objectProperty(
        t.identifier('textAlignVertical'),
        mapped === undefined ? t.unaryExpression('void', t.numericLiteral(0)) : t.stringLiteral(mapped)
      ),
      t.objectProperty(t.identifier('verticalAlign'), t.unaryExpression('void', t.numericLiteral(0)))
    );
  }
  return overrides.length > 0 ? t.arrayExpression([styleExpr, t.objectExpression(overrides)]) : styleExpr;
}

type TextChildKind = 'primitive' | 'element' | 'unknown';

const PRIMITIVE_CONVERSIONS = new Set(['String', 'Number', 'Boolean']);

const sameKind = (left: TextChildKind, right: TextChildKind): TextChildKind => (left === right ? left : 'unknown');

/**
 * Classifies what a `Text` child expression evaluates to: always a primitive (so never a React
 * element), always a JSX element, or a value that is unknown at build time.
 */
export function classifyTextChild(
  scope: NodePath['scope'],
  node: t.Node,
  seen: Set<t.Node> = new Set()
): TextChildKind {
  while (
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isParenthesizedExpression(node)
  ) {
    node = node.expression;
  }

  if (t.isJSXElement(node) || t.isJSXFragment(node)) return 'element';
  if (
    t.isStringLiteral(node) ||
    t.isNumericLiteral(node) ||
    t.isBigIntLiteral(node) ||
    t.isBooleanLiteral(node) ||
    t.isNullLiteral(node) ||
    t.isTemplateLiteral(node)
  ) {
    return 'primitive';
  }

  // These operators coerce their operands, so the result is a primitive for every operand type.
  if (t.isUpdateExpression(node)) return 'primitive';
  if (t.isUnaryExpression(node)) return node.operator === 'throw' ? 'unknown' : 'primitive';
  if (t.isBinaryExpression(node)) return node.operator === '|>' ? 'unknown' : 'primitive';

  if (t.isLogicalExpression(node)) {
    const right = classifyTextChild(scope, node.right, seen);
    // `&&` returns its left operand only when that is falsy, and every falsy value is a primitive.
    if (node.operator === '&&') return right === 'primitive' ? 'primitive' : 'unknown';
    return sameKind(classifyTextChild(scope, node.left, seen), right);
  }

  if (t.isConditionalExpression(node)) {
    return sameKind(classifyTextChild(scope, node.consequent, seen), classifyTextChild(scope, node.alternate, seen));
  }

  if (t.isIdentifier(node)) {
    const binding = scope.getBinding(node.name);
    if (!binding) return node.name === 'undefined' ? 'primitive' : 'unknown';
    const declarator = binding.path;
    if (
      !binding.constant ||
      !declarator.isVariableDeclarator() ||
      !t.isIdentifier(declarator.node.id) ||
      !declarator.node.init ||
      seen.has(declarator.node)
    ) {
      return 'unknown';
    }
    return classifyTextChild(declarator.scope, declarator.node.init, new Set(seen).add(declarator.node));
  }

  if (t.isCallExpression(node) && t.isIdentifier(node.callee)) {
    const binding = scope.getBinding(node.callee.name);
    if (!binding) return PRIMITIVE_CONVERSIONS.has(node.callee.name) ? 'primitive' : 'unknown';
    return binding.constant && returnsPrimitive(binding.path, seen) ? 'primitive' : 'unknown';
  }

  return 'unknown';
}

/** Whether every `return` of a same-file function gives a primitive. A missing `return` gives `undefined`. */
function returnsPrimitive(path: NodePath, seen: Set<t.Node>): boolean {
  let declaration: NodePath<t.Node | null | undefined> = path;
  if (path.isVariableDeclarator()) {
    if (!t.isIdentifier(path.node.id)) return false;
    declaration = path.get('init');
  }
  if (!declaration.isFunction()) return false;
  const { node } = declaration;
  if (node.async || node.generator || seen.has(node)) return false;

  const nested = new Set(seen).add(node);
  const body = declaration.get('body') as NodePath<t.BlockStatement | t.Expression>;
  if (!body.isBlockStatement()) return classifyTextChild(body.scope, body.node, nested) === 'primitive';

  let primitive = true;
  body.traverse({
    Function: (inner) => inner.skip(),
    ReturnStatement(statement) {
      const { argument } = statement.node;
      if (argument && classifyTextChild(statement.scope, argument, nested) !== 'primitive') {
        primitive = false;
        statement.stop();
      }
    },
  });
  return primitive;
}
