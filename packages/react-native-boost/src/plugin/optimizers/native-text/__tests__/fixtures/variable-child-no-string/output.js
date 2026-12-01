import {
  getDefaultTextStyle as _getDefaultTextStyle,
  getDefaultTextAccessible as _getDefaultTextAccessible,
  NativeText as _NativeText,
  provideTextAncestor as _provideTextAncestor,
} from 'react-native-boost/runtime';
import { Text } from 'react-native';
const child = <SomeComponent />;
_provideTextAncestor(
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {child}
  </_NativeText>
);
