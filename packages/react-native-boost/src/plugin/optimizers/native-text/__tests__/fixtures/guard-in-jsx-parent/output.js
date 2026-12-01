import {
  getDefaultTextStyle as _getDefaultTextStyle,
  getDefaultTextAccessible as _getDefaultTextAccessible,
  NativeText as _NativeText,
  guardTextAncestor as _guardTextAncestor,
} from 'react-native-boost/runtime';
import { Text, View } from 'react-native';
<View>
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {props.label}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      key="greeting"
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      Hello {user.name}!
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {t('title')}
    </_NativeText>
  )}
</View>;
