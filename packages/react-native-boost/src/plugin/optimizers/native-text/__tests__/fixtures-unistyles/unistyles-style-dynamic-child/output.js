import {
  guardTextAncestor as _guardTextAncestor,
  provideTextAncestor as _provideTextAncestor,
} from 'react-native-boost/runtime';
import { NativeText as _UnistylesNativeText } from 'react-native-unistyles/components/native/NativeText';
import { getDefaultTextAccessible as _getDefaultTextAccessible } from 'react-native-boost/runtime';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
const styles = StyleSheet.create({
  title: {
    fontSize: 18,
  },
});
<View>
  {_guardTextAncestor(
    <_UnistylesNativeText
      style={styles.title}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      {label}
    </_UnistylesNativeText>
  )}
  {_provideTextAncestor(
    <_UnistylesNativeText
      style={styles.title}
      allowFontScaling={true}
      ellipsizeMode={'tail'}
      accessible={_getDefaultTextAccessible()}>
      Hello <Icon />
    </_UnistylesNativeText>
  )}
</View>;
