import {
  getDefaultTextStyle as _getDefaultTextStyle,
  getDefaultTextAccessible as _getDefaultTextAccessible,
  NativeText as _NativeText,
  guardTextAncestor as _guardTextAncestor,
  provideTextAncestor as _provideTextAncestor,
} from 'react-native-boost/runtime';
import { Text, View } from 'react-native';
<View>
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      children={label}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}
    />
  )}
  {_provideTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      children={<Icon />}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}
    />
  )}
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    children={label}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    static
  </_NativeText>
</View>;
