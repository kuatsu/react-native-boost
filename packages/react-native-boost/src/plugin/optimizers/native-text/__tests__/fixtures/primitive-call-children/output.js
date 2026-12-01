import {
  getDefaultTextStyle as _getDefaultTextStyle,
  getDefaultTextAccessible as _getDefaultTextAccessible,
  NativeText as _NativeText,
  guardTextAncestor as _guardTextAncestor,
} from 'react-native-boost/runtime';
import { Text, View } from 'react-native';
const percent = (value) => `${value}%`;
function plural(count) {
  if (count === 1) return 'item';
  return 'items';
}
function maybe(value) {
  if (value) return value.length + 1;
}
function icon() {
  return <Icon />;
}
function passthrough(value) {
  return value;
}
async function load() {
  return 'loaded';
}
let format = () => 'formatted';
format = other;
const recursive = () => recursive();
<View>
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {percent(100)}
  </_NativeText>
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {plural(count)}
  </_NativeText>
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {maybe(value)}
  </_NativeText>
  <_NativeText
    style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={_getDefaultTextAccessible()}>
    {String(value)}
  </_NativeText>
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {icon()}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {passthrough(value)}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {load()}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {format()}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {recursive()}
    </_NativeText>
  )}
  {_guardTextAncestor(
    <_NativeText
      style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {imported.format(value)}
    </_NativeText>
  )}
</View>;
function Shadowed({ String }) {
  return (
    <View>
      {_guardTextAncestor(
        <_NativeText
          style={_getDefaultTextStyle() ? [_getDefaultTextStyle(), void 0] : void 0}
          allowFontScaling={true}
          ellipsizeMode={'tail'}
          accessible={_getDefaultTextAccessible()}>
          {String(value)}
        </_NativeText>
      )}
    </View>
  );
}
