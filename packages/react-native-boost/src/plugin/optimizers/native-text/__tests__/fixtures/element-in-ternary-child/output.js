import {
  getDefaultTextStyle as _getDefaultTextStyle,
  getDefaultTextAccessible as _getDefaultTextAccessible,
  NativeText as _NativeText,
  guardTextAncestor as _guardTextAncestor,
} from 'react-native-boost/runtime';
import { Text } from 'react-native';
_guardTextAncestor(
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {cond ? 'a' : <Foo />}
  </_NativeText>
);
