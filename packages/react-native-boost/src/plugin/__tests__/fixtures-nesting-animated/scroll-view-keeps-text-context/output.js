import { ScrollView as _AnimatedWrapperRemovalScrollView } from 'react-native';
import {
  textDefaultOverflowStyle as _textDefaultOverflowStyle,
  NativeText as _NativeText,
  provideTextAncestor as _provideTextAncestor,
} from 'react-native-boost/runtime';
import { Animated, Text } from 'react-native';
_provideTextAncestor(
  <_NativeText
    style={[_textDefaultOverflowStyle, void 0]}
    allowFontScaling={true}
    ellipsizeMode={'tail'}
    accessible={true}>
    <_AnimatedWrapperRemovalScrollView scrollEventThrottle={0.0001} collapsable={false} style={undefined}>
      <Text>Label</Text>
    </_AnimatedWrapperRemovalScrollView>
  </_NativeText>
);
